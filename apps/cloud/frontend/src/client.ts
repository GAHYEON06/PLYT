// Live HTTP routes first. Remaining social and live routes are contract drafts.
export class ApiFailure extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message = code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export type Person = { id: string; name: string; email: string; role: string };
type Session = { user: Person; token: string };
type Job = {
  status: "pending" | "processing" | "completed" | "failed";
  clipId?: string;
  errorCode?: string;
};
const id = encodeURIComponent;
export function createClient(base = "/api", signal?: AbortSignal, token = "") {
  async function call<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const timeout = AbortSignal.timeout(15000);
    const response = await fetch(base.replace(/\/$/, "") + path, {
      method,
      credentials: "include",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify(body),
    });
    const json =
      response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok || json?.success === false || json?.ok === false)
      throw new ApiFailure(
        response.status,
        json?.code || json?.error?.code || "HTTP_" + response.status,
        typeof json?.error === "string" ? json.error : undefined,
      );
    if (!json && response.status !== 204)
      throw new ApiFailure(response.status, "INVALID_RESPONSE");
    return json?.ok === true || json?.success === true ? json.data : json;
  }
  return {
    health: (part: "" | "redis" | "postgres" = "") =>
      call<{ ok: boolean; service: string }>(
        "GET",
        "/health" + (part ? "/" + part : ""),
      ),
    register: (name: string, email: string, password: string) =>
      call<Session>("POST", "/auth/register", { name, email, password }),
    login: (email: string, password: string) =>
      call<Session>("POST", "/auth/login", { email, password }),
    logout: () => call<void>("POST", "/auth/logout", {}),
    me: () => call<Person>("GET", "/me"),
    // Not exposed by back@ef876a1 yet.
    update: (nickname: string) =>
      call<Person>("PATCH", "/users/me", { nickname }),
    search: (q: string) => call<Person[]>("GET", "/users/search?q=" + id(q)),
    friends: () => call<Person[]>("GET", "/friends"),
    request: (userId: string) =>
      call<void>("POST", "/friends/requests", { userId }),
    respond: (requestId: string, accept: boolean) =>
      call<void>("POST", "/friends/requests/" + id(requestId), { accept }),
    relation: (userId: string, kind: "follow" | "block", enabled: boolean) =>
      call<void>(
        enabled ? "POST" : "DELETE",
        "/users/" + id(userId) + "/" + kind,
      ),
    createRoom: (name: string, members: string[]) =>
      call<{ roomId: string }>("POST", "/rooms", { name, members }),
    invite: (roomId: string) =>
      call<{ inviteUrl: string; expiresAt: string }>(
        "POST",
        "/rooms/" + id(roomId) + "/invites",
      ),
    accept: (token: string) =>
      call<{ roomId: string; role: string }>("POST", "/invites/accept", {
        token,
      }),
    start: (roomId: string) =>
      call<{ liveId: string; status: string }>(
        "POST",
        "/rooms/" + id(roomId) + "/lives",
      ),
    join: (liveId: string) =>
      call<{ mediaUrl: string; token: string; role: string }>(
        "POST",
        "/lives/" + id(liveId) + "/join",
      ),
    replay: (liveId: string) =>
      call<{
        earliestMs: number;
        latestMs: number;
        playlistUrl: string;
        gaps: { startMs: number; endMs: number }[];
      }>("GET", "/lives/" + id(liveId) + "/replay"),
    edit: (liveId: string) =>
      call<{ editId: string; minMs: number; maxMs: number; expiresAt: string }>(
        "POST",
        "/lives/" + id(liveId) + "/edits",
      ),
    job: (jobId: string) => call<Job>("GET", "/clip-jobs/" + id(jobId)),
    share: (clipId: string) =>
      call<{ shareUrl: string; expiresAt: string }>(
        "POST",
        "/clips/" + id(clipId) + "/shares",
      ),
    revoke: (clipId: string) =>
      call<void>("DELETE", "/clips/" + id(clipId) + "/shares"),
    feed: (cursor = "") =>
      call<{ items: { id: string; title: string }[]; next?: string }>(
        "GET",
        "/posts?cursor=" + id(cursor),
      ),
    like: (post: string, yes: boolean) =>
      call<void>(yes ? "POST" : "DELETE", "/posts/" + id(post) + "/like"),
    comment: (post: string, text: string) =>
      call<void>("POST", "/posts/" + id(post) + "/comments", { text }),
  };
}
