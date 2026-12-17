#include "plyt.hpp"
void event(std::string id, J u, std::string action) {
  sql("INSERT INTO events(request_id,actor_id,action,created_at) "
      "VALUES(?,?,?,?)",
      {id, u["id"], action, now()});
}
J requests(J u) {
  J result = J::array();
  auto rows = u["role"] == "owner"
                  ? sql("SELECT body FROM requests ORDER BY created_at DESC")
                  : sql("SELECT body FROM requests WHERE requester_id=? OR "
                        "recipient_id=? ORDER BY created_at DESC",
                        {u["id"], u["id"]});
  for (auto &r : rows) {
    auto v = J::parse(r["body"].template get<std::string>());
    result.push_back(v);
  }
  return result;
}
