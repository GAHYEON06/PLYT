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
void dateTime(std::string d, std::string t, int duration) {
  require(std::regex_match(d, std::regex("[0-9]{4}-[0-9]{2}-[0-9]{2}")) &&
              std::regex_match(t, std::regex("(0[0-9]|1[0-9]|2[0-3]):(00|30)")),
          400, "날짜와 30분 단위 시간을 확인해주세요.");
  std::tm tm{};
  tm.tm_year = std::stoi(d.substr(0, 4)) - 1900;
  tm.tm_mon = std::stoi(d.substr(5, 2)) - 1;
  tm.tm_mday = std::stoi(d.substr(8, 2));
  tm.tm_hour = std::stoi(t.substr(0, 2));
  tm.tm_min = std::stoi(t.substr(3, 2));
  tm.tm_isdst = -1;
  auto original = tm;
  auto epoch = std::mktime(&tm);
  require(epoch > now() && tm.tm_year == original.tm_year &&
              tm.tm_mon == original.tm_mon && tm.tm_mday == original.tm_mday,
          400, "미래의 유효한 날짜를 선택해주세요.");
  int minute = tm.tm_hour * 60 + tm.tm_min;
  require(duration >= 60 && duration <= 240 && duration % 30 == 0 &&
              minute >= 540 && minute + duration <= 1320,
          400, "운영시간은 09:00–22:00, 이용시간은 1–4시간이에요.");
}
bool overlap(std::string a, int ad, std::string b, int bd) {
  auto m = [](std::string t) {
    return std::stoi(t.substr(0, 2)) * 60 + std::stoi(t.substr(3, 2));
  };
  return m(a) < m(b) + bd && m(b) < m(a) + ad;
}
