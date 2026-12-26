"""Isolated C++ account service for the media integration tests."""
import asyncio
import os
import socket
import tempfile
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

from aiohttp import ClientSession


@asynccontextmanager
async def accounts():
    with tempfile.TemporaryDirectory() as folder:
        with socket.socket() as sock:
            sock.bind(("127.0.0.1",0))
            port = sock.getsockname()[1]
        exe = os.getenv("PLYT_AUTH_BIN", str(Path(__file__).resolve().parents[2]/"build/plyt-server"))
        proc = await asyncio.create_subprocess_exec(exe,folder,env=dict(os.environ,PORT=str(port)),
                                                   stdout=asyncio.subprocess.DEVNULL)
        try:
            for _ in range(100):
                try:
                    _, writer = await asyncio.open_connection("127.0.0.1",port)
                    writer.close()
                    await writer.wait_closed()
                    break
                except OSError:
                    await asyncio.sleep(.1)
            yield f"http://127.0.0.1:{port}"
        finally:
            if proc.returncode is None:
                proc.terminate()
            await proc.wait()


async def register(client):
    data = dict(name="Tester", email=f"{uuid.uuid4()}@example.test", password=str(uuid.uuid4()))
    async with client.post("/api/auth/register",json=data) as r:
        assert r.status==200, r.status
        result=(await r.json())["data"]
    client.headers["Authorization"]="Bearer "+result["token"]
    return result["user"]["id"],data


class Scoped:
    def __init__(self, client, prefix):
        self.client,self.prefix=client,prefix

    def get(self,path,**kw):
        return self.client.get(self.prefix+path,**kw)

    def post(self,path,**kw):
        return self.client.post(self.prefix+path,**kw)
