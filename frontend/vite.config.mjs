import { relayBridge } from "./lab/relay.mjs";
import { demoGateway } from "./lab/demo.mjs";
import { openOverlay } from "./lab/overlay.mjs";
import { WebSocketServer } from "ws";
import { randomUUID } from "node:crypto";
import { roomServer } from "./lab/rooms.mjs";
import { workerBridge } from "./lab/worker.mjs";
import { loadEnv } from "vite";
export default ({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "PLYT_");
  return {
    server: {
      proxy: {
        "/api/": {
          target: env.PLYT_API_TARGET || "http://127.0.0.1:18082",
          changeOrigin: true,
        },
        "^/dev/chat-ws$": {
          target: "ws://127.0.0.1:19085",
          rewrite: () => "/ws",
          ws: true,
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
          server.middlewares.use(relayBridge(env));
          demoGateway(
            server,
            env.PLYT_BACK_ROOT,
            env.PLYT_DISTRO || "Ubuntu-24.04",
          );
          server.middlewares.use(
            workerBridge(env.PLYT_BACK_ROOT, env.PLYT_DISTRO || "Ubuntu-24.04"),
          );
          const wss = new WebSocketServer({
            noServer: true,
            maxPayload: 160000,
          });
          const ink = new WebSocketServer({
            noServer: true,
            maxPayload: 3000000,
          });
          const attach = roomServer(randomUUID);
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
