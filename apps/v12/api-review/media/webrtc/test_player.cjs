const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const react = !!process.env.REACT_URL
const url = process.env.REACT_URL || 'http://127.0.0.1:18085/'
const click = (p,name)=>p.getByRole('button',{name,exact:true}).click()
async function login(tab){
  await click(tab,'회원가입')
  await tab.getByPlaceholder('이름',{exact:true}).fill('MediaTest')
  await tab.getByPlaceholder('이메일').fill(crypto.randomUUID()+'@example.test')
  await tab.getByPlaceholder('비밀번호').fill(crypto.randomUUID())
  await click(tab,'가입하기')
  await tab.locator('strong').filter({hasText:'MediaTest'}).first().waitFor()
}
async function run(browser,color){
  const p=await browser.newPage(), q=await browser.newPage()
  for(const tab of [p,q]){
    const label=color+(tab===p?' host':' viewer')
    tab.on('crash',()=>console.error(label,'renderer crashed'))
    tab.on('pageerror',e=>console.error(e.message))
    tab.on('response',r=>{if(r.status()>=400&&r.url().includes('/replay/')) console.error(r.status(),r.url().split('/').pop())})
    await tab.goto(url)
    if(react)await login(tab)
  }
  if(react){
    await click(p,'방 만들기')
    await p.getByRole('button',{name:'보내기',exact:true}).waitFor()
    await click(p,'초대 링크 복사')
    const link=await p.getByLabel('초대 주소').inputValue()
    await q.goto(link)
    await q.getByRole('button',{name:'보내기',exact:true}).waitFor()
  }
  await p.evaluate(color=>{
    navigator.mediaDevices.getDisplayMedia=async()=>{
      const c=document.createElement('canvas')
      c.width=640;c.height=360
      const g=c.getContext('2d')
      setInterval(()=>{g.fillStyle=color;g.fillRect(0,0,640,360);g.fillStyle='white';g.fillText(String(Date.now()),60,60)},40)
      const stream=c.captureStream(25)
      const audio=new AudioContext(), osc=audio.createOscillator(),dest=audio.createMediaStreamDestination()
      osc.connect(dest);osc.start();await audio.resume()
      stream.addTrack(dest.stream.getAudioTracks()[0])
      return stream
    }
  },color)
  if(react)await click(p,'화면 공유 미리보기')
  await click(p,react?(process.env.PLYT_NATIVE?'Windows 송출 및 녹화':'Linux 송출 및 녹화'):'화면 공유 시작')
  if(react){
    await q.getByText(/방송 중 · 시청/).first().waitFor()
    await q.getByText('다시보기와 클립 열기',{exact:true}).click()
  }
  const replay=react?new URL(await q.locator('iframe[title="다시보기와 클립"]').getAttribute('src'),url).href:url+'replay/'
  const status=async()=>await (await q.request.get(replay+'status')).json()
  for(let i=0;i<40&&!(await status()).live;i++)await q.waitForTimeout(500)
  assert((await status()).live)
  await click(q,react?'서버 방송 시청':'방송 시청')
  const f=q.frameLocator('iframe[title="다시보기와 클립"]')
  const check=async(selector,fn)=>{for(let i=0;i<80;i++){
    if(await f.locator(selector).evaluate(fn))return
    await q.waitForTimeout(250)
  }throw Error(selector+' '+await f.locator('body').innerText())}
  if(process.env.LONG_REPLAY){
    const id=(await status()).streamId
    const target=Number(process.env.REPLAY_TARGET_MS || 124000)
    assert(Number.isFinite(target) && target>=124000)
    const deadline=Date.now()+target+55000
    await check('#live',v=>v.currentTime>0)
    const initial=await f.locator('#live').evaluate(v=>v.currentTime)
    if(react){
      // A single failed status poll must not unmount the open player.
      const failed=q.waitForResponse(r=>r.url().endsWith('/rtc/status') && r.status()===503)
      await q.route('**/rtc/status',route=>route.fulfill({status:503,body:'OFFLINE'}),{times:1})
      await failed
      await q.waitForTimeout(600)
      assert.equal(await q.locator('iframe[title="다시보기와 클립"]').count(),1)
    }
    let latest=0
    while(latest<target){
      const s=await status()
      assert(s.live && s.streamId===id && s.recording==='recording',JSON.stringify(s))
      const r=await q.request.get(replay+id+'/window')
      assert.equal(r.status(),200)
      const window=await r.json()
      assert.deepEqual(window.gaps,[])
      assert(window.latestMs>=latest)
      latest=window.latestMs
      console.log('buffer',color,latest,'ms',s.viewers,'viewers')
      assert(Date.now()<deadline,'Recording stalled: '+color+' '+latest)
      if(latest<target)await q.waitForTimeout(5000)
    }
    assert((await f.locator('#live').evaluate(v=>v.currentTime))>initial+5)
  }
  await check('#live',v=>v.currentTime>2&&v.duration>0)
  assert.equal((await status()).viewers,1)
  console.log('live',await status())
  await f.locator('#rewind').click()
  await check('#past',v=>v.currentTime>0.2)
  const times=()=>f.locator('video').evaluateAll(vs=>vs.map(v=>v.currentTime))
  const before=await times()
  await q.waitForTimeout(850)
  const after=await times()
  console.log('PiP',before,after)
  assert(after.every((t,i)=>t>before[i]))
  assert(await f.locator('.pip').isVisible())
  if(process.env.LONG_REPLAY){
    const span=await f.locator('#seek').evaluate(el=>+el.max-+el.min)
    console.log('window ms',span)
    assert.equal(span,120000)
    assert(await f.locator('#seek').evaluate(el=>+el.min>0))
  }
  await f.locator('#seek').press('Home')
  await f.locator('#start').press('Home')
  await f.locator('#end').evaluate(el=>{el.value=+el.min+3000;el.dispatchEvent(new Event('input'))})
  await f.locator('#preview').click()
  await check('#past',v=>v.currentTime>0.1&&v.currentTime<3&&!v.paused)
  await f.locator('#save').click()
  await f.getByText(/저장 완료/).waitFor()
  await f.locator('#back').click()
  assert(!await f.locator('#past').isVisible())
  await check('#live',v=>!v.paused&&!v.classList.contains('pip'))
  await f.locator('#reload').click()
  await check('img:first-child >> nth=0',img=>img.naturalWidth>0)
  await f.locator('#list button').first().click()
  await check('#past',v=>v.currentTime>0.1&&Math.abs(v.duration-3)<0.2)
  // Sample the actual decoded clip, not just the room's metadata.
  const rgb=await f.locator('#past').evaluate(video=>{
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=1
    const context=canvas.getContext('2d')
    context.drawImage(video,0,0,1,1)
    return [...context.getImageData(0,0,1,1).data.slice(0,3)]
  })
  assert(color==='orange'?rgb[0]>190 && rgb[2]<70:rgb[0]<70 && rgb[2]>80, color+' '+rgb)
  console.log('decoded clip',color,rgb)
  const src=await f.locator('#past').evaluate(v=>v.currentSrc)
  const res=await q.request.get(src,{headers:{Range:'bytes=0-99'}})
  assert.equal(res.status(),206)
  assert.equal((await res.body()).length,100)
  const clips=await (await q.request.get(replay+'clips')).json()
  assert.equal(clips.length,1)
  assert.equal(clips[0].streamId,(await status()).streamId)
  console.log('clip OK',color,clips[0].clipId)
  assert(clips[0].mine)
  assert.equal((await p.request.get(src)).status(),401)
  p.once('dialog',d=>d.accept())
  await click(p,'강제 퇴장')
  await q.getByText(/입장 권한이 없거나/).waitFor()
  assert.equal((await q.request.get(src)).status(),401)
  await q.goto(p.url())
  await q.reload()
  await q.getByText(/입장 권한이 없거나/).waitFor()
  console.log('PASS: kicked viewer denied after reload')
  await click(p,react?'서버 송출 종료':'연결 종료')
  await p.getByText(/녹화 완료/).first().waitFor()
  return clips[0].streamId
}
;(async()=>{
  const browser=await chromium.launch({channel:'chrome',args:['--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling','--disable-renderer-backgrounding']})
  try{const ids=await Promise.all((react?["teal","orange"]:["teal"]).map(c=>run(browser,c)));assert.equal(new Set(ids).size,ids.length)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
