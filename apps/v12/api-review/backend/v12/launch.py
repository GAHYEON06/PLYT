"""Windows v1.2 local supervisor. Only controls its own child handles."""

import datetime, os, subprocess, sys, time, uuid, json
from windows_runtime import (
    CLIENT,
    CONTROL,
    FRONT,
    HERE,
    ORIGIN,
    PORT,
    ROOT,
    TARGET,
    WEB,
    check,
    check_ports,
    exclusive,
    put,
    read,
)

STATE = CONTROL / "state.json"
ORDER = CONTROL / "order.json"
LOGS = ROOT / "logs"
TOKEN = uuid.uuid4().hex
URL = ORIGIN + "/v1"
CHILDREN = {}
log = None


def report(msg):
    line = f"{datetime.datetime.now().isoformat(timespec='seconds')} {msg}"
    print(line, flush=True)
    if log:
        log.write((line + "\n").encode("utf8"))


def update(stage):
    put(
        STATE,
        dict(
            state=stage,
            instance=TOKEN,
            url=URL,
            pid=os.getpid(),
            port=PORT,
            web=WEB,
            children={k: p.pid for k, p in CHILDREN.items()},
        ),
    )


def running():
    if not STATE.exists():
        return None
    try:
        with exclusive():
            return None
    except RuntimeError:
        return read(STATE)


def probe(token, web, port):
    try:
        for site in (f"http://127.0.0.1:{port}", f"http://localhost:{web}"):
            with CLIENT.open(site + "/api/v1/health", timeout=1.5) as resp:
                if json.load(resp).get("instance") != token:
                    return False
        with CLIENT.open(f"http://localhost:{web}/v1", timeout=1.5) as resp:
            return b'id="root"' in resp.read()
    except (OSError, ValueError):
        return False


def stop_children():
    update("stopping")
    for name, proc in reversed(list(CHILDREN.items())):
        if proc.stdin:
            try:
                proc.stdin.close()
            except OSError:
                pass
        try:
            proc.wait(timeout=45 if name == "api" else 8)
        except subprocess.TimeoutExpired:
            report(f"{name}: graceful shutdown timed out, stopping owned process only")
            proc.terminate()
            proc.wait(timeout=5)
        report(f"{name} stopped (exit {proc.returncode})")
        del CHILDREN[name]


def spawn():
    check_ports()
    env = dict(
        os.environ,
        PLYT_ORIGIN=ORIGIN,
        PLYT_PORT=str(PORT),
        PLYT_WEB_PORT=str(WEB),
        PLYT_DATA=str(ROOT),
        PLYT_INSTANCE=TOKEN,
        PLYT_V12_TARGET=TARGET,
        PYTHONUTF8="1",
    )
    # Do not pass provider credentials to the web development server.
    js = """import { createServer } from 'vite';
    const app=await createServer({server:{host:'localhost',port:Number(process.env.PLYT_WEB_PORT),strictPort:true}});
    process.stdin.on('end',async()=>{await app.close();process.exit(0)}).resume();
    await app.listen();"""
    front_env = {
        k: v
        for k, v in env.items()
        if not k.upper().startswith("PLYT_")
        or k in ["PLYT_WEB_PORT", "PLYT_V12_TARGET"]
    }
    for name, cmd, cwd, settings in [
        ("api", [sys.executable, "-u", str(HERE / "win_worker.py")], HERE, env),
        ("web", ["node", "--input-type=module", "-e", js], FRONT, front_env),
    ]:
        CHILDREN[name] = subprocess.Popen(
            cmd,
            cwd=cwd,
            env=settings,
            stdin=subprocess.PIPE,
            stdout=log,
            stderr=subprocess.STDOUT,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
    update("starting")


def supervise():
    with exclusive():
        LOGS.mkdir(exist_ok=True)
        global log
        with (LOGS / ("server-" + time.strftime("%Y-%m-%d") + ".log")).open(
            "ab", buffering=0
        ) as out:
            log = out
            update("checking")
            try:
                check()
                failures = []
                while True:
                    spawn()
                    start = time.monotonic()
                    previous = start
                    ready = False
                    misses = 0
                    while True:
                        order = read(ORDER)
                        if order.get("instance") == TOKEN:
                            ORDER.unlink(missing_ok=True)
                            if order["action"] == "stop":
                                return
                            report("Manual restart requested")
                            break
                        now = time.monotonic()
                        if now - previous > 20:
                            report("Resumed: checking services")
                            next_check = now
                            misses = 0
                        previous = now
                        if any(p.poll() is not None for p in CHILDREN.values()):
                            report("Child exited unexpectedly")
                            break
                        if not ready or now >= next_check:
                            if ready and os.getenv("PLYT_LAN_WIFI"):
                                from lan_check import network_matches

                                if not network_matches():
                                    raise RuntimeError("LAN changed. Stopping PLYT.")
                            if probe(TOKEN, WEB, PORT):
                                misses = 0
                                if not ready:
                                    ready = True
                                    update("ready")
                                    report("READY " + URL)
                            elif ready:
                                misses += 1
                            if misses >= 3 or (not ready and now - start > 60):
                                report("Health check timeout")
                                break
                            next_check = now + 15
                        time.sleep(0.5)
                    stop_children()
                    if order.get("instance") == TOKEN:
                        continue
                    failures = [x for x in failures if now - x < 300] + [now]
                    if len(failures) > 3:
                        raise RuntimeError("Recovery limit reached. Check " + str(LOGS))
                    report("Recovering services, attempt " + str(len(failures)))
                    time.sleep(2 ** len(failures))
            except KeyboardInterrupt:
                report("Console stop")
            except Exception as exc:
                report(str(exc))
                raise
            finally:
                stop_children()
                update("stopped")
                log = None


def main():
    action = sys.argv[1] if len(sys.argv) > 1 else "start"
    if action == "check":
        check()
        if not running():
            check_ports()
            print("Ports OK")
        return 0
    if action == "start":
        supervise()
        return 0
    if action not in ("status", "restart", "stop"):
        raise ValueError("start | stop | restart | status | check")
    state = running()
    if not state:
        print("STOPPED")
        return 0 if action == "stop" else 1
    if action == "status":
        print(state["state"], state["url"], "PID", state["pid"], "logs:", LOGS)
        ok = probe(state["instance"], state["web"], state["port"])
        backend = "PostgreSQL" if (ROOT / "postgres.enabled").exists() else "SQLite"
        print("UI + API +", backend, "OK" if ok else "not ready")
        return 0 if ok else 1
    put(ORDER, dict(instance=state["instance"], action=action))
    for _ in range(260):
        time.sleep(0.5)
        current = running()
        if not current and action == "stop":
            print("STOPPED")
            return 0
        if (
            current
            and action == "restart"
            and current["state"] == "ready"
            and current["children"] != state["children"]
        ):
            print("RESTARTED", current["url"])
            return 0
    raise RuntimeError("Control request timed out. Check " + str(LOGS))


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print("ERROR:", exc)
        sys.exit(1)
