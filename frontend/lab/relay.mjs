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
export function relayBridge(env) {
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
    if (!req.url.startsWith("/rtc/")) return next();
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
    const fragment = path.match(
      /^\/vod\/([a-f0-9-]{36})\/(index\.m3u8|[0-9]{8}\.ts)$/,
    );
    if (fragment && req.method === "GET") {
      const session = sessions.get(fragment[1]);
      if (!session || session.expiresAt * 1000 < Date.now())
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
        const r = await fetch(target + path, {
          method: req.method,
          headers: { "Content-Type": "application/json" },
          body: get ? undefined : raw,
          signal: AbortSignal.timeout(16000),
        });
        res.statusCode = r.status;
        res.setHeader(
          "Content-Type",
          r.headers.get("content-type") || "application/json",
        );
        res.end(await r.text());
        return;
      }
      if (!root) return fail(503, "WORKER_NOT_CONFIGURED");
      const { streamId, start, end, sessionId } = JSON.parse(raw);
      if (typeof streamId !== "string" || !/^[a-f0-9-]{36}$/.test(streamId))
        return fail(400, "INVALID_STREAM");
      const current = await (
        await fetch(target + "/status", { signal: AbortSignal.timeout(4000) })
      ).json();
      if (path === "/range" && current.streamId !== streamId)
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
        if (!row || row.streamId !== streamId) return fail(409, "EXPIRED");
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
