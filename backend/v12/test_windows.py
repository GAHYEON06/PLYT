"""Run an isolated Windows lifecycle test. Never target the user's active instance."""

import os, subprocess, sys, tempfile, time, socket, json, urllib.request
from pathlib import Path

here = Path(__file__).resolve().parent
with tempfile.TemporaryDirectory(prefix="plyt-lifecycle-") as root:
    os.environ.update(
        PLYT_DATA=root, PLYT_WEB_PORT="15218", PLYT_PORT="28128", PYTHONUTF8="1"
    )
    import windows_runtime as w
    import launch

    cmd = [sys.executable, "-u", str(here / "launch.py")]

    def control(action, expected=0):
        res = subprocess.run(cmd + [action], timeout=140)
        assert res.returncode == expected, (action, res.returncode)

    def ready(exclude=None):
        for _ in range(160):
            if worker.poll() != None:
                raise RuntimeError("Supervisor exited")
            s = w.read(launch.STATE)
            if s.get("state") == "ready" and s["children"] != exclude:
                return s
            time.sleep(0.5)
        raise TimeoutError()

    with socket.socket() as test:
        test.bind(("127.0.0.1", w.PORT))
        try:
            w.check_ports()
        except RuntimeError:
            print("PASS port conflict")
        else:
            raise AssertionError("conflict not detected")
    worker = subprocess.Popen(cmd + ["start"])
    try:
        state = ready()
        control("status")
        control("start", 1)
        print("PASS duplicate instance")
        url = w.ORIGIN + "/api/v1/auth/"

        def post(path):
            data = dict(email="test@example.org", password="local-test-only")
            if path == "register":
                data["name"] = "Sample"
            payload = json.dumps(data).encode()
            req = urllib.request.Request(
                url + path,
                payload,
                {"Content-Type": "application/json", "Origin": w.ORIGIN},
            )
            with w.CLIENT.open(req, timeout=5) as r:
                assert json.load(r)["ok"]

        post("register")
        control("restart")
        state = ready(state["children"])
        post("login")
        print("PASS persisted account")
        # The private child belongs to this isolated supervisor.
        import ctypes

        k = ctypes.WinDLL("kernel32", use_last_error=True)
        k.OpenProcess.restype = ctypes.c_void_p
        for child in ("web", "api"):
            # Windows venv can start python.exe through a redirector with its own PID.
            assert worker.poll() is None and state == launch.running()
            assert launch.probe(state["instance"], w.WEB, w.PORT)
            h = k.OpenProcess(1, False, state["children"][child])
            assert h
            try:
                assert k.TerminateProcess(ctypes.c_void_p(h), 7)
            finally:
                k.CloseHandle(ctypes.c_void_p(h))
            state = ready(state["children"])
            control("status")
            post("login")
            print("PASS recovery", child)
        control("stop")
        assert worker.wait(timeout=15) == 0
        w.check_ports()
        logs = next((Path(root) / "logs").glob("*.log")).read_text(
            "utf8", errors="replace"
        )
        assert "Database closed." in logs and "local-test-only" not in logs
        print("PASS graceful stop and log")
    except BaseException:
        for path in (Path(root) / "logs").glob("*.log"):
            print(path.read_text("utf8", errors="replace")[-1700:])
        raise
    finally:
        if worker.poll() is None:
            w.put(
                launch.ORDER,
                dict(instance=w.read(launch.STATE).get("instance"), action="stop"),
            )
            worker.wait(timeout=75)
