#include "redis_store.hpp"
#include "api.hpp"
#include "plyt.hpp"
#include "postgres.hpp"
#ifdef _WIN32
int runServer(int argc, wchar_t **argv) {
  try {
#else
int runServer(int argc, char **argv) {
  try {
#endif
    fs::path root = argc > 1 ? fs::path(argv[1]) : fs::current_path();
    fs::create_directories(root / "data");
    auto dbpath = (root / "data/plyt.sqlite").u8string();
    if (sqlite3_open(dbpath.c_str(), &db) != SQLITE_OK)
      throw std::runtime_error("Database open failed");
    sqlite3_busy_timeout(db, 5000);
    sql("PRAGMA journal_mode=WAL");
    sql("PRAGMA foreign_keys=ON");
    sql("CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT "
        "UNIQUE NOT NULL,name TEXT NOT NULL,role TEXT NOT NULL,salt TEXT NOT "
        "NULL,password TEXT NOT NULL)");
    sql("CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id "
        "TEXT NOT NULL REFERENCES users(id),expires INTEGER NOT NULL)");
    httplib::Server app;
    app.set_payload_max_length(16384);
    app.set_read_timeout(10, 0);
    app.set_write_timeout(10, 0);
    app.set_default_headers(
        {{"X-Content-Type-Options", "nosniff"},
         {"Referrer-Policy", "same-origin"},
         {"X-Frame-Options", "DENY"},
         {"Cache-Control", "no-store"},
         {"Content-Security-Policy",
          "default-src 'self'; img-src 'self' "
          "data:; style-src 'self'; script-src 'self'; connect-src 'self'; "
          "frame-ancestors 'none'; base-uri 'self'; form-action 'self'"}});
    std::map<std::string, std::pair<long long, int>> attempts;
    auto route = [&](auto fn) {
      return [&, fn](const httplib::Request &r, httplib::Response &res) {
        std::lock_guard<std::recursive_mutex> lock(mx);
        try {
          api::reply(res, 200, fn(r));
        } catch (const Error &e) {
          api::reply(res, e.status, {}, e.message);
        } catch (const J::exception &) {
          api::reply(res, 400, {}, "입력 형식을 확인해주세요.", "INVALID_JSON");
        } catch (const std::exception &) {
          api::reply(res, 500, {});
        }
      };
    };
    plyt::pg::Pool pg;
    app.Get("/api/health/redis", [](const httplib::Request &, httplib::Response &res) {
      const bool ok = plyt::cache::ready();
      api::reply(res, ok ? 200 : 503, J{{"ok", ok}, {"service", "redis"}},
                 ok ? "" : "Redis에 연결할 수 없어요.", ok ? "OK" : "REDIS_UNAVAILABLE");
    });
    app.Get("/api/health/postgres", [&pg](const httplib::Request &, httplib::Response &res) {
      const bool ok = pg.ready();
      api::reply(res, ok ? 200 : 503, J{{"ok", ok}, {"service", "postgresql"}},
                 ok ? "" : "데이터베이스에 연결할 수 없어요.", ok ? "OK" : "DB_UNAVAILABLE");
    });
    app.Get("/api/health", route([&](auto &r) {
              return J{{"ok", true}, {"service", "PLYT C++"}};
            }));
    auto auth = [&](const httplib::Request &r, bool signup) {
      auto &a = attempts[r.remote_addr];
      if (now() - a.first > 60)
        a = {now(), 0};
      require(++a.second <= 20, 429,
              "로그인 시도가 많아요. 1분 후 다시 시도해주세요.");
      auto j = J::parse(r.body);
      auto email = lower(field(j, "email", 254));
      auto pass = field(j, "password", 128);
      require(std::regex_match(email, std::regex("[^ @]+@[^ @]+\\.[^ @]+")),
              400, "이메일 형식을 확인해주세요.");
      if (signup) {
        require(pass.size() >= 8, 400, "비밀번호는 8자 이상 입력해주세요.");
        require(sql("SELECT id FROM users WHERE email=?", {email}).empty(), 409,
                "이미 가입된 이메일이에요.");
        auto salt = randomKey();
        sql("INSERT INTO users VALUES(?,?,?,?,?,?)",
            {randomKey(), email, field(j, "name", 80), "member", salt,
             hashPassword(pass, salt)});
      }
      auto rows = sql("SELECT id,email,name,'member' AS role,salt,password FROM users WHERE email=?", {email});
      require(!rows.empty(), 401, "이메일 또는 비밀번호를 확인해주세요.");
      auto u = rows[0];
      require(same(u["password"], hashPassword(pass, u["salt"])), 401,
              "이메일 또는 비밀번호를 확인해주세요.");
      auto token = randomKey();
      sql("DELETE FROM sessions WHERE expires<=?", {now()});
      sql("INSERT INTO sessions VALUES(?,?,?)",
          {token, u["id"], now() + 604800});
      u.erase("password");
      u.erase("salt");
      return J{{"token", token}, {"user", u}};
    };
    app.Post("/api/auth/register",
             route([&](auto &r) { return auth(r, true); }));
    app.Post("/api/auth/login", route([&](auto &r) { return auth(r, false); }));
    app.Get("/api/me", route([&](auto &r) { return user(r); }));
    app.Post("/api/auth/logout", route([&](auto &r) {
               user(r);
               sql("DELETE FROM sessions WHERE token=?",
                   {r.get_header_value("Authorization").substr(7)});
               return J{{"ok", true}};
             }));
    app.Get("/", [](const httplib::Request &, httplib::Response &res) {
      res.set_content("PLYT Game Streaming · Account API", "text/plain; charset=utf-8");
    });
    api::install(app, root);
    int port = std::getenv("PORT") ? std::stoi(std::getenv("PORT")) : 8080;
    std::string host =
        std::getenv("PLYT_HOST") ? std::getenv("PLYT_HOST") : "127.0.0.1";
    std::cout << "PLYT C++ listening on http://" << host << ":" << port
              << std::endl;
    return app.listen(host, port) ? 0 : 1;
  } catch (const std::exception &e) {
    std::cerr << e.what() << std::endl;
    return 1;
  }
}
