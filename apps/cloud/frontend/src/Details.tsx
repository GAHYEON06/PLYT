import { promptAction } from "./Dialog";
import { Fragment } from "react";
import { cloud } from "./supabase";
import { nickname } from "./discovery";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { Face, Icon } from "./Wire";
import { request as api, type Data } from "./v12";
type Action = (x: Data) => void;
export function Sheet({
  heading,
  title,
  close,
  children,
}: {
  heading?: string;
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [close]);
  return (
    <div
      className="shadeWire detailShade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section role="dialog" aria-label={title} aria-modal>
        <button className="exitWire" aria-label="창 닫기" onClick={close}>
          ×
        </button>
        <h2>{heading ?? title}</h2>
        {children}
      </section>
    </div>
  );
}
export function Cards({
  items,
  open,
  shorts,
  manage,
}: {
  items: Data[];
  open: Action;
  shorts?: Action;
  manage?: (x: Data, action: string) => void;
}) {
  return (
    <div className="tileList">
      {items.map((x) => (
        <div className="tile" key={x.clipId}>
          <button aria-label={x.title} onClick={() => open(x)}>
            <div className="coverwire">
              {x.thumbnailUrl && (
                <img className="blurCover" src={x.thumbnailUrl} alt="" />
              )}
              {x.thumbnailUrl && <img src={x.thumbnailUrl} alt="" />}
              <Icon name="play" />
              <time>
                {Math.floor(x.durationMs / 60000)}:
                {String(Math.floor(x.durationMs / 1000) % 60).padStart(2, "0")}
              </time>
            </div>
            <b>{x.title}</b>
          </button>
          <small>
            {x.author.name}
            <span>
              <img
                className="clipMetric"
                src="/design/IconEye-21.svg"
                alt="조회"
              />{" "}
              {x.viewCount ?? "—"}{" "}
              <img
                className="clipMetric"
                src="/design/IconHeart-22.svg"
                alt="좋아요"
              />{" "}
              {x.likeCount}
            </span>
          </small>
          {manage && (
            <details
              className="clipMenu"
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget))
                  e.currentTarget.open = false;
              }}
            >
              <summary aria-label="클립 메뉴">•••</summary>
              <div>
                {["공유", "제목 수정", "삭제"].map((action) => (
                  <button
                    key={action}
                    onClick={(e) => {
                      e.currentTarget.closest("details")!.open = false;
                      manage(x, action);
                    }}
                  >
                    {action}
                  </button>
                ))}
              </div>
            </details>
          )}
          {shorts && (
            <button className="shortBadge" onClick={() => shorts(x)}>
              쇼츠
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
export function NavIcon({ n }: { n: string }) {
  const path: Record<string, string> = {
    친구: "M11 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M1 21v-2a6 6 0 0 1 12 0v2M15 3q7 4 0 8M16 14q6 0 6 7",
    대화: "M21 11a9 9 0 0 1-9 9H3l1-5A9 9 0 1 1 21 11Z",
    파일: "M5 2h9l5 5v15H5ZM14 2v6h5M9 12h6m-6 4h6",
    프로필: "M17 7a5 5 0 1 1-10 0 5 5 0 1 1 10 0M3 22a9 9 0 0 1 18 0",
    보내기: "M2 10 22 2l-8 20-3-9-9-3ZM11 13 22 2",
  };
  return (
    <svg
      className="wi"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path[n]} />
    </svg>
  );
}
export function ChatTools({
  removeFile,
  deleted,
  locate,
  id,
  room,
  members,
  open,
  fail,
  newMessage,
  rename,
  panel,
  setPanel,
  me,
}: {
  removeFile: (file: string) => void;
  deleted: ReadonlySet<string>;
  locate: Action;
  id: string;
  room?: string;
  members: Data[];
  open: Action;
  fail: Action;
  newMessage: Action;
  rename: Action;
  panel: string;
  setPanel: (x: string) => void;
  me: Data;
}) {
  const [filter, change] = useState("메시지 내용"),
    [term, query] = useState(""),
    [author, by] = useState(""),
    [items, list] = useState<Data[]>([]),
    [cursor, more] = useState(""),
    [nick, suggest] = useState(""),
    [loading, wait] = useState(false);
  const seq = useRef(0);
  const [searching, pending] = useState(false);
  useEffect(() => {
    if (panel === "랜덤 닉네임") suggest(nickname());
  }, [panel]);
  function jumpTo(m: Data) {
    locate(m);
    close();
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const el = document.getElementById(m.messageId);
        if (!el) {
          fail(Error("메시지를 찾을 수 없어요."));
          return;
        }
        el.scrollIntoView({ block: "center" });
        el.animate(
          [{ background: "#ffff6533" }, { background: "transparent" }],
          { duration: 1800 },
        );
      }),
    );
  }
  const close = () => setPanel("");
  const files = panel === "파일 모아보기";
  const search = async (next = "") => {
    const n = ++seq.current;
    pending(true);
    try {
      const a =
        panel === "내 클립"
          ? await api(58, {}, undefined, next ? { cursor: next } : {})
          : await api(31, { conversationId: id }, undefined, {
              search: term,
              ...(author ? { author } : {}),
              files: files || filter === "파일" ? "1" : "0",
              ...(next ? { cursor: next } : {}),
            });
      if (seq.current === n) {
        list((old) =>
          next
            ? [...old, ...(panel === "내 클립" ? a.items : a.items.reverse())]
            : panel === "내 클립"
              ? a.items
              : a.items.reverse(),
        );
        more(a.nextCursor);
      }
    } catch (e) {
      if (seq.current === n) fail(e as Data);
    } finally {
      if (seq.current === n) pending(false);
    }
  };
  useEffect(() => {
    if (!["파일 모아보기", "대화 검색", "내 클립"].includes(panel)) return;
    list([]);
    more("");
    const t = setTimeout(() => void search(), 150);
    return () => {
      seq.current++;
      clearTimeout(t);
    };
  }, [term, author, filter, panel, id]);
  useEffect(() => {
    query("");
    by("");
    change(files ? "사진 · 영상" : "메시지 내용");
  }, [panel]);
  function pick() {
    let next = nickname();
    while (next === nick) next = nickname();
    suggest(next);
    setPanel("랜덤 닉네임");
  }
  async function upload(f: File) {
    if (loading) return;
    wait(true);
    try {
      if (!f.size || f.size > 2000000) {
        await promptAction(
          "파일이 너무 커요",
          "파일은 2MB까지 보낼 수 있어요.",
        );
        return;
      }
      if (
        !/\.(pdf|docx|pptx|xlsx|csv|txt|jpe?g|webp|png|mp4|webm)$/i.test(f.name)
      ) {
        await promptAction(
          "보낼 수 없는 파일이에요",
          "지원하는 파일 형식인지 확인해 주세요.",
        );
        return;
      }
      const data = new FormData();
      data.append("file", f);
      data.append("clientEventId", crypto.randomUUID());
      const key = crypto.randomUUID();
      for (;;) {
        try {
          newMessage(await api(32, { conversationId: id }, data, {}, key));
          break;
        } catch (e) {
          if (!(e instanceof TypeError)) throw e;
          if (
            !(await promptAction(
              "파일을 보내지 못했어요",
              "인터넷 연결을 확인해 주세요.",
              "다시 시도",
            ))
          )
            return;
        }
      }
      close();
    } catch (e) {
      fail(e as Data);
    } finally {
      wait(false);
    }
  }
  if (panel === "첨부")
    return (
      <div className="attachmenu">
        {["사진 · 영상", "파일"].map((x, i) => (
          <label key={x}>
            <img
              width="20"
              alt=""
              src={
                i ? "/design/IconPaperclip-65.svg" : "/design/IconImage1-64.svg"
              }
            />
            {x}
            <input
              hidden
              type="file"
              accept={
                i
                  ? ".pdf,.docx,.pptx,.xlsx,.csv,.txt"
                  : ".jpg,.jpeg,.webp,.png,.mp4,.webm"
              }
              disabled={loading}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void upload(f);
                e.target.value = "";
              }}
            />
          </label>
        ))}
        {room && (
          <button onClick={() => setPanel("내 클립")}>
            <img width="20" src="/design/IconFilm-66.svg" alt="" />내 클립
          </button>
        )}
        <button onClick={pick}>
          <img width="20" src="/design/IconShuffle-67.svg" alt="" />
          랜덤 닉네임
        </button>
        {loading && <small>전송 중…</small>}
      </div>
    );
  if (panel === "랜덤 닉네임")
    return (
      <div className="botCard">
        <button className="exitWire" aria-label="창 닫기" onClick={close}>
          ×
        </button>
        <b>
          <i>
            <img width="28" src="/design/Group12-68.svg" alt="" />
          </i>
          플리트 봇
        </b>
        <p>이런 닉네임은 어때요?</p>
        <h2>{nick}</h2>
        <button
          className="accent"
          onClick={async () => {
            try {
              if (
                !nick ||
                !(await promptAction(
                  "닉네임을 바꿀까요?",
                  nick + " 로 바뀌어요.",
                  "바꾸기",
                ))
              )
                return;
              if (!(await api(82, {}, { name: nick })).available)
                throw Error("다른 닉네임을 입력해 주세요.");
              rename(await api(80, {}, { name: nick }));

              close();
            } catch (e) {
              fail(e as Data);
            }
          }}
        >
          이걸로 바꾸기
        </button>{" "}
        <button onClick={pick}>다시 돌리기</button>
        <small>{me.user.name}님의 모든 대화방에 적용돼요.</small>
      </div>
    );
  if (panel === "내 클립")
    return (
      <Sheet title="내 클립" close={close}>
        {!items.length && <p>보낼 수 있는 클립이 없어요.</p>}
        {items.map((x) => (
          <button
            key={x.clipId}
            onClick={async () => {
              try {
                newMessage(
                  await api(61, { roomId: room }, { clipId: x.clipId }),
                );
                close();
              } catch {
                fail(Error("이 방에서 만든 클립만 공유할 수 있어요."));
              }
            }}
          >
            {x.title}
          </button>
        ))}
        {cursor && <button onClick={() => search(cursor)}>더 보기</button>}
      </Sheet>
    );
  if (!files && panel !== "대화 검색") return null;
  const media = (m: Data) =>
    m.fileId && /\.(png|jpe?g|webp|webm|mp4)$/i.test(m.text);
  const filtered = items.filter(
    (m) =>
      !deleted.has(m.fileId) &&
      (!files
        ? filter !== "파일" || !!m.fileId
        : filter === "클립"
          ? m.clipId
          : filter === "링크"
            ? !m.fileId && !m.clipId && /https?:\/\//i.test(m.text)
            : filter === "파일"
              ? m.fileId && !media(m)
              : media(m)),
  );
  return (
    <div className={files ? "chatDrawer galleryPane" : "chatDrawer"}>
      <button className="exitWire" aria-label="서랍 닫기" onClick={close}>
        <img width="18" src="/design/IconX-62.svg" alt="" />
      </button>
      <h2>{files ? "대화방 서랍" : "대화 검색"}</h2>
      {!files && (
        <input
          className="messageSearch"
          autoFocus
          placeholder="검색어 입력"
          maxLength={100}
          value={term}
          onChange={(e) => query(e.target.value)}
        />
      )}
      <nav>
        {(files
          ? ["사진 · 영상", "파일", "링크", "클립"]
          : ["메시지 내용", "파일"]
        ).map((t) => (
          <button key={t} aria-pressed={filter === t} onClick={() => change(t)}>
            {t}
          </button>
        ))}
      </nav>
      {!files && (
        <>
          <small>보낸 사람</small>
          <nav aria-label="보낸 사람">
            <button aria-pressed={!author} onClick={() => by("")}>
              전체
            </button>
            {members.map(({ user }) => (
              <button
                key={user.userId}
                aria-pressed={author === user.userId}
                onClick={() => by(user.userId)}
              >
                {user.name}
              </button>
            ))}
          </nav>
          <small>결과 {filtered.length}개</small>
        </>
      )}
      {searching ? (
        <p>불러오는 중…</p>
      ) : (
        !filtered.length &&
        !cursor && (
          <p>{files ? "표시할 항목이 없어요." : "검색 결과가 없어요."}</p>
        )
      )}
      {filtered.map((m, i) => {
        const date = new Date(m.createdAt).toLocaleDateString("ko-KR");
        const link = m.text?.match(/https?:\/\/[^\s]+/i)?.[0];
        const index = term
          ? m.text?.toLowerCase().indexOf(term.toLowerCase())
          : -1;
        return (
          <Fragment key={m.messageId}>
            {files &&
              (!i ||
                date !==
                  new Date(filtered[i - 1].createdAt).toLocaleDateString(
                    "ko-KR",
                  )) && <small>{date}</small>}
            <div className="resultItem">
              <small className="resultMeta">
                {!files && <Face x={m.author} />}
                {m.author.name}
                <time>{date}</time>
              </small>
              {!files ? (
                <button onClick={() => jumpTo(m)}>
                  {index >= 0 ? (
                    <>
                      {m.text.slice(0, index)}
                      <mark>{m.text.slice(index, index + term.length)}</mark>
                      {m.text.slice(index + term.length)}
                    </>
                  ) : (
                    m.text || "클립"
                  )}
                </button>
              ) : m.fileId ? (
                <>
                  {media(m) && <MediaPreview msg={m} fail={fail} />}
                  <Download msg={m} fail={fail} />
                  {cloud && m.author.userId === me.user.userId && (
                    <button
                      className="deleteAttachment"
                      onClick={async () => {
                        if (
                          !(await promptAction(
                            "파일을 삭제할까요?",
                            "삭제한 파일은 되돌릴 수 없어요.",
                            "삭제하기",
                          ))
                        )
                          return;
                        try {
                          await api(113, m, {
                            conversationId: id,
                            fileId: m.fileId,
                          });
                          removeFile(m.fileId);
                        } catch (e) {
                          fail(e as Data);
                        }
                      }}
                    >
                      삭제
                    </button>
                  )}
                </>
              ) : m.clipId ? (
                <button onClick={() => open(m)}>클립 보기</button>
              ) : (
                <a href={link} target="_blank" rel="noreferrer">
                  {link}
                </a>
              )}
            </div>
          </Fragment>
        );
      })}
      {cursor && (
        <button disabled={searching} onClick={() => search(cursor)}>
          더 보기
        </button>
      )}
    </div>
  );
}
export function Download({ msg, fail }: { msg: Data; fail: Action }) {
  return (
    <button
      onClick={async () => {
        try {
          const data = await api(31, msg, undefined, { fileId: msg.fileId });
          const a = document.createElement("a");
          a.href = URL.createObjectURL(
            new Blob(
              [Uint8Array.from(atob(data.content), (ch) => ch.charCodeAt(0))],
              { type: "application/octet-stream" },
            ),
          );
          a.download = msg.text;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 30000);
        } catch (e) {
          fail(e as Data);
        }
      }}
    >
      <img width="18" src="/design/IconFileText1-69.svg" alt="다운로드" />{" "}
      {msg.text}
      {Number.isFinite(msg.size) && " · " + Math.ceil(msg.size / 1000) + " KB"}
    </button>
  );
}
export function EffectSettings({ fail }: { fail: Action }) {
  const [effects, set] = useState<Data>({}),
    [status, update] = useState("");
  useEffect(() => {
    api(50).then(set).catch(fail);
  }, []);
  async function upload(slot: string, file: File) {
    update("이미지 검수 중…");
    try {
      const form = new FormData();
      form.set("usage", slot);
      form.set("file", file);
      let asset = await api(47, {}, form);
      for (let n = 0; n < 20 && asset.status === "pending"; n++) {
        await new Promise((r) => setTimeout(r, 500));
        asset = await api(48, asset);
      }
      if (asset.status !== "approved")
        throw Error("이미지를 적용할 수 없어요. 파일을 확인해 주세요.");
      set(await api(88, { slot }, { assetId: asset.assetId }));
      update("이미지를 변경했어요.");
    } catch (e) {
      update("");
      fail(e as Data);
    }
  }
  return (
    <>
      <h2>커스텀 이미지</h2>
      <p>라이브 화면에 나오는 이미지를 바꿀 수 있어요.</p>
      {[
        ["cheer", "후원 이미지", "후원을 받을 때 표시돼요"],
        ["win", "미션 성공 효과", "미션에 성공하면 재생돼요"],
        ["lose", "미션 실패 효과", "미션에 실패하면 재생돼요"],
      ].map(([slot, title, sub]) => (
        <div className="effectRow" key={slot}>
          {effects[slot + "Url"]?.endsWith("/" + slot + ".png") ? (
            <i className="effectIcon">
              <svg
                className="wi"
                viewBox="0 0 24 24"
                stroke="currentColor"
                fill="none"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path
                  d={
                    slot === "win"
                      ? "M2 6l6 5 4-8 4 8 6-5-3 12H5ZM6 21h12"
                      : slot === "lose"
                        ? "M5 5l14 14M5 19 19 5"
                        : "M3 8h18v5H3zM5 13v8h14v-8M12 8v13M12 8Q3 8 6 3Q9 0 12 8Q15 0 18 3Q21 8 12 8"
                  }
                />
              </svg>
            </i>
          ) : (
            <img src={effects[slot + "Url"]} alt={title} />
          )}
          <div>
            <b>{title}</b>
            <small>{sub}</small>
          </div>
          <button
            disabled={status.includes("검수")}
            onClick={() =>
              api(88, { slot }, { reset: true })
                .then((v) => {
                  set(v);
                  update("기본 이미지로 돌아갔어요.");
                })
                .catch(fail)
            }
          >
            기본으로
          </button>
          <label className="accent">
            이미지 올리기
            <input
              type="file"
              hidden
              disabled={status.includes("검수")}
              accept="image/png,image/webp,image/jpeg"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void upload(slot, f);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      ))}
      <p>{status}</p>
    </>
  );
}

function MediaPreview({ msg, fail }: { msg: Data; fail: Action }) {
  const [url, show] = useState("");
  const [loading, wait] = useState(false);
  const [expanded, expand] = useState(false);
  const video = /\.(webm|mp4)$/i.test(msg.text);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  if (url)
    return video ? (
      <video controls src={url} />
    ) : (
      <>
        <button className="previewAttachment" onClick={() => expand(true)}>
          <img src={url} alt={msg.text} />
        </button>
        {expanded && (
          <Sheet title={msg.text} close={() => expand(false)}>
            <img
              style={{
                maxHeight: "72vh",
                maxWidth: "100%",
                aspectRatio: "auto",
                objectFit: "contain",
              }}
              src={url}
              alt={msg.text}
            />
          </Sheet>
        )}
      </>
    );
  return (
    <button
      className="previewAttachment"
      aria-label={msg.text + " 미리보기"}
      disabled={loading}
      onClick={async () => {
        wait(true);
        try {
          const d = await api(31, msg, undefined, { fileId: msg.fileId });
          if (!video) expand(true);
          const ext = msg.text.split(".").pop().toLowerCase();
          const type =
            (video ? "video/" : "image/") + (ext === "jpg" ? "jpeg" : ext);
          show(
            URL.createObjectURL(
              new Blob(
                [Uint8Array.from(atob(d.content), (ch) => ch.charCodeAt(0))],
                { type },
              ),
            ),
          );
        } catch (e) {
          fail(e as Data);
        } finally {
          wait(false);
        }
      }}
    >
      {loading ? (
        "여는 중…"
      ) : (
        <img src="/design/IconImage-63.svg" alt="" width="22" />
      )}
    </button>
  );
}
