import { WebSocket } from "ws";
import { setTimeout as delay } from "node:timers/promises";
// WSL may start forwarding after the process is listening inside Linux.
async function reachable() {
  for (let i = 0; i < 20; i++) {
    const ok = await new Promise((resolve) => {
      const s = new WebSocket("ws://127.0.0.1:19085/ws", {
        handshakeTimeout: 500,
      });
      s.once("error", () => resolve(false));
      s.once("open", () => {
        s.close();
        resolve(true);
      });
    });
    if (ok) return;
    await delay(200);
  }
  throw Error("Local gateway not ready");
}
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
// Keep this demo gateway and its Redis isolated from any configured server.
const launcher = `
import json,os,subprocess,tempfile,secrets,sys,time
from pathlib import Path
token=sys.stdin.readline().strip()
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    sock=str(root/'redis.sock')
    config=root/'redis.conf'
    config.write_text('port 0\\nunixsocket '+sock+'\\nunixsocketperm 700\\nsave ""\\nappendonly no\\ndir '+tmp+'\\n')
    redis=subprocess.Popen(['redis-server',str(config)],stdout=subprocess.DEVNULL,stdin=subprocess.DEVNULL)
    ws=None
    try:
        for _ in range(100):
            if Path(sock).is_socket():break
            time.sleep(.05)
        assert Path(sock).is_socket()
        env=dict(os.environ,PLYT_WS_PORT='19085',PLYT_WS_ROOMS=json.dumps({'demo':token}),PLYT_REDIS_SOCKET=sock,PLYT_REDIS_PASSWORD='')
        ws=subprocess.Popen(['./build/plyt-ws'],env=env,stdout=subprocess.DEVNULL,stdin=subprocess.DEVNULL)
        time.sleep(.8)
        assert ws.poll() is None
        print('READY',flush=True)
        sys.stdin.readline()
    finally:
        for p in (ws,redis):
            if p:p.terminate();p.wait()
`;
export function demoGateway(server, root, distro) {
  let processHandle, starting;
  server.httpServer.once("close", () => processHandle?.stdin.end());
  function start() {
    const win = process.platform === "win32";
    const child = spawn(
      win ? "wsl.exe" : "python3",
      win
        ? ["-d", distro, "--cd", root, "--exec", "python3", "-c", launcher]
        : ["-c", launcher],
      { cwd: win ? undefined : root, windowsHide: true },
    );
    processHandle = child;
    const token = randomBytes(32).toString("hex");
    child.stderr.resume();
    child.stdin.on("error", () => {});
    child.stdin.write(token + "\n");
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        child.stdin.end();
        reject();
      }, 12000);
      function clear() {
        clearTimeout(timeout);
        starting = null;
        reject();
      }
      child.once("error", clear);
      child.once("close", clear);
      child.stdout.once("data", (data) => {
        clearTimeout(timeout);
        if (data.toString().trim() === "READY") resolve(token);
        else reject();
      });
    });
  }
  // Only the server can join the shared Redis transport. Route replies by nonce.
  let connection;
  const pending = new Map();
  function connect(token) {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket("ws://127.0.0.1:19085/ws", {
        handshakeTimeout: 3000,
      });
      const timer = setTimeout(() => socket.terminate(), 5000);
      socket.on("error", () => socket.terminate());
      socket.on("close", () => {
        clearTimeout(timer);
        connection = null;
        reject();
        for (const p of pending.values()) p.fail();
      });
      socket.on("open", () =>
        socket.send(JSON.stringify({ type: "join", room: "demo", token })),
      );
      socket.on("message", (raw) => {
        const m = JSON.parse(raw.toString());
        if (m.type === "joined") {
          clearTimeout(timer);
          resolve(socket);
        }
        if (m.type === "chat") pending.get(m.text)?.ok();
        if (m.type === "error") socket.close();
      });
    });
  }
  async function open() {
    starting ??= start();
    const token = await starting;
    await reachable();
    return connect(token);
  }
  return async (text) => {
    if (!root) throw Error("Missing backend");
    const ws = await (connection ??= open().catch((e) => {
      connection = null;
      throw e;
    }));
    const payload = randomBytes(16).toString("hex") + " " + text;
    return new Promise((resolve, reject) => {
      const finish = (fn) => {
        clearTimeout(timeout);
        pending.delete(payload);
        fn();
      };
      const timeout = setTimeout(() => finish(reject), 5000);
      pending.set(payload, {
        ok: () => finish(resolve),
        fail: () => finish(reject),
      });
      ws.send(JSON.stringify({ type: "chat", text: payload }));
    });
  };
}
