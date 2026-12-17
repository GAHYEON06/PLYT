#pragma once
#include <optional>
#include <string>

namespace plyt::cache {
// One connection per calling thread. Keys are always scoped to PLYT.
bool ready() noexcept;
void put(const std::string &key, const std::string &value, int ttlSeconds);
std::optional<std::string> get(const std::string &key);
bool erase(const std::string &key);
}
