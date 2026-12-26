import { relayBridge } from "./lab/media-rooms.mjs";
import { demoGateway } from "./lab/demo.mjs";
import { openOverlay } from "./lab/overlay.mjs";
import { WebSocketServer } from "ws";
import { randomUUID } from "node:crypto";
import { roomServer } from "./lab/rooms.mjs";
import { workerBridge } from "./lab/worker.mjs";
import { loadEnv } from "vite";
export default ({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "PLYT_");
  const native = env.PLYT_NATIVE === "1";
  return {
    define: { "import.meta.env.PLYT_WINDOWS": JSON.stringify(native) },
    server: {
      proxy: {
        "/cloud/": { target: "http://127.0.0.1:18413" },
        "/api/v1/": { target: env.PLYT_V12_TARGET || "http://127.0.0.1:18120" },
        "/ws/v1": { target: env.PLYT_V12_TARGET || "http://127.0.0.1:18120", ws: true },
        "/api/": {
          target: env.PLYT_API_TARGET || "http://127.0.0.1:18082",
          changeOrigin: true,
        },
        "^/ws$": {
          target: env.PLYT_WS_TARGET || "ws://127.0.0.1:18084",
          ws: true,
          changeOrigin: true,
        },
      },
    },
    plugins: [
      {
        name: "plyt-local-rooms",
        apply: "serve",
        configureServer(server) {
          const members = new Map();
          server.middlewares.use(relayBridge(env, members));
          if (native) server.middlewares.use("/api/health", async (_, res) => {
            const ok = await fetch(env.PLYT_API_TARGET + "/status", {signal:AbortSignal.timeout(2500)}).then(r => r.ok).catch(() => false);
            res.writeHead(ok ? 200 : 503, {"Content-Type":"application/json"});
            res.end(JSON.stringify({ok, data:{ok,service:"studio"}}));
          });
          const chat = native ? async () => {} : demoGateway(
            server,
            env.PLYT_BACK_ROOT,
            env.PLYT_DISTRO || "Ubuntu-24.04",
          );
          server.middlewares.use(
            workerBridge(env.PLYT_BACK_ROOT, env.PLYT_DISTRO || "Ubuntu-24.04", native ? env.PLYT_PYTHON : undefined),
          );
          const wss = new WebSocketServer({
            noServer: true,
            maxPayload: 160000,
          });
          const ink = new WebSocketServer({
            noServer: true,
            maxPayload: 3000000,
          });
          const attach = roomServer(randomUUID, env, members, chat);
          server.httpServer.on("upgrade", (req, socket, head) => {
            if (req.url != "/lab-room" && req.url?.split("?")[0] != "/lab-ink")
              return;
            if (
              !req.headers.origin ||
              new URL(req.headers.origin).host !== req.headers.host
            )
              return socket.destroy();
            if (req.url?.split("?")[0] === "/lab-ink")
              return ink.handleUpgrade(req, socket, head, (ws) =>
                openOverlay(req, ws),
              );
            wss.handleUpgrade(req, socket, head, (ws) => attach(ws));
          });
        },
      },
    ],
  };
};
