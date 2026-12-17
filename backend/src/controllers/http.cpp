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
    sql("CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY,requester_id "
        "TEXT NOT NULL,recipient_id TEXT,body TEXT NOT NULL,created_at INTEGER "
        "NOT NULL)");
    sql("CREATE TABLE IF NOT EXISTS favorites(user_id TEXT NOT NULL,space_id "
        "INTEGER NOT NULL,PRIMARY KEY(user_id,space_id))");
    sql("CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,request_id "
        "TEXT,actor_id TEXT,action TEXT,created_at INTEGER)");
    J spaces = J::array({{{"id", 1},
                          {"name", "오브 스튜디오"},
                          {"area", "성수 · 서울"},
                          {"category", "촬영 스튜디오"},
                          {"price", 80000},
                          {"capacity", 6},
                          {"description", "오후의 빛이 머무는 내추럴 공간"},
                          {"image", "photo-1600210492486-724fe5c67fb0"}},
                         {{"id", 2},
                          {"name", "룸 오브 선데이"},
                          {"area", "연남 · 서울"},
                          {"category", "촬영 스튜디오"},
                          {"price", 60000},
                          {"capacity", 4},
                          {"description", "느린 일요일을 닮은 따뜻한 장면"},
                          {"image", "photo-1616486338812-3dadae4b4ace"}},
                         {{"id", 3},
                          {"name", "스틸 사운드 룸"},
                          {"area", "합정 · 서울"},
                          {"category", "연습실"},
                          {"price", 30000},
                          {"capacity", 4},
                          {"description", "온전히 몰입하는 나만의 두 시간"},
                          {"image", "photo-1497366754035-f200968a6e72"}}});
    std::string setupKey;
    auto keyfile = root / "data/owner-setup-key.txt";
    if (fs::exists(keyfile)) {
      std::ifstream f(keyfile);
      f >> setupKey;
    } else {
      setupKey = randomKey();
      std::ofstream(keyfile) << setupKey;
    }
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
          "default-src 'self'; img-src 'self' https://images.unsplash.com "
          "data:; style-src 'self'; script-src 'self'; connect-src 'self'; "
          "frame-ancestors 'none'; base-uri 'self'; form-action 'self'"}});
    std::map<std::string, std::pair<long long, int>> attempts;
    auto route = [&](auto fn) {
      return [&, fn](const httplib::Request &r, httplib::Response &res) {
        std::lock_guard<std::recursive_mutex> lock(mx);
        try {
          res.set_content(fn(r).dump(), "application/json; charset=utf-8");
        } catch (const Error &e) {
          res.status = e.status;
          res.set_content(J({{"error", e.message}}).dump(),
                          "application/json; charset=utf-8");
        } catch (const J::exception &e) {
          std::cerr << r.path << ": JSON error " << e.id << std::endl;
          res.status = 400;
          res.set_content(J({{"error", "입력 형식을 확인해주세요."}}).dump(),
                          "application/json; charset=utf-8");
        } catch (const std::exception &e) {
          std::cerr << e.what() << std::endl;
          res.status = 500;
          res.set_content(
              J({{"error", "서버 처리에 실패했어요. 다시 시도해주세요."}})
                  .dump(),
              "application/json; charset=utf-8");
        }
      };
    };
    plyt::pg::Pool pg;
    app.Get("/api/health/postgres", [&pg](const httplib::Request &, httplib::Response &res) {
      const bool ok = pg.ready();
      res.status = ok ? 200 : 503;
      res.set_header("Cache-Control", "no-store");
      res.set_content(J{{"ok", ok}, {"service", "postgresql"}}.dump(), "application/json");
    });
    app.Get("/api/health", route([&](auto &r) {
              return J{{"ok", true}, {"service", "PLYT C++"}};
            }));
    app.Get("/api/spaces", route([&](auto &r) {
              return J{{"spaces", spaces}, {"pilot", true}};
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
        auto role = std::string("customer");
        if (j.value("owner", false)) {
          require(same(j.value("setupKey", std::string()), setupKey), 403,
                  "사장님 등록 코드를 확인해주세요.");
          require(sql("SELECT id FROM users WHERE role='owner'").empty(), 409,
                  "이미 사장님 계정이 있어요.");
          role = "owner";
        }
        auto salt = randomKey();
        sql("INSERT INTO users VALUES(?,?,?,?,?,?)",
            {randomKey(), email, field(j, "name", 80), role, salt,
             hashPassword(pass, salt)});
      }
      auto rows = sql("SELECT * FROM users WHERE email=?", {email});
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
    app.Get(
        "/api/favorites", route([&](auto &r) {
          auto u = user(r);
          J ids = J::array();
          for (auto &v :
               sql("SELECT space_id FROM favorites WHERE user_id=?", {u["id"]}))
            ids.push_back(v["space_id"]);
          return J{{"ids", ids}};
        }));
    app.Post("/api/favorites", route([&](auto &r) {
               auto u = user(r);
               auto j = J::parse(r.body);
               int id = j.at("spaceId");
               require(id >= 1 && id <= 3, 400, "공간을 확인해주세요.");
               if (j.at("saved").template get<bool>())
                 sql("INSERT OR IGNORE INTO favorites VALUES(?,?)",
                     {u["id"], id});
               else
                 sql("DELETE FROM favorites WHERE user_id=? AND space_id=?",
                     {u["id"], id});
               return J{{"ok", true}};
             }));
    app.Get("/api/requests",
            route([&](auto &r) { return J{{"requests", requests(user(r))}}; }));
    app.Post(
        "/api/requests", route([&](auto &r) {
          auto u = user(r);
          auto j = J::parse(r.body);
          int sid = j.at("spaceId"), duration = j.at("duration"),
              budget = j.at("budget");
          require(sid >= 1 && sid <= 3 && budget >= 0 && budget <= 100000, 400,
                  "공간과 추가 부담 한도를 확인해주세요.");
          auto d = field(j, "date"), t = field(j, "time");
          dateTime(d, t, duration);
          auto existing =
              sql("SELECT body FROM requests WHERE requester_id=?", {u["id"]});
          for (auto &v : existing) {
            auto b = J::parse(v["body"].template get<std::string>());
            require(!(b["spaceId"] == sid && b["date"] == d && b["time"] == t &&
                      b["status"] != "cancelled" && b["status"] != "declined"),
                    409, "같은 시간의 요청이 이미 있어요.");
          }
          j = {{"id", randomKey().substr(0, 24)},
               {"spaceId", sid},
               {"space", spaces[sid - 1]["name"]},
               {"requesterId", u["id"]},
               {"requesterName", u["name"]},
               {"date", d},
               {"time", t},
               {"duration", duration},
               {"budget", budget},
               {"basePrice",
                spaces[sid - 1]["price"].template get<int>() * duration / 120},
               {"status", "pending"},
               {"createdAt", now()},
               {"updatedAt", now()}};
          sql("INSERT INTO requests VALUES(?,?,NULL,?,?)",
              {j["id"], u["id"], j.dump(), now()});
          event(j["id"], u, "pending");
          return j;
        }));
    app.Post(
        R"(/api/requests/([a-z0-9]+)/action)", route([&](auto &r) {
          auto u = user(r);
          auto id = r.matches[1].str();
          auto rows = sql("SELECT body FROM requests WHERE id=?", {id});
          require(!rows.empty(), 404, "요청을 찾을 수 없어요.");
          auto b = J::parse(rows[0]["body"].template get<std::string>());
          auto j = J::parse(r.body);
          auto action = field(j, "action");
          bool owner = u["role"] == "owner",
               requester = u["id"] == b["requesterId"],
               recipient =
                   b.contains("recipientId") && u["id"] == b["recipientId"];
          require(owner || requester || recipient, 403,
                  "접근할 수 없는 요청이에요.");
          std::string status = b["status"];
          if (action == "cancel") {
            require(requester, 403, "요청자만 취소할 수 있어요.");
            require(status != "confirmed" && status != "cancelled" &&
                        status != "declined",
                    409, "이미 종료된 요청이에요.");
            b["status"] = "cancelled";
          } else if (action == "propose") {
            require(owner, 403, "사장님만 제안할 수 있어요.");
            require(status == "pending", 409,
                    "접수된 요청에만 제안할 수 있어요.");
            auto email = lower(field(j, "recipientEmail", 254));
            auto people =
                sql("SELECT id,name FROM users WHERE email=?", {email});
            require(!people.empty(), 400,
                    "기존 예약자의 가입 이메일을 확인해주세요.");
            require(people[0]["id"] != b["requesterId"] &&
                        people[0]["id"] != u["id"],
                    400, "요청자와 다른 기존 예약자를 선택해주세요.");
            auto date = field(j, "alternativeDate"),
                 time = field(j, "alternativeTime");
            dateTime(date, time, b["duration"]);
            require(date != b["date"] ||
                        !overlap(time, b["duration"], b["time"], b["duration"]),
                    400, "기존 시간과 겹치지 않는 대체 시간을 선택해주세요.");
            dateTime(b["date"], b["time"], b["duration"]);
            int reward = j.at("reward");
            require(reward >= 0 && reward <= b["budget"].template get<int>(),
                    400, "보상은 고객 추가 부담 한도 이하여야 해요.");
            b["recipientId"] = people[0]["id"];
            b["recipientName"] = people[0]["name"];
            b["alternativeDate"] = date;
            b["alternativeTime"] = time;
            b["reward"] = reward;
            b["bookingReference"] = field(j, "bookingReference", 120);
            b["expiresAt"] = now() + 172800;
            b["status"] = "proposed";
          } else if (action == "accept" || action == "decline") {
            require(recipient || requester, 403,
                    "제안 당사자만 응답할 수 있어요.");
            require(b.contains("expiresAt") &&
                        now() < b["expiresAt"].template get<long long>(),
                    409, "제안 응답 기한이 지났어요.");
            if (action == "decline") {
              require(status == "proposed" || status == "accepted_a", 409,
                      "응답 가능한 제안이 아니에요.");
              b["status"] = "declined";
            } else if (recipient) {
              require(status == "proposed", 409, "이미 응답한 제안이에요.");
              b["status"] = "accepted_a";
            } else {
              require(status == "accepted_a", 409,
                      "기존 예약자의 수락을 기다리고 있어요.");
              b["status"] = "accepted_b";
            }
          } else if (action == "confirm") {
            require(owner, 403, "사장님만 확정할 수 있어요.");
            require(status == "accepted_b", 409, "양측 수락이 필요해요.");
            require(now() < b["expiresAt"].template get<long long>(), 409,
                    "제안 확정 기한이 지났어요.");
            require(j.value("originalSystemUpdated", false), 400,
                    "원래 예약 시스템 반영을 먼저 확인해주세요.");
            b["confirmationReference"] = field(j, "confirmationReference", 120);
            dateTime(b["date"], b["time"], b["duration"]);
            dateTime(b["alternativeDate"], b["alternativeTime"], b["duration"]);
            for (auto &v : sql("SELECT body FROM requests WHERE id<>?", {id})) {
              auto x = J::parse(v["body"].template get<std::string>());
              if (x["status"] != "confirmed" || x["spaceId"] != b["spaceId"])
                continue;
              for (auto prefix : {std::string(""), std::string("alternative")})
                for (auto xp : {std::string(""), std::string("alternative")}) {
                  auto dk = prefix.empty() ? "date" : "alternativeDate",
                       tk = prefix.empty() ? "time" : "alternativeTime";
                  auto xd = xp.empty() ? "date" : "alternativeDate",
                       xt = xp.empty() ? "time" : "alternativeTime";
                  require(!(b[dk] == x[xd] && overlap(b[tk], b["duration"],
                                                      x[xt], x["duration"])),
                          409, "이미 확정된 이용 시간과 겹쳐요.");
                }
            }
            b["status"] = "confirmed";
            b["paymentStatus"] = "not_integrated";
            b["rewardStatus"] = "not_paid";
          } else
            throw Error{400, "지원하지 않는 동작이에요."};
          b["updatedAt"] = now();
          sql("BEGIN IMMEDIATE");
          try {
            sql("UPDATE requests SET recipient_id=?,body=? WHERE id=?",
                {b.value("recipientId", J()), b.dump(), id});
            event(id, u, b["status"]);
            sql("COMMIT");
          } catch (...) {
            sql("ROLLBACK");
            throw;
          }
          return b;
        }));
    app.Get(
        R"(/api/requests/([a-z0-9]+)/events)", route([&](auto &r) {
          auto u = user(r);
          auto rows =
              sql("SELECT requester_id,recipient_id FROM requests WHERE id=?",
                  {r.matches[1].str()});
          require(!rows.empty(), 404, "요청이 없어요.");
          require(u["role"] == "owner" || u["id"] == rows[0]["requester_id"] ||
                      u["id"] == rows[0]["recipient_id"],
                  403, "접근할 수 없어요.");
          return J{{"events", sql("SELECT action,created_at FROM events WHERE "
                                  "request_id=? ORDER BY id",
                                  {r.matches[1].str()})}};
        }));
    app.set_mount_point("/", (root / "web").u8string());
    app.set_error_handler([](auto &r, auto &res) {
      if (res.body.empty())
        res.set_content(J({{"error", "페이지를 찾을 수 없어요."}}).dump(),
                        "application/json; charset=utf-8");
    });
    int port = std::getenv("PORT") ? std::stoi(std::getenv("PORT")) : 8080;
    std::string host =
        std::getenv("PLYT_HOST") ? std::getenv("PLYT_HOST") : "127.0.0.1";
    std::cout << "PLYT C++ listening on http://" << host << ":" << port
              << std::endl;
    std::cout << "Owner setup code: data/owner-setup-key.txt (local file only)"
              << std::endl;
    return app.listen(host, port) ? 0 : 1;
  } catch (const std::exception &e) {
    std::cerr << e.what() << std::endl;
    return 1;
  }
}
