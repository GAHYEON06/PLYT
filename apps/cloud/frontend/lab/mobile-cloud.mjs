// USB-only bridge for native clients. Keep each account's Supabase client isolated.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import WebSocket, { WebSocketServer } from "ws";
import { createClient } from "@supabase/supabase-js";
import { makeAdapter } from "../src/supabase.ts";
import routes from "../src/routes.json" with { type: "json" };
const config = process.env,
  origin = "http://127.0.0.1:18414",
  media = "http://127.0.0.1:18413";
const sessions = new Map(),
  tickets = new Map(),
  flows = new Map();
const client = () =>
  createClient(config.VITE_SUPABASE_URL, config.VITE_SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      flowType: "pkce",
    },
  });
const patterns = Object.entries(routes).map(([op, [method, path, idem]]) => ({
  op: Number(op),
  method,
  idem,
  re: new RegExp("^/api/v1" + path.replace(/\{(\w+)\}/g, "(?<$1>[^/]+)") + "$"),
}));
const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const end = (data) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(data));
  };
  try {
    if (
      req.headers.host !== "127.0.0.1:18414" ||
      (req.headers.origin && req.headers.origin !== origin)
    )
      throw Error("ORIGIN");
    const url = new URL(req.url, origin);
    if (url.pathname === "/online") return end({ service: "PLYT" });
    if (url.pathname.startsWith("/cloud/get/") && req.method === "GET") {
      const f = await fetch(media + url.pathname, {
        headers: req.headers.range ? { Range: req.headers.range } : {},
      });
      res.statusCode = f.status;
      for (const h of [
        "content-type",
        "content-range",
        "content-length",
        "accept-ranges",
      ])
        if (f.headers.has(h)) res.setHeader(h, f.headers.get(h));
      return Readable.fromWeb(f.body).pipe(res);
    }
    const route = patterns.find(
      (x) => x.method === req.method && x.re.test(url.pathname),
    );
    if (!route) throw Error("NOT_FOUND");
    const { op, re, idem } = route;
    const params = { ...re.exec(url.pathname).groups };
    const auth = req.headers.authorization?.replace(/^Bearer /, "");
    const cookie = req.headers.cookie?.split("=").slice(1).join("=");
    let session = sessions.get(auth);
    const chunks = [];
    let bytes = 0;
    for await (const part of req) {
      bytes += part.length;
      if (bytes > 2100000) throw Error("FILE_SIZE");
      chunks.push(part);
    }
    const raw = Buffer.concat(chunks);
    const body = !bytes
      ? undefined
      : req.headers["content-type"]?.includes("multipart/form-data")
        ? await new Response(raw, {
            headers: { "content-type": req.headers["content-type"] },
          }).formData()
        : JSON.parse(raw);
    if ([1, 2, 3, 5, 64, 82].includes(op)) {
      const db = client(),
        state = randomUUID();
      const redirect =
        "plyt-cloud://oauth/" + params.provider + "?state=" + state;
      session = {
        db,
        ...makeAdapter(db, origin, media, redirect),
        until: Date.now() + 3600000,
      };
      if (op === 3) {
        flows.set(state, { session, until: Date.now() + 300000 });
        res.setHeader(
          "Set-Cookie",
          "plyt_oauth=" + state + "; HttpOnly; SameSite=Strict",
        );
        return end({
          ok: true,
          data: {
            ...(await session.cloudRequest(
              3,
              { ...params, intent: "login" },
              body,
              {},
            )),
            state,
          },
        });
      }
      if (op === 5) {
        const { error } = await db.auth.refreshSession({
          refresh_token: cookie,
        });
        if (error) throw Error("SESSION_EXPIRED");
      }
    }
    if (op === 4) {
      const item = flows.get(cookie);
      flows.delete(cookie);
      session =
        item?.until > Date.now() && body.state === cookie ? item.session : null;
    }
    if (!session || session.until < Date.now()) {
      res.statusCode = 401;
      throw Error("SESSION_EXPIRED");
    }
    if (op === 37 || op === 38) body.usb = true;
    let data = await session.cloudRequest(
      op,
      params,
      body,
      Object.fromEntries(url.searchParams),
      idem ? req.headers["idempotency-key"] : undefined,
    );
    if ([23, 62, 76].includes(op) && data.url?.startsWith(origin + "/#")) {
      data.url = data.url.replace(origin, "http://127.0.0.1:5193");
    }
    if ([1, 2, 4, 5].includes(op)) {
      const info = (await session.db.auth.getSession()).data.session;
      session.until = info.expires_at * 1000;
      const token = randomUUID();
      sessions.set(token, session);
      res.setHeader(
        "Set-Cookie",
        "plyt=" + info.refresh_token + "; HttpOnly; SameSite=Strict",
      );
      data = { ...data, accessToken: token };
    }
    if (op === 81)
      tickets.set(data.ticket, { session, until: Date.now() + 30000 });
    if (op === 6 || op === 90) {
      sessions.delete(auth);
      session.until = 0;
    }
    end({ ok: true, data });
  } catch (e) {
    if (!res.headersSent) {
      if (res.statusCode === 200) res.statusCode = 400;
      end({
        ok: false,
        error: {
          code: /^[A-Z_0-9]+$/.test(e.message) ? e.message : "REQUEST_FAILED",
        },
      });
    } else res.destroy();
  }
});
const wss = new WebSocketServer({ server, maxPayload: 65536 });
wss.on("connection", (socket, req) => {
  if (req.headers.origin !== origin) return socket.close();
  const match = /^\/ws\/v1\/mobile\/([0-9a-f-]{36})$/.exec(req.url);
  if (match) {
    const account = sessions.get(
      req.headers.authorization?.replace(/^Bearer /, ""),
    );
    if (!account || account.until < Date.now()) return socket.close();
    account.db.auth.getSession().then(({ data }) => {
      if (!data.session || socket.readyState !== 1) return socket.close();
      const upstream = new WebSocket(
        "ws://127.0.0.1:18413/mobile/" + match[1],
        { headers: { Authorization: "Bearer " + data.session.access_token } },
      );
      for (const [src, dst] of [
        [upstream, socket],
        [socket, upstream],
      ]) {
        src.on("message", (data) => {
          if (
            dst.readyState === 1 &&
            dst.bufferedAmount < 1048576 &&
            data.length <= 4096
          )
            dst.send(data);
        });
        src.on("close", () => dst.close());
        src.on("error", () => dst.close());
      }
    });
    return;
  }
  if (req.url !== "/ws/v1") return socket.close();
  let sub, session;
  const topics = {};
  const send = (event) => {
    if (socket.readyState === 1) socket.send(JSON.stringify(event));
  };
  socket.on("message", (raw) => {
    try {
      const { type, payload: p } = JSON.parse(raw);
      if (type === "session.auth") {
        const record = tickets.get(p.ticket);
        tickets.delete(p.ticket);
        if (!record || record.until < Date.now()) return socket.close();
        session = record.session;
        return send({ type: "session.ready", payload: {} });
      }
      if (!session || session.until < Date.now()) return socket.close();
      if (
        type === "subscription.add" &&
        ["personal", "conversation", "live"].includes(p.topic)
      ) {
        topics[p.topic] = p.resourceId;
        sub?.stop();
        sub = session.cloudUpdates({ ...topics }, send);
        return;
      }
      sub?.send(type, p);
    } catch {
      socket.close();
    }
  });
  const check = setInterval(() => {
    if (!session || session.until < Date.now()) socket.close();
  }, 30000);
  socket.on("close", () => {
    clearInterval(check);
    sub?.stop();
  });
});
setInterval(() => {
  for (const map of [flows, sessions, tickets])
    for (const [id, item] of map) if (item.until < Date.now()) map.delete(id);
}, 30000);
server.listen(18414, "127.0.0.1");
