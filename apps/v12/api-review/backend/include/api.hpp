#pragma once
#include "plyt.hpp"
namespace api {
void install(httplib::Server &app, const fs::path &root);
void reply(httplib::Response &res, int status, const J &payload,
           std::string message = {}, std::string code = {});
}
