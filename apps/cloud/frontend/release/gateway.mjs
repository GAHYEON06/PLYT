import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import routes from "../routes.json" with { type: "json" };
import {
  admin,
  client,
  authenticated,
  origin,
  allowedOrigin,
  ensure,
  adapter,
  mac,
} from "../services.mjs";
const patterns = Object.entries(routes).map(([id, [method, path, idem]]) => ({
  op: Number(id),
  method,
  idem,
  re: new RegExp("^/api/v1" + path.replace(/\{(\w+)\}/g, "(?<$1>[^/]+)") + "$"),
}));
export default createServer(async (req, res) => {
  const end = (x) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(x));
  };
  res.setHeader("Cache-Control", "private, no-store");
  try {
    ensure(allowedOrigin(req.headers.origin));
    const url = new URL(req.url, origin);
    if (url.pathname === "/online")
      return end({ service: "PLYT", mode: "direct", version: 5 });
    const raw = [];
    let size = 0;
    for await (const part of req) {
      size += part.length;
      ensure(
        size <= (["/cloud/110","/cloud/114"].includes(url.pathname) ? 4050000 : 2100000),
        "FILE_SIZE",
      );
      raw.push(part);
    }
    const buf = Buffer.concat(raw),
      type = req.headers["content-type"] || "";
    const body = !size
      ? {}
      : type.startsWith("multipart/form-data")
        ? await new Response(buf, {
            headers: { "content-type": type },
          }).formData()
        : JSON.parse(buf);
    const auth = req.headers.authorization?.replace(/^Bearer /, "");
    if (url.pathname === "/api/v1/deletion-request") {
      ensure(req.method === "POST" && req.headers.origin === origin && type.startsWith("application/json"));
      const db = await authenticated(auth);
      const { data: { user }, error } = await db.auth.getUser(auth);
      ensure(!error && user, "SESSION_EXPIRED");
      const receipt = mac("delete-account:" + user.id).slice(0, 20);
      if (body.action === "identify") {
        return end({ok:true, account: user.email?.replace(/^(.).+@/, "$1***@") || user.id.slice(-8), receipt});
      }
      ensure(body.action === "request" && body.receipt === receipt);
      const store = admin.storage.from("plyt13-private");
      const path = "deletion-requests/" + receipt + ".json";
      const {error: failure} = await store.upload(path, JSON.stringify({
        receipt, userId:user.id, requestedAt:new Date().toISOString(), scope:"account-and-associated-data"
      }), {contentType:"application/json",upsert:false});
      if (failure) {
        const existing = await store.download(path);
        ensure(existing.data && JSON.parse(await existing.data.text()).userId === user.id, "REQUEST_FAILED");
      }
      return end({ok:true, receipt});
    }

    const media = /^\/cloud\/(\d+)$/.exec(url.pathname);
    if (media && req.method === "POST") {
      const op = Number(media[1]);
      const db = op === 64 && !auth ? client() : await authenticated(auth);
      return end(await adapter(db).gateway(op, body));
    }
    if (url.pathname === "/api/v1/me/recordings" && req.method === "GET") {
      return end({
        ok: true,
        data: await adapter(await authenticated(auth)).gateway(111, {}),
      });
    }
    const route = patterns.find(
      (r) => r.method === req.method && r.re.test(url.pathname),
    );
    ensure(route, "NOT_FOUND");
    const { op, re, idem } = route,
      params = { ...re.exec(url.pathname).groups };
    const cookies = Object.fromEntries(
      (req.headers.cookie || "").split(/; */).map((s) => s.split("=")),
    );
    let db, redirect;
    const attrs = "; Secure; HttpOnly; SameSite=Strict; Path=/api/v1/auth/";
    if (op === 3 || op === 4) {
      ensure(["kakao", "google"].includes(params.provider));
      const state = op === 3 ? randomUUID() : body.state;
      const storage = new Map();
      if (op === 4) {
        const [value, sig] = (cookies.plyt_oauth || "").split(".");
        ensure(value && mac("oauth:" + value) === sig, "OAUTH_FAILED");
        const flow = JSON.parse(Buffer.from(value, "base64url"));
        ensure(
          flow.state === state &&
            flow.provider === params.provider &&
            Date.now() < flow.until,
          "OAUTH_FAILED",
        );
        ensure(Array.isArray(flow.verifiers) && flow.verifiers.length, "OAUTH_FAILED");
        for (const [key, verifier] of flow.verifiers) storage.set(key, verifier);
      }
      db = client({
        getItem: (k) => storage.get(k) ?? null,
        setItem: (k, v) => storage.set(k, v),
        removeItem: (k) => storage.delete(k),
      });
      const scheme =
        body.client === "ios-online" && params.provider === "google"
          ? "com.plyt.mobile.cloud.ios"
          : body.client === "android-online"
            ? "com.plyt.mobile.cloud.internet"
            : "plyt-cloud";
      redirect = scheme + "://oauth/" + params.provider + "?state=" + state;
      if (op === 3) {
        const data = await adapter(db, redirect).cloudRequest(
          3,
          { ...params, intent: "login" },
          body,
          {},
        );
        // Supabase writes both per-flow and default PKCE slots. A callback
        // without a flow ID reads the default slot, not the first entry.
        const verifiers = [...storage].filter(([k]) =>
          k.endsWith("-code-verifier"),
        );
        ensure(verifiers.length, "OAUTH_FAILED");
        const value = Buffer.from(
          JSON.stringify({
            state,
            verifiers,
            provider: params.provider,
            until: Date.now() + 300000,
          }),
        ).toString("base64url");
        res.setHeader(
          "Set-Cookie",
          "plyt_oauth=" + value + "." + mac("oauth:" + value) + attrs,
        );
        return end({ ok: true, data: { ...data, state } });
      }
    } else if ([1, 2, 5, 82].includes(op) || (op === 64 && !auth))
      db = client();
    else db = await authenticated(auth);
    if (op === 5) {
      ensure(cookies.plyt, "SESSION_EXPIRED");
      const { error } = await db.auth.refreshSession({
        refresh_token: cookies.plyt,
      });
      ensure(!error, "SESSION_EXPIRED");
    }
    const data = await adapter(db, redirect).cloudRequest(
      op,
      params,
      body,
      Object.fromEntries(url.searchParams),
      idem ? req.headers["idempotency-key"] : undefined,
    );
    if ([1, 2, 4, 5].includes(op)) {
      const session = (await db.auth.getSession()).data.session;
      ensure(session, "SESSION_EXPIRED");
      res.setHeader("Set-Cookie", "plyt=" + session.refresh_token + attrs);
      data.accessToken = session.access_token;
    }
    return end({ ok: true, data });
  } catch (e) {
    const code =
      e.name === "AuthPKCECodeVerifierMissingError" ||
      (req.url.includes("/auth/oauth/") && e.name === "AuthApiError")
        ? "OAUTH_EXCHANGE_FAILED"
      : e.message === "Invalid login credentials"
        ? "INVALID_CREDENTIALS"
        : /^[A-Z_0-9]{2,60}$/.test(e.message)
          ? e.message
          : "REQUEST_FAILED";
    res.statusCode =
      code === "SESSION_EXPIRED" ? 401 : code === "NOT_FOUND" ? 404 : 400;
    end({ ok: false, error: req.url.startsWith("/cloud/") ? code : { code } });
  }
});
