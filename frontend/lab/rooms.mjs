// Ephemeral development fixture. No passwords, production accounts or permanent storage.
export function roomServer(uuid) {
  const rooms = new Map();
  const send = (ws, data) => {
    if (ws.readyState === 1) ws.send(JSON.stringify(data));
  };
  const short = (s, n = 200) =>
    typeof s === "string" ? s.trim().slice(0, n) : "";
  return (ws) => {
    let room,
      id = uuid(),
      name = "",
      last = 0;
    function broadcast(data, skip = false) {
      for (const [key, peer] of room.peers)
        if (!skip || key !== id) send(peer.ws, data);
    }
    function sync() {
      broadcast({
        type: "state",
        users: [...room.peers].map(([id, u]) => ({ id, name: u.name })),
        host: room.host,
        enabled: room.enabled,
        missions: room.missions,
        chat: room.chat,
      });
    }
    function chat(text) {
      room.chat.push({ id: uuid(), name, text });
      room.chat = room.chat.slice(-80);
    }
    function leave() {
      if (!room) return;
      room.peers.delete(id);
      if (room.host === id) {
        room.host = "";
        room.missions = [];
      }
      sync();
      if (!room.peers.size) {
        const old = room;
        setTimeout(() => {
          if (!old.peers.size) rooms.delete(old.key);
        }, 600000).unref();
      }
      room = null;
    }
    ws.on("error", () => ws.terminate());
    ws.on("close", leave);
    ws.on("message", (data) => {
      let m;
      try {
        m = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (!m || typeof m.type !== "string") return;
      if (m.type === "join") {
        const key = short(m.key, 64);
        if (!/^[a-zA-Z0-9_-]{6,64}$/.test(key)) return;
        leave();
        if (!rooms.has(key))
          rooms.set(key, {
            key,
            peers: new Map(),
            chat: [],
            missions: [],
            host: "",
            enabled: true,
          });
        room = rooms.get(key);
        name = short(m.name, 20) || "관전자";
        room.peers.set(id, { name, ws });
        send(ws, { type: "me", id });
        sync();
        return;
      }
      if (!room) return;
      const host = room.host === id;
      switch (m.type) {
        case "chat":
          if (short(m.text)) chat(short(m.text));
          break;
        case "host":
          if (room.host && !host)
            return send(ws, {
              type: "error",
              message: "이미 송출 중인 사람이 있어요.",
            });
          room.host = id;
          room.enabled = true;
          break;
        case "stop":
          if (!host) return;
          room.host = "";
          room.missions = [];
          break;
        case "allow":
          if (!host) return;
          room.enabled = !!m.enabled;
          break;
        case "signal":
          if (host || room.host === m.to)
            send(room.peers.get(m.to)?.ws ?? {}, {
              type: "signal",
              from: id,
              signal: m.signal,
            });
          return;
        case "ink": {
          if (!room.enabled) return;
          const e = m.event;
          const pt = (p) =>
            p &&
            Number.isFinite(p.x) &&
            Number.isFinite(p.y) &&
            p.x >= 0 &&
            p.x <= 1 &&
            p.y >= 0 &&
            p.y <= 1;
          if (!e) return;
          if (e.stroke) {
            const s = e.stroke;
            if (
              !Array.isArray(s.points) ||
              s.points.length > 1500 ||
              !s.points.every(pt) ||
              !/^#[a-f0-9]{6}$/i.test(s.color) ||
              typeof s.id !== "string" ||
              !Number.isFinite(s.width) ||
              s.width < 1 ||
              s.width > 25
            )
              return;
          }
          if (e.effect) {
            if (
              !pt(e.at) ||
              !["먹물", "돌"].includes(e.effect) ||
              Date.now() - last < 1500
            )
              return;
            last = Date.now();
          }
          broadcast({ type: "ink", event: e }, true);
          return;
        }
        case "mission":
          if (!room.host || host || !short(m.text)) return;
          room.missions = [
            {
              id: uuid(),
              author: id,
              name,
              text: short(m.text),
              state: "대기",
              win: m.win === "돌" ? "돌" : "먹물",
              lose: m.lose === "먹물" ? "먹물" : "돌",
            },
            ...room.missions,
          ].slice(0, 20);
          break;
        case "judge": {
          const mission = room.missions.find((a) => a.id === m.id);
          if (!mission) return;
          if (
            host &&
            mission.state === "대기" &&
            ["수락", "거절"].includes(m.state)
          )
            mission.state = m.state;
          else if (
            mission.author === id &&
            mission.state === "수락" &&
            ["성공", "실패"].includes(m.state)
          ) {
            mission.state = m.state;
            chat(mission.text + " · " + m.state);
            if (room.enabled)
              broadcast({
                type: "ink",
                event: {
                  effect: m.state === "성공" ? mission.win : mission.lose,
                  at: { x: 0.5, y: 0.5 },
                },
              });
          } else return;
          break;
        }
        case "support":
          if (!room.enabled) return;
          broadcast({
            type: "support",
            name,
            text: short(m.text, 70),
            image:
              typeof m.image === "string" &&
              /^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(m.image)
                ? m.image
                : "👏",
          });
          return;
        default:
          return;
      }
      sync();
    });
  };
}
