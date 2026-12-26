#include "plyt.hpp"
void require(bool b, int s, std::string m) {
  if (!b)
    throw Error{s, m};
}
std::string field(J j, std::string k, size_t max) {
  require(j.contains(k) && j[k].is_string(), 400,
          "필수 항목을 확인해주세요: " + k);
  auto s = j[k].template get<std::string>();
  require(!s.empty() && s.size() <= max, 400, "입력 길이를 확인해주세요: " + k);
  return s;
}
std::string lower(std::string s) {
  for (auto &c : s)
    c = (char)std::tolower((unsigned char)c);
  return s;
}
