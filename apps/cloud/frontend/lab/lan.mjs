import { build } from "vite";
import { createServer } from "node:https";
import { request } from "node:http";
import { networkInterfaces } from "node:os";
import { randomBytes, X509Certificate } from "node:crypto";
import { execFileSync } from "node:child_process";
const entries = Object.values(networkInterfaces())
  .flat()
  .filter(
    (a) =>
      a.family === "IPv4" &&
      !a.internal &&
      /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address),
  );
const test = !!process.env.TEST_ROOM_KEY;
const ip = test ? "127.0.0.1" : process.argv[2] || entries[0]?.address;
if (!test && !entries.some((a) => a.address === ip))
  throw Error("Specify a private IPv4 address: npm run lan -- 192.168.0.26");
const authority = ip + ":5174";
const origin = "https://" + authority;
const local = test ? "http://127.0.0.1:5198" : "http://localhost:5173";
const upstream = await fetch(local + "/api/health");
if (!(await upstream.json()).data?.ok)
  throw Error("Start PLYT API and localhost:5173 first");
const win = process.platform === "win32";
const pem = execFileSync(
  win ? "wsl.exe" : "python3",
  [
    ...(win ? ["-d", "Ubuntu-24.04", "--exec", "python3"] : []),
    "-c",
    `
import subprocess,sys,tempfile
with tempfile.TemporaryDirectory() as d:
    cert=subprocess.check_output(["openssl",*sys.argv[1:],"-keyout",d+"/key"])
    sys.stdout.buffer.write(open(d+"/key","rb").read()+cert)
`,
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-days",
    "1",
    "-subj",
    "/CN=PLYT-local",
    "-addext",
    "subjectAltName=IP:" + ip,
  ],
  { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
);
const cert = pem.slice(pem.indexOf("-----BEGIN CERTIFICATE"));
const key = pem.slice(0, pem.indexOf("-----BEGIN CERTIFICATE"));
const { output } = await build({
  mode: "lan",
  logLevel: "error",
  build: { write: false },
});
const files = new Map(
  output.map((a) => ["/" + a.fileName, a.type === "chunk" ? a.code : a.source]),
);
const secret = randomBytes(16).toString("hex");
const room = randomBytes(12).toString("hex");
const cookie = "__Host-plyt=" + secret;
function allowed(req) {
  return (
    req.headers.host === authority &&
    req.socket.remoteAddress.startsWith(ip.slice(0, ip.lastIndexOf(".") + 1)) &&
    (!req.headers.origin || req.headers.origin === origin)
  );
}
const paired = (req) => req.headers.cookie?.split(/;\s*/).includes(cookie);
const server = createServer({ key, cert }, (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  const reject = (code = 403) => res.writeHead(code).end();
  if (!allowed(req)) return reject();
  if (req.method === "GET" && req.url === "/" + secret) {
    res.setHeader(
      "Set-Cookie",
      cookie + "; Path=/; HttpOnly; Secure; SameSite=Strict",
    );
    return res.writeHead(302, { Location: "/" }).end();
  }
  if (!paired(req)) return reject();
  const path = req.url === "/" ? "/index.html" : req.url;
  if (req.method === "GET" && files.has(path)) {
    res.setHeader(
      "Content-Type",
      path.endsWith(".js")
        ? "text/javascript"
        : path.endsWith(".css")
          ? "text/css"
          : "text/html; charset=utf-8",
    );
    return res.end(files.get(path));
  }
  const get =
    req.method === "GET" &&
    /^\/api\/(me|health(\/(postgres|redis))?)$/.test(path);
  const post =
    req.method === "POST" &&
    req.headers.origin === origin &&
    /^\/api\/auth\/(login|logout|register)$/.test(path);
  if (!get && !post) return reject(404);
  const proxy = request(
    local + path,
    {
      method: req.method,
      headers: {
        "Content-Type": "application/json",
        Authorization: req.headers.authorization || "",
      },
    },
    (r) => {
      res.writeHead(r.statusCode, { "Content-Type": "application/json" });
      r.pipe(res);
    },
  );
  proxy.on("error", () => reject(502));
  req.pipe(proxy);
});
server.on("upgrade", (req, socket, head) => {
  if (
    !allowed(req) ||
    !paired(req) ||
    req.headers.origin !== origin ||
    req.url !== "/lab-room" ||
    req.headers.upgrade?.toLowerCase() !== "websocket" ||
    !req.headers["sec-websocket-key"]
  )
    return socket.destroy();
  const proxy = request(local + "/lab-room", {
    headers: {
      Origin: local,
      Connection: "Upgrade",
      Upgrade: "websocket",
      "Sec-WebSocket-Version": "13",
      "Sec-WebSocket-Key": req.headers["sec-websocket-key"],
    },
  });
  proxy.on("upgrade", (r, peer, rest) => {
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: " +
        r.headers["sec-websocket-accept"] +
        "\r\n\r\n",
    );
    if (rest.length) socket.write(rest);
    if (head.length) peer.write(head);
    peer.on("error", () => socket.destroy());
    socket.on("close", () => peer.destroy());
    peer.on("close", () => socket.destroy());
    socket.pipe(peer).pipe(socket);
  });
  socket.on("error", () => proxy.destroy());
  proxy.on("error", () => socket.destroy());
  proxy.on("response", () => socket.destroy());
  proxy.end();
});
server.listen(5174, ip, () => {
  console.log("Windows", local + "/#" + room);
  console.log("Linux", origin + "/" + secret + "#" + room);
  console.log("SHA256", new X509Certificate(cert).fingerprint256);
  console.log("PID", process.pid);
});
setTimeout(() => process.exit(0), 4 * 60 * 60 * 1000).unref();
