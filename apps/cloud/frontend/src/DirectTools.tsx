import { ReplayStudio } from "./ReplayStudio";
import { Icon } from "./Wire";
import { cloudRequest } from "./supabase";
import { useEffect, useRef, useState } from "react";
import { talk } from "./direct";
export function DirectTools({
  streamId, video, studioAvailable,
  host,
}: {
  studioAvailable: boolean; streamId: string; video: HTMLVideoElement;
  host: boolean;
}) {
  const [clip, setClip] = useState<Blob>(),
    [uploading, setUploading] = useState(false);
  async function upload() {
    if (!clip || uploading) return;
    if (clip.size > 4000000) {
      setMessage("4MB를 넘었어요. 짧게 다시 녹화하거나 다운로드하세요.");
      return;
    }
    const form = new FormData();
    form.set("file", clip, "recording");
    setUploading(true);
    try {
      await cloudRequest(110, {}, form, {}, undefined);
      setClip(undefined);
      setMessage("내 클립의 비공개 녹화에 저장했어요.");
    } catch (e) {
      setMessage(
        (e as Error).message === "CLIP_LIMIT"
          ? "비공개 녹화는 5개까지 저장할 수 있어요."
          : "저장하지 못했어요. 기기에 다운로드해 주세요.",
      );
    } finally {
      setUploading(false);
    }
  }
  const recording = useRef<MediaRecorder | null>(null);
  const [active, setActive] = useState(false),
    [message, setMessage] = useState(""),
    [url, setUrl] = useState(""),
    [speaking, setSpeaking] = useState(false);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  useEffect(
    () => () => {
      const r = recording.current;
      if (r) {
        r.onstop = null;
        if (r.state !== "inactive") r.stop();
      }
    },
    [],
  );
  function save() {
    const r = recording.current;
    if (r?.state === "recording") {
      r.stop();
      return;
    }
    const media = video.srcObject;
    if (
      !(media instanceof MediaStream) ||
      !media.getVideoTracks().length ||
      !window.MediaRecorder
    ) {
      setMessage("녹화할 수 있는 영상이 없어요.");
      return;
    }
    try {
      const rec = (recording.current = new MediaRecorder(media, {
        videoBitsPerSecond: 1250000,
        ...(MediaRecorder.isTypeSupported(
          "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
        )
          ? { mimeType: "video/mp4;codecs=avc1.42E01E,mp4a.40.2" }
          : {}),
      }));
      const parts: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
      rec.onstop = () => {
        setActive(false);
        if (parts.length) {
          const blob = new Blob(parts, { type: rec.mimeType });
          setClip(blob);
          setUrl(URL.createObjectURL(blob));
          setMessage("녹화가 끝났어요.");
        }
      };
      setClip(undefined);
      setUrl("");
      rec.start(1000);
      setActive(true);
      setMessage("최대 15초까지 이 기기에 녹화해요.");
      window.setTimeout(() => {
        if (rec.state === "recording") rec.stop();
      }, 15000);
    } catch {
      setMessage("이 브라우저에서는 녹화를 지원하지 않아요.");
    }
  }
  return (
    <>
      <ReplayStudio studioAvailable={studioAvailable} video={video} streamId={streamId} busy={active} />
      {!host && (
        <button
          onClick={async () => {
            try {
              const on = await talk(video);
              setSpeaking(!!on);
              setMessage(
                on
                  ? "방송자에게 내 목소리를 보내고 있어요."
                  : "마이크가 꺼졌어요.",
              );
            } catch {
              setMessage("마이크 권한을 확인해 주세요.");
            }
          }}
        >
          {speaking ? "마이크 끄기" : "방송자에게 말하기"}
        </button>
      )}
      <button className="accent clipAction" onClick={save}><Icon name="cut" /> {active ? "녹화 종료" : "클립 녹화"}</button>
      {clip && (
        <button disabled={uploading} onClick={upload}>
          {uploading ? "저장 중" : "비공개로 저장"}
        </button>
      )}
      {url && (
        <a
          style={{ color: "#fcfe81" }}
          download={
            "PLYT-" +
            Date.now() +
            (recording.current?.mimeType.includes("mp4") ? ".mp4" : ".webm")
          }
          href={url}
        >
          클립 다운로드
        </a>
      )}
      {message && <small role="status">{message}</small>}
    </>
  );
}

export function Recordings() {
  const [items, update] = useState<
    { id: string; createdAt: string; playbackUrl: string }[]
  >([]);
  const [error, fail] = useState("");
  async function refresh() {
    try {
      update((await cloudRequest(111, {}, {}, {}, undefined)).items);
      fail("");
    } catch {
      fail("녹화를 불러오지 못했어요.");
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  return (
    <section
      style={{
        padding: "16px",
        background: "#18191e",
        borderRadius: 16,
        margin: "12px 0",
      }}
    >
      <strong>비공개 녹화 · {items.length}/5</strong>{" "}
      <button onClick={refresh}>새로고침</button>
      <p>라이브에서 녹화한 영상을 나만 볼 수 있어요. 한 개당 최대 4MB예요.</p>
      {error}
      <div style={{ display: "flex", gap: 12, overflowX: "auto" }}>
        {items.map((x) => (
          <article key={x.id}>
            <video
              style={{ width: 240, display: "block" }}
              src={x.playbackUrl}
              controls
              playsInline
              preload="metadata"
            />
            <small>{new Date(x.createdAt).toLocaleString("ko")}</small>
            <button
              onClick={async () => {
                if (!window.confirm("이 녹화를 삭제할까요?")) return;
                try {
                  await cloudRequest(112, {}, { id: x.id }, {}, undefined);
                  await refresh();
                } catch {
                  fail("삭제하지 못했어요.");
                }
              }}
            >
              삭제
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
