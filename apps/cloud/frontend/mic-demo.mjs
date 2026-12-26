import { createClient } from "@supabase/supabase-js";
import { WebSocket } from "ws";
import assert from "node:assert/strict";
import { chromium } from "playwright";
const origin = "https://plyt-cloud-06.vercel.app",
  run = crypto.randomUUID().slice(0, 9);
const db = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const users = [],
  sockets = [],
  logins = [];
let room, browser;
function check({ error, data }) {
  if (error) throw Error(error.message);
  return data;
}
async function call(access, path, method = "GET", body, cookie) {
  const res = await fetch(origin + "/api/v1/" + path, {
    method,
    headers: {
      ...(access ? { Authorization: "Bearer " + access } : {}),
      ...(cookie ? { cookie } : {}),
      "Content-Type": "application/json",
      "Idempotency-Key": crypto.randomUUID(),
    },
    body: body && JSON.stringify(body),
  });
  const v = await res.json();
  if (!v.ok) throw Error(path + " " + res.status + " " + v.error?.code);
  return { ...v.data, cookie: res.headers.get("set-cookie")?.split(";")[0] };
}
async function account(i) {
  const email = "plyt-test-" + run + i + "@example.com",
    password = crypto.randomUUID() + "Ab9!";
  const { user } = check(
    await db.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { plyt_run: run },
    }),
  );
  users.push(user.id);
  logins.push({ email, password });
  const login = await call(null, "auth/login", "POST", { email, password });
  assert(login.cookie);
  let { accessToken } = await call(
    null,
    "auth/refresh",
    "POST",
    {},
    login.cookie,
  );
  await call(accessToken, "me", "PATCH", {
    name: "유저" + run.slice(0, 7) + i,
  });
  assert.equal((await call(accessToken, "me")).user.userId, user.id);
  return accessToken;
}
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
const sleep=n=>new Promise(r=>setTimeout(r,n))
const log=s=>fs.appendFileSync('mic.log',Date.now()+' '+s+'\n')
const a=await account(1)
room=(await call(a,'rooms','POST',{title:'PLYT test '+run})).room.roomId
const invite=await call(a,'rooms/'+room+'/invites','POST',{})
browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
const tab=await browser.newPage({viewport:{width:1440,height:900}})
await tab.addInitScript(()=>{window.pcs=[]; window.RTCPeerConnection=class extends RTCPeerConnection{constructor(...x){super(...x);pcs.push(this)}}})
await tab.goto(origin+'/v1')
for(const k of ['email','password'])await tab.locator('input[type='+k+']:visible').first().fill(logins[0][k])
await tab.getByRole('button',{name:'로그인',exact:true}).first().click()
const channel=tab.locator('.channelRail button[title^="PLYT test"]').first()
await channel.waitFor()
execFileSync('C:/AndroidStudioSDK/platform-tools/adb.exe',['shell','am','start','-n','com.plyt.mobile/.MainActivity','-d','plyt-cloud://open/invite?token='+invite.token],{stdio:'ignore'})
log('ready')
let done=false
for(let i=0;i<360&&!fs.existsSync('mic.stop');i++){
try{
if(!done&&i%3===0){
let d=await call(a,'rooms/'+room)
if((d.room||d).liveId){
log('live')
await tab.reload();await channel.click({timeout:5000})
await tab.getByRole('button',{name:'시청하기',exact:true}).first().click({timeout:4000})
done=true;log('clicked')
}}
if(done){
let rows=await tab.evaluate(async()=>{let rows=[];for(let pc of pcs)if(pc.connectionState!='closed')for(let v of (await pc.getStats()).values())if(v.type=='inbound-rtp'&&v.kind=='audio')rows.push([v.audioLevel,v.packetsReceived,v.totalAudioEnergy]);return rows})
for(let r of rows)fs.appendFileSync('mic.csv',Date.now()+','+r.join(',')+'\n')
}
}catch(e){log(e.message.slice(0,60))}
await sleep(done?90:1000)
if(done)i-=0.9
}
await browser.close()
let result=await db.rpc('plyt_extra',{task:'test_cleanup',p:{userId:users[0],roomId:room,run}})
if(!result.error){await db.auth.admin.deleteUser(users[0]);log('clean')}else log('room still joined')
