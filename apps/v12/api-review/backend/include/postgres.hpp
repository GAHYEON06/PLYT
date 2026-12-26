#pragma once
#include <libpq-fe.h>
#include <condition_variable>
#include <functional>
#include <memory>
#include <mutex>
#include <string>
#include <string_view>
#include <vector>

namespace plyt::pg {
using Result = std::unique_ptr<PGresult, decltype(&PQclear)>;
class Session {
  friend class Pool;
  PGconn *conn;
  explicit Session(PGconn *c) : conn(c) {}
public:
  Session(const Session &) = delete;
  Result query(const char *sql, const std::vector<std::string> &params = {});
};
class Pool {
  using Connection = std::unique_ptr<PGconn, decltype(&PQfinish)>;
  std::mutex mutex;
  std::condition_variable available;
  std::vector<Connection> idle;
  size_t total = 0;
  const size_t limit;
  Connection acquire();
  void release(Connection);
public:
  explicit Pool(size_t capacity = 4);
  void transaction(const std::function<void(Session &)> &work);
  bool ready() noexcept;
};
}
