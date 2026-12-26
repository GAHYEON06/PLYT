import { createServer } from "vite";
import { chromium, expect } from "@playwright/test";
import {readFileSync} from "node:fs";
import {X509Certificate,createHash} from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
const frame = async(p,id)=>{
 if(!process.env.PLYT_FRAME_TEST)return
 await p.screenshot({path:"test-results/app-"+id+".png",animations:"disabled"})
}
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
      await p.getByPlaceholder("이메일").waitFor();
      console.log("PASS HTTPS pairing",name);
    }

    await p.goto(url);
    await p.getByPlaceholder("이메일").waitFor();
    if(name==="alice")await p.screenshot({path:"test-results/auth-wire.png"});
    if(name==="alice"&&process.env.PLYT_FRAME_TEST){
      await p.setViewportSize({width:390,height:844});await frame(p,83)
      await p.setViewportSize({width:1440,height:900})
    }
    await btn(p,"회원가입");await frame(p,4)
    await p.getByPlaceholder("이메일").fill(name+"@example.org");
    await p.getByPlaceholder("비밀번호",{exact:true}).fill("testing-12345");
    await p.getByPlaceholder("비밀번호 확인").fill("testing-12345");
    await btn(p,"회원가입");
    await p.getByPlaceholder("닉네임").fill(name);
    if(name==="bob"&&process.env.PLYT_FRAME_TEST){
 await p.getByPlaceholder("닉네임").fill("alice");await btn(p,"중복 확인");await p.getByText("이미 사용 중인 닉네임이에요.").waitFor();await frame(p,7);await p.getByPlaceholder("닉네임").fill(name)
}
await frame(p,6);await btn(p,"시작하기");
    await p.getByRole("button",{name:"내 프로필"}).waitFor();
    if(url.includes("#invite=")){await frame(p,5);await btn(p,"참여하기");}
    if(name==="alice")await p.screenshot({path:"test-results/home-wire.png"});
    return p;
  };
  const btn = (p, name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const a = await make("alice", origin + "/v1");
  if(process.env.PLYT_DETAIL_TEST){
    a.setDefaultTimeout(10000)
    if(process.env.PLYT_FRAME_TEST){
 await btn(a,"그룹 대화방 만들기");await frame(a,15);await btn(a,"취소")
 await btn(a,"알림");await frame(a,14);await btn(a,"알림")
 await btn(a,"내 프로필");await a.locator(".profileBanner").waitFor();await frame(a,76)
 await a.setViewportSize({width:390,height:844});await frame(a,85);await a.setViewportSize({width:1440,height:900})
 await btn(a,"프로필 수정");await frame(a,77);await btn(a,"창 닫기")
 await btn(a,"공유");await frame(a,80);await btn(a,"닫기")
 await btn(a,"설정");await frame(a,78)
 }else{await btn(a,"내 프로필");await btn(a,"설정")}
 await btn(a,"커스텀 이미지")
    await a.locator(".effectRow").last().waitFor()
    await a.screenshot({path:"test-results/effect-wire.png"})
    await a.locator(".profileDetail>.exitWire").click()
    await a.setViewportSize({width:390,height:844})
    await a.screenshot({path:"test-results/mobile-wire.png"})
    expect(await a.locator(".phoneNav button").count()).toBe(4)
    expect(await a.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await a.setViewportSize({width:1440,height:900})
    a.setDefaultTimeout(40000)
  }
  await btn(a, "대화방");
  await a.getByPlaceholder("대화방 이름").fill("테스트방");
  await btn(a, "방 만들기");
  if(process.env.PLYT_DESKTOP_TEST){
    await btn(a,"내 프로필");await btn(a,"설정");await btn(a,"Windows 기기");
    await btn(a,"연결 코드 발급");
    const code=await a.locator(".desktop12 strong").innerText();
    const child=spawn(py,["-u","../../api-review/backend/v12/native/test_pair.py"],{
      env:{...process.env,PLYT_DATA:root,PLYT_PORT:String(port+10000),PLYT_WEB_PORT:String(port)},
      stdio:["pipe","inherit","inherit"],windowsHide:true});
    const done=new Promise(resolve=>child.once("exit",resolve));
    child.stdin.end(code+"\n");
    await a.locator(".desktop12").getByText(/연결됨/).waitFor();
    await expect(a.locator(".desktop12 strong")).toHaveCount(0);
    a.once("dialog",dialog=>dialog.accept());
    await btn(a,"기기 연결 해제");
    expect(await done).toBe(0);
    await a.getByText("등록된 기기가 없어요.").waitFor();
    await btn(a,"내 프로필");await btn(a,"설정");await btn(a,"Windows 기기");
  }
  await a.locator("details:not([open]) summary").first().click();
  await frame(a,23);await btn(a, "초대 링크");
  const url = await a.locator("input[readonly]").inputValue();
  const b = await make("bob", url);
  if(process.env.PLYT_DETAIL_TEST){
    const roomRow=b.locator(".sideDetail .sideItem").first()
    await roomRow.click({button:"right"})
    await frame(b,16);await btn(b,"맨 위에 고정하기")
    await roomRow.click({button:"right"})
    await btn(b,"고정 해제")
    await b.setViewportSize({width:390,height:844})
    await b.screenshot({path:"test-results/mobile-room-wire.png"})
    expect(await b.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await b.setViewportSize({width:1440,height:900})
    console.log("PASS room pin, unpin and mobile room")
  }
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
  if(process.env.PLYT_DETAIL_TEST){
    if(process.env.PLYT_FRAME_TEST){
    await frame(b,22);await btn(b,"초대");await frame(b,24);await btn(b,"창 닫기")
    await btn(b,"파일 모아보기");await frame(b,25);await btn(b,"파일 모아보기")
    await btn(b,"첨부");await frame(b,27);await btn(b,"랜덤 닉네임");await frame(b,28);await btn(b,"창 닫기")
    }
    await btn(b,"첨부")
    await b.locator(".attachmenu input").last().setInputFiles({name:"test.txt",mimeType:"text/plain",buffer:Buffer.from("PLYT file test")})
    const file=a.locator(".history").getByText(/test.txt/).first()
    await file.waitFor({timeout:10000})
    const [download]=await Promise.all([a.waitForEvent("download",{timeout:10000}),file.click()])
    expect(readFileSync(await download.path(),"utf8")).toBe("PLYT file test")
    await btn(b,"대화 검색")
    await b.getByPlaceholder("검색어 입력").fill("v12-chat")
    await b.locator(".resultItem").getByText("v12-chat").waitFor({timeout:10000})
    await b.screenshot({path:"test-results/search-wire.png"})
    await btn(b,"대화 검색")
    console.log("PASS mobile, settings, attachment roundtrip and search")
  }
  await btn(a,"라이브 시작하기");
  await frame(a,45);if (!real) await a.getByLabel("마이크").check();
  await btn(a, "화면 송출하기");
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
  if(process.env.PLYT_FRAME_TEST){
    await frame(a,46);await frame(b,34)
    if(process.env.PLYT_MULTI_TEST){
      for(const [result,id] of [["실패",48],["성공",49]]){
        await btn(b,"미션");await b.getByPlaceholder("미션",{exact:true}).fill("테스트 "+id)
        await btn(b,"미션 제안");await btn(a,"수락");await btn(a,result)
        await b.locator(".missionMark").waitFor({timeout:7000});await frame(b,id)
        await b.locator(".missionMark").waitFor({state:"hidden"})
      }
    }
    await btn(b,"첨부");await frame(b,36);await btn(b,"첨부")
    await b.setViewportSize({width:390,height:844});await frame(b,87);await b.setViewportSize({width:1440,height:900})
    await btn(b,"그리기");await frame(b,38);await btn(b,"그리기")
    await btn(b,"미션");await frame(b,41);await btn(b,"미션")
    await btn(b,"후원");await frame(b,39);await btn(b,"실제 후원");await frame(b,40);await btn(b,"창 닫기")
  }
  if(process.env.PLYT_MULTI_TEST==="1"){
    for(const p of [a,b,c])p.on("response",r=>{if(/\/(view|streams|publish|connections)\b/.test(r.url()))console.log([a,b,c].indexOf(p),r.request().method(),r.url().split("/")[7],r.status())});
    const videos=async(p,n)=>p.waitForFunction(count=>{
      const all=Array.from(document.querySelectorAll("video"));
      return all.length===count && all.every(v=>v.videoWidth>0&&!v.paused&&v.currentTime>.3)
    },n,{timeout:35000}).catch(async err=>{
      console.log("playback",n,await p.evaluate(()=>[document.body.innerText.slice(-440),Array.from(document.querySelectorAll("video")).map(v=>[v.videoWidth,v.paused,v.currentTime,v.srcObject?.active])]));
      throw err;
    });
    await frame(b,53);await btn(b,"나도 송출하기");await btn(b,"화면 송출하기");
    await Promise.all([a,b,c].map(p=>videos(p,2)));
    await btn(c,"그리기");await c.getByRole("button",{name:"펜",exact:true}).waitFor();await btn(c,"그리기");
    await btn(c,"미션");await c.getByPlaceholder("미션",{exact:true}).waitFor();await frame(c,58);await btn(c,"미션");
    await frame(a,54);await frame(c,55);await c.screenshot({path:"test-results/live-wire.png"});console.log("PASS two publishers plus spectator");
    await btn(c,"나도 송출하기");await btn(c,"화면 송출하기");
    await Promise.all([a,b,c].map(p=>videos(p,3)));
    await c.screenshot({path:"test-results/triple-wire.png"});console.log("PASS three concurrent publishers");
    await btn(c,"크게 보기");await c.locator(".focusStreams").waitFor();await videos(c,3);await frame(c,57);
    await btn(c,"모아 보기");await videos(c,3);
    a.once("dialog",d=>d.accept());
    const firstEnd=a.waitForResponse(r=>r.request().method()==="DELETE"&&r.url().includes("/streams/"));
    await btn(a,"내 송출 끄기");await frame(a,47);await btn(a,"종료하기");await firstEnd;
    await Promise.all([b,c].map(p=>videos(p,2)));
    console.log("PASS initial publisher left, two remain");
    await btn(a,"시청하기");await videos(a,2);
    console.log("PASS first publisher rejoined as viewer");
    b.once("dialog",d=>d.accept());await btn(b,"내 송출 끄기");await btn(b,"종료하기");
    await videos(c,1);
    c.once("dialog",d=>d.accept());await btn(c,"방송 종료");await btn(c,"종료하기");
    for(const p of [a,b,c])await p.getByRole("button",{name:"라이브 시작하기",exact:true}).waitFor({timeout:12000}).catch(async err=>{
      console.log("end state",await p.locator("body").innerText().then(t=>t.slice(-400)));throw err;
    });
    console.log("PASS final stream closed, original conversation remains");
  }else{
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
    await btn(b,"후원");
    await b.getByPlaceholder("응원 메시지").fill("lan-cheer");
    await btn(b,"응원");
    await a.locator("img.reaction12").waitFor();
    await b.waitForFunction(()=>document.querySelector("img.reaction12")?.naturalWidth>0);
    console.log("PASS secure WebSocket cheer, mobile HTTPS image");
  }
  if(process.env.PLYT_CLIP_TEST && !lan){
    await delay(1200);
    await btn(b,"후원");
    await b.getByPlaceholder("응원 메시지").fill("clip-cheer");
    await btn(b,"응원");
    await a.locator("img.reaction12").waitFor();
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
  if(process.env.PLYT_FRAME_TEST){await btn(b,"다시보기");await b.locator(".replay12").waitFor();await frame(b,35);await btn(b,"실시간 복귀")}
  await btn(b, "클립 만들기");await b.locator(".clipEditor12").waitFor();await frame(b,37);
  if(process.env.PLYT_CLIP_TEST){
    const effects=b.getByLabel("미션 효과 · 응원 · 그림 포함");
    await expect(effects).toBeChecked();
    await effects.uncheck();
    await effects.check();
    // Match the media clock instead of assuming a fixed delay after WebRTC negotiation.
    const fx=readdirSync(root,{recursive:true}).find(f=>f.endsWith("effects.json"));
    if(!fx)throw Error("Missing recorded interaction")
    const tick=JSON.parse(readFileSync(join(root,fx),"utf8"))[0][0]
    const limit=Number(await b.getByLabel("클립 종료").getAttribute("max"))
    const start=Math.max(0,Math.min(limit-2500,Math.floor(tick/100)*100-500))
    expect(tick>=start&&tick<start+2500).toBe(true)
    await b.getByLabel("클립 시작").fill(String(start));
    await b.getByLabel("클립 종료").fill(String(start+2500));
    await btn(b,"선택 구간 재생");
    await b.waitForFunction(end=> {
      const v=document.querySelector(".clipEditor12 video");
      return v?.paused && v.currentTime>=end && v.currentTime<end+.7;
    },(start+2500)/1000);
    console.log("PASS selected preview");
  }
  await b.getByPlaceholder("클립 제목").fill("테스트클립");
  const submitted=b.waitForRequest(req=>req.method()==="POST" && req.url().includes("/edits/") && new URL(req.url()).pathname.endsWith("/clips"));
  await btn(b, "클립 저장");
  expect((await submitted).postDataJSON().includeEffects).toBe(true);
  await btn(b, "테스트클립");
  if(lan){
    await b.waitForFunction(()=>Array.from(document.querySelectorAll("video")).some(v=>v.src.startsWith(location.origin+"/api/v1/files/")&&v.videoWidth>0));
    console.log("PASS mobile HTTPS clip playback");
  }
  const file = readdirSync(root, { recursive: true }).find((f) =>
    f.endsWith("clip.mp4"),
  );
  if (!file) throw Error("Missing clip");
  if(process.env.PLYT_CLIP_TEST && !lan){
    const meta=JSON.parse(readFileSync(join(root,file.replace("clip.mp4","clip.json")),"utf8"));
    expect(meta.effectsApplied).toBe(true);
    console.log("PASS browser cheer snapshot and effects encoding");
  }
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
  await b.waitForFunction(()=>{const v=document.querySelector(".detailViewer video");return v?.videoWidth>0&&v.currentTime>.1})
  await b.screenshot({path:"test-results/viewer-wire.png"})
  await btn(b,"쇼츠로 보기")
  await b.locator(".verticalViewer video").waitFor()
  await b.screenshot({path:"test-results/shorts-wire.png"})
  if(process.env.PLYT_FRAME_TEST){await b.locator(".viewerActions>button").first().click();await frame(b,66);await b.locator(".authorMini button").first().click()}
  await b.setViewportSize({width:390,height:844})
  await b.screenshot({path:"test-results/mobile-shorts-wire.png"})
  await btn(b,"댓글 0")
  await b.getByPlaceholder("댓글",{exact:true}).fill("통합 테스트")
  await btn(b,"댓글 등록")
  await b.locator(".commentBox").getByText("통합 테스트",{exact:false}).first().waitFor({timeout:8000})
  await btn(b,"좋아요 0");await b.getByRole("button",{name:"좋아요 취소 1"}).waitFor({timeout:8000})
  await b.setViewportSize({width:1280,height:720})
  console.log("PASS viewer playback, shorts, comment and like")
  await btn(b, "전체 공개");
  await btn(b, "외부 공유");
  await b.locator("input[readonly]").waitFor();await frame(b,63);
  a.once("dialog",d=>d.accept());
  await btn(a, "방송 종료");await btn(a,"종료하기");
  console.log("PASS Chrome recording -> clip -> share");
  await a.reload();
  await a.getByRole("button", { name: "내 프로필" }).waitFor();
  console.log("PASS Chrome 3 accounts, invite, WebSocket chat, refresh");
  }
} finally {
  await browser?.close();
  if(lan)proc.stdin.end();else proc.kill();
  await vite?.close();
}
