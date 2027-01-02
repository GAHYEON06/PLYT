import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import {
  client,
  origin,
  allowedOrigin,
  relayConfig,
  authenticated,
  adapter,
  worker,
  mac,
  ensure,
} from "../services.mjs";

const server = createServer((_, res) => {
  res.writeHead(426);
  res.end();
});
new WebSocketServer({ server, maxPayload: 64000, perMessageDeflate: false }).on(
  "connection",
  (ws, req) => {
    if (!allowedOrigin(req.headers.origin))
      return ws.close(1008);
    let open = false,
      api,
      chat,
      relay,
      channel,
      cid,
      userId,
      publisher,
      sid,
      live,
      ready = false;
    const topics = {},
      known = new Set();
    const send = (data) => {
      if (ws.readyState === 1) ws.send(JSON.stringify(data));
    };
    let last = Date.now(),
      count = 0;
    const beat = setInterval(async () => {
      try {
        ensure(ready);
        if (cid) await worker("access", { userId, id: cid }, true);
        ws.ping();
      } catch {
        ws.close(1008);
      }
    }, 15000);
    const limit = setTimeout(() => ws.close(1012), 270000);
    const broadcast = async (payload) => {
      const body = JSON.stringify({ ...payload, time: Date.now() });
      const status = await channel.send({
        type: "broadcast",
        event: "signal",
        payload: { body, sig: mac("message:" + body) },
      });
      ensure(status === "ok", "SIGNAL_FAILED");
    };
    const disconnect = async () => {
      clearInterval(beat);
      clearTimeout(limit);
      chat?.stop();
      if (channel && ready)
        await broadcast({ kind: publisher ? "ended" : "left", id: cid }).catch(
          () => {},
        );
      if (relay) await relay.removeAllChannels().catch(() => {});
      if (cid) await api.rpc(40, { connectionId: cid }).catch(() => {});
    };
    ws.on("error", () => ws.close());
    ws.on("close", () => void disconnect());
    async function receive(msg) {
      if (!open) {
        open = true;
        const db = await authenticated(msg.token);
        const session = (await db.auth.getSession()).data.session;
        userId = session.user.id;
        setTimeout(
          () => ws.close(1008),
          Math.max(0, session.expires_at * 1000 - Date.now()),
        ).unref();
        api = adapter(db);
        if (msg.type === "session.auth") {
          ready = true;
          send({ type: "session.ready", payload: {} });
          return;
        }
        ensure(msg.type === "open" && typeof msg.publish === "boolean");
        publisher = msg.publish;
        live = msg.liveId;
        const info = await api.rpc(publisher ? 37 : 38, {
          liveId: live,
          streamId: msg.streamId,
        });
        cid = info.connectionId;
        sid = info.streamId;
        if (ws.readyState !== 1) return disconnect();
        // Each socket uses its own client. No signaling data is persisted.
        relay = client();
        channel = relay.channel("signal-" + mac("topic:" + sid), {
          config: { broadcast: { ack: true } },
        });
        channel.on("broadcast", { event: "signal" }, ({ payload }) => {
          if (
            !payload ||
            typeof payload.body !== "string" ||
            mac("message:" + payload.body) !== payload.sig
          )
            return;
          const packet = JSON.parse(payload.body);
          if (Math.abs(Date.now() - packet.time) > 30000) return;
          if (publisher) {
            if (packet.kind === "offer" && known.size < 8) {
              known.add(packet.id);
              send(packet);
            }
            if (packet.kind === "left") {
              known.delete(packet.id);
              send(packet);
            }
          } else if (packet.kind === "answer" && packet.id === cid)
            send(packet);
          else if (packet.kind === "ended") send(packet);
        });
        await new Promise((resolve, reject) =>
          channel.subscribe((status) => {
            if (status === "SUBSCRIBED") resolve();
            if (["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(status)) {
              reject(Error("RELAY_FAILED"));
              if (ready) ws.close(1012);
            }
          }),
        );
        if (ws.readyState !== 1) return disconnect();
        await worker("connected", { id: cid });
        if (publisher && msg.drawing)
          await api.rpc(51, { liveId: live, streamId: sid, enabled: true });
        ready = true;
        send({ kind: "ready", id: cid, ...relayConfig(userId) });
        return;
      }
      ensure(ready);
      if (!cid) {
        const p = msg.payload || {};
        if (
          msg.type === "subscription.add" &&
          ["personal", "conversation", "live"].includes(p.topic)
        ) {
          topics[p.topic] = p.resourceId;
          chat?.stop();
          chat = api.cloudUpdates({ ...topics }, send);
        } else chat?.send(msg.type, p);
        return;
      }
      ensure(typeof msg.sdp === "string" && msg.sdp.length <= 56000);
      if (publisher) {
        ensure(msg.kind === "answer" && known.has(msg.id));
        await broadcast({ kind: "answer", id: msg.id, sdp: msg.sdp });
      } else {
        ensure(msg.kind === "offer");
        await broadcast({ kind: "offer", id: cid, sdp: msg.sdp });
      }
    }
    let queue = Promise.resolve();
    ws.on("message", (raw) => {
      if (Date.now() - last > 1000) {
        last = Date.now();
        count = 0;
      }
      if (++count > 32) return ws.close(1008);
      queue = queue
        .then(() => {
          if (ws.readyState === 1) return receive(JSON.parse(raw));
        })
        .catch((e) => {
          send({
            kind: "error",
            error: /^[A-Z_]{2,40}$/.test(e.message)
              ? e.message
              : "SIGNAL_FAILED",
          });
          ws.close(1008);
        });
    });
  },
);
export default server;
