#include "postgres.hpp"
#include <future>
#include <iostream>
using namespace plyt::pg;
void check(bool ok) {
  if (!ok) throw std::runtime_error("PostgreSQL test failed");
}
int main() {
  Pool pg(1);
  check(pg.ready());
  const std::string text = "친구의 '클립' $1";
  pg.transaction([&](Session &s) {
    s.query("CREATE TEMP TABLE probe(value text UNIQUE)");
    s.query("INSERT INTO probe VALUES ($1)", {text});
  });
  bool failed = false;
  try {
    pg.transaction([](Session &s) {
      s.query("INSERT INTO probe VALUES ('rollback')");
      s.query("SELECT 1/0");
    });
  } catch (const std::runtime_error &) { failed = true; }
  check(failed);
  pg.transaction([&](Session &s) {
    auto r = s.query("SELECT value FROM probe");
    check(PQntuples(r.get()) == 1 && PQgetvalue(r.get(),0,0) == text);
  });
  Pool parallel(2);
  std::vector<std::future<bool>> jobs;
  for(int i=0;i<12;++i)
    jobs.push_back(std::async(std::launch::async,[&]{return parallel.ready();}));
  for(auto &j: jobs) check(j.get());
  std::cout << "PASS: parameters, commit, rollback, reuse, 12 concurrent probes\n";
}
