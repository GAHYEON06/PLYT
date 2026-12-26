import { useState } from "react";
type Output = { jpg: string; mp4: string; durationMs: number };
export function WorkerExport({ video, title }: { video: Blob; title: string }) {
  const [result, set] = useState<Output | null>(null);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  async function convert() {
    wait(true);
    fail("");
    try {
      const response = await fetch("/dev/clip-export", {
        method: "POST",
        headers: { "Content-Type": "video/webm" },
        body: video,
      });
      const data = await response.json();
      if (!response.ok || !data.mp4 || !data.jpg)
        throw Error(data.code || "WORKER_FAILED");
      set(data);
    } catch (e) {
      fail(
        e instanceof Error && e.message === "WORKER_NOT_CONFIGURED"
          ? "개발 서버의 PLYT_BACK_ROOT 설정을 확인하세요."
          : e instanceof Error && e.message === "BUSY"
            ? "다른 클립 변환을 마친 뒤 다시 시도하세요."
            : "변환 실패 · 최대 120초, 32MB 이하 WebM과 변환 서버를 확인하세요.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <section>
      {result ? (
        <>
          <img
            width={150}
            alt="클립 썸네일"
            src={"data:image/jpeg;base64," + result.jpg}
          />
          <a
            download={title + ".mp4"}
            href={"data:video/mp4;base64," + result.mp4}
          >
            MP4 다운로드 ({result.durationMs / 1000}초)
          </a>
          <a
            download={title + ".jpg"}
            href={"data:image/jpeg;base64," + result.jpg}
          >
            썸네일 저장
          </a>
        </>
      ) : (
        <button disabled={busy} onClick={convert}>
          {busy ? "FFmpeg 변환 중…" : "MP4 만들기"}
        </button>
      )}
      {error}
    </section>
  );
}
