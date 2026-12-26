#include "redis_store.hpp"
#include "vendor/json.hpp"
#include <libwebsockets.h>
#include <csignal>
#include <cstdlib>
#include <deque>
#include <iostream>
#include <map>
#include <mutex>
#include <thread>
using Json = nlohmann::json;
namespace {
struct Peer {
  std::string id, room, input;
  std::deque<std::string> output;
  bool overflow = false;
};
std::map<lws*, Peer> peers;
Json rooms;
std::atomic<bool> stopped{false}, online{false};
volatile std::sig_atomic_t interrupted = 0;
std::mutex guard;
std::deque<std::string> inbox;
std::string node;
uint64_t serial = 0;

void sendTo(lws *ws, const std::string &text) {
  auto &p = peers.at(ws);
  if (p.output.size() >= 64) p.overflow = true;
  else p.output.push_back(text);
  lws_callback_on_writable(ws);
}
void error(lws *ws, const char *code) {
  sendTo(ws, Json{{"type","error"},{"code",code}}.dump());
}
void handle(lws *ws, Peer &p) {
  auto j = Json::parse(p.input,nullptr,false);
  p.input.clear();
  if (!j.is_object() || !j["type"].is_string()) return error(ws,"INVALID_EVENT");
  if (p.room.empty()) {
    if (j["type"] != "join" || !j["room"].is_string() || !j["token"].is_string())
      return error(ws,"JOIN_REQUIRED");
    auto room = j["room"].get<std::string>();
    if (!rooms.contains(room) || rooms.at(room) != j["token"])
      return error(ws,"FORBIDDEN");
    if (!online) return error(ws,"REDIS_UNAVAILABLE");
    p.room = room;
    sendTo(ws,Json{{"type","joined"},{"room",room},{"connectionId",p.id}}.dump());
    return;
  }
  if (j["type"] != "chat" || !j["text"].is_string()) return error(ws,"INVALID_EVENT");
  auto text = j["text"].get<std::string>();
  if (text.empty() || text.size()>2000) return error(ws,"INVALID_TEXT");
  if (!online) return error(ws,"REDIS_UNAVAILABLE");
  try {
    plyt::cache::publish(Json{{"type","chat"},{"room",p.room},{"text",text},
      {"sender",p.id},{"id",node+"-"+std::to_string(++serial)}}.dump());
  } catch (...) { error(ws,"REDIS_UNAVAILABLE"); }
}
void dispatch() {
  std::deque<std::string> events;
  { std::lock_guard<std::mutex> lock(guard); events.swap(inbox); }
  for (const auto &raw: events) {
    auto j = Json::parse(raw,nullptr,false);
    if (!j.is_object() || j["type"]!="chat" || !j["room"].is_string()) continue;
    for (auto &[ws,p]: peers)
      if (!p.room.empty() && j["room"]==p.room) sendTo(ws,raw);
  }
}
int callback(lws *ws,lws_callback_reasons reason,void *,void *in,size_t len) {
  switch(reason) {
  case LWS_CALLBACK_FILTER_PROTOCOL_CONNECTION: {
    char path[128]{};
    return lws_hdr_copy(ws,path,sizeof(path),WSI_TOKEN_GET_URI)<=0 || std::string(path)!="/ws";
  }
  case LWS_CALLBACK_ESTABLISHED:
    if (peers.size()>=256) return -1;
    peers[ws].id=node+"-"+std::to_string(++serial);
    lws_set_timer_usecs(ws,10000000);
    break;
  case LWS_CALLBACK_TIMER: return peers.at(ws).room.empty() ? -1 : 0;
  case LWS_CALLBACK_RECEIVE: {
    auto &p=peers.at(ws);
    if (lws_frame_is_binary(ws) || p.input.size()+len>8192) return -1;
    p.input.append(static_cast<char*>(in),len);
    if (lws_is_final_fragment(ws) && !lws_remaining_packet_payload(ws)) handle(ws,p);
    break;
  }
  case LWS_CALLBACK_SERVER_WRITEABLE: {
    auto &p=peers.at(ws);
    if (p.overflow) return -1;
    if (p.output.empty()) break;
    auto &text=p.output.front();
    std::vector<unsigned char> buf(LWS_PRE+text.size());
    std::copy(text.begin(),text.end(),buf.begin()+LWS_PRE);
    if (lws_write(ws,buf.data()+LWS_PRE,text.size(),LWS_WRITE_TEXT)<int(text.size())) return -1;
    p.output.pop_front();
    if (!p.output.empty()) lws_callback_on_writable(ws);
    break;
  }
  case LWS_CALLBACK_CLOSED: peers.erase(ws); break;
  case LWS_CALLBACK_HTTP: return -1;
  default: break;
  }
  return 0;
}
}
int main() {
  auto config=std::getenv("PLYT_WS_ROOMS");
  rooms=Json::parse(config?config:"",nullptr,false);
  if (!rooms.is_object() || rooms.empty()) return 2;
  for (const auto &[key,value]: rooms.items())
    if (key.empty() || key.size()>64 || !value.is_string() || value.get<std::string>().size()<16) return 2;
  static const lws_protocols protocols[]={{"plyt",callback,0,8192},{}};
  lws_retry_bo_t idle{};
  idle.secs_since_valid_ping=20;
  idle.secs_since_valid_hangup=50;
  lws_context_creation_info info{};
  info.iface="127.0.0.1";
  auto port=std::getenv("PLYT_WS_PORT");
  info.port=port?std::atoi(port):18084;
  if (info.port<1 || info.port>65535) return 2;
  info.protocols=protocols;
  info.retry_and_idle_policy=&idle;
  auto ctx=lws_create_context(&info);
  if (!ctx) return 1;
  unsigned char bytes[12];
  if (lws_get_random(ctx,bytes,sizeof(bytes))!=sizeof(bytes)) return 1;
  for (auto b:bytes) {
    node+="0123456789abcdef"[b>>4];
    node+="0123456789abcdef"[b&15];
  }
  std::signal(SIGINT,[](int){interrupted=1;});
  std::signal(SIGTERM,[](int){interrupted=1;});
  std::thread sub([&]{
    plyt::cache::subscribe(stopped,online,[&](std::string raw){
      { std::lock_guard<std::mutex> lock(guard);
        if (inbox.size()>=1024) return;
        inbox.push_back(std::move(raw)); }
      lws_cancel_service(ctx);
    });
  });
  while (!interrupted && lws_service(ctx,0)>=0) dispatch();
  stopped=true;
  sub.join();
  lws_context_destroy(ctx);
}
