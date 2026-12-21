import { createServer } from "vite";
import { chromium, expect } from "@playwright/test";
import {readFileSync} from "node:fs";
import {X509Certificate,createHash} from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
const port = process.env.PLYT_TAB_TEST === "1" ? 15224 : 15222;
const root = mkdtempSync(join(tmpdir(), "plyt-test-"));
const origin = "http://localhost:" + port;
const backend = "http://127.0.0.1:" + (port + 10000);
const py = process.env.PLYT_PYTHON || "python";
const lan=process.env.PLYT_LAN_TEST==="1";
let pair, pin;
const proc = spawn(
  py,
  [lan?"../../api-review/backend/v12/win_worker.py":process.env.PLYT_SERVER || "../../api-review/backend/v12/server.py"],
  {
    env: {
      ...process.env,
      PLYT_DATA: root,
      PLYT_PORT: String(port + 10000),
      PLYT_ORIGIN: origin,
      PLYT_LAN_ADDRESS:lan?"127.0.0.1/32":"",
      PLYT_LAN_PORT:"25443",PLYT_INSTANCE:"lan-test",
    },
    stdio: ["pipe","inherit","inherit"],
    windowsHide: true,
  },
);
let vite, browser;
try {
  for (let i = 0; i < 100; i++) {
    if ((await fetch(backend + "/api/v1/me").catch(() => null))?.status === 401)
      break;
    await delay(300);
  }
  process.env.PLYT_V12_TARGET = backend;
  if(lan){
    const dir=join(root,"lan");
    pair=readFileSync(join(dir,"join.html"),"utf8").match(/href="([^"]+\/pair#join=[^"]+)"/)[1];
    const cert=new X509Certificate(readFileSync(join(dir,"server.pem")));
    pin=createHash("sha256").update(cert.publicKey.export({type:"spki",format:"der"})).digest("base64");
  }
  vite = await createServer({
    server: { host: "localhost", port, strictPort: true },
  });
  await vite.listen();
  const real = process.env.PLYT_TAB_TEST === "1";
  browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    ignoreDefaultArgs: real ? ["--mute-audio"] : [],
    args: [
      "--autoplay-policy=no-user-gesture-required",
      ...(lan?["--ignore-certificate-errors-spki-list="+pin]:[]),
      ...(real
        ? [
            "--auto-select-tab-capture-source-by-title=PLYT Test Arcade 421",
            "--disable-background-timer-throttling",
            "--disable-renderer-backgrounding",
          ]
        : []),
    ],
  });
  const hostContext = await browser.newContext();
  if (real) {
    const game = await hostContext.newPage();
    await game.goto(origin + "/lab/arcade.html");
    await game.locator("button").click();
  }
  const make = async (name, url) => {
    const p =
      name === "alice" ? await hostContext.newPage() : await browser.newPage(lan && name==="bob"?{viewport:{width:390,height:844},isMobile:true,hasTouch:true}:{});
    if (!real)
      await p.addInitScript(() => {
        function tone(freq) {
          const ctx = new AudioContext();
          const osc = ctx.createOscillator(),
            dest = ctx.createMediaStreamDestination();
          osc.frequency.value = freq;
          osc.connect(dest);
          osc.start();
          return dest.stream;
        }
        navigator.mediaDevices.getUserMedia = async () => tone(880);
        navigator.mediaDevices.getDisplayMedia = async () => {
          const canvas = document.createElement("canvas");
          canvas.width = 640;
          canvas.height = 360;
          const ctx = canvas.getContext("2d");
          setInterval(() => {
            ctx.fillStyle = "teal";
            ctx.fillRect(0, 0, 640, 360);
            ctx.fillStyle = "white";
            ctx.fillText(String(Date.now()), 30, 40);
          }, 50);
          const stream = canvas.captureStream(20);
          stream.addTrack(tone(440).getAudioTracks()[0]);
          return stream;
        };
      });
    p.setDefaultTimeout(40000);
    p.on("pageerror", (e) => console.error("page error", e.message));
    p.on("response", (r) => {
      if (r.status() >= 400 && !r.url().includes("refresh"))
        console.error(r.url(), r.status());
    });
    if(lan && name!=="alice"){
      expect(new URL(url).origin).toBe("https://127.0.0.1:25443");
      await p.goto(pair);
      await p.waitForURL("**/v1");
      await p.getByPlaceholder("닉네임").waitFor();
      console.log("PASS HTTPS pairing",name);
    }
    await p.goto(url);
    await p.getByPlaceholder("닉네임").fill(name);
    await p.getByPlaceholder("가입 이메일").fill(name + "@example.org");
    await p.getByPlaceholder("비밀번호 8자 이상").fill("testing-12345");
    await p.getByRole("button", { name: "회원가입" }).click();
    await p.getByRole("button", { name: "로그아웃" }).waitFor();
    return p;
  };
  const btn = (p, name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const a = await make("alice", origin + "/v1");
  await btn(a, "대화방");
  await a.getByPlaceholder("대화방 이름").fill("테스트방");
  await btn(a, "방 만들기");
  await btn(a, "초대 링크");
  const url = await a.locator("input[readonly]").inputValue();
  const b = await make("bob", url);
  await b.getByPlaceholder("메시지").fill("v12-chat");
  await btn(b, "전송");
  await a.getByText("v12-chat", { exact: false }).first().waitFor();
  await btn(a, "초대 링크");
  await a.waitForFunction(
    (old) => document.querySelector("input[readonly]")?.value !== old,
    url,
  );
  const c = await make(
    "charlie",
    await a.locator("input[readonly]").inputValue(),
  );
  if (!real) await a.getByLabel("마이크").check();
  await btn(a, "라이브 시작");
  const playing = async (page) => {
    await page.waitForFunction(
      () => document.querySelector("video")?.videoWidth > 0,
    );
    await page.evaluate(() => {
      const v = document.querySelector("video");
      const ac = new AudioContext(),
        analyser = ac.createAnalyser();
      ac.createMediaStreamSource(v.srcObject).connect(analyser);
      window.signal = (hz) => {
        const bins = new Float32Array(analyser.frequencyBinCount);
        analyser.getFloatFrequencyData(bins);
        const idx = Math.round((hz * analyser.fftSize) / ac.sampleRate);
        return Math.max(...bins.slice(idx - 1, idx + 2));
      };
    });
    console.log(
      "PASS video",
      await page.evaluate(() => document.querySelector("video").videoWidth),
    );
    await page
      .waitForFunction(() => window.signal(440) > -55)
      .catch(async (e) => {
        console.log("audio dB", await page.evaluate(() => window.signal(440)));
        throw e;
      });
  };
  await btn(b, "시청하기");
  if (real) {
    console.log(
      "game clock",
      await hostContext
        .pages()[0]
        .evaluate(() => [
          window.ac.state,
          window.ac.currentTime,
          window.tone.frequency.value,
        ]),
    );
    console.log(
      "sender level",
      await a.evaluate(async () => {
        const ac = new AudioContext(),
          an = ac.createAnalyser();
        ac.createMediaStreamSource(
          document.querySelector("video").srcObject,
        ).connect(an);
        await new Promise((resolve) => setTimeout(resolve, 500));
        const bins = new Float32Array(an.frequencyBinCount);
        an.getFloatFrequencyData(bins);
        return Math.max(...bins);
      }),
    );
  }
  await btn(c, "시청하기");
  await Promise.all([playing(b), playing(c)]);
  console.log(
    "PASS video and audio for two viewers",
    real ? "Chrome tab" : "canvas",
  );
  if (!real) {
    await b.waitForFunction(() => window.signal(880) > -45);
    await btn(a, "마이크 끄기");
    await b.waitForFunction(
      () => window.signal(880) < -60 && window.signal(440) > -45,
    );
    await btn(a, "마이크 켜기");
    await btn(a, "게임 소리 끄기");
    await b.waitForFunction(
      () => window.signal(880) > -45 && window.signal(440) < -60,
    );
    await btn(a, "게임 소리 켜기");
    console.log("PASS independent microphone and game volume gates");
  }
  let previousManifest;
  if(process.env.PLYT_REPLAY_TEST){
    const manifests = new Set();
    b.on("response", response => {
      if (response.ok() && response.url().endsWith("/index.m3u8")) {
        previousManifest = response.url();
        manifests.add(previousManifest);
      }
    });
    const frame=async (p,offset)=> {
      await p.waitForFunction(n=>{
        const v=document.querySelector('[data-testid=replay]');
        return v?.videoWidth && !v.paused && v.readyState>=2 && v.seekable.length &&
          (!n || Math.abs(v.seekable.end(v.seekable.length-1)-v.currentTime-n)<3);
      },offset,{timeout:15000}).catch(async e=>{
        console.log(await p.evaluate(()=>[document.querySelector(".replay12")?.innerText,...Array.from(document.querySelectorAll("video"),v=>[v.currentTime,v.duration,v.paused,v.readyState,v.error?.message])]));throw e;
      });
      const time=await p.getByTestId("replay").evaluate(v=>v.currentTime);
      await p.waitForFunction(t=>document.querySelector('[data-testid=replay]').currentTime>t+.5,time);
      await p.waitForFunction(()=>{const v=document.querySelector(".mini12 video");return v?.muted&&!v.paused&&v.videoWidth>0});
    };
    await delay(4500);
    await Promise.all([btn(b,"다시보기"),btn(c,"다시보기")]);
    await Promise.all([frame(b),frame(c)]);
    console.log("PASS short replay + live mini");
    if(await b.evaluate(()=>document.pictureInPictureEnabled)){
      await btn(b,"실시간 PiP");
      await b.waitForFunction(()=>document.pictureInPictureElement===document.querySelector(".mini12 video"));
      await btn(b,"PiP 닫기");
      console.log("PASS browser PiP");
    }
    if(["full","renew"].includes(process.env.PLYT_REPLAY_TEST)){
      for(let i=0;i<13;i++){
        await delay(10000);
        for(const page of [b,c]){
          if(!await page.getByTestId("replay").count()){
            console.error("Replay disappeared at", i, (await page.locator("body").innerText()).slice(-600));
            throw Error("Lost replay");
          }
        }
      }
      await Promise.all([btn(b,"120초 전"),btn(c,"10초 전")]);
      await Promise.all([frame(b,120),frame(c,10)]);
      await btn(b,"60초 전");await frame(b,60);
      await btn(b,"30초 전");await frame(b,30);
      await b.getByLabel("다시보기 시점").fill("-35");
      await btn(b,"35초 전으로 이동");await frame(b,35);
      await frame(c,10);
      console.log("PASS independent 10/30/60/120 and 35s slider");
      if(process.env.PLYT_REPLAY_TEST==="renew"){
        const before = manifests.size;
        await delay(246000);
        await Promise.all([frame(b,35),frame(c,10)]);
        expect(manifests.size).toBeGreaterThan(before);
        console.log("PASS renewed HLS links and independent playback positions");
      }
    }
    await btn(c,"실시간 복귀");
    await expect(c.getByTestId("replay")).toHaveCount(0);
    await playing(c);
  }
  await btn(c, "연결 해제");
  await btn(a, "연결 해제");
  console.log("publisher disconnected");
  await b.waitForFunction(() => !document.querySelector("video")?.srcObject);
  await btn(a, "송출 연결");
  console.log("publisher reconnect requested");
  await playing(b);
  await expect(b.getByTestId("replay")).toHaveCount(0);
  console.log("PASS publisher reconnect, viewer resubscribe");
  if (lan) {
    await b.getByPlaceholder("응원 메시지").fill("lan-cheer");
    await btn(b,"응원");
    await a.locator("img.reaction12").waitFor();
    await b.waitForFunction(()=>document.querySelector("img.reaction12")?.naturalWidth>0);
    console.log("PASS secure WebSocket cheer, mobile HTTPS image");
  }
  await delay(6500);
  if (previousManifest) {
    const code = await b.evaluate(async url=>(await fetch(url)).status, previousManifest);
    expect(code).toBe(410);
    await btn(b,"다시보기");
    await b.waitForFunction(()=>document.querySelector('[data-testid=replay]')?.videoWidth>0);
    await btn(b,"실시간 복귀");
    console.log("PASS reconnected replay, old grant rejected");
  }
  await btn(b, "클립 만들기");
  if(process.env.PLYT_CLIP_TEST){
    await b.getByLabel("클립 시작").fill("1000");
    await b.getByLabel("클립 종료").fill("3500");
    await btn(b,"선택 구간 재생");
    await b.waitForFunction(()=> {
      const v=document.querySelector(".clipEditor12 video");
      return v?.paused && v.currentTime>=3.5 && v.currentTime<4.2;
    });
    console.log("PASS selected preview");
  }
  await b.getByPlaceholder("클립 제목").fill("테스트클립");
  await btn(b, "클립 저장");
  await btn(b, "테스트클립");
  if(lan){
    await b.waitForFunction(()=>Array.from(document.querySelectorAll("video")).some(v=>v.src.startsWith(location.origin+"/api/v1/files/")&&v.videoWidth>0));
    console.log("PASS mobile HTTPS clip playback");
  }
  const file = readdirSync(root, { recursive: true }).find((f) =>
    f.endsWith("clip.mp4"),
  );
  if (!file) throw Error("Missing clip");
  const { streams } = JSON.parse(
    execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-show_entries",
        "stream=codec_type,start_time,duration",
        "-of",
        "json",
        join(root, file),
      ],
      { encoding: "utf8" },
    ),
  );
  const audio = streams.find((s) => s.codec_type === "audio");
  const video = streams.find((s) => s.codec_type === "video");
  console.log("clip timing", streams);
  if(process.env.PLYT_CLIP_TEST)expect(Math.abs(+video.duration-2.5)).toBeLessThan(.08);
  expect(Math.abs(audio.start_time - video.start_time)).toBeLessThan(0.2);
  expect(Math.abs(audio.duration - video.duration)).toBeLessThan(0.3);
  await btn(b, "전체 공개");
  await btn(b, "외부 공유");
  await b.locator("input[readonly]").waitFor();
  await btn(a, "방송 종료");
  console.log("PASS Chrome recording -> clip -> share");
  await a.reload();
  await a.getByRole("button", { name: "로그아웃" }).waitFor();
  console.log("PASS Chrome 3 accounts, invite, WebSocket chat, refresh");
} finally {
  await browser?.close();
  if(lan)proc.stdin.end();else proc.kill();
  await vite?.close();
}
