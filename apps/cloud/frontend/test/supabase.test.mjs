import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

test("Supabase Auth, profile bootstrap, rooms and chat use the v1.3 RPC", async () => {
  const original = globalThis.fetch;
  const server = await createServer({
    configFile: false,
    cacheDir: "node_modules/.vite-supabase-test",
    envDir: false,
    server: { middlewareMode: true, hmr: false },
    appType: "custom",
    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(
        "https://example.supabase.co",
      ),
      "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(
        "sb_publishable_test",
      ),
    },
  });
  let profile, sent;
  const friendId = crypto.randomUUID();
  let following = false;
  const user = { id: "me", user_metadata: { plyt_name: "Tester" } };
  try {
    globalThis.location = { origin: "http://localhost:3000" };
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (url.includes("/auth/v1/signup")) return Response.json(user);
      if (url.includes("/auth/v1/token"))
        return Response.json({
          access_token: "mock",
          refresh_token: "mock",
          expires_in: 3600,
          token_type: "bearer",
          user,
        });
      if (url.includes("/auth/v1/user")) return Response.json(user);
      assert.equal(url, "https://example.supabase.co/rest/v1/rpc/plyt_api");
      const { op, p } = JSON.parse(init.body);
      if (op === 78 && p.handle) {
        assert.ok(["Friend#0042", "친구#0042"].includes(p.handle));
        assert.equal(p.userId, undefined);
        return Response.json({ userId: friendId, name: "Friend", tag: "0042" });
      }
      if (op === 72 || op === 78) {
        assert.equal(p.userId, friendId);
        if (op === 78)
          return Response.json({ userId: friendId, name: "Friend", following });
        following = p.following;
        return Response.json({ done: true });
      }
      if (op === 7)
        return profile
          ? Response.json(profile)
          : Response.json({ message: "PROFILE_REQUIRED" }, { status: 400 });
      if (op === 80) {
        profile = { id: "me", name: p.name };
        return Response.json(profile);
      }
      if (op === 14)
        return Response.json({
          id: "room",
          title: p.title,
          owner: "me",
          member_count: 1,
        });
      if (op === 32) {
        sent = {
          id: "msg",
          room: p.conversationId,
          body: p.text,
          actor: "me",
          seq: 1,
        };
        return Response.json(sent);
      }
      if (op === 31) return Response.json([sent]);
      throw Error("unexpected RPC " + op);
    };
    const { request } = await server.ssrLoadModule("/src/v12.ts");
    for (const provider of ["google", "kakao"]) {
      const { authorizationUrl } = await request(3, {
        provider,
        intent: "login",
      });
      assert.equal(
        new URL(authorizationUrl).searchParams.get("redirect_to"),
        "http://localhost:3000",
      );
    }
    const credentials = {
      email: "test@example.org",
      password: "mock-only",
      name: "Tester",
    };
    await assert.rejects(
      request(1, {}, credentials),
      /EMAIL_CONFIRMATION_REQUIRED/,
    );
    assert.equal((await request(2, {}, credentials)).me.needsProfile, true);
    assert.equal(
      (await request(80, {}, { name: "Tester" })).user.name,
      "Tester",
    );
    const target = { userId: friendId };
    const found = await request(78, { userId: "Friend#0042" });
    assert.equal(found.user.userId, friendId);
    assert.equal(found.user.tag, "0042");
    const mobile = await request(78, { userId: encodeURIComponent("친구#0042") });
    assert.equal(mobile.user.userId, friendId);
    await assert.rejects(request(78, { userId: "%ZZ%230042" }), /INVALID_INPUT/);
    assert.equal((await request(78, target)).user.userId, friendId);
    await request(72, target, { following: true });
    assert.equal((await request(78, target)).following, true);
    const { room } = await request(14, {}, { title: "방" });
    assert.equal(room.conversationId, "room");
    assert.equal(
      (
        await request(32, room, {
          text: "hello",
          clientEventId: crypto.randomUUID(),
        })
      ).author.name,
      "Tester",
    );
    assert.equal((await request(31, room)).items[0].text, "hello");
    await assert.rejects(request(34, {}), /대화방/);
  } finally {
    globalThis.fetch = original;
    delete globalThis.location;
    await server.close();
  }
});
