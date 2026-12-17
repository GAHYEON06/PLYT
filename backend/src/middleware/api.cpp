#include "api.hpp"
#include <cstdio>

namespace api {
namespace {
using Clock = std::chrono::steady_clock;
thread_local Clock::time_point started;
bool isApi(const std::string &p) { return p == "/api" || p.rfind("/api/",0)==0; }

std::string routeName(const std::string &path) {
  for (auto p : {"/api/health","/api/health/postgres","/api/health/redis","/api/spaces","/api/me",
                 "/api/auth/register","/api/auth/login","/api/auth/logout",
                 "/api/favorites","/api/requests"})
    if (path == p) return p;
  static const std::regex action("^/api/requests/[a-z0-9]+/(action|events)$");
  std::smatch match;
  if (path.size() < 256 && std::regex_match(path,match,action))
    return "/api/requests/:id/" + match[1].str();
  return "/api/unknown";
}

std::string statusCode(int status) {
  switch (status) {
  case 400: return "INVALID_INPUT";
  case 401: return "UNAUTHORIZED";
  case 403: return "FORBIDDEN";
  case 404: return "NOT_FOUND";
  case 405: return "METHOD_NOT_ALLOWED";
  case 409: return "CONFLICT";
  case 413: return "PAYLOAD_TOO_LARGE";
  case 429: return "RATE_LIMITED";
  case 503: return "SERVICE_UNAVAILABLE";
  default: return status >= 500 ? "INTERNAL_ERROR" : "REQUEST_ERROR";
  }
}

void writeLog(const fs::path &path, const J &event) {
  static std::mutex lock;
  std::lock_guard<std::mutex> guard(lock);
  const auto line = event.dump();
  std::clog << line << std::endl;
  std::error_code ec;
  const auto size = fs::file_size(path,ec);
  if (!ec && size >= 5*1024*1024) {
    auto backup = path;
    backup += ".1";
    fs::remove(backup,ec);
    fs::rename(path,backup,ec);
    if (ec) { std::cerr << "Log rotation failed\n"; return; }
  }
  std::ofstream out(path,std::ios::app);
  if (!(out << line << std::endl)) std::cerr << "Log write failed\n";
}
}

void reply(httplib::Response &res, int status, const J &payload,
           std::string message, std::string code) {
  const bool ok = status >= 200 && status < 300;
  if (code.empty()) code = ok ? "OK" : statusCode(status);
  if (message.empty() && !ok) message = status >= 500 ? "서버 처리에 실패했어요." :
    status == 404 ? "요청한 경로를 찾을 수 없어요." : "요청을 처리할 수 없어요.";
  auto id = randomKey().substr(0,32);
  // Keep legacy top-level fields for existing clients.
  J body = payload.is_object() ? payload : J::object();
  body["ok"] = ok;
  body["code"] = code;
  body["requestId"] = id;
  body["data"] = ok ? payload : J(nullptr);
  body["error"] = ok ? J(nullptr) : J(message);
  res.status = status;
  res.set_header("X-Request-Id",id);
  res.set_header("X-Api-Code",code);
  res.set_header("Cache-Control","no-store");
  res.set_content(body.dump(),"application/json; charset=utf-8");
}

void install(httplib::Server &app, const fs::path &root) {
  auto path = root / "data" / "server.jsonl";
  app.set_pre_routing_handler([](const auto &, auto &) {
    started = Clock::now();
    return httplib::Server::HandlerResponse::Unhandled;
  });
  app.set_error_handler([](const httplib::Request &req, httplib::Response &res) {
    if (isApi(req.path) && !res.has_header("X-Request-Id"))
      reply(res,res.status,J::object());
    else if (res.body.empty())
      res.set_content("Not found","text/plain");
  });
  app.set_exception_handler([](const auto &, auto &res, std::exception_ptr) {
    reply(res,500,J::object());
  });
  app.set_post_routing_handler([path](const httplib::Request &req, httplib::Response &res) {
    if (!isApi(req.path)) { started = {}; return; }
    auto elapsed = started == Clock::time_point{} ? 0 : std::chrono::duration_cast<std::chrono::microseconds>(Clock::now()-started).count();
    auto timestamp = std::chrono::duration_cast<std::chrono::milliseconds>(
      std::chrono::system_clock::now().time_since_epoch()).count();
    writeLog(path, {{"timestampMs",timestamp},{"event","http_request"},
      {"level",res.status>=500?"ERROR":res.status>=400?"WARN":"INFO"},
      {"requestId",res.get_header_value("X-Request-Id")},{"method",req.method},
      {"route",routeName(req.path)},{"status",res.status},
      {"code",res.get_header_value("X-Api-Code")},{"durationUs",elapsed}});
    started = {};
  });
}
}
