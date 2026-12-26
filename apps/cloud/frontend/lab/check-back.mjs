import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { loadEnv } from "vite";
const env = loadEnv("test", process.cwd(), "PLYT_");
const root = env.PLYT_BACK_ROOT;
if (!root) throw Error("Set PLYT_BACK_ROOT to the Linux backend checkout");
const script = `
import tempfile,os,sys,subprocess,json,time,secrets,socket
from pathlib import Path
with tempfile.TemporaryDirectory() as folder:
    root=Path(folder)
    sock=str(root/'redis.sock')
    password=secrets.token_hex(24)
    config=root/'redis.conf'
    config.write_text('port 0\\nunixsocket '+sock+'\\nunixsocketperm 700\\nsave ""\\nappendonly no\\ndir '+folder+'\\nrequirepass '+password+'\\n')
    ps=[]
    def start(*cmd,**opts):
        ps.append(subprocess.Popen(cmd,env=dict(os.environ,**opts),stdout=subprocess.DEVNULL,stdin=subprocess.DEVNULL))
    token=sys.stdin.readline().strip()
    try:
        start("redis-server",str(config))
        for _ in range(100):
            if Path(sock).exists():break
            time.sleep(.05)
        cfg=dict(PLYT_REDIS_SOCKET=sock,PLYT_REDIS_PASSWORD=password)
        start('./build/plyt-server',folder,PORT='19082',**cfg)
        start('./build/plyt-ws',PLYT_WS_PORT='19084',PLYT_WS_ROOMS=json.dumps({'demo':token}),**cfg)
        ps.append(subprocess.Popen([str(Path("build/rtc/bin/python").absolute()),"-B",str(Path("media/webrtc/server.py").resolve())],cwd=folder,env=dict(os.environ,PLYT_RTC_PORT="19086"),stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL))
        time.sleep(2)
        assert all(p.poll() is None for p in ps)
        print(folder,flush=True)
        sys.stdin.readline()
    finally:
        for p in ps:p.terminate()
        for p in ps:p.wait()
`;
const win = process.platform === "win32";
const token = randomBytes(24).toString("hex");
const back = spawn(
  win ? "wsl.exe" : "python3",
  win
    ? [
        "-d",
        env.PLYT_DISTRO || "Ubuntu-24.04",
        "--cd",
        root,
        "--exec",
        "python3",
        "-c",
        script,
      ]
    : ["-c", script],
  {
    cwd: win ? undefined : root,
    stdio: ["pipe", "pipe", "inherit"],
    windowsHide: true,
  },
);
back.stdin.write(token + "\n");
try {
  const [ready] = await Promise.race([
    once(back.stdout, "data"),
    once(back, "exit").then(() => [null]),
  ]);
  if (!ready?.toString().trim().startsWith("/"))
    throw Error("Test backend failed to start");
  const test = spawn(
    process.execPath,
    [
      "node_modules/@playwright/test/cli.js",
      "test",
      "--reporter=list",
      ...process.argv.slice(2),
    ],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        TEST_ROOM_KEY: token,
        PLYT_RTC_PORT: "19086",
        PLYT_RTC_DATA: ready.toString().trim() + "/data/media",
        PLYT_API_TARGET: "http://127.0.0.1:19082",
        PLYT_WS_TARGET: "ws://127.0.0.1:19084",
      },
    },
  );
  const [status] = await once(test, "exit");
  process.exitCode = status ?? 1;
} finally {
  back.stdin.end();
}
