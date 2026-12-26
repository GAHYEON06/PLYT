"""Loopback gateway. Supabase authenticates users and authorizes every media request."""
import json, sys, subprocess
import asyncio, base64, io, os, re, secrets, tempfile, time, uuid, shutil, datetime
from pathlib import Path
import aiohttp
from aiohttp import web
from aiortc import RTCPeerConnection, RTCConfiguration, RTCSessionDescription
from aiortc.contrib.media import MediaRelay, MediaRecorder
from PIL import Image

root=Path(__file__).resolve().parents[1]
for line in (root/'frontend/.env.local').read_text(encoding='utf-8-sig').splitlines():
    if '=' in line:
        k,v=line.split('=',1)
        os.environ.setdefault(k,v.strip().strip('"'))
URL=os.environ['VITE_SUPABASE_URL'].rstrip('/')
assert URL=='https://tlztstoqrouyffmikjgq.supabase.co'
KEY=os.environ['VITE_SUPABASE_PUBLISHABLE_KEY']
ADMIN=os.environ['SUPABASE_SERVICE_ROLE_KEY']
assert ADMIN.startswith('sb_secret_')
bucket='/storage/v1/object/plyt13-private/'
tmp=tempfile.TemporaryDirectory(prefix='plyt-')
os.chdir(tmp.name)
work=Path('.')
peers={}
streams={}
links={}
edits={}
jobs={}
tasks=set()

def background(coro):
    t=asyncio.create_task(coro)
    tasks.add(t)
    t.add_done_callback(tasks.discard)
    return t

class Fault(Exception): pass
async def remote(path,token=None,payload=None,method='POST',raw=None,mime=None):
    headers={'apikey':KEY if token else ADMIN}
    if token:headers['Authorization']='Bearer '+token
    if mime:headers['Content-Type']=mime
    async with http.request(method,URL+path,headers=headers,json=payload,data=raw,allow_redirects=False) as res:
        if res.status>=300:
            try: why=(await res.json()).get('message','')
            except Exception:why=''
            raise Fault(why if re.fullmatch('[A-Z_]{2,45}',why) else 'UPSTREAM_'+str(res.status))
        if method=='GET' and path.startswith(bucket):return await res.read()
        return await res.json(content_type=None) if res.status!=204 else {}
async def rpc(token,op,p):
    if not token:raise Fault('LOGIN_REQUIRED')
    return await remote('/rest/v1/rpc/plyt_api',token,{'op':op,'p':p})
async def worker(task,extra=False,**p):
    return await remote('/rest/v1/rpc/plyt_'+('extra' if extra else 'worker'),payload={'task':task,'p':p})
def opaque(data,ttl=180):
    code=secrets.token_urlsafe(24)
    links[code]=(time.time()+ttl,data)
    return '/cloud/get/'+code
async def identity(token):
    if not token:raise Fault('LOGIN_REQUIRED')
    return await remote('/auth/v1/user',token,method='GET')
def jpeg(raw):
    im=Image.open(io.BytesIO(raw),formats=['JPEG','PNG','WEBP'])
    if im.width*im.height>12000000:raise Fault('IMAGE_TOO_LARGE')
    im.thumbnail((1024,1024))
    out=io.BytesIO()
    im.convert('RGB').save(out,'JPEG',quality=88)
    return out.getvalue()
async def save(name,data,mime):
    await remote(bucket+name,raw=data,mime=mime)
async def discard(name):
    await remote('/storage/v1/object/plyt13-private',payload={'prefixes':[name]},method='DELETE')
async def upload(req,token,u,op):
    form=await req.post()
    f=form['file']
    buf=f.file.read(2000001)
    if not 0<len(buf)<=2000000:raise Fault('FILE_SIZE')
    name=u+'/'+uuid.uuid4().hex
    if op==47:
        buf=await asyncio.to_thread(jpeg,buf)
        asset=await rpc(token,47,{'usage':form['usage']})
        name+='.jpg'
        await save(name,buf,'image/jpeg')
        try:await worker('asset',id=asset['id'],status='approved',objectKey=name)
        except Exception:
            await discard(name)
            raise
        return dict(asset,status='approved')
    r=str(uuid.UUID(form['conversationId']))
    await rpc(token,31,{'conversationId':r,'limit':1})
    await save(name,buf,'application/octet-stream')
    try:return await worker('file',roomId=r,userId=u,objectKey=name,bytes=len(buf),filename=Path(f.filename).name[:160])
    except Exception:
        await discard(name)
        raise

async def close(cid):
    a=peers.pop(cid,None)
    if not a:return
    stop_overlay(a)
    if a.get('usb'):a['usb'].close()
    try:await a['pc'].close()
    finally:
        if streams.get(a['sid']) is a:
            streams.pop(a['sid'],None)
            if a.get('rec'):
                try:await a['rec'].stop()
                except Exception:pass
            for other,b in list(peers.items()):
                if b['sid']==a['sid']:await close(other)
            shutil.rmtree(a['path'],ignore_errors=True)
        try:await rpc(a['token'],40,{'connectionId':cid})
        except Fault:pass

from aiortc import RTCIceCandidate
from aiohttp import WSMsgType
def offer(sdp):
    return "".join(line for line in sdp.splitlines(True)
                   if not line.startswith(("a=candidate:", "a=end-of-candidates")))

class UsbPeer(asyncio.DatagramProtocol):
    def __init__(self):
        self.out = asyncio.Queue(128)
        self.transport = None
        self.ws = None

    def datagram_received(self, data, addr):
        if not self.out.full() and len(data) <= 4096:
            self.out.put_nowait(data)

    async def attach(self, pc):
        # Only the server's own bound ICE host socket is reachable.
        candidate = next(c for c in pc.getTransceivers()[0].receiver.transport
                         .transport.iceGatherer.getLocalCandidates()
                         if c.type == "host" and c.protocol == "udp" and ":" not in c.ip)
        self.transport, _ = await asyncio.get_running_loop().create_datagram_endpoint(
            lambda: self, local_addr=(candidate.ip, 0), remote_addr=(candidate.ip, candidate.port))
        ip, port = self.transport.get_extra_info("sockname")
        await pc.addIceCandidate(RTCIceCandidate(component=1, foundation="1", ip=ip,
            port=port, priority=2130706431, protocol="udp", type="host", sdpMLineIndex=0))
        await pc.addIceCandidate(None)

    def close(self):
        if self.transport:
            self.transport.close()
        if self.ws:
            asyncio.create_task(self.ws.close())

async def media_usb(req):
    item=peers.get(req.match_info["cid"],{})
    relay=item.get('usb')
    if not relay or relay.ws is not None or req.headers.get('Authorization')!='Bearer '+item['token']: raise web.HTTPForbidden()
    ws = web.WebSocketResponse(max_msg_size=4096, heartbeat=20, compress=False)
    relay.ws = ws
    await ws.prepare(req)
    async def send():
        while not ws.closed:
            await ws.send_bytes(await relay.out.get())
    task = asyncio.create_task(send())
    try:
        async for msg in ws:
            if msg.type != WSMsgType.BINARY:
                break
            relay.transport.sendto(msg.data)
    finally:
        task.cancel()
        await ws.close()
    return ws


async def negotiate(token,u,op,p):
    if len(p['sdp'])>50000:raise Fault('INVALID_SDP')
    if p.get("usb"):p["sdp"]=offer(p["sdp"])
    # Limit remote ICE candidates to the local testing network.
    import ipaddress
    for line in p['sdp'].splitlines():
        if line.startswith('a=candidate:'):
            host=line.split()[4]
            if not host.endswith('.local') and not ipaddress.ip_address(host).is_private:
                raise Fault('LOCAL_ICE_ONLY')
    info=await rpc(token,op,{'liveId':p['liveId'],'streamId':p['streamId']})
    cid,sid=info['connectionId'],info['streamId']
    pc=RTCPeerConnection(RTCConfiguration(iceServers=[]))
    a=peers[cid]=dict(pc=pc,sid=sid,token=token,u=u,path=work/cid,live=p['liveId'],tracks={},relay=MediaRelay(),since=time.time())
    @pc.on('connectionstatechange')
    async def changed():
        if pc.connectionState in ('failed','closed'):background(close(cid))
        if pc.connectionState=='connected' and cid in peers:
            try:
                if op==37:
                    first=a['relay'].subscribe(a['tracks']['video'])
                    await asyncio.wait_for(first.recv(),12)
                    first.stop()
                    if cid not in peers:return
                    await a['rec'].start()
                    streams[sid]=a
                await worker('connected',id=cid)
                a['connected']=True
                if op==37 and p.get('drawing') is True:
                    try:await rpc(token,51,dict(liveId=a['live'],streamId=sid,enabled=True))
                    except Fault:pass
            except Exception:await close(cid)
    try:
        await pc.setRemoteDescription(RTCSessionDescription(sdp=p['sdp'],type='offer'))
        if op==37:
            a['path'].mkdir()
            rec=a['rec']=MediaRecorder(str(a['path']/'index.m3u8'),format='hls',options={'hls_time':'2','hls_list_size':'70','hls_flags':'delete_segments+temp_file','hls_segment_filename':str(a['path']/'part%d.ts')})
            for tr in pc.getTransceivers():
                track=tr.receiver.track
                if track:
                    a['tracks'][track.kind]=track
                    rec.addTrack(a['relay'].subscribe(track,buffered=False))
            for ctx in rec._MediaRecorder__tracks.values():
                if ctx.stream.type=='video':
                    ctx.stream.gop_size=36
                    ctx.stream.options={'preset':'ultrafast','tune':'zerolatency'}
            if 'video' not in a['tracks']:raise Fault('NO_VIDEO')
        else:
            src=streams.get(sid)
            if not src:raise Fault('NO_PUBLISHER')
            for track in src['tracks'].values():pc.addTrack(src['relay'].subscribe(track,buffered=False))
        await pc.setLocalDescription(await pc.createAnswer())
        if p.get("usb"):
            a["usb"]=UsbPeer()
            await a["usb"].attach(pc)
        return dict(info,sdp=pc.localDescription.sdp,type='answer')
    except Exception:
        await close(cid)
        raise

def read_parts(a):
    file=a['path']/'index.m3u8'
    if not file.exists():raise Fault('RECORDING_WARMUP')
    data=file.read_text()
    parts=re.findall(r'#EXTINF:([0-9.]+),[^\n]*\n([^\n]+)',data)
    if not parts:raise Fault('RECORDING_WARMUP')
    history=a.setdefault('history',{})
    for duration,name in parts:history[Path(name.strip()).name]=float(duration)
    total=sum(history.values())
    items=[]
    for duration,name in reversed(parts):
        items.insert(0,(float(duration),a['path']/Path(name.strip()).name))
        if sum(i[0] for i in items)>=120:break
    return round(total*1000),items

async def window(token,u,op,p):
    sid=p['streamId']
    live=await rpc(token,35,{'liveId':p['liveId']})
    if not any(t['id']==sid for t in live['streams']):raise Fault('STREAM_NOT_FOUND')
    a=streams.get(sid)
    if not a:raise Fault('NO_PUBLISHER')
    end,parts=read_parts(a)
    await worker('recording',id=sid,endMs=end)
    result=await rpc(token,op,p)
    origin=end-round(sum(d for d,_ in parts)*1000)
    if op==53:
        folder=work/result['id']
        folder.mkdir()
        for _,path in parts:shutil.copyfile(path,folder/path.name)
        parts=[(d,folder/path.name) for d,path in parts]
        edits[result['id']]=(time.time()+600,folder,origin,u)
    address=opaque(dict(parts=parts,token=token,live=p['liveId'],sid=sid),600 if op==53 else 180)
    return dict(editId=result.get('id'),streamId=sid,originMs=origin,earliestMs=max(origin,end-120000),latestMs=end,anchorMs=end,expiresAt=result.get('expires'),gaps=[],playlistUrl=address+'/index.m3u8')
async def media(req):
    until,p=links.get(req.match_info['code'],(0,None))
    if until<time.time():raise web.HTTPGone()
    name=req.match_info['name']
    if 'parts' in p:
        snap=await rpc(p['token'],35,{'liveId':p['live']})
        if not any(t['id']==p['sid'] for t in snap['streams']):raise web.HTTPForbidden()
        if name=='index.m3u8':
            lines=['#EXTM3U','#EXT-X-VERSION:3','#EXT-X-TARGETDURATION:'+str(1+int(max(d for d,_ in p['parts']))),'#EXT-X-PLAYLIST-TYPE:VOD']
            for d,path in p['parts']:lines.extend([f'#EXTINF:{d},',path.name])
            return web.Response(text='\n'.join(lines+['#EXT-X-ENDLIST','']),content_type='application/vnd.apple.mpegurl')
        for _,path in p['parts']:
            if path.name==name and path.exists():return web.Response(body=path.read_bytes(),content_type='video/mp2t')
        raise web.HTTPNotFound()
    if 'asset' in p:
        key=(await worker('asset',True,userId=p['uid'],id=p['asset']))['key']
        return web.Response(body=await remote(bucket+key,method='GET'),content_type='image/jpeg')
    key=(await worker('resolve',**p))['objectKey']
    data=await remote(bucket+key,method='GET')
    start,end=0,len(data)-1
    headers={'Accept-Ranges':'bytes'}
    match=re.fullmatch(r'bytes=(\d+)-(\d*)',req.headers.get('Range',''))
    if match:
        start=int(match[1]);end=min(end,int(match[2] or end))
        if start>end:raise web.HTTPRequestRangeNotSatisfiable()
        headers['Content-Range']=f'bytes {start}-{end}/{len(data)}'
    return web.Response(body=data[start:end+1],headers=headers,status=206 if match else 200,content_type='video/mp4')

async def encode(job):
    jid=job['id']
    try:
        _,folder,origin,owner=edits[job['edit']]
        if owner!=job['actor']:raise Fault('EDIT_OWNER')
        src=folder/(jid+'.ts')
        with src.open('wb') as out:
            for f in sorted(folder.glob('part*.ts'),key=lambda x:int(x.stem[4:])):out.write(f.read_bytes())
        mp4=folder/(jid+'.mp4')
        proc=await asyncio.create_subprocess_exec('ffmpeg','-loglevel','error','-nostdin','-y','-i',str(src),'-ss',str((job['start_ms']-origin)/1000),'-t',str((job['end_ms']-job['start_ms'])/1000),'-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',str(mp4))
        if await proc.wait() or mp4.stat().st_size>49000000:raise Fault('ENCODE')
        key=owner+'/'+jid+'.mp4'
        await save(key,mp4.read_bytes(),'video/mp4')
        await worker('ready',id=jid,objectKey=key)
    except Exception:
        await worker('failed',id=jid,failureCode='ENCODING_FAILED')
async def process():
    async with lock:
        while True:
            job=await worker('claim')
            if not job:return
            await encode(job)

def stop_overlay(a):
    task=a.pop("overlay_task",None)
    if task:task.cancel()
    proc=a.pop("overlay",None)
    if proc and proc.returncode is None:
        proc.stdin.close()
        background(proc.wait())

async def observe_overlay(a,proc):
    while a.get("overlay") is proc:
        data=await proc.stdout.readline()
        if not data:break
        if a.get("overlay") is proc:
            a["overlay_state"]=json.loads(data)

async def feed_overlay(a,proc,room,cursor):
    names={}
    token=a['token']
    async def send(data):
        proc.stdin.write(json.dumps(data,ensure_ascii=False).encode("utf-8")+b"\n")
        await proc.stdin.drain()
    try:
        while proc.returncode is None and streams.get(a['sid']) is a:
            rows=await rpc(token,100,dict(roomId=room,after=cursor,limit=50))
            for e in rows:
                cursor=e['id']
                d=e['data']
                if e.get("room")!=room or d.get("streamId",a["sid"])!=a["sid"]:continue
                k=e['kind']
                if k=='drawing.created':
                    at=datetime.datetime.fromisoformat(e["created"].replace("Z","+00:00")).timestamp()
                    ttl=min(30,at+30-time.time())
                    if ttl>0:
                        await send(dict(type="stroke",id=d["strokeId"],ttl=ttl,color=d["color"],width=float(d["width"]),
                            points=[dict(x=float(v["x"]),y=float(v["y"])) for v in d["points"]]))
                elif k=='drawing.removed':await send(dict(type="remove",id=d['strokeId']))
                elif k=='drawing.cleared':await send(dict(type="clear"))
                elif k=='cheer.created' or (k=='message.created' and d.get("kind")=="text"):
                    actor=d["actor"]
                    if actor not in names:
                        try:names[actor]=(await rpc(token,78,dict(userId=actor)))["name"]
                        except Fault:continue
                    await send(dict(type="cheer" if k=="cheer.created" else "text",author=names[actor],
                        text=" ".join((d.get("body") or "응원합니다!").split())[:100]))
            await send(dict(type="pulse"))
            await asyncio.sleep(.45 if len(rows)<50 else .04)
    except (Fault, OSError, asyncio.TimeoutError, aiohttp.ClientError):
        pass
    finally:
        if a.get("overlay") is proc:
            a.pop("overlay",None)
            a.pop("overlay_task",None)
        proc.stdin.close()
        await proc.wait()

async def desktop_overlay(req,u,token,p):
    if sys.platform!="win32" or req.headers.get('Origin') not in ('http://127.0.0.1:5193','http://localhost:5193'):
        raise Fault("LOCAL_WINDOWS_ONLY")
    a=streams.get(p.get('streamId'))
    if not a or a["u"]!=u or a.get("usb") or not a.get("connected"):raise Fault("NOT_PUBLISHER")
    mode=p.get("mode")
    if mode=="status":
        proc=a.get("overlay")
        active=proc is not None and proc.returncode is None
        if active and p.get("ratio"):
            ratio=min(10,max(.1,float(p["ratio"])))
            if abs(a.get("overlay_ratio",0)-ratio)>.002:
                a["overlay_ratio"]=ratio
                proc.stdin.write(json.dumps(dict(type="ratio",value=ratio)).encode()+b"\n")
                await proc.stdin.drain()
        return dict(enabled=active,**(a.get("overlay_state",{}) if active else {}))
    if mode=="off":
        stop_overlay(a)
        return {"enabled":False}
    if mode not in ("window","screen","browser"):raise Fault("INVALID_MODE")
    if a.get("starting_overlay"):raise Fault("BUSY")
    a['starting_overlay']=True
    proc=None
    try:
        room=(await rpc(token,35,{'liveId':a["live"]}))["room"]
        cursor=(await rpc(token,106,dict(roomId=room)))['after']
        stop_overlay(a)
        proc=await asyncio.create_subprocess_exec(sys.executable,"-B",str(root/"server"/"overlay.py"),mode,
            str(float(p["ratio"])),stdin=asyncio.subprocess.PIPE,stdout=asyncio.subprocess.PIPE,
            creationflags=subprocess.CREATE_NO_WINDOW)
        status=(await asyncio.wait_for(proc.stdout.readline(),6)).strip()
        if status==b"choose-target":raise Fault("CHOOSE_TARGET")
        if status!=b"ready" or streams.get(a["sid"]) is not a:
            raise Fault("OVERLAY_UNAVAILABLE")
        a['overlay']=proc
        a['overlay_state']={}
        a["overlay_ratio"]=float(p["ratio"])
        background(observe_overlay(a,proc))
        a['overlay_task']=background(feed_overlay(a,proc,room,cursor))
        return {"enabled":True}
    finally:
        a["starting_overlay"]=False
        if proc and a.get("overlay") is not proc:proc.stdin.close()

async def api(req):
    op=int(req.match_info['op'])
    token=req.headers.get('Authorization','').removeprefix('Bearer ')
    if op==64:
        p=await req.json()
        item=await remote('/rest/v1/rpc/plyt_api',token or None,{'op':64,'p':{'token':p['token']}}) if token else await public_share(p['token'])
        return web.json_response(dict(clip=item,playbackUrl=opaque({'token':p['token']})+'/video.mp4'))
    user=await identity(token)
    u=user['id']
    if op in (32,47):return web.json_response(await upload(req,token,u,op))
    p=await req.json()
    if op==107:result=await desktop_overlay(req,u,token,p)
    elif op in (37,38):result=await negotiate(token,u,op,p)
    elif op==40:
        cid=p['connectionId']
        if cid in peers and peers[cid]['u']==u:await close(cid)
        result=await rpc(token,40,p)
    elif op in (52,53):result=await window(token,u,op,p)
    elif op in (55,57):
        if op==55 and p['editId'] not in edits:raise Fault('EDIT_EXPIRED')
        result=await rpc(token,op,p)
        background(process())
    elif op==67:
        item=await rpc(token,67,p)
        result=dict(clip=item,playbackUrl=opaque(dict(userId=u,clipId=item['id'],roomId=p.get('roomId')) )+'/video.mp4')
    elif op==113:
        # The identity comes from the bearer token, never the client payload.
        removed=await remote('/rest/v1/rpc/plyt_remove_attachment',payload={
            'sender':u,'conversation':p['conversationId'],'attachment':p['fileId']})
        await discard(removed['objectKey'])
        result={'done':True}
    elif op==31:
        await rpc(token,31,p)
        key=(await worker('resolve',userId=u,roomId=p['conversationId'],fileId=p['fileId']))['objectKey']
        result=dict(content=base64.b64encode(await remote(bucket+key,method='GET')).decode())
    elif op==48:
        result={'url':opaque(dict(uid=u,asset=str(uuid.UUID(p['assetId']))),1800)+'/asset.jpg'}
    elif op==60:
        key=(await worker('resolve',userId=u,clipId=p['clipId']))['objectKey']
        result=await rpc(token,60,p)
        await discard(key)
    elif op==90:
        stamp=datetime.datetime.fromisoformat(user['last_sign_in_at'].replace('Z','+00:00')).timestamp()
        if p.get('confirmUserId')!=u or time.time()-stamp>300:raise Fault('RELOGIN_REQUIRED')
        await worker('retire',True,userId=u)
        await remote('/auth/v1/admin/users/'+u,method='PUT',payload={'ban_duration':'876000h'})
        result={'done':True}
    else:raise web.HTTPNotFound()
    return web.json_response(result)

async def public_share(token):
    async with http.post(URL+'/rest/v1/rpc/plyt_api',headers={'apikey':KEY},json={'op':64,'p':{'token':token}}) as res:
        if not res.ok:raise Fault('NOT_FOUND')
        return await res.json()

async def sweep():
    while True:
        await asyncio.sleep(4)
        for code,(expiry,_) in list(links.items()):
            if expiry<time.time():links.pop(code,None)
        for eid,(expiry,folder,_,_) in list(edits.items()):
            if expiry<time.time() and not lock.locked():
                shutil.rmtree(folder,ignore_errors=True)
                edits.pop(eid,None)
        for cid,a in list(peers.items()):
            try:
                if a.get('connected'):await worker('access',True,userId=a['u'],id=cid)
                elif time.time()-a['since']>30:await close(cid)
            except Exception:await close(cid)

@web.middleware
async def safe(req,handler):
    try:
        if req.headers.get('Sec-Fetch-Site')=='cross-site':raise web.HTTPForbidden()
        resp=await handler(req)
    except Fault as e:resp=web.json_response({'error':str(e)},status=403)
    except web.HTTPException:raise
    except Exception as e:
        print('Gateway error:',type(e).__name__,flush=True)
        resp=web.json_response({'error':'MEDIA_REQUEST_FAILED'},status=400)
    resp.headers['Cache-Control']='private, no-store'
    resp.headers['X-Content-Type-Options']='nosniff'
    return resp
async def startup(app):
    global http,lock
    lock=asyncio.Lock()
    http=aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=40))
    background(sweep())
    yield
    for cid in list(peers):await close(cid)
    for t in list(tasks):t.cancel()
    await http.close()

if __name__=='__main__':
    app=web.Application(client_max_size=2100000,middlewares=[safe])
    app.cleanup_ctx.append(startup)
    app.router.add_get('/mobile/{cid}',media_usb)
    app.router.add_post('/cloud/{op}',api)
    app.router.add_get('/cloud/get/{code}/{name}',media)
    web.run_app(app,host='127.0.0.1',port=18413,access_log=None)
