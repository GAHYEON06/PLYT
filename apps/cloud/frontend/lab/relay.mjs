import { readFile } from "node:fs/promises";
import { join, posix } from "node:path";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

// Only operate on the current gateway stream. No client-supplied paths.
const extract = `
import sys,uuid,json,pathlib,base64
sys.path.insert(0,'media')
import pipeline as p
root=pathlib.Path(sys.argv[1])/str(uuid.UUID(sys.argv[2]))
def send(data): print(json.dumps(data))
if len(sys.argv)==3:
    try: edit=p.begin(root)
    except (FileNotFoundError,IndexError): send(dict(error="WAIT"));sys.exit()
    rows=p.read(root/'edits'/edit['editId']/'edit.json')['segments']
    send(dict(editId=edit['editId'],expiresAt=edit['expiresAt'],origin=rows[0][1],start=max(rows[0][1],edit['anchorMs']-edit['windowMs']),end=edit['anchorMs']))
    sys.exit()
edit=str(uuid.UUID(sys.argv[3]))
if len(sys.argv)==4:
    p.cancel(root,edit)
    send(dict(ok=True))
    sys.exit()
start,end=map(int,sys.argv[4:])
try:
    clip=p.extract(root,edit,str(uuid.uuid5(uuid.UUID(edit),str(start)+'-'+str(end))),start,end)
except (FileNotFoundError,ValueError):
    send(dict(error="EXPIRED"));sys.exit()
folder=root/'clips'/clip['clipId']
def encode(file): return base64.b64encode((folder/file).read_bytes()).decode()
send(dict(mp4=encode('clip.mp4'),jpg=encode('thumbnail.jpg'),durationMs=clip['durationMs']))
`;
export function relayBridge(env, members) {
  let owner,
    stream,
    pending = false;
  const release = (key) =>
    fetch(target + "/leave", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key }),
    }).catch(() => {});

  const target = "http://127.0.0.1:" + (env.PLYT_RTC_PORT || 18085);
  const root = env.PLYT_BACK_ROOT;
  const sessions = new Map();
  const dataDir = posix.resolve(
    "/",
    root || "/",
    env.PLYT_RTC_DATA || "data/media",
  );
  const folder =
    process.platform === "win32"
      ? "//wsl.localhost/" + (env.PLYT_DISTRO || "Ubuntu-24.04") + dataDir
      : dataDir;
  let exporting = false;
  return async (req, res, next) => {
    const replay = req.url.startsWith("/replay/");
    if (!replay && !req.url.startsWith("/rtc/")) return next();
    const path = req.url.slice(4);
    const fail = (code, msg) => {
      res.statusCode = code;
      res.end(msg);
    };
    res.setHeader("Cache-Control", "no-store");
    if (
      !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
        req.socket.remoteAddress,
      ) ||
      !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host)
    )
      return fail(403, "LOCAL_ONLY");
    if (replay) {
      const [, , cap, ...parts] = req.url.split("/");
      const member = [...members.values()].find((m) => m.replay === cap);
      const file = parts.join("/");
      if (
        !member ||
        !stream ||
        member.room !== owner ||
        pending ||
        !parts.length ||
        parts.some(
          (p) => !/^[-a-zA-Z0-9_.]*$/.test(p) || p === ".." || p === ".",
        ) ||
        (!["", "hls.min.js", "status", "clips"].includes(file) &&
          parts[0] !== stream)
      )
        return fail(403, "ROOM");
      if (
        req.method !== "GET" &&
        (req.method !== "POST" ||
          req.headers.origin !== "http://" + req.headers.host)
      )
        return fail(403, "ORIGIN");
      try {
        let body = "";
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 8192) return fail(413, "SIZE");
        }
        const result = await fetch(target + "/replay/" + file, {
          method: req.method,
          headers: { "Content-Type": "application/json" },
          body: body || undefined,
        });
        res.statusCode = result.status;
        res.setHeader("Referrer-Policy", "no-referrer");
        res.setHeader(
          "Content-Type",
          result.headers.get("content-type") || "application/octet-stream",
        );
        if (result.ok && file === "clips")
          return res.end(
            JSON.stringify(
              (await result.json()).filter((c) => c.streamId === stream),
            ),
          );
        if (result.ok && file === "status") {
          const s = await result.json();
          return res.end(JSON.stringify(s.streamId === stream ? s : {}));
        }
        return res.end(Buffer.from(await result.arrayBuffer()));
      } catch {
        return fail(502, "OFFLINE");
      }
    }
    const fragment = path.match(
      /^\/vod\/([a-f0-9-]{36})\/(index\.m3u8|[0-9]{8}\.ts)$/,
    );
    if (fragment && req.method === "GET") {
      const session = sessions.get(fragment[1]);
      if (
        !session ||
        !members.has(session.ticket) ||
        session.expiresAt * 1000 < Date.now()
      )
        return fail(410, "EXPIRED");
      try {
        const file = await readFile(
          join(folder, session.streamId, "edits", session.editId, fragment[2]),
        );
        res.setHeader(
          "Content-Type",
          fragment[2].endsWith("ts")
            ? "video/mp2t"
            : "application/vnd.apple.mpegurl",
        );
        res.end(file);
      } catch {
        fail(404, "MISSING");
      }
      return;
    }
    const member = members.get(req.headers["x-plyt-room"]);
    if (!member) return fail(401, "ROOM");
    const get = req.method === "GET" && path === "/status";
    if (
      !get &&
      (req.method !== "POST" ||
        req.headers.origin !== "http://" + req.headers.host ||
        req.headers["content-type"] !== "application/json")
    )
      return fail(403, "LOCAL_ONLY");
    if (
      ![
        "/status",
        "/offer/publish",
        "/offer/view",
        "/leave",
        "/range",
        "/cancel",
        "/clip",
      ].includes(path)
    )
      return fail(404, "NOT_FOUND");
    try {
      let raw = "";
      for await (const part of req) {
        raw += part;
        if (raw.length > 65536) return fail(413, "TOO_LARGE");
      }
      if (path !== "/clip" && path !== "/range" && path !== "/cancel") {
        const publish = path === "/offer/publish";
        const view = path === "/offer/view";
        if (!members.has(member.ticket)) return fail(401, "ROOM");
        if ((view || publish) && (member.key || member.connecting))
          return fail(409, "BUSY");
        if (view && (pending || owner !== member.room || !stream))
          return fail(403, "ROOM");
        if (
          path === "/leave" &&
          (!member.key || member.key !== JSON.parse(raw).key)
        )
          return fail(403, "ROOM");
        if (publish) {
          if (pending || !member.start()) return fail(409, "BUSY");
          pending = true;
          member.publishing = true;
        }
        try {
          if (view || publish) member.connecting = true;
          const r = await fetch(target + path, {
            method: req.method,
            headers: { "Content-Type": "application/json" },
            body: get ? undefined : raw,
            signal: AbortSignal.timeout(16000),
          });
          const data = await r.json();
          if (r.ok && get) {
            if (
              pending ||
              member.room !== owner ||
              !stream ||
              stream !== data.streamId
            )
              return res.end(
                JSON.stringify({
                  live: false,
                  viewers: 0,
                  recording: "idle",
                  streamId: null,
                  busy: pending || data.live,
                }),
              );
          }
          if (r.ok && (publish || view)) {
            if (!members.has(member.ticket)) {
              release(data.key);
              return fail(409, "LEFT");
            }
            if (publish) {
              owner = member.room;
              stream = null;
              const status = await (
                await fetch(target + "/status", {
                  signal: AbortSignal.timeout(4000),
                })
              )
                .json()
                .catch(() => null);
              stream = status?.streamId;
              if (!stream || !members.has(member.ticket)) {
                release(data.key);
                return fail(409, "WAIT");
              }
            }
            member.key = data.key;
            member.disconnect = () => release(data.key);
          }
          if (path === "/leave") {
            member.key = null;
            member.disconnect = null;
            if (member.publishing) member.stop();
            member.publishing = false;
          }
          res.statusCode = r.status;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(data));
        } finally {
          if (view || publish) member.connecting = false;
          if (publish) {
            pending = false;
            if (!member.key) {
              member.publishing = false;
              member.stop();
            }
          }
        }
        return;
      }
      if (!root) return fail(503, "WORKER_NOT_CONFIGURED");
      const { streamId, start, end, sessionId } = JSON.parse(raw);
      if (typeof streamId !== "string" || !/^[a-f0-9-]{36}$/.test(streamId))
        return fail(400, "INVALID_STREAM");
      const current = await (
        await fetch(target + "/status", { signal: AbortSignal.timeout(4000) })
      ).json();
      if (
        owner !== member.room ||
        pending ||
        stream !== streamId ||
        (path === "/range" && current.streamId !== streamId)
      )
        return fail(409, "CHANGED");
      const args = [
        "-B",
        "-c",
        extract,
        env.PLYT_RTC_DATA || "data/media",
        streamId,
      ];
      if (path !== "/range") {
        const row = sessions.get(sessionId);
        if (!row || row.ticket !== member.ticket || row.streamId !== streamId)
          return fail(409, "EXPIRED");
        args.push(row.editId);
      }
      if (path === "/clip") {
        if (
          !Number.isSafeInteger(start) ||
          !Number.isSafeInteger(end) ||
          start < 0 ||
          end <= start ||
          end - start > 120000
        )
          return fail(400, "RANGE");
        args.push(String(start), String(end));
      }
      if (exporting && path !== "/cancel") return fail(409, "BUSY");
      if (path !== "/cancel") exporting = true;
      try {
        const win = process.platform === "win32";
        const { stdout } = await promisify(execFile)(
          win ? "wsl.exe" : "python3",
          win
            ? [
                "-d",
                env.PLYT_DISTRO || "Ubuntu-24.04",
                "--cd",
                root,
                "--exec",
                "python3",
                ...args,
              ]
            : args,
          {
            cwd: win ? undefined : root,
            windowsHide: true,
            timeout: 120000,
            maxBuffer: 96 * 1024 * 1024,
          },
        );
        const data = JSON.parse(stdout);
        if (data.error) return fail(409, data.error);
        res.setHeader("Content-Type", "application/json");
        if (path === "/range") {
          for (const [k, row] of sessions)
            if (row.expiresAt * 1000 < Date.now()) sessions.delete(k);
          const key = randomUUID();
          sessions.set(key, {
            ticket: member.ticket,
            streamId,
            editId: data.editId,
            expiresAt: data.expiresAt,
          });
          data.sessionId = key;
        }
        if (path === "/cancel") sessions.delete(sessionId);
        res.end(JSON.stringify(data));
      } finally {
        if (path !== "/cancel") exporting = false;
      }
    } catch {
      fail(
        502,
        path === "/range" || path === "/clip" ? "WORKER_FAILED" : "OFFLINE",
      );
    }
  };
}
