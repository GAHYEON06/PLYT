#include "postgres.hpp"
#include <chrono>
#include <cstdlib>
#include <stdexcept>

namespace plyt::pg {
Result Session::query(const char *sql, const std::vector<std::string> &params) {
  std::vector<const char *> values;
  for (const auto &p : params) {
    if (p.find('\0') != std::string::npos)
      throw std::invalid_argument("Invalid text parameter");
    values.push_back(p.c_str());
  }
  Result result(PQexecParams(conn, sql, static_cast<int>(values.size()), nullptr,
                             values.data(), nullptr, nullptr, 0), PQclear);
  if (!result || (PQresultStatus(result.get()) != PGRES_TUPLES_OK &&
                  PQresultStatus(result.get()) != PGRES_COMMAND_OK))
    throw std::runtime_error("PostgreSQL query failed");
  return result;
}

Pool::Pool(size_t capacity) : limit(capacity) {
  if (!limit || limit > 32) throw std::invalid_argument("Invalid pool capacity");
  idle.reserve(limit);
}

Pool::Connection Pool::acquire() {
  std::unique_lock<std::mutex> lock(mutex);
  if (!available.wait_for(lock, std::chrono::seconds(1),
                          [&]{ return !idle.empty() || total < limit; }))
    throw std::runtime_error("PostgreSQL pool busy");
  if (!idle.empty()) {
    auto c = std::move(idle.back());
    idle.pop_back();
    return c;
  }
  ++total;
  lock.unlock();
  const char *database = std::getenv("PGDATABASE");
  const char *keys[] = {"dbname","connect_timeout","application_name","options",nullptr};
  const char *args[] = {database && *database ? database : "plyt_dev","3","plyt-api",
    "-c statement_timeout=5000 -c lock_timeout=2000 -c idle_in_transaction_session_timeout=10000",nullptr};
  Connection c(PQconnectdbParams(keys,args,0), PQfinish);
  if (!c || PQstatus(c.get()) != CONNECTION_OK) {
    release(Connection(nullptr,PQfinish));
    throw std::runtime_error("PostgreSQL connection failed");
  }
  return c;
}

void Pool::release(Connection c) {
  {
    std::lock_guard<std::mutex> lock(mutex);
    if (c && PQstatus(c.get()) == CONNECTION_OK && PQtransactionStatus(c.get()) == PQTRANS_IDLE)
      idle.push_back(std::move(c));
    else
      --total;
  }
  available.notify_one();
}

void Pool::transaction(const std::function<void(Session &)> &work) {
  auto c = acquire();
  Session session(c.get());
  try {
    session.query("BEGIN");
    work(session);
    if (PQtransactionStatus(c.get()) != PQTRANS_INTRANS)
      throw std::runtime_error("PostgreSQL transaction aborted");
    session.query("COMMIT");
  } catch (...) {
    try { session.query("ROLLBACK"); } catch (...) { c.reset(); }
    release(std::move(c));
    throw;
  }
  release(std::move(c));
}

bool Pool::ready() noexcept {
  try {
    transaction([](Session &s) {
      auto r = s.query("SELECT 1");
      if (PQntuples(r.get()) != 1 || std::string_view(PQgetvalue(r.get(),0,0)) != "1")
        throw std::runtime_error("Unexpected PostgreSQL result");
    });
    return true;
  } catch (...) { return false; }
}
}
