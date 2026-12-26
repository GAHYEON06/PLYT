import { spawn } from "node:child_process";
// Local-only development adapter. Browser supplies a WebM body, never a path.
const script = `
import sys, tempfile, uuid, json, base64, pathlib, shutil
sys.path.insert(0,'media')
import pipeline
with tempfile.TemporaryDirectory(prefix='plyt-export-') as tmp:
    base=pathlib.Path(tmp)
    source=base/'input.webm'
    with source.open('wb') as f:
        shutil.copyfileobj(sys.stdin.buffer,f)
    root=base/'job'
    pipeline.record(root,source)
    bounds=pipeline.status(root)
    if bounds['earliestMs']>0: raise ValueError('clip exceeds buffer')
    edit=pipeline.begin(root)['editId']
    try:
        clip=pipeline.extract(root,edit,str(uuid.uuid4()),0,bounds['latestMs'])
        out=root/'clips'/clip['clipId']
        def encoded(name): return base64.b64encode((out/name).read_bytes()).decode()
        print(json.dumps(dict(durationMs=clip['durationMs'],mp4=encoded('clip.mp4'),jpg=encoded('thumbnail.jpg'))))
    finally:
        pipeline.cancel(root,edit)
`;
export function workerBridge(root, distro, python) {
  let active = false;
  return async (req, res, next) => {
    if (req.url !== "/dev/clip-export") return next();
    const fail = (status, code) => {
      res.statusCode = status;
      res.end(JSON.stringify({ code }));
    };
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    if (!root) return fail(503, "WORKER_NOT_CONFIGURED");
    if (
      req.method !== "POST" ||
      !["::1", "::ffff:127.0.0.1", "127.0.0.1"].includes(
        req.socket.remoteAddress,
      ) ||
      req.headers.origin !== "http://" + req.headers.host ||
      !/^video\/webm/.test(req.headers["content-type"] || "")
    )
      return fail(403, "LOCAL_ONLY");
    if (active) return fail(409, "BUSY");
    active = true;
    try {
      const chunks = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 32 * 1024 * 1024) return fail(413, "TOO_LARGE");
        chunks.push(chunk);
      }
      const data = Buffer.concat(chunks);
      if (data.length < 4 || data.readUInt32BE(0) !== 0x1a45dfa3)
        return fail(400, "INVALID_WEBM");
      const win = process.platform === "win32" && !python;
      const proc = spawn(
        win ? "wsl.exe" : python || "python3",
        win
          ? [
              "-d",
              distro,
              "--cd",
              root,
              "--exec",
              "python3",
              "-B",
              "-c",
              script,
            ]
          : ["-B", "-c", script],
        { cwd: win ? undefined : root, windowsHide: true, timeout: 180000 },
      );
      const output = [];
      let length = 0;
      proc.stdin.on("error", () => {});
      proc.stderr.resume();
      proc.stdout.on("data", (c) => {
        length += c.length;
        if (length > 64 * 1024 * 1024) proc.kill();
        else output.push(c);
      });
      const done = new Promise((resolve, reject) => {
        proc.on("error", reject);
        proc.on("close", resolve);
      });
      proc.stdin.end(data);
      if ((await done) !== 0) return fail(502, "WORKER_FAILED");
      res.end(Buffer.concat(output));
    } catch {
      fail(502, "WORKER_FAILED");
    } finally {
      active = false;
    }
  };
}
