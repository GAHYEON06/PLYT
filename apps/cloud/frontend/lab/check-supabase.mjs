import { createClient } from "@supabase/supabase-js";
import assert from "node:assert/strict";
const url = process.env.VITE_SUPABASE_URL;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
assert.ok(
  url?.startsWith("https://") && key?.startsWith("sb_publishable_"),
  "Check .env.local",
);
const db = createClient(url, key, { auth: { persistSession: false } });
const check = await db.rpc("plyt_api", { op: 82, p: { name: "PLYT_test" } });
assert.equal(check.error, null);
assert.equal(typeof check.data.available, "boolean");
const member = await db.rpc("plyt_api", { op: 7, p: {} });
assert.equal(member.error?.message, "LOGIN_REQUIRED");
const response = await fetch(url + "/auth/v1/settings", {
  headers: { apikey: key },
});
assert.ok(response.ok);
const settings = await response.json();
console.log("RPC 082 OK, anonymous 007 denied", {
  email: settings.external.email,
  google: settings.external.google,
  kakao: settings.external.kakao,
  confirmation: !settings.mailer_autoconfirm,
});
