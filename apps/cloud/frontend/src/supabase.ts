import { createClient } from "@supabase/supabase-js";
import type { Data } from "./v12";

const url = import.meta.env?.VITE_SUPABASE_URL;
const key = import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY;
export const cloud = !!key || !!url;
if (cloud && (!url || !key?.startsWith("sb_publishable_")))
  throw Error("Supabase URL과 공개 키를 확인해 주세요.");
const db = cloud
  ? createClient(url, key, {
      auth: { flowType: "pkce", detectSessionInUrl: false },
    })
  : null;

export function makeAdapter(
  db: import("@supabase/supabase-js").SupabaseClient | null,
  origin: string,
  mediaBase: string,
  redirect?: string,
  gateway?: (op: number, data: Data) => Promise<any>,
) {
  // ONLINE.md registers the bare localhost origin. Workspace handles both / and /v1.
  const webReturn = origin === "http://localhost:3000" ? origin : origin + "/v1";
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
    tag: x.tag,
    avatarUrl: x.avatarUrl ?? null,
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
      return { needsProfile: true };
    }
    if (x.name === "PLYT_" + x.id.slice(0, 10)) return { needsProfile: true };
    x.avatarUrl = await assetUrl(x.avatar);
    people.set(x.id, person(x));
    return {
      user: person(x),
      bio: x.bio,
      email: x.email,
      providers: x.providers ?? [],
    };
  }
  async function assetUrl(id?: string) {
    if (!id) return null;
    return (await bridge(48, { assetId: id })).url;
  }
  async function bridge(op: number, p: Data) {
    if (gateway) return gateway(op, p);
    const token = (await db!.auth.getSession()).data.session?.access_token;
    const form = p instanceof FormData;
    const response = await fetch(mediaBase + "/cloud/" + op, {
      method: "POST",
      headers: {
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...(form ? {} : { "Content-Type": "application/json" }),
      },
      body: form ? p : JSON.stringify(p),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result)
      throw Error(result?.error || "미디어 서버 연결을 확인해 주세요.");
    return result;
  }
  async function stream(x: Data) {
    return {
      streamId: x.id,
      liveId: x.live,
      publisher: await who(x.actor),
      state: x.state,
      title: x.title,
      gameName: x.game,
      startedAt: x.started,
      drawingEnabled: x.drawing,
      thumbnailUrl: x.thumbnail,
    };
  }
  async function snapshot(x: Data) {
    const streams = await Promise.all(x.streams.map(stream));
    return {
      ...(streams[0] ??
        (x.representative ? await stream(x.representative) : {})),
      liveId: x.id,
      roomId: x.room,
      state: x.state,
      revision: x.revision,
      viewerCount: x.viewers,
      streams,
    };
  }
  const mission = async (x: Data, l?: string) => ({
    missionId: x.id,
    streamId: x.stream,
    liveId: l,
    text: x.body,
    author: await who(x.actor),
    version: x.version,
    state: x.state,
    winAssetId: x.win,
    loseAssetId: x.lose,
  });
  const job = (x: Data) => ({
    jobId: x.id,
    status: x.status,
    clipId: x.clip,
    failureCode: x.failure,
  });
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
      fileId: x.kind === "file" ? x.ref : null,
      clipId: x.kind === "clip" ? x.ref : null,
    };
  }
  async function room(x: Data) {
    const base = {
      conversationId: x.id,
      lastActivityAt: x.activity,
      unreadCount: x.unread_count,
      lastMessage:
        x.last_message?.body ??
        (x.last_message?.kind === "clip" ? "클립" : null),
    };
    return x.peer
      ? { ...base, peer: await who(x.other_user) }
      : {
          ...base,
          imageUrl: await assetUrl(x.image),
          roomId: x.id,
          title: x.title,
          memberCount: x.member_count,
          ownerId: x.owner,
          liveId: x.live_id,
        };
  }
  async function row(op: number, x: Data, p: Data): Promise<any> {
    switch (op) {
      case 9:
        return snapshot(x);
      case 42:
        return mission(x, p.liveId);
      case 39:
        return person(x);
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
        const user = person({
          ...x,
          id: x.actor,
          avatarUrl: await assetUrl(x.avatar),
        });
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
    if (x.avatar) x.avatarUrl = await assetUrl(x.avatar);
    if ([74, 75].includes(op) || (op === 84 && p.type === "friends")) {
      people.set(x.id, person(x));
      return {
        user: person(x),
        online: x.online,
        streamId: x.stream_id,
        live: x.current ?? null,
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
  async function cloudRequest(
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
          redirectTo: redirect ?? webReturn,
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
                emailRedirectTo: webReturn,
                data: {},
              },
            })
          : op === 2
            ? await auth.signInWithPassword(credentials)
            : await auth.getSession();
      if (error) throw error;
      if (!data.session && op === 1) throw Error("EMAIL_CONFIRMATION_REQUIRED");
      if (!data.session) throw Error("LOGIN_REQUIRED");
      people.clear();
      return { me: await me() };
    }
    if (op === 7) return me();
    if (op === 3 && params.intent === "link") {
      const { data, error } = await auth.linkIdentity({
        provider: params.provider,
        options: { redirectTo: webReturn, skipBrowserRedirect: true },
      });
      if (error) throw error;
      return { authorizationUrl: data.url };
    }
    if (op === 3 && params.intent === "unlink") {
      const { data, error } = await auth.getUserIdentities();
      if (error) throw error;
      const identity = data.identities.find(
        (i) => i.provider === params.provider,
      );
      if (!identity) throw Error("연결된 계정이 없습니다.");
      const res = await auth.unlinkIdentity(identity);
      if (res.error) throw res.error;
      return { authorizationUrl: origin + "/v1" };
    }
    if (op===115) {
      const result=await bridge(op,params);
      return {...result,items:await Promise.all(result.items.map((v:Data)=>row(66,v,params)))};
    }
    if ([114,116].includes(op)) return bridge(op,body??{});
    if (op === 113)
      return bridge(op, {
        conversationId: params.conversationId ?? body?.conversationId,
        fileId: params.fileId ?? body?.fileId,
      });
    if (op === 110 || op === 111 || op === 112) return bridge(op, body ?? {});
    if (body instanceof FormData) {
      if (op === 32) body.set("conversationId", params.conversationId);
      const item = await bridge(op, body);
      return op === 32
        ? message(item)
        : {
            assetId: item.id,
            status: item.status,
            url: await assetUrl(item.id),
          };
    }
    const p: Data = { ...query, ...body };
    for (const field of [
      "liveId",
      "streamId",
      "connectionId",
      "missionId",
      "jobId",
      "editId",
      "slot",
      "assetId",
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
    if (op === 78 && typeof p.userId === "string") {
      // Mobile gateways pass the encoded URL segment. Web passes the raw handle.
      let handle = p.userId;
      if (!handle.includes("#") && handle.includes("%23")) {
        try {
          handle = decodeURIComponent(handle);
        } catch {
          throw Error("INVALID_INPUT");
        }
      }
      if (handle.includes("#")) {
        p.handle = handle;
        delete p.userId;
      }
    }
    if (idem) p.idempotencyKey = idem;
    if (op === 36) return { iceServers: [] };
    if (op === 34 && !p.roomId) throw Error("대화방을 먼저 선택해 주세요.");
    if (op === 90) {
      const result = await bridge(op, p);
      await auth.signOut({ scope: "local" });
      return result;
    }
    if ([37, 38, 40, 52, 53, 60, 107].includes(op) || (op === 31 && p.fileId))
      return bridge(op, p);
    if (op === 64 || op === 67) {
      const result = await bridge(op, p);
      return { ...result, clip: await row(66, result.clip, p) };
    }
    const x = op===66 && p.sort==="popular" && (gateway||import.meta.env?.VITE_DIRECT)
      ? await bridge(118,p).catch(()=>rpc(op,p))
      : await ([55, 57].includes(op) ? bridge(op, p) : rpc(op, p));
    if (op === 31)
      return {
        items: await Promise.all(x.map(message)),
        readers: await rpc(105, {
          conversationId: p.conversationId ?? p.roomId,
        }).catch(() => []),
        nextCursor:
          x.length === Number(p.limit ?? 20)
            ? String(Number(p.cursor ?? 0) + x.length)
            : null,
      };
    if ([49, 50, 88].includes(op))
      return {
        cheerUrl: await assetUrl(x.cheer),
        winUrl: await assetUrl(x.win),
        loseUrl: await assetUrl(x.lose),
      };
    if (op === 48)
      return { assetId: x.id, status: x.status, url: await assetUrl(x.id) };
    if ([55, 56, 57].includes(op)) return job(x);
    if ([43, 44, 45].includes(op)) return mission(x, p.liveId);
    if (op === 34) return snapshot(await rpc(35, { liveId: x.live }));
    if ([35, 41, 87].includes(op)) return snapshot(x);
    if (op === 86) return stream(x);
    if (op === 8 || op === 75) {
      const lives = await Promise.all(
        (op === 8
          ? x.lives
          : x.some((a: Data) => a.stream_id)
            ? await rpc(9)
            : []
        ).map(snapshot),
      );
      if (op === 8) x.lives = lives;
      else
        for (const a of x)
          a.current = lives.find((l) =>
            l.streams.some((z: Data) => z.streamId === a.stream_id),
          );
    }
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
          liveFriends: x.lives,
          followingClips: await Promise.all(
            x.clips.map((v: Data) => row(11, v, p)),
          ),
          creatorLinks: {},
          trending: gateway || !import.meta.env?.VITE_DIRECT ? [] : await bridge(116,{}).catch(()=>[]),
        };
      case 16:
      case 17:
        return room(await rpc(15, { roomId: p.roomId }));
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
            origin +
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
        return {
          ...x,
          user: person({ ...x, avatarUrl: await assetUrl(x.avatar) }),
        };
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

  function cloudUpdates(topics: Data, notify: (event: Data) => void) {
    let closed = false,
      timer = 0,
      cursor: number | undefined,
      lastPulse = 0;
    const roomId = topics.conversation;
    const emit = (type: string, payload: Data) => {
      if (!closed) notify({ type, payload });
    };
    async function tick() {
      try {
        if (Date.now() - lastPulse > 45000) {
          lastPulse = Date.now();
          await rpc(104);
        }
        if (cursor === undefined) {
          cursor = (await rpc(106, { roomId })).after;
          if (roomId) emit("subscription.ready", { topic: "conversation" });
        }
        const rows = await rpc(100, { roomId, after: cursor, limit: 50 });
        for (const e of rows) {
          if (closed) return;
          cursor = e.id;
          const d = e.data;
          let out = { ...d, roomId: e.room ?? d.room, conversationId: e.room };
          switch (e.kind) {
            case "message.created":
              out = await message(d);
              break;
            case "room.member":
              out = {
                roomId: e.room ?? d.room,
                userId: d.left ?? d.joined,
                action: d.left ? "leave" : "join",
              };
              break;
            case "live.changed":
              out = await snapshot(d);
              break;
            case "mission.changed":
              out = await mission(d, topics.live);
              break;
            case "clip.job":
              out = job(d);
              break;
            case "drawing.created":
              out = {
                ...d,
                authorId: d.actor,
                expiresAt: new Date(
                  Date.parse(e.created) + 30000,
                ).toISOString(),
              };
              break;
            case "cheer.created":
              out = {
                ...d,
                sender: await who(d.actor),
                message: d.body,
                assetUrl: await assetUrl(d.ref).catch(() => null),
              };
              break;
            case "effect.play":
              out = {
                ...d,
                assetUrl: await assetUrl(d.assetId),
                result: d.effect === "ink" ? "failure" : "success",
              };
              break;
          }
          emit(e.kind, out);
        }
      } catch (e) {
        if (!closed && (e as Error).message === "FORBIDDEN" && roomId)
          emit("room.deleted", { roomId });
      } finally {
        if (!closed)
          timer = globalThis.setTimeout(
            tick,
            topics.live
              ? 400
              : globalThis.document?.hidden
                ? 12000
                : roomId
                  ? 1800
                  : 6500,
          );
      }
    }
    void tick();
    return {
      send(type: string, payload: Data) {
        const op = (
          {
            "drawing.stroke": 101,
            "drawing.remove": 102,
            "drawing.clear": 103,
          } as Record<string, number>
        )[type];
        if (!op || closed) return false;
        void rpc(op, payload).catch((e) =>
          emit("error", { message: e.message }),
        );
        return true;
      },
      message: async (_text: string, _id: string) => false,
      stop() {
        closed = true;
        clearTimeout(timer);
      },
    };
  }

  return { cloudRequest, cloudUpdates };
}
export const { cloudRequest, cloudUpdates } = makeAdapter(
  db,
  globalThis.location?.origin ?? "",
  "",
);

export async function requestReset(email:string) {
  if (!db) throw Error("현재 서버에서는 비밀번호 재설정을 지원하지 않아요.");
  const {error}=await db.auth.resetPasswordForEmail(email,{redirectTo:location.origin+"/v1?recovery=1"});
  if(error) throw error;
}
export async function changePassword(password:string) {
  if(!db) throw Error("로그인이 필요해요.");
  const {error}=await db.auth.updateUser({password});
  if(error) throw error;
}
export async function liveToken() {
  const token = (await db!.auth.getSession()).data.session?.access_token;
  if (!token) throw Error("LOGIN_REQUIRED");
  return token;
}
