#include <poll.h>
#include <thread>
#include <chrono>
#include "redis_store.hpp"
#include <hiredis/hiredis.h>
#include <charconv>
#include <cstdlib>
#include <cstring>
#include <memory>
#include <stdexcept>
#include <string_view>

namespace plyt::cache {
namespace {
using Connection = std::unique_ptr<redisContext, decltype(&redisFree)>;
using Reply = std::unique_ptr<redisReply, decltype(&freeReplyObject)>;
thread_local Connection client(nullptr, redisFree);

bool status(const Reply &r, const char *expected) {
  return r && r->type == REDIS_REPLY_STATUS && r->str &&
         std::string_view(r->str, r->len) == expected;
}
void connectClient() {
  if (client) return;
  const timeval timeout{1,0};
  Connection c(nullptr, redisFree);
  if (auto socket = std::getenv("PLYT_REDIS_SOCKET"); socket && *socket) {
    c.reset(redisConnectUnixWithTimeout(socket,timeout));
  } else {
    int port = 6379;
    if (auto raw = std::getenv("PLYT_REDIS_PORT")) {
      auto end = raw + std::strlen(raw);
      auto result = std::from_chars(raw,end,port);
      if (result.ec != std::errc{} || result.ptr != end || port < 1 || port > 65535)
        throw std::invalid_argument("Invalid Redis port");
    }
    auto host = std::getenv("PLYT_REDIS_HOST");
    c.reset(redisConnectWithTimeout(host && *host ? host : "127.0.0.1",port,timeout));
  }
  if (!c || c->err || redisSetTimeout(c.get(),timeout) != REDIS_OK)
    throw std::runtime_error("Redis unavailable");
  if (auto password = std::getenv("PLYT_REDIS_PASSWORD"); password && *password) {
    Reply auth(static_cast<redisReply *>(redisCommand(c.get(),"AUTH %b",password,std::strlen(password))),freeReplyObject);
    if (!status(auth,"OK")) throw std::runtime_error("Redis authentication failed");
  }
  client = std::move(c);
}
template<typename... Args>
Reply command(const char *format, Args... args) {
  connectClient();
  Reply r(static_cast<redisReply *>(redisCommand(client.get(),format,args...)),freeReplyObject);
  if (!r || r->type == REDIS_REPLY_ERROR) {
    client.reset();
    throw std::runtime_error("Redis command failed");
  }
  return r;
}
std::string scoped(const std::string &key) {
  if (key.empty()) throw std::invalid_argument("Empty cache key");
  return "plyt:v1:" + key;
}
}
bool ready() noexcept {
  try { return status(command("PING"),"PONG"); }
  catch (...) { return false; }
}
void put(const std::string &key, const std::string &value, int ttlSeconds) {
  if (ttlSeconds <= 0) throw std::invalid_argument("Expected positive TTL");
  auto k = scoped(key);
  if (!status(command("SET %b %b EX %d",k.data(),k.size(),value.data(),value.size(),ttlSeconds),"OK"))
    throw std::runtime_error("Unexpected Redis SET result");
}
std::optional<std::string> get(const std::string &key) {
  auto k = scoped(key);
  auto r = command("GET %b",k.data(),k.size());
  if (r->type == REDIS_REPLY_NIL) return std::nullopt;
  if (r->type != REDIS_REPLY_STRING) throw std::runtime_error("Unexpected Redis GET result");
  return std::string(r->str,r->len);
}
bool erase(const std::string &key) {
  auto k = scoped(key);
  auto r = command("DEL %b",k.data(),k.size());
  if (r->type != REDIS_REPLY_INTEGER) throw std::runtime_error("Unexpected Redis DEL result");
  return r->integer != 0;
}
}

namespace plyt::cache {
void publish(const std::string &event) {
  auto r = command("PUBLISH plyt:v1:realtime %b",event.data(),event.size());
  if (r->type != REDIS_REPLY_INTEGER || r->integer < 1)
    throw std::runtime_error("No subscribers");
}

// Dedicated thread: never reuse its subscribed connection for cache commands.
void subscribe(const std::atomic<bool> &stop, std::atomic<bool> &online,
               const std::function<void(std::string)> &receive) {
  while (!stop) {
    try {
      auto ack = command("SUBSCRIBE plyt:v1:realtime");
      if (ack->type != REDIS_REPLY_ARRAY) throw std::runtime_error("Subscribe failed");
      online = true;
      while (!stop) {
        pollfd fd{client->fd,POLLIN,0};
        int n = poll(&fd,1,250);
        if (!n) continue;
        if (n < 0 || redisBufferRead(client.get()) != REDIS_OK) break;
        while (!stop) {
          void *raw = nullptr;
          if (redisGetReplyFromReader(client.get(),&raw) != REDIS_OK)
            throw std::runtime_error("Redis read failed");
          if (!raw) break;
          Reply r(static_cast<redisReply *>(raw),freeReplyObject);
          if (r->type == REDIS_REPLY_ARRAY && r->elements == 3 &&
              r->element[2]->type == REDIS_REPLY_STRING && r->element[2]->len <= 16384)
            receive(std::string(r->element[2]->str,r->element[2]->len));
        }
      }
    } catch (const std::exception &) { /* reconnect below */ }
    online = false;
    client.reset();
    if (!stop) std::this_thread::sleep_for(std::chrono::milliseconds(500));
  }
}
}
