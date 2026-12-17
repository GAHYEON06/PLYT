#pragma once
#include "vendor/httplib.h"
#include "vendor/json.hpp"
#include "vendor/sqlite3.h"
#include <chrono>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <mutex>
#include <regex>
#ifdef _WIN32
#include <bcrypt.h>
#else
#include <openssl/evp.h>
#include <openssl/rand.h>
#endif
using J = nlohmann::json;
namespace fs = std::filesystem;
struct Error {
  int status;
  std::string message;
};
extern sqlite3 *db;
extern std::recursive_mutex mx;
long long now();
std::string randomKey();
std::string hashPassword(std::string p, std::string salt);
bool same(const std::string &, const std::string &);
J sql(std::string query, J params = J::array());
void require(bool, int, std::string);
std::string field(J, std::string, size_t max = 150);
std::string lower(std::string);
J user(const httplib::Request &);
void dateTime(std::string, std::string, int);
void event(std::string, J, std::string);
J requests(J);
bool overlap(std::string, int, std::string, int);
int runServer(int argc,
#ifdef _WIN32
 wchar_t **argv
#else
 char **argv
#endif
);
