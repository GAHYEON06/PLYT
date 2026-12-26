// Ephemeral development fixture. No passwords, production accounts or permanent storage.
export function roomServer(uuid, env, members, deliver) {
  const origin = "http://127.0.0.1:" + (env.PLYT_RTC_PORT || 18085);
  const rooms = new Map();
  const send = (ws, data) => {
    if (ws.readyState === 1) ws.send(JSON.stringify(data));
  };
  const short = (s, n = 200) =>
    typeof s === "string" ? s.trim().slice(0, n) : "";
  return (ws) => {
    const ticket = uuid();
    let checking = false,
      timer;
    const member = {
      replay: uuid(),
      ticket,
      room: null,
      start() {
        if (!member.owner || !room || room.host) return false;
        room.host = id;
        room.enabled = true;
        sync();
        return true;
      },
      stop() {
        if (room?.host === id) {
          room.host = "";
          room.enabled = true;
          room.missions = [];
          sync();
        }
      },
    };
    async function account(token) {
      if (typeof token !== "string" || !token || token.length > 4096) return;
      const res = await fetch(
        origin + "/api/me",
        {
          headers: { Authorization: "Bearer " + token },
          signal: AbortSignal.timeout(5000),
        },
      );
      if (res.ok) {
        const body = await res.json();
        return body.data ?? body;
      }
    }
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
      clearInterval(timer);
      members.delete(ticket);
      member.disconnect?.();
      room.peers.delete(id);
      if (room.host === id) {
        room.host = "";
        room.enabled = true;
        room.missions = [];
      }
      sync();
      if (!room.peers.size) {
        const old = room;
        setTimeout(() => {
          if (!old.peers.size && rooms.get(old.key) === old)
            rooms.delete(old.key);
        }, 600000).unref();
      }
      room = null;
    }
    ws.on("error", () => ws.terminate());
    ws.on("close", leave);
    ws.on("message", async (data) => {
      let m;
      try {
        m = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (!m || typeof m.type !== "string") return;
      if (m.type === "join") {
        let key = short(m.key, 64);
        if (!/^[a-zA-Z0-9_-]{6,64}$/.test(key)) return;
        if (checking || room) return;
        checking = true;
        const person = await account(m.token).catch(() => null);
        if (ws.readyState !== 1) return;
        if (!person?.id || !person.name) return ws.close(4401);
        const headers = { Authorization: "Bearer " + m.token, "Content-Type": "application/json" };
        async function gateway(path, body) {
          const r = await fetch(origin+path, { headers, signal: AbortSignal.timeout(5000),
            ...(body ? { method:"POST", body:JSON.stringify(body) } : {}) });
          if (!r.ok) throw Error("ACCESS");
          return r.json();
        }
        try {
          if (key.startsWith("invite_")) {
            key = (await gateway("/invites/accept",{token:key.slice(7)})).roomId;
          }
          if (!/^[0-9a-f-]{36}$/.test(key)) return ws.close(4403);
          const info = await gateway("/rooms/"+key+"/status");
          member.owner = info.role === "owner";
          member.account = person.id;
          member.token = m.token;
          member.evict = () => ws.close(4403);
          member.kick = userId => gateway("/rooms/"+key+"/kick",{userId});
        } catch { return ws.close(4403); }
        if (ws.readyState !== 1) return;
        timer = setInterval(() => {
          gateway("/rooms/"+key+"/status").catch(()=>ws.close(4403));
        }, 3000);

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
        name = person.name;
        member.room = room;
        members.set(ticket, member);
        room.peers.set(id, { name, ws, member });
        send(ws, { type: "me", id, ticket, replay: member.replay, owner: member.owner, roomId:key });
        sync();
        return;
      }
      if (!room) return;
      const host = room.host === id;
      switch (m.type) {
        case "chat":
          if (!short(m.text)) return;
          try {
            await deliver(short(m.text));
          } catch {
            return send(ws, {
              type: "error",
              message: "채팅 서버에 전달하지 못했어요. 다시 보내주세요.",
            });
          }
          if (!room) return;
          chat(short(m.text));
          break;
        case "kick": {
          const target = room.peers.get(m.id)?.member;
          if (!member.owner || !target || target.owner) return;
          try {
            await member.kick(target.account);
            for (const other of members.values())
              if (other.room === member.room && other.account === target.account) other.evict();
          } catch { send(ws,{type:"error",message:"퇴장 처리에 실패했어요."}); }
          return;
        }
        case "host":
          if (!member.owner) return send(ws,{type:"error",code:"HOST_BUSY",message:"방장만 방송할 수 있어요."});
          if (room.host && !host)
            return send(ws, {
              type: "error",
              code: "HOST_BUSY",
              message: "이미 송출 중인 사람이 있어요.",
            });
          room.host = id;
          room.enabled = true;
          break;
        case "stop":
          if (!host || member.publishing) return;
          room.host = "";
          room.enabled = true;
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
