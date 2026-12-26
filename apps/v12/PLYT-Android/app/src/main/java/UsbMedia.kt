package com.plyt.mobile

import java.net.*
import okhttp3.*
import okio.ByteString
import okio.ByteString.Companion.toByteString
import kotlin.concurrent.thread

// Bind only to the WebRTC stack's own host candidate, never a server-supplied address.
class UsbMedia(api:Api,id:String,offer:String){
 @Volatile var sent=0;@Volatile var received=0;@Volatile var failure=""
 private val host=offer.lineSequence().map{it.trim().split(" ")}.first{
 it.size>=8&&it[0].startsWith("a=candidate:")&&it[2].equals("udp",true)&&it[7]=="host"&&(it[4].matches(Regex("[0-9.]+"))||(":" in it[4]&&!it[4].startsWith("fe80")))}
 private val ip=InetAddress.getByName(host[4])
 private val udp=DatagramSocket(0,ip).apply{connect(ip,host[5].toInt())}
 private val ws=api.http.newWebSocket(api.mediaRequest(id),object:WebSocketListener(){
 override fun onMessage(webSocket:WebSocket,bytes:ByteString){
 received++;if(bytes.size<=4096)runCatching{udp.send(DatagramPacket(bytes.toByteArray(),bytes.size))}}
 override fun onFailure(webSocket:WebSocket,t:Throwable,response:Response?){failure=t.javaClass.simpleName+" "+response?.code;udp.close()}
 override fun onClosing(webSocket:WebSocket,code:Int,reason:String){udp.close();webSocket.close(1000,null)}
 })
 init{thread(isDaemon=true,name="PLYT USB media"){
 runCatching{val buf=ByteArray(4096)
 while(!udp.isClosed){
 val p=DatagramPacket(buf,buf.size);udp.receive(p);sent++
 if(ws.queueSize()<1024*1024)ws.send(buf.toByteString(0,p.length))}}
 }}
 fun answer(sdp:String):String{
 val local="a=candidate:1 1 udp 2130706431 "+ip.hostAddress+" "+udp.localPort+" typ host"
 var added=false
 return sdp.lineSequence().map{it.trim()}.filter{it.isNotEmpty()}.mapNotNull{
 if(it.startsWith("a=candidate:")){if(added)null else{added=true;local}}else it
 }.joinToString("\r\n",postfix="\r\n")
 }
 fun close(){udp.close();ws.cancel()}
}

