import { spawn } from "node:child_process";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const local = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
let busy = false;
export async function openOverlay(req, ws) {
  if (
    process.platform !== "win32" ||
    !local.has(req.socket.remoteAddress) ||
    !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.origin) ||
    busy
  ) {
    ws.close(1008);
    return;
  }
  const params = new URL(req.url, "http://localhost").searchParams;
  const surface = params.get("surface"),
    aspect = Number(params.get("aspect"));
  if (
    !["browser", "window", "monitor"].includes(surface) ||
    !(aspect > 0 && aspect < 100)
  ) {
    ws.close(1008);
    return;
  }
  busy = true;
  let dir, child;
  try {
    dir = await mkdtemp(join(tmpdir(), "plyt-ink-"));
    const exe = join(dir, "Ink.exe");
    await promisify(execFile)(
      join(
        process.env.SystemRoot,
        "Microsoft.NET/Framework64/v4.0.30319/csc.exe",
      ),
      [
        "/nologo",
        "/codepage:65001",
        "/out:" + exe,
        fileURLToPath(new URL("./Overlay.cs", import.meta.url)),
      ],
      { windowsHide: true },
    );
    if (ws.readyState !== 1) return;
    child = spawn(exe, [surface, String(aspect)], { windowsHide: true });
    child.stdin.on("error", () => ws.close());
    const stop = () => {
      if (!child.killed) child.kill();
    };
    ws.once("close", stop);
    const timeout = setTimeout(stop, 30000);
    let phase = "start";
    child.stdout.on("data", (data) => {
      const msg = data.toString().trim();
      if (msg === "ready" || msg === "estimated") {
        clearTimeout(timeout);
        phase = "ink";
      }
      if (msg === "probe") phase = "probe";
      if (ws.readyState === 1) ws.send(msg);
    });
    ws.on("message", (data, binary) => {
      if (
        phase === "probe" &&
        !binary &&
        data.length < 18000 &&
        /^[a-zA-Z0-9+/=]*[|][a-zA-Z0-9+/=]+$/.test(data.toString())
      ) {
        phase = "matching";
        child.stdin.write(data.toString() + "\n");
      } else if (
        phase === "ink" &&
        binary &&
        !child.stdin.writableNeedDrain &&
        data.length < 3000000
      )
        child.stdin.write(data.toString("base64") + "\n");
    });
    await new Promise((resolve) => {
      child.once("error", resolve);
      child.once("close", resolve);
    });
    clearTimeout(timeout);
  } catch (err) {
    console.error("PLYT Ink:", err.message);
  } finally {
    busy = false;
    ws.close();
    if (dir) {
      await rm(join(dir, "Ink.exe"), { force: true }).catch(() => {});
      await rmdir(dir).catch(() => {});
    }
  }
}
