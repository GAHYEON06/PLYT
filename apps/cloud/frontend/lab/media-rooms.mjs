import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";

// Only room membership verified by roomServer determines the upstream route.
export function relayBridge(env, members) {
  const origin = "http://127.0.0.1:" + (env.PLYT_RTC_PORT || 18085);
  const edits = new Map();
  const json = (data) => ({
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  return async (req, res, next) => {
    const replay = req.url.startsWith("/replay/");
    const account = /^\/api\/(auth\/(register|login|logout)|me|rooms(\/[a-f0-9-]{36}\/invites)?)$/.test(req.url);
    if (!account && !replay && !req.url.startsWith("/rtc/")) return next();
    const fail = (status, text) => { res.statusCode = status; res.end(text); };
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (!["127.0.0.1","::1","::ffff:127.0.0.1"].includes(req.socket.remoteAddress) ||
        !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host) ||
        (req.method !== "GET" && (req.method !== "POST" ||
          req.headers.origin !== "http://" + req.headers.host ||
          req.headers["content-type"] !== "application/json"))) return fail(403, "LOCAL_ONLY");
    if (account) {
      try {
        let body = "";
        for await (const part of req) {
          body += part;
          if (body.length > 8192) return fail(413, "SIZE");
        }
        const path = req.url.replace(/^\/api\/rooms/, "/rooms");
        const result = await fetch(origin + path, {
          method: req.method, body: body || undefined, signal:AbortSignal.timeout(12000),
          headers: {Authorization:req.headers.authorization || "", "Content-Type":"application/json"}
        });
        res.statusCode = result.status;
        res.setHeader("Content-Type","application/json");
        return res.end(await result.text());
      } catch { return fail(503,"OFFLINE"); }
    }
    for (const [id, e] of edits)
      if (Date.now() >= e.until || !members.has(e.ticket)) edits.delete(id);
    const [, , cap, ...parts] = req.url.split("/");
    const vod = req.url.match(/^\/rtc\/vod\/([a-f0-9-]{36})\/(index\.m3u8|[0-9]{8}\.ts)$/);
    const edit = vod && edits.get(vod[1]);
    const m = replay ? [...members.values()].find(v => v.replay === cap)
      : members.get(edit?.ticket || req.headers["x-plyt-room"]);
    if (!m?.room) return fail(401, "ROOM");
    const room = m.room;
    const base = origin + "/rooms/" + room.key;
    const cookie = "plyt_" + m.replay;
    if (replay || vod) {
      if (!m.proof || !(req.headers.cookie || "").split(/; */).includes(cookie+"="+m.proof))
        return fail(401,"SESSION");
    } else if (req.url === "/rtc/status") {
      m.proof ||= randomUUID();
      res.setHeader("Set-Cookie",cookie+"="+m.proof+"; Path=/; HttpOnly; SameSite=Strict; Max-Age=3600");
    }
    const upstream = (url, options={}) => fetch(url, {
      ...options, headers:{...options.headers,Authorization:"Bearer "+m.token}
    });
    const release = key => upstream(base + "/leave", json({key})).catch(()=>{});
    let publishing = false, connecting = false;
    try {
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 65536) return fail(413,"SIZE");
      }
      if (!members.has(m.ticket)) return fail(401,"ROOM");
      const data = raw ? JSON.parse(raw) : {};
      let path = req.url.slice(4);
      if (replay || vod) {
        if (vod && !edit) return fail(410,"EXPIRED");
        if (replay && (!parts.length || parts.some(part=>!/^[-a-zA-Z0-9_.]*$/.test(part) ||
            part === ".." || part === "."))) return fail(403,"ROOM");
        path = "/replay/" + (replay ? parts.join("/") : edit.stream + "/" + edit.id + "/" + vod[2]);
      } else if (["/range","/clip","/cancel"].includes(path)) {
        const {streamId, sessionId, start, end} = data;
        if (typeof streamId !== "string" || !/^[a-f0-9-]{36}$/.test(streamId)) return fail(400,"INVALID_STREAM");
        const target = base + "/replay/" + streamId + "/";
        const row = edits.get(sessionId);
        if (path !== "/range" && (row?.ticket !== m.ticket || row.stream !== streamId)) return fail(409,"EXPIRED");
        const action = {"/range":"begin","/clip":"save","/cancel":"cancel"}[path];
        const r = await upstream(target + action,json({editId:row?.id,requestId:randomUUID(),startMs:start,endMs:end}));
        if (!r.ok) {
          const reason = await r.text();
          const code = ["BUSY","CHANGED","MISSING"].includes(reason) ? reason
            : r.status === 410 ? "EXPIRED"
            : r.status === 403 ? "FORBIDDEN"
            : action === "begin" ? "WAIT"
            : r.status === 400 ? "INVALID_RANGE" : "WORKER_FAILED";
          return fail(r.status, code);
        }
        const info = await r.json();
        res.setHeader("Content-Type","application/json");
        if (action === "begin") {
          const id = randomUUID();
          edits.set(id,{ticket:m.ticket,id:info.editId,stream:streamId,until:info.expiresAt*1000});
          return res.end(JSON.stringify({sessionId:id,expiresAt:info.expiresAt,origin:info.originMs,start:info.earliestMs,end:info.anchorMs}));
        }
        if (action === "cancel") { edits.delete(sessionId); return res.end('{"ok":true}'); }
        const encode = async file => Buffer.from(await (await upstream(target+"clips/"+info.clipId+"/"+file)).arrayBuffer()).toString("base64");
        return res.end(JSON.stringify({mp4:await encode("clip.mp4"),jpg:await encode("thumbnail.jpg"),durationMs:info.durationMs}));
      } else {
        if (!["/status","/offer/publish","/offer/view","/leave"].includes(path)) return fail(404,"NOT_FOUND");
        if (path === "/leave" && (!m.key || m.key !== data.key)) return fail(403,"ROOM");
        if (path.startsWith("/offer/")) {
          if (m.connecting || m.key) return fail(409,"BUSY");
          if (path === "/offer/publish") {
            if (!m.start()) return fail(409,"BUSY");
            publishing = true;
          }
          connecting = m.connecting = true;
        }
      }
      const r = await upstream(base + path, req.method === "POST" ? json(data) :
        {headers:req.headers.range ? {Range:req.headers.range} : {}});
      if (!r.ok) return fail(r.status,await r.text());
      res.statusCode = r.status;
      for (const h of ["content-type","content-range","accept-ranges"])
        if (r.headers.has(h)) res.setHeader(h,r.headers.get(h));
      if (connecting) {
        const answer = await r.json();
        if (!members.has(m.ticket)) { release(answer.key); return fail(409,"LEFT"); }
        m.key = answer.key;
        m.disconnect = ()=>release(answer.key);
        m.publishing = publishing;
        return res.end(JSON.stringify(answer));
      }
      if (path === "/leave") {
        if (m.publishing) m.stop();
        m.publishing = false;
        m.key = m.disconnect = null;
      }
      Readable.fromWeb(r.body).on("error",()=>res.destroy()).pipe(res);
    } catch {

      fail(502,"OFFLINE");
    } finally {
      if (connecting) m.connecting = false;
      if (publishing && !m.key) m.stop();
    }
  };
}
