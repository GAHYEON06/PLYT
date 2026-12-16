import {useEffect, useRef, useState, type PointerEvent} from 'react'
import {createRoot} from 'react-dom/client'
import {fit, point, stopCapture, validClip, windowAt, type Point, type RangeMs} from './media.ts'
import './style.css'

function Lab() {
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream|null>(null)
  const url = useRef('')
  const preview = useRef(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('공유할 창이나 로컬 영상 파일을 선택하세요.')
  const [bounds, setBounds] = useState<RangeMs|null>(null)
  const [range, setRange] = useState<RangeMs>({startMs:0,endMs:0})
  const [draw, setDraw] = useState(false)
  const [lines,setLines] = useState<Point[][]>([])
  const pointer = useRef<number|null>(null)
  const [box,setBox] = useState<ReturnType<typeof fit>>(null)

  function resize() {
    const v=video.current!
    setBox(fit(v.clientWidth,v.clientHeight,v.videoWidth,v.videoHeight))
  }
  function release() {
    stopCapture(stream.current)
    stream.current=null
    if(url.current) URL.revokeObjectURL(url.current)
    url.current=''
    preview.current=false
  }
  useEffect(()=>{
    const observer=new ResizeObserver(resize)
    observer.observe(video.current!)
    window.addEventListener('pagehide',reset)
    return ()=>{observer.disconnect();window.removeEventListener('pagehide',reset);release()}
  },[])

  function reset(){
    release()
    const v=video.current!
    v.pause()
    v.srcObject=null
    v.removeAttribute('src')
    v.load()
    pointer.current=null
    setBounds(null);setBox(null);setLines([]);setDraw(false)
    setStatus('미디어 연결을 종료했어요.')
  }

  async function share(){
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setStatus('화면 공유를 지원하는 브라우저에서 localhost 또는 HTTPS로 열어주세요.')
      return
    }
    reset()
    setBusy(true)
    try {
      const s=await navigator.mediaDevices.getDisplayMedia({video:true,audio:true})
      if(!video.current){stopCapture(s);return}
      stream.current=s
      s.getVideoTracks()[0].onended=()=>{if(stream.current===s) reset()}
      const v=video.current
      v.muted=true
      v.srcObject=s
      await v.play()
      if(stream.current===s) setStatus('공유 미리보기 · 소리 트랙 '+(s.getAudioTracks().length?'있음':'없음')+' · 하울링 방지를 위해 음소거')
    } catch {
      reset()
      setStatus('화면 공유가 취소됐거나 권한을 사용할 수 없어요.')
    } finally {setBusy(false)}
  }

  function choose(file: File){
    reset()
    url.current=URL.createObjectURL(file)
    video.current!.muted=false
    video.current!.src=url.current
    setStatus(file.name)
  }
  function loaded(){
    resize()
    const v=video.current!
    if(!url.current || !Number.isFinite(v.duration)) return
    const b=windowAt(Math.floor(v.duration*1000))
    setBounds(b)
    setRange({startMs:Math.max(b.startMs,b.endMs-35000),endMs:b.endMs})
    v.currentTime=b.startMs/1000
  }
  function seek(key:keyof RangeMs,ms:number){
    preview.current=false
    const v=video.current!
    v.pause()
    v.currentTime=ms/1000
    setRange({...range,[key]:ms})
  }
  async function playRange(){
    const v=video.current!
    v.currentTime=range.startMs/1000
    preview.current=true
    try{await v.play()}catch{preview.current=false}
  }
  function sample(e:PointerEvent<SVGSVGElement>){
    const r=e.currentTarget.getBoundingClientRect()
    return point(e.clientX-r.left,e.clientY-r.top,box)
  }
  return <main>
    <header>PLYT　 /　 MEDIA LAB</header>
    <h1>화면 공유와 클립 구간 테스트</h1>
    <p>내 기기에서만 재생합니다. 영상과 그림은 서버로 전송되지 않습니다.</p>
    <section>
      <button disabled={busy} onClick={share}>화면 공유 미리보기</button>
      <label>영상 열기 <input type="file" accept="video/*" disabled={busy}
        onChange={e=>{const file=e.target.files?.[0]; if(file) choose(file); e.target.value=''}}/></label>
      <button disabled={busy} onClick={reset}>종료</button>
    </section>
    <p role="status">{busy?'공유 대상을 선택하세요.':status}</p>
    <div className="stage">
      <video ref={video} playsInline controls={!!bounds && !draw} onLoadedMetadata={loaded} onResize={resize}
        onError={()=>{if(url.current){reset();setStatus('영상을 재생할 수 없어요. 다른 파일을 선택하세요.')}}}
        onTimeUpdate={()=>{
          const v=video.current!
          if(preview.current && v.currentTime*1000>=range.endMs){
            preview.current=false
            v.pause()
            v.currentTime=range.endMs/1000
          }
        }}/>
      {box && <svg style={{pointerEvents:draw?'auto':'none'}}
        onPointerDown={e=>{
          const p=sample(e)
          if(!p || pointer.current!==null) return
          pointer.current=e.pointerId
          e.currentTarget.setPointerCapture(e.pointerId)
          setLines(old=>[...old.slice(-99),[p]])
        }}
        onPointerMove={e=>{
          if(pointer.current!==e.pointerId) return
          const p=sample(e)
          if(p) setLines(old=>old.length?[...old.slice(0,-1),[...old[old.length-1],p]]:old)
        }}
        onLostPointerCapture={()=>pointer.current=null}>
        {lines.map((line,i)=><polyline key={i} stroke="#52f4d0" fill="none" strokeWidth="4" strokeLinecap="round"
          points={line.map(p=>[box.left+p.x*box.width,box.top+p.y*box.height].join(',')).join(' ')}/>)}
      </svg>}
    </div>
    <section>
      <button disabled={!box} aria-pressed={draw} onClick={()=>setDraw(!draw)}>그리기 {draw?'켜짐':'꺼짐'}</button>
      <button disabled={!lines.length} onClick={()=>setLines([])}>그림 지우기</button>
    </section>
    {bounds && <article>
      <h2>클립 미리보기 · {((range.endMs-range.startMs)/1000).toFixed(2)}초</h2>
      <p>파일 끝을 현재 시점으로 가정해 최근 120초 안에서 구간을 선택하세요.</p>
      {(['startMs','endMs'] as const).map(key=><label key={key}>
        {key==='startMs'?'시작':'종료'} {(range[key]/1000).toFixed(2)}초
        <input type="range" min={bounds.startMs} max={bounds.endMs} value={range[key]} step={1}
          onChange={e=>seek(key,Number(e.target.value))}/>
      </label>)}
      <button disabled={!validClip(range,bounds)} onClick={playRange}>선택 구간 재생</button>
      {!validClip(range,bounds) && ' 종료 지점을 시작보다 뒤로 옮겨주세요.'}
    </article>}
  </main>
}
createRoot(document.getElementById('root')!).render(<Lab/>)
