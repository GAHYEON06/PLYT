"""Bootstrap the pinned React broadcast UI and native Windows gateway."""
import hashlib
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
import webbrowser

ROOT = Path(__file__).resolve().parents[1]
RTC = ROOT / 'media/webrtc'
WORK = ROOT / 'build/windows'
UI = WORK / 'frontend'
REV = '8c7aa8f9f53db1de23e4be33ab4a7cd5c379cb5d'
URL = 'http://127.0.0.1:5189/'
API = 'http://127.0.0.1:18185'


def run(*args, **kwargs):
    subprocess.run(args, check=True, **kwargs)


def setup():
    WORK.mkdir(parents=True, exist_ok=True)
    req = RTC / 'requirements.txt'
    marker = Path(sys.prefix) / 'studio-requirements'
    if not marker.exists() or marker.read_bytes() != req.read_bytes():
        run(sys.executable, '-m', 'pip', 'install', '--only-binary=:all:', '-r', req)
        shutil.copyfile(req, marker)
    if not (ROOT / 'build/player/hls.min.js').exists():
        run(sys.executable, RTC / 'install_player.py')
    inputs = [RTC / 'front.patch', RTC / 'media-rooms.mjs', ROOT / 'windows/vite.config.mjs', Path(__file__)]
    stamp = hashlib.sha256(b''.join(f.read_bytes() for f in inputs)).hexdigest()
    ready = WORK / 'ready'
    if ready.exists() and ready.read_text() == stamp and (UI / 'node_modules/vite').exists():
        return
    archive = WORK / 'front.tar'
    if (ROOT / '.git').exists():
        if subprocess.call(['git', 'cat-file', '-e', REV]):
            run('git', 'fetch', 'origin', REV)
        run('git', '-c', 'core.autocrlf=false', 'archive', '-o', archive, REV, 'frontend')
    else:
        archive = ROOT / 'front.tar'
        if hashlib.sha256(archive.read_bytes()).hexdigest() != '21ce53bccffbc43db5354f5fd88b66b4ee46ea61075b7e7332657f7ff8f4cd7e':
            raise RuntimeError('Unexpected frontend archive')
    run('tar', '-xf', archive, '-C', WORK)
    run('git', 'apply', '--no-index', '--directory=build/windows', '--ignore-space-change', inputs[0])
    shutil.copy(inputs[1], UI / 'lab')
    shutil.copy(inputs[2], UI)
    for target in (UI / 'src/Relay.tsx', UI / 'src/Backend.tsx'):
        text = target.read_text().replace('Linux', 'Windows').replace('["", "postgres", "redis"]', '[""]')
        target.write_text(text)
    run('npm.cmd', 'ci', '--ignore-scripts', '--no-audit', '--no-fund', cwd=UI)
    ready.write_text(stamp)


def serve(data, test):
    env = dict(os.environ, PLYT_STUDIO_DATA=str(data), PLYT_RTC_PORT='18185',
               PLYT_API_TARGET=API, REACT_URL=URL, PLYT_NATIVE='1', NODE_PATH=str(UI / 'node_modules'))
    children = []
    try:
        for port in (5189, 18185):
            with socket.socket() as probe:
                probe.bind(('127.0.0.1', port))
        children.append(subprocess.Popen([sys.executable, RTC / 'portable.py'], env=env))
        children.append(subprocess.Popen(['node', 'node_modules/vite/bin/vite.js', '--host',
                                          '127.0.0.1', '--port', '5189', '--strictPort'], cwd=UI, env=env))
        for _ in range(100):
            if any(c.poll() is not None for c in children):
                raise RuntimeError('Studio startup failed')
            try:
                with urllib.request.urlopen(URL + 'api/health', timeout=2) as response:
                    if response.status == 200:
                        break
            except OSError:
                pass
            time.sleep(.3)
        else:
            raise RuntimeError('Startup timed out')
        if test:
            duration = int(env.get('REPLAY_TARGET_MS', '124000')) if env.get('LONG_REPLAY') else 0
            run('node', RTC / 'test_player.cjs', env=env, timeout=max(280, duration / 1000 + 120))
        else:
            print(URL, flush=True)
            webbrowser.open(URL)
            while all(c.poll() is None for c in children):
                time.sleep(1)
    except KeyboardInterrupt:
        pass
    finally:
        for child in reversed(children):
            if child.poll() is None:
                child.terminate()
            child.wait()


if __name__ == '__main__':
    os.chdir(ROOT)
    setup()
    if '--test' in sys.argv:
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            serve(tmp, True)
    else:
        serve(Path(os.environ['LOCALAPPDATA']) / 'PLYT/studio', False)
