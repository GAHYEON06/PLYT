#pragma once
#include <atomic>
#include <functional>
#include <optional>
#include <string>

namespace plyt::cache {
// One connection per calling thread. Keys are always scoped to PLYT.
void publish(const std::string &event);
void subscribe(const std::atomic<bool> &stop, std::atomic<bool> &online,
               const std::function<void(std::string)> &receive);
bool ready() noexcept;
void put(const std::string &key, const std::string &value, int ttlSeconds);
std::optional<std::string> get(const std::string &key);
bool erase(const std::string &key);
}
