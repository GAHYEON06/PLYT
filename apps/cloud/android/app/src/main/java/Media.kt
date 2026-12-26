package com.plyt.mobile

import android.app.*
import android.os.*
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.projection.MediaProjection
import org.webrtc.*

class CastService:Service(){
 companion object {var ready:(()->Unit)?=null}
 override fun onBind(i:Intent?)=null
 override fun onStartCommand(i:Intent?,flags:Int,start:Int):Int{
 if(ready==null){stopSelf();return START_NOT_STICKY}
 getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel("stream","라이브",NotificationManager.IMPORTANCE_LOW))
 val open=PendingIntent.getActivity(this,0,Intent(this,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_IMMUTABLE)
 val n=Notification.Builder(this,"stream").setContentTitle("PLYT 화면 공유 중").setContentText("방송으로 돌아가 종료하기").setSmallIcon(android.R.drawable.presence_video_online).setOngoing(true).setContentIntent(open).build()
 if(Build.VERSION.SDK_INT>=29)startForeground(2,n,ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION or (if(i?.getBooleanExtra("mic",false)==true&&Build.VERSION.SDK_INT>=30)ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else 0))
 else startForeground(2,n)
 ready?.invoke();ready=null
 return START_NOT_STICKY}
}
open class Signal:SdpObserver{
 override fun onCreateSuccess(s:SessionDescription){}
 override fun onSetSuccess(){}
 override fun onCreateFailure(error:String){}
 override fun onSetFailure(error:String){}
}
class Media(val a:MainActivity,val lid:String,val sid:String,val screen:Intent?,val mic:Boolean,val renderer:SurfaceViewRenderer,val state:(String)->Unit){
 val egl=EglBase.create()
 var peer:PeerConnection?=null
 var helper:SurfaceTextureHelper?=null;var capture:ScreenCapturerAndroid?=null
 var video:VideoSource?=null;var audio:AudioSource?=null
 var local:VideoTrack?=null;var voice:AudioTrack?=null
 var label="";var tracks=0
 var usb:UsbMedia?=null
 var frameWidth=0;var frameHeight=0
 @Volatile var frames=0
 var closed=false;var sent=false;var connection=""
 val factory:PeerConnectionFactory
 init{
 PeerConnectionFactory.initialize(PeerConnectionFactory.InitializationOptions.builder(a.applicationContext).createInitializationOptions())
 renderer.init(egl.eglBaseContext,null)
 renderer.setScalingType(RendererCommon.ScalingType.SCALE_ASPECT_FIT)
 val options=PeerConnectionFactory.Options()
 if(a.api.relay){options.disableNetworkMonitor=true;options.networkIgnoreMask=0}
 factory=PeerConnectionFactory.builder().setOptions(options).setVideoDecoderFactory(DefaultVideoDecoderFactory(egl.eglBaseContext)).setVideoEncoderFactory(DefaultVideoEncoderFactory(egl.eglBaseContext,true,true)).createPeerConnectionFactory()
 }
 fun ui(f:()->Unit){a.runOnUiThread{if(!closed)f()}}
 var direct:DirectMedia?=null
 fun start(){
 if(BuildConfig.DIRECT){
   if(screen!=null) captureScreen(screen)
   direct=DirectMedia(this).also{it.open()}
   return
 }
 a.call(36,lid){data->
 val servers=data.rows("iceServers").map{x->
 val urls=x.getJSONArray("urls")
 PeerConnection.IceServer.builder(List(urls.length()){urls.getString(it)}).setUsername(x.s("username")).setPassword(x.s("credential")).createIceServer()}
 runCatching{configure(servers)}.onFailure{state("미디어 초기화 실패");a.problem(it)}
 }}
 fun configure(servers:List<PeerConnection.IceServer>){
 val config=PeerConnection.RTCConfiguration(servers)
 config.bundlePolicy=PeerConnection.BundlePolicy.MAXBUNDLE
 config.sdpSemantics=PeerConnection.SdpSemantics.UNIFIED_PLAN
 val p=factory.createPeerConnection(config,object:PeerConnection.Observer{
 override fun onIceCandidate(c:IceCandidate){}
 override fun onIceCandidatesRemoved(c:Array<out IceCandidate>){}
 override fun onIceConnectionReceivingChange(b:Boolean){}
 override fun onIceGatheringChange(s:PeerConnection.IceGatheringState){if(s==PeerConnection.IceGatheringState.COMPLETE)ui{signal()}}
 override fun onIceConnectionChange(s:PeerConnection.IceConnectionState){
 ui{label=s.toString();when(s){
 PeerConnection.IceConnectionState.COMPLETED,PeerConnection.IceConnectionState.CONNECTED->state(if(screen==null)"LIVE" else "송출 중")
 PeerConnection.IceConnectionState.FAILED->state("연결 실패 · 다시 입장하세요")
 PeerConnection.IceConnectionState.DISCONNECTED->state("재연결 중")
 else->Unit}}}
 override fun onSignalingChange(s:PeerConnection.SignalingState){}
 override fun onAddStream(s:MediaStream){}
 override fun onRemoveStream(s:MediaStream){}
 override fun onDataChannel(d:DataChannel){}
 override fun onRenegotiationNeeded(){}
 override fun onAddTrack(r:RtpReceiver,s:Array<out MediaStream>){val t=r.track();if(t is VideoTrack)ui{tracks++;t.addSink(renderer);t.addSink{frame->
 val w=frame.rotatedWidth;val h=frame.rotatedHeight
 if(w>0 && h>0 && (w!=frameWidth||h!=frameHeight)){
 frameWidth=w;frameHeight=h;ui{a.ink?.ratio=w.toFloat()/h}
 }
 frames++
 }}}
 })?:error("WebRTC 초기화 실패")
 peer=p
 if(screen==null){
 val init=RtpTransceiver.RtpTransceiverInit(RtpTransceiver.RtpTransceiverDirection.RECV_ONLY)
 p.addTransceiver(MediaStreamTrack.MediaType.MEDIA_TYPE_VIDEO,init)
 p.addTransceiver(MediaStreamTrack.MediaType.MEDIA_TYPE_AUDIO,init)
 }else{
 captureScreen(screen)
 p.addTrack(local!!,listOf("plyt"))
 voice?.let{p.addTrack(it,listOf("plyt"))}
 }
 p.createOffer(object:Signal(){
 override fun onCreateSuccess(s:SessionDescription){ui{p.setLocalDescription(object:Signal(){
 override fun onSetSuccess(){ui{a.root.postDelayed({if(!closed)signal()},5500)}}
 override fun onSetFailure(error:String){ui{state("방송 설정 실패")}}
 },s)}}
 override fun onCreateFailure(error:String){ui{state("연결 요청 실패")}}
 },MediaConstraints())
 }
 fun captureScreen(screen:Intent){
 val cap=ScreenCapturerAndroid(screen,object:MediaProjection.Callback(){override fun onStop(){ui{a.disconnect();a.show("방")}}
 override fun onCapturedContentVisibilityChanged(isVisible:Boolean){ui{a.overlay.targetVisible(isVisible)}}
 override fun onCapturedContentResize(width:Int,height:Int){
 if(width>0&&height>0)ui{resize(width,height)}
 }})
 capture=cap;val src=factory.createVideoSource(true);video=src
 helper=SurfaceTextureHelper.create("PLYT-Screen",egl.eglBaseContext)
 cap.initialize(helper,a.applicationContext,src.capturerObserver)
 val dm=a.resources.displayMetrics;val scale=1280f/maxOf(dm.widthPixels,dm.heightPixels)
 cap.startCapture((dm.widthPixels*scale).toInt()/2*2,(dm.heightPixels*scale).toInt()/2*2,30)
 local=factory.createVideoTrack("screen",src)
 if(mic){audio=factory.createAudioSource(MediaConstraints());voice=factory.createAudioTrack("mic",audio)}
 }
 fun resize(w:Int,h:Int){
 if(closed||screen==null||w<=0||h<=0)return
 val factor=minOf(1f,1280f/maxOf(w,h))
 val cw=maxOf(2,(w*factor).toInt()/2*2)
 val ch=maxOf(2,(h*factor).toInt()/2*2)
 a.ink?.ratio=cw.toFloat()/ch
 a.ink?.mirror?.invalidate()
 if(frameWidth!=cw || frameHeight!=ch){
    frameWidth=cw;frameHeight=ch
    capture?.changeCaptureFormat(cw,ch,30)
 }
 }
 fun signal(){
 val p=peer?:return;val offer=p.localDescription?:return
 if(sent||closed)return
 sent=true
 a.call(if(screen==null)38 else 37,lid,json("sdp" to offer.description,"streamId" to sid,"drawing" to (screen!=null))){d->
 connection=d.s("connectionId")
 fun applyAnswer(){
 p.setRemoteDescription(object:Signal(){override fun onSetFailure(error:String){ui{state("서버 응답 처리 실패")}}},SessionDescription(SessionDescription.Type.ANSWER,usb?.answer(d.s("sdp"))?:d.s("sdp")))
 }
 if(a.api.relay)a.queue.execute{
 val result=runCatching{UsbMedia(a.api,connection,offer.description)}
 a.runOnUiThread{
 if(closed)result.getOrNull()?.close() else result.fold({usb=it;applyAnswer()},{label=it.javaClass.simpleName;state("미디어 연결 실패 · "+label)})
 }
 }else applyAnswer()
 }}
 fun close(){
 if(closed)return
 closed=true;direct?.close();usb?.close()
 if(screen!=null||connection!="")a.queue.execute{runCatching{if(screen!=null)a.api.call(87,"$lid/$sid")else a.api.call(40,connection)}}
 runCatching{capture?.stopCapture()};capture?.dispose();helper?.dispose()
 peer?.dispose();local?.dispose();voice?.dispose();video?.dispose();audio?.dispose();renderer.release();factory.dispose();egl.release()
 }
}
