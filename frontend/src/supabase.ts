import { createClient } from "@supabase/supabase-js";
import type { Data } from "./v12";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const cloud = !!key || !!url;
if (cloud && (!url || !key?.startsWith("sb_publishable_")))
  throw Error("Supabase URL과 공개 키를 확인해 주세요.");
const db = cloud
  ? createClient(url, key, {
      auth: { flowType: "pkce", detectSessionInUrl: false },
    })
  : null;

async function rpc(op: number, p: Data = {}): Promise<any> {
  const { data, error } = await db!.rpc("plyt_api", { op, p });
  if (error)
    throw Error(
      error.code === "23505"
        ? "이미 사용 중인 이름 또는 항목입니다."
        : error.message,
    );
  return data;
}
const person = (x: Data) => ({
  userId: x.id ?? x.userId,
  name: x.name,
  avatarUrl: null,
});
const people = new Map<string, Data>();
async function who(id: string) {
  if (!id) return { userId: "", name: "탈퇴한 사용자" };
  if (!people.has(id)) {
    const x = await rpc(78, { userId: id }).catch(() => null);
    if (x) people.set(id, person(x));
  }
  return people.get(id) ?? { userId: id, name: "사용자" };
}
async function me() {
  let x;
  try {
    x = await rpc(7);
  } catch (e) {
    if ((e as Error).message !== "PROFILE_REQUIRED") throw e;
    const user = (await db!.auth.getUser()).data.user;
    const name =
      user?.user_metadata.plyt_name ||
      (user ? "PLYT_" + user.id.slice(0, 10) : null);
    if (!name) throw Error("PLYT 프로필을 먼저 등록해 주세요.");
    await rpc(80, { name });
    x = await rpc(7);
  }
  people.set(x.id, person(x));
  return {
    user: person(x),
    bio: x.bio,
    email: x.email,
    providers: x.providers ?? [],
  };
}
async function message(x: Data) {
  return {
    messageId: x.id,
    conversationId: x.room,
    seq: x.seq,
    author: await who(x.actor),
    kind: x.kind,
    text: x.body,
    createdAt: x.created,
    clientEventId: x.client,
    liveId: x.live,
    clipId: x.kind === "clip" ? x.ref : null,
  };
}
async function room(x: Data) {
  const base = {
    conversationId: x.id,
    lastActivityAt: x.activity,
    unreadCount: x.unread_count,
    lastMessage: x.last_message ? await message(x.last_message) : null,
  };
  return x.peer
    ? { ...base, peer: await who(x.other_user) }
    : {
        ...base,
        roomId: x.id,
        title: x.title,
        memberCount: x.member_count,
        ownerId: x.owner,
        liveId: x.live_id,
      };
}
async function row(op: number, x: Data, p: Data): Promise<any> {
  switch (op) {
    case 10:
    case 29:
      return room(x);
    case 12:
      return {
        notificationId: x.id,
        kind: x.kind,
        actor: await who(x.actor),
        resourceId: x.resource,
        readAt: x.read_at,
        createdAt: x.created,
      };
    case 20:
      return { roomId: x.id, title: x.title, restoreUntil: x.restore_until };
    case 22: {
      const user = person({ ...x, id: x.actor });
      people.set(x.actor, user);
      return { user, role: x.role, online: !!x.online, joinedAt: x.joined };
    }
    case 31:
      return message(x);
    case 69:
      return {
        commentId: x.id,
        author: await who(x.actor),
        text: x.body,
        createdAt: x.created,
      };
    case 85:
      return {
        invitationId: x.id,
        recipientId: x.recipient,
        expiresAt: x.expires,
        status: x.status,
      };
  }
  if ([74, 75].includes(op) || (op === 84 && p.type === "friends")) {
    people.set(x.id, person(x));
    return {
      user: person(x),
      online: x.online,
      streamId: x.stream_id,
      live: null,
    };
  }
  if ([11, 58, 66, 79, 84].includes(op))
    return {
      clipId: x.id,
      title: x.title,
      author: await who(x.actor),
      visibility: x.visibility,
      durationMs: x.duration_ms,
      thumbnailUrl: x.thumbnail,
      createdAt: x.created,
      likeCount: x.like_count,
      commentCount: x.comment_count,
      viewCount: x.views,
      liked: x.liked,
    };
  return x;
}
export async function cloudRequest(
  op: number,
  params: Data,
  body: Data | undefined,
  query: Data,
  idem: string | undefined,
): Promise<any> {
  const auth = db!.auth;
  if (
    op === 3 &&
    params.intent === "login" &&
    ["google", "kakao"].includes(params.provider)
  ) {
    const { data, error } = await auth.signInWithOAuth({
      provider: params.provider,
      options: {
        redirectTo: location.origin + "/v1",
        skipBrowserRedirect: true,
      },
    });
    if (error) throw error;
    return { authorizationUrl: data.url };
  }
  if (op === 4 && body?.code) {
    const { error } = await auth.exchangeCodeForSession(body.code);
    if (error) throw error;
    return { me: await me() };
  }
  if (op === 6) {
    people.clear();
    const { error } = await auth.signOut({ scope: "local" });
    if (error) throw error;
    return { done: true };
  }
  if (op === 1 || op === 2 || op === 5) {
    const credentials = { email: body?.email, password: body?.password };
    const { data, error } =
      op === 1
        ? await auth.signUp({
            ...credentials,
            options: {
              emailRedirectTo: location.origin + "/v1",
              data: { plyt_name: body?.name },
            },
          })
        : op === 2
          ? await auth.signInWithPassword(credentials)
          : await auth.getSession();
    if (error) throw error;
    if (!data.session)
      throw Error(
        op === 1 ? "이메일 인증 후 로그인해 주세요." : "LOGIN_REQUIRED",
      );
    people.clear();
    return { me: await me() };
  }
  if (op === 7) return me();
  if (
    [
      3, 4, 9, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49,
      51, 52, 53, 54, 55, 56, 57, 64, 67, 81, 86, 87, 88, 90,
    ].includes(op) ||
    body instanceof FormData
  )
    throw Error("이 기능은 별도 서버 연결이 필요합니다.");
  if (op === 50) return { cheerUrl: null, winUrl: null, loseUrl: null };
  const p: Data = { ...query, ...body };
  for (const field of [
    "roomId",
    "conversationId",
    "userId",
    "invitationId",
    "notificationId",
    "clipId",
    "shareId",
    "commentId",
  ])
    if (params[field] !== undefined && p[field] === undefined)
      p[field] = params[field];
  if (idem) p.idempotencyKey = idem;
  const x = await rpc(op, p);
  if (Array.isArray(x)) {
    const items = [];
    for (const item of x) items.push(await row(op, item, p));
    return {
      items,
      nextCursor:
        x.length === Number(p.limit ?? 20)
          ? String(Number(p.cursor ?? 0) + x.length)
          : null,
    };
  }
  switch (op) {
    case 8:
      return {
        recentRooms: await Promise.all(x.rooms.map(room)),
        liveFriends: [],
        followingClips: await Promise.all(
          x.clips.map((v: Data) => row(11, v, p)),
        ),
        creatorLinks: {},
      };
    case 14:
      return { room: await room(x) };
    case 15:
    case 21:
    case 25:
    case 30:
      return room(x);
    case 26:
      return x.id ? { room: await room(x) } : x;
    case 23:
    case 76:
    case 62:
      return {
        ...x,
        url:
          location.origin +
          "/#" +
          (op === 23 ? "invite" : op === 76 ? "friend" : "share") +
          "=" +
          x.token,
      };
    case 65:
      return { ...x, plan: "free" };
    case 77:
      return { ...x, inviterId: x.userId };
    case 78:
      return { ...x, user: person(x) };
    case 80:
      return me();
    case 32:
    case 61:
      return message(x);
    case 70:
      return row(69, x, p);
    default:
      return x;
  }
}

// Poll only the active conversation. The SQL event log is not a WebSocket server.
export function cloudUpdates(topics: Data, notify: (event: Data) => void) {
  let closed = false,
    timer = 0,
    seq = 0;
  const conversationId = topics.conversation;
  async function poll() {
    if (closed) return;
    try {
      if (!document.hidden) {
        const rows = await rpc(31, {
          conversationId,
          ...(seq ? { afterSeq: seq } : {}),
        });
        for (const item of rows) {
          const payload = await message(item);
          if (closed) return;
          notify({ type: "message.created", payload });
          seq = Math.max(seq, item.seq);
        }
      }
    } catch (e) {
      if (!closed && (e as Error).message === "FORBIDDEN") {
        closed = true;
        notify({ type: "room.deleted", payload: { roomId: conversationId } });
      }
    } finally {
      if (!closed) timer = window.setTimeout(poll, 5000);
    }
  }
  if (conversationId) timer = window.setTimeout(poll, 5000);
  return {
    send: (_t: string, _p: Data, _id?: string) => false,
    message: async (_text: string, _id: string) => false,
    stop() {
      closed = true;
      clearTimeout(timer);
    },
  };
}
