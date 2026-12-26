import { spawn } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { createServer } from "vite";

const test = process.argv.includes("--test");
const root = resolve(process.env.PLYT_WINDOWS_ROOT || "../../PLYT-Windows");
const python = join(root, ".venv/Scripts/python.exe");
const api = join(root, "media/webrtc/portable.py");
if (![api, python].every(existsSync)) throw Error("PLYT_WINDOWS_ROOT에 Windows 서버와 .venv가 필요합니다: " + root);
const port = test ? 18385 : 18285;
const data = test ? mkdtempSync(join(tmpdir(), "plyt-e2e-")) : join(process.env.LOCALAPPDATA, "PLYT/studio");
Object.assign(process.env, {
  PLYT_NATIVE:"1", PLYT_RTC_PORT:String(port), PLYT_STUDIO_DATA:data,
  PLYT_BACK_ROOT:root, PLYT_PYTHON:python, PLYT_API_TARGET:"http://127.0.0.1:"+port,
});
const child = spawn(python, ["-B",api], {cwd:root,stdio:"inherit",windowsHide:true});
let server,closing=false;
async function stop(code=0){
  if(closing) return;
  closing=true;
  child.kill();
  await server?.close();
  process.exit(code);
}
process.on("exit",()=>child.kill());
for(const signal of ["SIGINT","SIGTERM"]) process.once(signal,()=>stop());
child.once("exit",()=>stop(1));
try {
  for(let i=0;;i++){
    await wait(250);
    if(i>=80) throw Error("Windows 방송 서버 시작 실패");
    if(await fetch(process.env.PLYT_API_TARGET+"/status",{signal:AbortSignal.timeout(1000)}).then(r=>r.ok).catch(()=>false)) break;
  }
  server=await createServer({server:{host:"127.0.0.1",port:test?5198:5190,strictPort:true,cors:false}});
  await server.listen();
  server.printUrls();
} catch(e){console.error(e);await stop(1)}
