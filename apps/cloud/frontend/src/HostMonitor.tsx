import { useEffect, useRef, useState } from "react";

type Pip = {
  requestWindow(size: { width: number; height: number }): Promise<Window>;
};

export function HostMonitor({
  video,
  stream,
}: {
  video: HTMLVideoElement;
  stream: MediaStream;
}) {
  const pip = (window as Window & { documentPictureInPicture?: Pip })
    .documentPictureInPicture;
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const close = useRef(() => {});
  useEffect(() => () => close.current(), [stream, video]);

  async function toggle() {
    if (open) return close.current();
    const stage = video.parentElement;
    const ink = stage?.querySelector<HTMLCanvasElement>("canvas.ink");
    if (!pip || !stage || !ink) return;
    setFailed(false);
    let cancelled = false;
    close.current = () => {
      cancelled = true;
    };
    try {
      const win = await pip.requestWindow({ width: 448, height: 252 });
      if (cancelled) return win.close();
      const doc = win.document;
      const preview = doc.createElement("video");
      const copy = doc.createElement("canvas");
      const messages = doc.createElement("section");
      const observer = new MutationObserver(syncMessages);
      function syncMessages() {
        const items = stage?.querySelectorAll(".liveFloat > div");
        messages.replaceChildren(
          ...Array.from(items ?? [], (item) => item.cloneNode(true)),
        );
      }
      function redraw() {
        if (!ink?.width || !ink.height) return;
        copy.width = ink.width;
        copy.height = ink.height;
        copy.getContext("2d")?.drawImage(ink, 0, 0);
      }
      function cleanup() {
        observer.disconnect();
        ink?.removeEventListener("inkpaint", redraw);
        preview.srcObject = null;
        win.removeEventListener("pagehide", cleanup);
        close.current = () => {};
        setOpen(false);
      }
      close.current = () => {
        cleanup();
        win.close();
      };
      win.addEventListener("pagehide", cleanup);
      const style = doc.createElement("style");
      style.textContent = `
        body{margin:0;background:#080a10;color:white;font:13px system-ui}
        video,canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
        section{position:absolute;bottom:6%;left:3%;max-width:85%;max-height:85%;overflow:hidden;display:grid;align-content:end;gap:4px}
        section div{background:#111319e6;border-left:3px solid #74e1cc;border-radius:6px;padding:5px 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        b{color:#74e1cc;margin-right:6px} [data-cheer=true] b{color:#ffff68}`;
      doc.head.append(style);
      doc.body.append(preview, copy, messages);
      preview.muted = true;
      preview.autoplay = true;
      preview.srcObject = stream;
      observer.observe(stage, {
        childList: true,
        subtree: true,
        characterData: true,
      });
      ink.addEventListener("inkpaint", redraw);
      redraw();
      syncMessages();
      setOpen(true);
    } catch {
      if (cancelled) return;
      close.current();
      setFailed(true);
    }
  }
  if (!pip) return null;
  return (
    <>
      <button aria-pressed={open} onClick={toggle}>
        {open ? "작은 창 닫기" : "작은 창으로 보기"}
      </button>
      {failed && (
        <small role="status">
          작은 창을 열 수 없어요. PLYT 탭에서 다시 시도해 주세요.
        </small>
      )}
    </>
  );
}
