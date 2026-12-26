"""Grant, revoke and expire access against real PostgreSQL, Redis and RTC peers."""
import asyncio
import tempfile
import uuid
from pathlib import Path

from aiohttp import ClientSession, web
from aiortc import RTCPeerConnection, RTCConfiguration

from access import digest
from server import create_app
from store import Store
from test_accounts import accounts, register, Scoped
from test_e2e import exchange, Video


async def api(client, path, data=None, expected=200):
    async with client.request("GET" if data is None else "POST", path, json=data) as r:
        assert r.status == expected, (path, r.status, expected)
        if r.ok and r.content_type == "application/json":
            return await r.json()


async def exercise(root, account):
    runner = web.AppRunner(create_app(root, account))
    await runner.setup()
    await web.TCPSite(runner,"127.0.0.1",0).start()
    host = f"http://127.0.0.1:{runner.addresses[0][1]}"
    db = Store()
    pub, view = [RTCPeerConnection(RTCConfiguration(iceServers=[])) for _ in range(2)]
    try:
        async with ClientSession(host) as owner, ClientSession(host) as member, ClientSession(host) as guest:
            await api(guest, "/rooms", expected=401)
            await api(guest, "/offer/publish", {}, 401)
            owner_id, _ = await register(owner)
            uid, credentials = await register(member)
            assert await db.sql("SELECT id FROM plyt_media.users WHERE id=%s",(uid,))
            sid = "plyt:session:"+digest(member.headers["Authorization"][7:])
            assert 0 < await db.redis.ttl(sid) <= 86400
            room = "/rooms/"+(await api(owner,"/rooms",{}))["roomId"]
            await api(member,room+"/status",expected=403)
            assert await api(member,"/rooms") == []
            async def invitation():
                return await api(owner,room+"/invites",{})
            expired = await invitation()
            await db.sql("UPDATE plyt_media.invites SET expires_at=now() WHERE digest=%s",(digest(expired["token"]),))
            await api(member,"/invites/accept",expired,403)
            token = await invitation()
            await api(member,"/invites/accept",token)
            await register(guest)
            await api(guest,"/invites/accept",token,403)
            for action in ("offer/publish","close","kick","invites"):
                await api(member,room+"/"+action,{},403)
            pub.addTrack(Video())
            key = await exchange(Scoped(owner,room),pub,"publish")
            await api(member,room+"/leave",dict(key=key),403)
            view.addTransceiver("video",direction="recvonly")
            await exchange(Scoped(member,room),view,"view")
            await view.getReceivers()[0].track.recv()
            for _ in range(120):
                status = await api(member,room+"/status")
                if status["segments"] >= 3:
                    break
                await asyncio.sleep(.1)
            assert status["viewers"] == 1
            base = room+"/replay/"+status["streamId"]
            manifest = base+"/live/index.m3u8"
            segment = base+"/live/00000000.ts"
            await api(guest,manifest,expected=403)
            await api(member,segment)
            edit = await api(member,base+"/begin",{})
            payload = dict(editId=edit["editId"],startMs=0,endMs=1500,requestId=str(uuid.uuid4()))
            await api(owner,base+"/save",payload,403)
            first = await api(member,base+"/save",payload)
            path = base+"/clips/"+first["clipId"]
            await api(owner,path+"/delete",{},403)
            await api(owner,path+"/clip.mp4")
            await api(member,path+"/delete",{})
            await api(member,path+"/thumbnail.jpg",expected=404)
            await api(owner,path+"/clip.mp4",expected=404)
            assert not await api(member,room+"/replay/clips")
            payload.update(requestId=str(uuid.uuid4()))
            second = await api(member,base+"/save",payload)
            assert (await api(owner,room+"/replay/clips"))[0]["ownerId"] == uid
            await api(owner,room+"/kick",{"userId":uid})
            assert (await api(owner,room+"/status"))["viewers"] == 0
            for path in [manifest,segment,base+"/clips/"+second["clipId"]+"/clip.mp4",room+"/replay/clips"]:
                await api(member,path,expected=403)
            await api(member,room+"/offer/view",{},403)
            await api(member,"/invites/accept",await invitation(),403)
            await api(member,"/api/auth/logout",{})
            assert not await db.redis.exists(sid)
            await api(member,"/api/me",expected=401)
            data = (await api(member,"/api/auth/login",credentials))["data"]
            member.headers["Authorization"]="Bearer "+data["token"]
            assert (await api(member,"/api/me"))["data"]["id"] == uid
            await api(member,room+"/status",expected=403)
            await db.redis.expire("plyt:session:"+digest(data["token"]),0)
            await api(member,"/api/me",expected=401)
            await api(owner,"/api/auth/logout",{})
            await api(owner,manifest,expected=401)
            assert await db.sql("SELECT id FROM plyt_media.broadcasts WHERE id=%s AND ended_at IS NOT NULL",
                                (status["streamId"],))
            print("PASS login, invite expiry/reuse, publish, HLS, clip ownership, kick, logout, Redis TTL")
    finally:
        await pub.close()
        await view.close()
        await runner.cleanup()
        await db.redis.aclose()


async def run():
    async with accounts() as account:
        with tempfile.TemporaryDirectory() as root:
            await asyncio.wait_for(exercise(Path(root),account),60)


if __name__ == "__main__":
    asyncio.run(run())
