import {ask} from "./Dialog";
import { WorkerExport } from "./WorkerExport";
import { useEffect, useState } from "react";
import { uid } from "./room";
type Clip = {
  id: string;
  title: string;
  blob: Blob;
  liked: boolean;
  comments: string[];
  date: number;
};
function db() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("plyt-private-clips", 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore("clips", { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function store(edit?: (s: IDBObjectStore) => void) {
  const d = await db();
  try {
    return await new Promise<Clip[]>((resolve, reject) => {
      const tx = d.transaction("clips", edit ? "readwrite" : "readonly"),
        s = tx.objectStore("clips");
      edit?.(s);
      const all = s.getAll();
      tx.oncomplete = () => resolve(all.result.sort((a, b) => b.date - a.date));
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    d.close();
  }
}
export async function save(title: string, blob: Blob) {
  await store((s) =>
    s.put({
      id: uid(),
      title,
      blob,
      date: Date.now(),
      liked: false,
      comments: [],
    }),
  );
}
function Card({
  c,
  change,
}: {
  c: Clip;
  change: (c: Clip, remove?: boolean) => void;
}) {
  const [url, set] = useState("");
  useEffect(() => {
    const u = URL.createObjectURL(c.blob);
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [c.blob]);
  return (
    <article>
      <h3>{c.title}</h3>
      {import.meta.env.DEV && <WorkerExport video={c.blob} title={c.title} />}
      {url && <video src={url} controls preload="metadata" />}
      <section>
        <a href={url} download={c.title + ".webm"}>
          WebM 다운로드
        </a>
        <button
          aria-pressed={c.liked}
          onClick={() => change({ ...c, liked: !c.liked })}
        >
          {c.liked ? "♥ 좋아요 취소" : "♡ 좋아요"}
        </button>
        <button
          onClick={async () => {
            if (await ask("이 기기에서 클립을 삭제할까요?")) change(c, true);
          }}
        >
          삭제
        </button>
      </section>
      {c.comments.map((v, i) => (
        <p key={i}>{v}</p>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const text = String(new FormData(e.currentTarget).get("text")).trim();
          if (text) change({ ...c, comments: [...c.comments, text] });
          e.currentTarget.reset();
        }}
      >
        <input name="text" required maxLength={200} placeholder="내 댓글" />
        <button>댓글 추가</button>
      </form>
    </article>
  );
}
export function Library({ version }: { version: number }) {
  const [clips, set] = useState<Clip[]>([]);
  const [query, find] = useState("");
  const [error, fail] = useState("");
  const failed = () => fail("브라우저 저장 공간을 확인하세요.");
  useEffect(() => {
    store().then(set).catch(failed);
  }, [version]);
  return (
    <article>
      <h2>내 기기 보관함 · {clips.length}</h2>
      <p>현재 브라우저에만 저장돼요. 좋아요와 댓글도 개인 테스트용입니다.</p>
      <input
        type="search"
        placeholder="제목 검색"
        value={query}
        onChange={(e) => find(e.target.value)}
      />
      {error}
      {clips
        .filter((c) => c.title.includes(query))
        .map((c) => (
          <Card
            key={c.id}
            c={c}
            change={(item, remove) =>
              store((s) => (remove ? s.delete(item.id) : s.put(item)))
                .then(set)
                .catch(failed)
            }
          />
        ))}
    </article>
  );
}

export async function exportRange(
  video: HTMLVideoElement,
  start: number,
  end: number,
  signal: AbortSignal,
) {
  const source = video as HTMLVideoElement & {
    captureStream?: () => MediaStream;
  };
  if (
    !source.captureStream ||
    !window.MediaRecorder ||
    !MediaRecorder.isTypeSupported("video/webm")
  )
    throw Error("Chrome에서 WebM 저장을 시도하세요.");
  video.pause();
  video.currentTime = start;
  if (video.seeking)
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(Error("구간 이동 실패")), 5000);
      video.addEventListener(
        "seeked",
        () => {
          clearTimeout(t);
          resolve();
        },
        { once: true },
      );
    });
  signal.throwIfAborted();
  const stream = source.captureStream();
  try {
    if (!stream.getVideoTracks().length)
      throw Error("영상 트랙을 찾을 수 없습니다.");
    const rec = new MediaRecorder(stream, { mimeType: "video/webm" });
    const chunks: Blob[] = [];
    return await new Promise<Blob>((resolve, reject) => {
      let cancelled = false;
      const cancel = () => {
        cancelled = true;
        finish();
      };
      const finish = () => {
        clearInterval(t);
        signal.removeEventListener("abort", cancel);
        video.pause();
        if (rec.state !== "inactive") rec.stop();
      };
      const t = setInterval(() => {
        if (video.ended || video.currentTime >= end) finish();
        else if (!video.seeking && video.paused && video.readyState >= 2)
          cancel();
      }, 40);
      signal.addEventListener("abort", cancel);
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onstop = () => {
        if (cancelled || !chunks.length)
          reject(Error("클립 저장이 중단됐어요."));
        else resolve(new Blob(chunks, { type: "video/webm" }));
      };
      rec.onerror = cancel;
      rec.start();
      video.play().catch(cancel);
    });
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
}
