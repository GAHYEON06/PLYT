import { direct } from "./direct";
import { cloud, cloudRequest, cloudUpdates } from "./supabase";
import routes from "./routes.json";
export type Data = Record<string, any>;
let access = "";
let refreshing: Promise<Data> | undefined;
export async function request(
  id: number,
  params: Data = {},
  body?: Data | FormData,
  query: Data = {},
  key = crypto.randomUUID(),
  retry = true,
): Promise<any> {
  const [method, path, idem] = (routes as Record<string, any[]>)[id];
  if (cloud)
    return cloudRequest(id, params, body, query, idem ? key : undefined);
  const url =
    "/api/v1" +
    path.replace(/\{(\w+)\}/g, (_: string, k: string) =>
      encodeURIComponent(params[k]),
    ) +
    "?" +
    new URLSearchParams(query);
  const form = body instanceof FormData;
  const response = await fetch(url, {
    method,
    headers: {
      ...(id === 3 && params.intent
        ? { "X-PLYT-OAuth-Intent": params.intent }
        : {}),
      ...(access ? { Authorization: "Bearer " + access } : {}),
      ...(idem ? { "Idempotency-Key": key } : {}),
      ...(id === 37 && params.fps === 60 ? { "X-PLYT-FPS": "60" } : {}),
      ...(body && !form ? { "Content-Type": "application/json" } : {}),
    },
    body: form ? body : JSON.stringify(body),
  });
  if (response.status === 401 && retry && id > 6 && id !== 64) {
    refreshing ??= request(5).finally(() => (refreshing = undefined));
    await refreshing;
    return request(id, params, body, query, key, false);
  }
  const result = await response.json().catch(() => null);
  if (!result?.ok)
    throw Error(result?.error?.code || "서버 연결을 확인해 주세요");
  if (result.data.accessToken) access = result.data.accessToken;
  if (id === 6) access = "";
  return result.data;
}
export function realtime(topics: Data, onEvent: (event: Data) => void) {
  if (cloud) return cloudUpdates(topics, onEvent);
  let closed = false,
    ws: WebSocket | undefined,
    attempt = 0,
    timer = 0;
  const waiting = new Map<string, () => void>();
  let subscribed = false;
  function send(
    type: string,
    payload: Data,
    clientEventId = crypto.randomUUID(),
  ) {
    if (ws?.readyState !== 1) return false;
    ws.send(JSON.stringify({ type, payload, clientEventId }));
    return true;
  }
  function reconnect() {
    subscribed = false;
    if (!closed)
      timer = window.setTimeout(
        connect,
        Math.min(30000, 1000 * 2 ** attempt++),
      );
  }
  async function connect() {
    try {
      const { ticket } = await request(81);
      if (closed) return;
      ws = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") +
          location.host +
          "/ws/v1",
      );
      ws.onopen = () => send("session.auth", { ticket });
      ws.onmessage = (e) => {
        const msg = JSON.parse(e.data);
        if (
          msg.type === "subscription.ready" &&
          msg.payload.topic === "conversation"
        )
          subscribed = true;
        if (msg.type === "message.created")
          waiting.get(msg.payload.clientEventId)?.();
        if (msg.type === "session.ready") {
          attempt = 0;
          for (const [topic, resourceId] of Object.entries(topics))
            if (resourceId) send("subscription.add", { topic, resourceId });
        }
        if (!closed) onEvent(msg);
      };
      ws.onclose = reconnect;
    } catch {
      reconnect();
    }
  }
  connect();
  return {
    send,
    async message(
      text: string,
      clientEventId: ReturnType<typeof crypto.randomUUID>,
    ) {
      if (
        !subscribed ||
        !send(
          "message.send",
          { conversationId: topics.conversation, text },
          clientEventId,
        )
      )
        return false;
      return new Promise<boolean>((resolve) => {
        const timeout = window.setTimeout(() => {
          waiting.delete(clientEventId);
          resolve(false);
        }, 1800);
        waiting.set(clientEventId, () => {
          clearTimeout(timeout);
          waiting.delete(clientEventId);
          resolve(true);
        });
      });
    },
    stop() {
      closed = true;
      clearTimeout(timer);
      ws?.close();
    },
  };
}
export async function rtc(
  liveId: string,
  publish: boolean,
  video: HTMLVideoElement,
  source: MediaStream | undefined,
  lost: () => void,
  streamId?: string,
  silent = false,
  drawing?: boolean,
) {
  if (import.meta.env?.VITE_DIRECT)
    return direct(
      liveId,
      publish,
      video,
      source,
      lost,
      streamId,
      silent,
      drawing,
    );
  const params = {
    liveId,
    fps:
      (source?.getVideoTracks()[0]?.getSettings().frameRate ?? 30) > 30
        ? 60
        : 30,
  };
  const { iceServers } = await request(36, params);
  const pc = new RTCPeerConnection({ iceServers });
  const media = new MediaStream();
  let connectionId = "";
  let stopped = false;
  let timer = 0;
  async function startViewer() {
    if (stopped || video.srcObject !== media) return;
    try {
      await video.play();
    } catch (error) {
      if (stopped || video.srcObject !== media) return;
      if (error instanceof DOMException && error.name === "NotAllowedError") {
        video.muted = true;
        try {
          await video.play();
          return;
        } catch {
          if (stopped || video.srcObject !== media) return;
        }
      }
      video.controls = true;
    }
  }
  function stop() {
    if (stopped) return;
    stopped = true;
    video.removeEventListener("loadedmetadata", startViewer);
    clearTimeout(timer);
    pc.getSenders().forEach((x) => x.track?.stop());
    pc.close();
    if (video.srcObject === media || video.srcObject === source)
      video.srcObject = null;
    if (connectionId) void request(40, { connectionId }).catch(() => {});
  }
  try {
    video.muted = publish || silent;
    if (publish) {
      if (!source) throw Error("화면을 선택해 주세요.");
      source.getTracks().forEach((t) => pc.addTrack(t, source));
      video.srcObject = source;
    } else {
      video.addEventListener("loadedmetadata", startViewer, { once: true });
      pc.ontrack = (e) => {
        if (stopped) return;
        media.addTrack(e.track);
        if (video.srcObject !== media) video.srcObject = media;
      };
      for (const t of ["audio", "video"])
        pc.addTransceiver(t, { direction: "recvonly" });
    }
    await pc.setLocalDescription(await pc.createOffer());
    if (pc.iceGatheringState !== "complete")
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(Error("ICE_TIMEOUT")), 10000);
        pc.onicegatheringstatechange = () => {
          if (pc.iceGatheringState === "complete") {
            clearTimeout(timeout);
            resolve();
          }
        };
      });
    const answer = await request(publish ? 37 : 38, params, {
      streamId,
      sdp: pc.localDescription!.sdp,
      ...(cloud && publish && drawing !== undefined ? { drawing } : {}),
    });
    connectionId = answer.connectionId;
    await pc.setRemoteDescription({ type: "answer", sdp: answer.sdp });
    pc.onconnectionstatechange = () => {
      clearTimeout(timer);
      if (stopped) return;
      if (pc.connectionState === "failed") lost();
      if (pc.connectionState === "disconnected")
        timer = window.setTimeout(lost, 5000);
    };
    return stop;
  } catch (e) {
    stop();
    throw e;
  }
}

export async function desktop(
  action: "list" | "code" | "stop" | "revoke",
  handle?: string,
  retry = true,
): Promise<Data> {
  const response = await fetch("/api/v1/desktop/" + action, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + access,
    },
    body: JSON.stringify({ handle }),
  });
  if (response.status === 401 && retry) {
    refreshing ??= request(5).finally(() => (refreshing = undefined));
    await refreshing;
    return desktop(action, handle, false);
  }
  const body = await response.json();
  if (!body.ok) throw Error(body.error.code);
  return body.data;
}
