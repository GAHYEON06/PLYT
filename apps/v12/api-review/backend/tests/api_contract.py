"""Run against a disposable local server, without touching the developer DB."""
import concurrent.futures
import http.client
import json
import os
from pathlib import Path
import sqlite3
import socket
import subprocess
import tempfile
import time

secret = 'PRIVATE_MARKER_918'
with tempfile.TemporaryDirectory() as folder:
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    env = dict(os.environ, PORT=str(port), PLYT_HOST='127.0.0.1', PGHOST=folder)
    log = Path(folder) / 'data/server.jsonl'
    process = subprocess.Popen([os.getenv('PLYT_BINARY', './build/plyt-server'), folder], env=env)
    def probe(path, status, code, body=None):
        client = http.client.HTTPConnection('127.0.0.1', port, timeout=5)
        try:
            client.request('POST' if body else 'GET', '/api/' + path, body,
                           {'Authorization': 'Bearer ' + secret, 'Content-Type': 'application/json'})
            response = client.getresponse()
            obj = json.loads(response.read())
            assert response.status == status and obj['code'] == code, obj
            assert response.getheader('X-Api-Code') == code
            assert response.getheader('X-Request-Id') == obj['requestId']
            assert obj['ok'] == (status < 400)
            if status >= 400:
                assert obj['data'] is None and obj['error']
            else:
                assert obj['error'] is None and obj['data']['service'] == obj['service']
            return obj['requestId'], code
        finally:
            client.close()
    try:
        for _ in range(100):
            try:
                with socket.create_connection(('127.0.0.1',port),timeout=1):
                    break
            except OSError:
                time.sleep(.05)
        results = [probe('health?token='+secret,200,'OK'),
                   probe('me',401,'UNAUTHORIZED'),
                   probe(secret,404,'NOT_FOUND'),
                   probe('auth/login',400,'INVALID_JSON','{'+secret),
                   probe('health/postgres',503,'DB_UNAVAILABLE')]
        with sqlite3.connect(log.parent / 'plyt.sqlite') as db:
            tables = db.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
            assert {row[0] for row in tables} == {'users','sessions'}, tables
        with concurrent.futures.ThreadPoolExecutor(4) as executor:
            results.extend(executor.map(lambda _: probe('health',200,'OK'),range(12)))
        raw = log.read_text()
        assert secret not in raw
        events = [json.loads(line) for line in raw.splitlines()]
        assert len(dict(results)) == len(results) == len(events)
        assert dict(results) == {e['requestId']: e['code'] for e in events}
        assert {e['level'] for e in events} == {'INFO','WARN','ERROR'}
        with log.open('ab') as file:
            file.truncate(5*1024*1024)
        probe('health',200,'OK')
        assert Path(str(log)+'.1').exists() and log.stat().st_size < 1024
        print('PASS: response, error, concurrent IDs, log correlation, redaction and rotation')
    finally:
        process.terminate()
        process.wait(timeout=5)
