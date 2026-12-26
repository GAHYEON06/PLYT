import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
const proc = spawn(
  process.env.PLYT_PYTHON || "python",
  ["-u", "../../api-review/backend/v12/test_oauth_site.py"],
  { stdio: ["pipe", "pipe", "inherit"], windowsHide: true },
);
let browser;
try {
  await new Promise((ok, fail) => {
    proc.on("exit", () => fail(Error("startup failed")));
    proc.stdout.on("data", (b) => {
      if (b.toString().includes("READY")) ok();
    });
  });
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const p = await browser.newPage();
  p.setDefaultTimeout(12000);
  p.on("dialog", (d) => d.accept());
  p.on("pageerror", (e) => console.error(e.message));
  p.on("response", async (r) => {
    if (r.status() >= 400 && r.url().includes("/oauth/"))
      console.log(r.status(), (await r.json()).error.code);
  });
  const button = (name) => p.getByRole("button", { name, exact: true });
  const click = (name) => button(name).first().click();
  const profile = async () => {
    await button("로그아웃").waitFor();
    await p.locator("header button").first().click();
    await p.getByText("로그인 계정 관리").waitFor();
  };
  await p.goto("http://localhost:15229/v1");
  await p.route(
    "**/mock/google/authorize?*",
    (route) => {
      const q = new URL(route.request().url()).searchParams;
      return route.fulfill({
        status: 302,
        headers: {
          location:
            q.get("redirect_uri") +
            "?error=access_denied&state=" +
            q.get("state"),
        },
      });
    },
    { times: 1 },
  );
  await click("Google 로그인");
  await p.getByText("인증을 취소했어요.").waitFor();
  await click("Google 로그인");
  await profile();
  await expect(button("Google 연결 해제")).toHaveCount(0);
  const user = await p.locator("header button").first().innerText();
  console.log("PASS Google signup, DPAPI, last provider guard");
  await click("카카오 연결");
  await profile();
  await button("카카오 연결 해제").waitFor();
  await click("로그아웃");
  await click("카카오 로그인");
  await profile();
  expect(await p.locator("header button").first().innerText()).toBe(user);
  console.log("PASS Kakao link and returning login");
  await click("카카오 연결 해제");
  await profile();
  await button("카카오 연결").waitFor();
  await click("로그아웃");
  await click("카카오 로그인");
  await p.getByText(/이미 가입된 이메일/).waitFor();
  await click("Google 로그인");
  await profile();
  await p.reload();
  await button("로그아웃").waitFor();
  console.log("PASS unlink, duplicate email denied, session refresh");
  await click("로그아웃");
  await p.getByPlaceholder("닉네임").fill("testmember");
  await p.getByPlaceholder("가입 이메일").fill("other@example.org");
  await p.getByPlaceholder("비밀번호 8자 이상").fill("sample-phrase-1234");
  await click("회원가입");
  await profile();
  await click("카카오 연결");
  await p.getByText(/같은 이메일을 사용하는/).waitFor();
  await button("로그아웃").waitFor();
  console.log(
    "PASS cancelled consent and different-email rejection, existing session retained",
  );
} finally {
  await browser?.close();
  proc.stdin.end();
}
