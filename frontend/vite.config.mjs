import { openOverlay } from "./lab/overlay.mjs";
import { WebSocketServer } from "ws";
import { randomUUID } from "node:crypto";
import { roomServer } from "./lab/rooms.mjs";
export default {
  plugins: [
    {
      name: "plyt-local-rooms",
      apply: "serve",
      configureServer(server) {
        const wss = new WebSocketServer({ noServer: true, maxPayload: 160000 });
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
