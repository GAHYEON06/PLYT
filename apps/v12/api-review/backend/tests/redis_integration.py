"""Isolate Redis and server data from the developer environment."""
import http.client
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import tempfile
import time

def stop(process):
    if process is not None and process.poll() is None:
        process.terminate()
        process.wait(timeout=5)

with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    sock = str(root / "redis.sock")
    password = secrets.token_hex(24)
    config = root / "redis.conf"
    config.write_text(f'port 0\nunixsocket {sock}\nunixsocketperm 700\nsave ""\n'
                      f'appendonly no\ndir {directory}\nrequirepass {password}\n')
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    env = dict(os.environ, PLYT_REDIS_SOCKET=sock, PLYT_REDIS_PASSWORD=password,
               PORT=str(port), PLYT_HOST="127.0.0.1")
    def start():
        return subprocess.Popen(["redis-server", str(config)], stdout=subprocess.DEVNULL)

    def expect(path, status, code):
        for _ in range(60):
            client = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
            try:
                client.request("GET", "/api/health" + path)
                response = client.getresponse()
                data = json.loads(response.read())
                if response.status == status:
                    assert data["code"] == code and data["ok"] == (status == 200)
                    if path:
                        assert data["service"] == "redis"
                    return
            except ConnectionRefusedError:
                pass
            finally:
                client.close()
            time.sleep(.1)
        raise RuntimeError(f"Expected {path} {status}")

    redis = api = None
    try:
        redis = start()
        api = subprocess.Popen(["./build/plyt-server", directory], env=env)
        expect("/redis", 200, "OK")
        subprocess.run(["./build/redis-check"], env=env, check=True, timeout=20)
        stop(redis)
        expect("/redis", 503, "REDIS_UNAVAILABLE")
        expect("", 200, "OK")
        redis = start()
        expect("/redis", 200, "OK")
        logs = (root / "data/server.jsonl").read_text()
        assert password not in logs and "/api/health/redis" in logs
        print("PASS: Redis AUTH, HTTP 200/503/200, API availability and log checks")
    finally:
        stop(api)
        stop(redis)
