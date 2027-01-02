import { liveToken } from "./supabase";

const fallback = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] },
];
const talkers = new WeakMap<HTMLVideoElement, () => Promise<boolean>>();
export const talk = (video: HTMLVideoElement) => talkers.get(video)?.();
async function local(pc: RTCPeerConnection, offer: boolean) {
  await pc.setLocalDescription(
    offer ? await pc.createOffer() : await pc.createAnswer(),
  );
  if (pc.iceGatheringState !== "complete")
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 4000);
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === "complete") {
          clearTimeout(timer);
          resolve();
        }
      };
    });
  return pc.localDescription!.sdp;
}
export async function direct(
  liveId: string,
  publish: boolean,
  video: HTMLVideoElement,
  source: MediaStream | undefined,
  lost: () => void,
  streamId?: string,
  silent = false,
  drawing = false,
) {
  if (publish && !source) throw Error("화면을 선택해 주세요.");
  let iceServers: RTCIceServer[]=fallback;
  const peers = new Map<string, RTCPeerConnection>(),
    audio = new Map<string, HTMLAudioElement>();
  let ws: WebSocket,
    closed = false,
    retry = 0,
    timer = 0,
    mic: MediaStream | undefined,
    remote: MediaStream | undefined;
  video.muted = publish || silent;
  if (source) video.srcObject = source;
  function drop(id: string) {
    const peer = peers.get(id);
    if (peer) {
      peer.onconnectionstatechange = null;
      peer.close();
      peers.delete(id);
    }
    const el = audio.get(id);
    if (el) {
      el.srcObject = null;
      audio.delete(id);
    }
  }
  function reset() {
    for (const id of peers.keys()) drop(id);
    mic?.getTracks().forEach((t) => t.stop());
    mic = undefined;
    talkers.delete(video);
  }
  function stop() {
    closed = true;
    clearTimeout(timer);
    ws?.close();
    reset();
    if (video.srcObject === source || video.srcObject === remote)
      video.srcObject = null;
  }
  function link(id: string) {
    drop(id);
    const pc = new RTCPeerConnection({ iceServers });
    peers.set(id, pc);
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") retry = 0;
      if (pc.connectionState === "failed") {
        drop(id);
        if (!publish && !closed) ws.close();
      }
    };
    return pc;
  }
  async function start() {
    const token = await liveToken();
    if (closed) return;
    await new Promise<void>((resolve, reject) => {
      const socket = (ws = new WebSocket("wss://" + location.host + "/api/ws"));
      const timeout = setTimeout(() => socket.close(), 20000);
      let ready = false;
      socket.onopen = () =>
        socket.send(
          JSON.stringify({
            type: "open",
            token,
            publish,
            liveId,
            streamId,
            drawing,
          }),
        );
      socket.onmessage = async ({ data }) => {
        if (closed || socket !== ws) return;
        try {
          const { kind, id, sdp, error, iceServers: relay } = JSON.parse(data);
          if (kind === "error") throw Error(error);
          if (kind === "ready") {
            iceServers=[...fallback,...(Array.isArray(relay)?relay:[])];
            ready = true;
            clearTimeout(timeout);
            resolve();
            if (!publish) {
              const pc = link("host");
              remote = new MediaStream();
              pc.ontrack = ({ track }) => {
                if (closed || pc !== peers.get("host")) return;
                remote!.addTrack(track);
                video.srcObject = remote!;
                void video.play().catch(() => {
                  video.muted = true;
                  void video.play().catch(() => {
                    video.controls = true;
                  });
                });
              };
              pc.addTransceiver("video", { direction: "recvonly" });
              const sender = pc.addTransceiver("audio", {
                direction: "sendrecv",
              }).sender;
              talkers.set(video, async () => {
                if (mic) {
                  mic.getTracks().forEach((t) => t.stop());
                  mic = undefined;
                  await sender.replaceTrack(null);
                  return false;
                }
                const input = await navigator.mediaDevices.getUserMedia({
                  audio: true,
                });
                if (closed || peers.get("host") !== pc) {
                  input.getTracks().forEach((t) => t.stop());
                  return false;
                }
                mic = input;
                try {
                  await sender.replaceTrack(input.getAudioTracks()[0]);
                  return true;
                } catch (e) {
                  input.getTracks().forEach((t) => t.stop());
                  mic = undefined;
                  throw e;
                }
              });
              const offer = await local(pc, true);
              if (socket.readyState === 1)
                socket.send(JSON.stringify({ kind: "offer", sdp: offer }));
            }
          }
          if (kind === "offer" && publish && source) {
            const pc = link(id);
            pc.ontrack = ({ track }) => {
              if (track.kind === "audio") {
                const el = new Audio();
                audio.set(id, el);
                el.srcObject = new MediaStream([track]);
                void el.play().catch(() => {});
              }
            };
            await pc.setRemoteDescription({ type: "offer", sdp });
            source.getTracks().forEach((track) => pc.addTrack(track, source));
            const answer = await local(pc, false);
            if (socket.readyState === 1 && pc === peers.get(id))
              socket.send(JSON.stringify({ kind: "answer", id, sdp: answer }));
          }
          if (kind === "answer" && !publish)
            await peers
              .get("host")
              ?.setRemoteDescription({ type: "answer", sdp });
          if (kind === "left") drop(id);
          if (kind === "ended" && !publish) socket.close();
        } catch (e) {
          if (!ready) reject(e);
          if (!publish || !ready) socket.close();
        }
      };
      socket.onclose = (e) => {
        clearTimeout(timeout);
        if (closed || socket !== ws) return;
        if (!ready) return reject(Error("라이브 서버에 연결하지 못했어요."));
        reset();
        if (e.code === 1008 || ++retry > 3) {
          lost();
          return;
        }
        timer = window.setTimeout(
          () => void start().catch(lost),
          (publish ? 500 : 2100) * 2 ** (retry-1),
        );
      };
    });
  }
  try {
    await start();
    return stop;
  } catch (e) {
    stop();
    throw e;
  }
}
