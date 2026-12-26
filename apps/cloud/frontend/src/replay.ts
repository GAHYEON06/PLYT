import { useEffect, useState, type RefObject } from "react";

// Browser-only trial. The production replay endpoint will replace this recorder.
export function useReplay(
  stream: MediaStream | null,
  el: RefObject<HTMLVideoElement | null>,
) {
  const [bounds, set] = useState<[number, number]>([0, 0]);
  const [error, fail] = useState("");
  useEffect(() => {
    set([0, 0]);
    fail("");
    const v = el.current;
    if (!stream || !v) return;
    const mime =
      "video/webm;codecs=vp8" + (stream.getAudioTracks().length ? ",opus" : "");
    if (
      !window.MediaSource ||
      !window.MediaRecorder ||
      !MediaSource.isTypeSupported(mime) ||
      !MediaRecorder.isTypeSupported(mime)
    ) {
      fail("이 브라우저에서는 로컬 되감기가 지원되지 않습니다.");
      return;
    }
    const media = new MediaSource(),
      url = URL.createObjectURL(media);
    let recorder: MediaRecorder | undefined,
      active = true;
    v.src = url;
    media.onsourceopen = () => {
      if (!active || recorder) return;
      try {
        const sb = media.addSourceBuffer(mime);
        const queue: ArrayBuffer[] = [];
        const pump = () => {
          if (!active || sb.updating) return;
          try {
            const r = sb.buffered;
            if (r.length) {
              const end = r.end(r.length - 1),
                start = r.start(r.length - 1);
              set([Math.max(start, end - 120), end]);
              if (end - start > 127) {
                sb.remove(0, end - 122);
                return;
              }
            }
            if (queue.length) sb.appendBuffer(queue.shift()!);
          } catch {
            fail("되감기 버퍼를 갱신하지 못했습니다.");
          }
        };
        sb.onupdateend = pump;
        sb.onerror = () => fail("되감기용 영상 처리 실패");
        recorder = new MediaRecorder(stream, {
          mimeType: mime,
          videoBitsPerSecond: 2000000,
        });
        recorder.ondataavailable = async (e) => {
          if (active && e.data.size) {
            queue.push(await e.data.arrayBuffer());
            pump();
          }
        };
        recorder.onerror = () => fail("로컬 녹화 중단");
        recorder.start(500);
      } catch {
        fail("로컬 되감기 시작 실패");
      }
    };
    return () => {
      active = false;
      if (recorder?.state === "recording") recorder.stop();
      v.pause();
      v.removeAttribute("src");
      v.load();
      URL.revokeObjectURL(url);
    };
  }, [stream, el]);
  return { bounds, error };
}
