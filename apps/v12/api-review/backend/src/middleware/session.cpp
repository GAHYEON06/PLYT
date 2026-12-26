#include "plyt.hpp"
J user(const httplib::Request &r) {
  auto h = r.get_header_value("Authorization");
  require(h.rfind("Bearer ", 0) == 0, 401, "로그인이 필요해요.");
  auto rows = sql("SELECT u.id,u.email,u.name,'member' AS role FROM sessions s JOIN "
                  "users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?",
                  {h.substr(7), now()});
  require(!rows.empty(), 401, "로그인이 만료됐어요.");
  return rows[0];
}
