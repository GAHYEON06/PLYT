import { useEffect, useRef, useState } from "react";
import { Face, NickField } from "./Wire";
import { request, type Data } from "./v12";

export function ProfileEditor({
  me,
  close,
  saved,
}: {
  me: Data;
  close: () => void;
  saved: (data: Data) => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [file, choose] = useState<File>();
  const [preview, setPreview] = useState("");
  const [reset, remove] = useState(false);
  const [error, warn] = useState("");
  const [busy, save] = useState(false);
  const [bio, write] = useState(me.bio ?? "");
  useEffect(() => {
    const el = modal.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const u = URL.createObjectURL(file);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return (
    <dialog
      className="editPlyt"
      ref={modal}
      aria-labelledby="profileTitle"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const name = String(new FormData(e.currentTarget).get("name")).trim();
          if (name.length < 2 || name.length > 12)
            return warn("닉네임을 2~12자로 입력해 주세요.");
          save(true);
          warn("");
          try {
            if (
              name !== me.user.name &&
              !(await request(82, {}, { name })).available
            )
              throw Error("이미 사용 중인 닉네임이에요.");
            const data: Data = { name, bio: bio.trim() };
            if (reset) data.removeAvatar = true;
            if (file) {
              const form = new FormData();
              form.set("file", file);
              form.set("usage", "avatar");
              let asset = await request(47, {}, form);
              for (let i = 0; i < 8 && asset.status === "pending"; i++) {
                await new Promise((r) => setTimeout(r, 500));
                asset = await request(48, asset);
              }
              if (asset.status !== "approved")
                throw Error("사진을 확인한 뒤 다시 시도해 주세요.");
              data.avatarId = asset.assetId;
            }
            saved(await request(80, {}, data));
          } catch (e) {
            warn(
              (e as Error).message || "저장하지 못했어요. 다시 시도해 주세요.",
            );
          } finally {
            save(false);
          }
        }}
      >
        <div className="profileHeading">
          <h2 id="profileTitle">프로필 수정</h2>
          <button
            aria-label="창 닫기"
            type="button"
            disabled={busy}
            onClick={close}
          >
            ×
          </button>
        </div>
        <div className="portraitEdit">
          <Face
            x={{
              ...me.user,
              avatarUrl: preview || (reset ? null : me.user.avatarUrl),
            }}
          />
          <div>
            <label>
              사진 변경
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={busy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  if (
                    f.size > 2000000 ||
                    !["image/jpeg", "image/png", "image/webp"].includes(f.type)
                  )
                    return warn(
                      "2MB 이하의 JPG, PNG, WebP 사진을 선택해 주세요.",
                    );
                  warn("");
                  choose(f);
                  remove(false);
                }}
              />
            </label>
            <button
              type="button"
              disabled={busy || (!preview && !me.user.avatarUrl)}
              onClick={() => {
                choose(undefined);
                remove(true);
                warn("");
              }}
            >
              기본 이미지
            </button>
          </div>
        </div>
        <NickField initial={me.user.name} />
        <label className="bioField">
          소개 <span>{bio.length}/300</span>
          <textarea
            name="bio"
            placeholder="나를 소개해 주세요"
            maxLength={300}
            rows={3}
            value={bio}
            onChange={(e) => write(e.target.value)}
          />
        </label>
        {error && <small role="alert">{error}</small>}
        <div className="profileSave">
          <button type="button" disabled={busy} onClick={close}>
            취소
          </button>
          <button className="accent" disabled={busy}>
            {busy ? "저장 중…" : "저장"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
