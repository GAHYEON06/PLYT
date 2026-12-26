#include "plyt.hpp"
sqlite3 *db = nullptr;
std::recursive_mutex mx;
J sql(std::string query, J params) {
  if (!params.is_array())
    params = J::array({params});
  sqlite3_stmt *st = nullptr;
  if (sqlite3_prepare_v2(db, query.c_str(), -1, &st, nullptr) != SQLITE_OK)
    throw std::runtime_error(sqlite3_errmsg(db));
  for (size_t i = 0; i < params.size(); i++) {
    auto &v = params[i];
    if (v.is_number_integer())
      sqlite3_bind_int64(st, (int)i + 1, v.template get<long long>());
    else if (v.is_null())
      sqlite3_bind_null(st, (int)i + 1);
    else {
      auto s = v.template get<std::string>();
      sqlite3_bind_text(st, (int)i + 1, s.c_str(), -1, SQLITE_TRANSIENT);
    }
  }
  J rows;
  int rc;
  while ((rc = sqlite3_step(st)) == SQLITE_ROW) {
    J r;
    for (int i = 0; i < sqlite3_column_count(st); i++) {
      auto name = sqlite3_column_name(st, i);
      if (sqlite3_column_type(st, i) == SQLITE_INTEGER)
        r[name] = sqlite3_column_int64(st, i);
      else if (sqlite3_column_type(st, i) == SQLITE_NULL)
        r[name] = nullptr;
      else
        r[name] = (const char *)sqlite3_column_text(st, i);
    }
    rows.push_back(r);
  }
  sqlite3_finalize(st);
  if (rc != SQLITE_DONE)
    throw std::runtime_error(sqlite3_errmsg(db));
  return rows;
}
