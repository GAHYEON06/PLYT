import { relayBridge } from "./lab/media-rooms.mjs";
import { roomServer } from "./lab/rooms.mjs";
import { WebSocketServer } from "ws";
import { randomUUID } from "node:crypto";

export default {
  server: { cors: false },
  plugins: [{
    name: "plyt-windows",
    configureServer(server) {
      const members = new Map();
      server.middlewares.use(relayBridge(process.env, members));
      server.middlewares.use("/api/health", async (_, res) => {
        try {
          const response = await fetch(process.env.PLYT_API_TARGET + "/status");
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ok: response.ok, data: await response.json()}));
        } catch {
          res.writeHead(503).end();
        }
      });
      const attach = roomServer(randomUUID, process.env, members, async () => {});
      const wss = new WebSocketServer({noServer:true, maxPayload:160000});
      server.httpServer.on("upgrade", (req, socket, head) => {
        if (req.url !== "/lab-room") return;
        if (req.headers.origin !== "http://127.0.0.1:5189" ||
            req.headers.host !== "127.0.0.1:5189") return socket.destroy();
        wss.handleUpgrade(req, socket, head, ws => attach(ws));
      });
    }
  }]
};
