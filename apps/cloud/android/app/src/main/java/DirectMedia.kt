package com.plyt.mobile

import okhttp3.*
import org.webrtc.*

class DirectMedia(private val m: Media) {
 private val a=m.a
 private val pub=m.screen!=null
 private var socket:WebSocket?=null
 private val links=mutableMapOf<String,PeerConnection>()
 private var retries=0
 private var relays=emptyList<PeerConnection.IceServer>()
 fun open(){
  if(m.closed)return
  m.state("라이브 연결 중")
  socket=a.api.http.newWebSocket(a.api.socketRequest(),object:WebSocketListener(){
   override fun onOpen(w:WebSocket,r:Response){
    w.send(json("type" to "open","publish" to pub,"liveId" to m.lid,"streamId" to m.sid,
     "drawing" to pub,"token" to a.api.token()).toString())
   }
   override fun onMessage(w:WebSocket,text:String){
    val d=runCatching{J(text)}.getOrNull()?:return
    m.ui{if(w===socket)when(d.s("kind")){
     "ready"->{
      relays=d.rows("iceServers").map{x->
       val urls=x.getJSONArray("urls")
       PeerConnection.IceServer.builder(List(urls.length()){urls.getString(it)}).setUsername(x.s("username")).setPassword(x.s("credential")).createIceServer()
      }
      if(pub)m.state("송출 중")else peer("host",null)}
     "offer"->if(pub)peer(d.s("id"),d.s("sdp"))
     "answer"->if(!pub)links["host"]?.setRemoteDescription(Signal(),SessionDescription(SessionDescription.Type.ANSWER,d.s("sdp")))
     "left"->links.remove(d.s("id"))?.dispose()
     "ended"->if(!pub)w.close(1000,null)
     "error"->m.state("연결 실패 · "+d.s("error"))
    }}
   }
   override fun onClosing(w:WebSocket,code:Int,reason:String){w.close(1000,null)}
   override fun onClosed(w:WebSocket,code:Int,reason:String)=retry(w,code)
   override fun onFailure(w:WebSocket,t:Throwable,r:Response?)=retry(w,0)
  })
 }
 private fun retry(w:WebSocket,code:Int)=m.ui{
  if(w!==socket)return@ui
  close()
  if(code==1008||++retries>4){m.state("라이브 연결 종료");if(pub)a.show("방");return@ui}
  m.state("다시 연결 중")
  a.root.postDelayed({open()},if(pub)600L else 2500L)
 }
 private fun peer(id:String,offer:String?){
  val ice=listOf("stun:stun.l.google.com:19302","stun:stun.cloudflare.com:3478").map{PeerConnection.IceServer.builder(it).createIceServer()}
  val config=PeerConnection.RTCConfiguration(ice+relays).apply{
   sdpSemantics=PeerConnection.SdpSemantics.UNIFIED_PLAN
   bundlePolicy=PeerConnection.BundlePolicy.MAXBUNDLE
  }
  links.remove(id)?.dispose()
  lateinit var pc:PeerConnection
  var sent=false
  fun emit(){
   if(m.closed||sent||links[id]!==pc)return
   val sdp=pc.localDescription?.description?:return
   sent=true
   socket?.send(json("kind" to (if(pub)"answer" else "offer"),"id" to id,"sdp" to sdp).toString())
  }
  pc=m.factory.createPeerConnection(config,object:PeerConnection.Observer{
   override fun onIceCandidate(c:IceCandidate){}
   override fun onIceCandidatesRemoved(c:Array<out IceCandidate>){}
   override fun onIceConnectionReceivingChange(v:Boolean){}
   override fun onIceGatheringChange(s:PeerConnection.IceGatheringState){if(s==PeerConnection.IceGatheringState.COMPLETE)m.ui{emit()}}
   override fun onIceConnectionChange(s:PeerConnection.IceConnectionState){m.ui{
    if(s==PeerConnection.IceConnectionState.CONNECTED||s==PeerConnection.IceConnectionState.COMPLETED){
     retries=0;m.state(if(pub)"송출 중" else "LIVE")
    }else if(s==PeerConnection.IceConnectionState.FAILED&&!pub)m.state("직접 연결 실패 · 네트워크를 확인하세요")
   }}
   override fun onSignalingChange(s:PeerConnection.SignalingState){}
   override fun onAddStream(s:MediaStream){}
   override fun onRemoveStream(s:MediaStream){}
   override fun onDataChannel(d:DataChannel){}
   override fun onRenegotiationNeeded(){}
   override fun onAddTrack(r:RtpReceiver,s:Array<out MediaStream>){
    val track=r.track()
    if(!pub&&track is VideoTrack)m.ui{
     track.addSink(m.renderer)
     track.addSink{f->m.frames++;if(f.rotatedHeight>0&&m.frameWidth!=f.rotatedWidth){
      val ratio=f.rotatedWidth.toFloat()/f.rotatedHeight
      m.frameWidth=f.rotatedWidth;m.ui{a.ink?.ratio=ratio}
     }}
    }
   }
  })?:return
  links[id]=pc
  val create=object:Signal(){
   override fun onCreateSuccess(s:SessionDescription){m.ui{
    if(links[id]===pc)pc.setLocalDescription(object:Signal(){
     override fun onSetSuccess(){m.ui{a.root.postDelayed({emit()},4300)}}
    },s)
   }}
  }
  if(offer==null){
   val recv=RtpTransceiver.RtpTransceiverInit(RtpTransceiver.RtpTransceiverDirection.RECV_ONLY)
   pc.addTransceiver(MediaStreamTrack.MediaType.MEDIA_TYPE_VIDEO,recv)
   pc.addTransceiver(MediaStreamTrack.MediaType.MEDIA_TYPE_AUDIO,recv)
   pc.createOffer(create,MediaConstraints())
  }else pc.setRemoteDescription(object:Signal(){
   override fun onSetSuccess(){m.ui{
    if(links[id]!==pc)return@ui
    m.local?.let{pc.addTrack(it,listOf("plyt"))}
    m.voice?.let{pc.addTrack(it,listOf("plyt"))}
    pc.createAnswer(create,MediaConstraints())
   }}
  },SessionDescription(SessionDescription.Type.OFFER,offer))
 }
 fun close(){
  socket?.close(1000,null);socket=null
  links.values.forEach{it.dispose()};links.clear()
 }
}
