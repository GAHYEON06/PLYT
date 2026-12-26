// Run after prepare.mjs. Use the packaged gateway and real Supabase SDK,
// with a local substitute for the identity service and profile endpoint.
import { createServer } from "node:http";
import { once } from "node:events";
import { createHash, randomUUID } from "node:crypto";
import assert from "node:assert/strict";

const codes = new Map();
const fixture = createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  res.setHeader("Content-Type", "application/json");
  if (path === "/auth/v1/token") {
    let body = "";
    for await (const chunk of req) body += chunk;
    const { auth_code, code_verifier } = JSON.parse(body);
    const actual = createHash("sha256").update(code_verifier).digest("base64url");
    if (codes.get(auth_code) === actual) {
      codes.delete(auth_code);
      res.end(JSON.stringify({
        access_token: "fixture-access", refresh_token: "fixture-refresh",
        token_type: "bearer", expires_in: 3600, user: { id: "local-user" }
      }));
      return;
    }
  }
  if (path === "/rest/v1/rpc/plyt_api" && req.headers.authorization === "Bearer fixture-access") {
    res.end(JSON.stringify({ id: "local-user", name: "Test" }));
    return;
  }
  res.statusCode = 400;
  res.end(JSON.stringify({ message: "Fixture rejected request" }));
});
const listen = async (server) => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
};
let gateway;
try {
  process.env.SUPABASE_URL = await listen(fixture);
  process.env.SUPABASE_PUBLISHABLE_KEY = "public-fixture";
  process.env.SUPABASE_SERVICE_ROLE_KEY = randomUUID();
  gateway = (await import("../.publish/api/gateway.mjs")).default;
  const url = await listen(gateway);
  const call = async (provider, action, body, cookie) => {
    const r = await fetch(url + "/api/v1/auth/oauth/" + provider + "/" + action, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(cookie && { cookie }) },
      body: JSON.stringify(body),
    });
    return { ...await r.json(), cookie: r.headers.get("set-cookie")?.split(";")[0] };
  };
  for (const [provider, client, scheme] of [
    ["google", "ios-online", "com.plyt.mobile.cloud.ios"],
    ["google", "android-online", "com.plyt.mobile.cloud.internet"],
    ["kakao", "android-online", "com.plyt.mobile.cloud.internet"],
    ["google", undefined, "plyt-cloud"],
  ]) {
    const start = await call(provider,"start",{client});
    assert.equal(start.ok, true);
    const {state, authorizationUrl} = start.data;
    const params = new URL(authorizationUrl).searchParams;
    assert.equal(params.get("redirect_to"), scheme + "://oauth/" + provider + "?state=" + state);
    assert.equal(params.get("code_challenge_method"), "s256");
    const code = randomUUID();
    codes.set(code, params.get("code_challenge"));
    const invalid = await call(provider,"exchange",{code,state:randomUUID()},start.cookie);
    assert.equal(invalid.error.code, "OAUTH_FAILED");
    const result = await call(provider,"exchange",{state,code},start.cookie);
    assert.equal(result.ok, true, result.error?.code);
    assert.equal(result.data.me.user.userId, "local-user");
    assert.equal(result.cookie,"plyt=fixture-refresh");
    assert(!codes.has(code));
    console.log("PASS",provider,scheme,"state, PKCE, session, profile");
  }
} finally {
  gateway?.close();
  fixture.close();
}
