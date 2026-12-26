#include "redis_store.hpp"
#include <chrono>
#include <cstdlib>
#include <future>
#include <iostream>
#include <stdexcept>
#include <thread>
#include <vector>
using namespace plyt::cache;
void check(bool ok) {
  if (!ok) throw std::runtime_error("Redis check failed");
}
int main() {
  auto socket = std::getenv("PLYT_REDIS_SOCKET");
  check(socket && *socket && ready());
  const std::string value = std::string("방송 %s") + char(0) + "test";
  put("expires", value, 1);
  check(get("expires") == value);
  std::vector<std::future<void>> jobs;
  for (int i=0;i<12;++i) jobs.push_back(std::async(std::launch::async,[i]{
    auto key = "qa:" + std::to_string(i);
    put(key,key,30);
    check(get(key)==key && erase(key) && !erase(key) && !get(key));
  }));
  for (auto &j: jobs) j.get();
  bool invalid=false;
  try { put("invalid","x",0); } catch(const std::invalid_argument &) { invalid=true; }
  check(invalid);
  std::this_thread::sleep_for(std::chrono::milliseconds(1100));
  check(!get("expires"));
  std::cout << "PASS: Redis TTL, binary values, deletion and 12 concurrent clients\n";
}
