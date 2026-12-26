package com.plyt.mobile
import android.app.Instrumentation
import android.content.Intent
import android.os.Bundle
import okhttp3.Request
import android.view.*
import android.widget.*
class MobileTest:Instrumentation(){
 override fun onCreate(args:Bundle?){super.onCreate(args);start()}
 fun say(s:String){sendStatus(0,Bundle().apply{putString("mobile",s)})}
 override fun onStart(){
 var step="launch";var result="OK"
 try{
 val a=startActivitySync(Intent(targetContext,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as MainActivity
 val api=a.api
 
 fun get(path:String,port:Int=5218)=api.http.newCall(Request.Builder().url("http://localhost:$port/$path").build()).execute().use{it.body!!.string()}
 check(get("mobile-test-only")=="isolated-mobile")
 fun waitFor(test:()->Boolean){
 repeat(60){Thread.sleep(250);var ok=false;runOnMainSync{ok=test()};if(ok)return};error("timeout")}
 fun View.hasText(s:String):Boolean=when(this){is TextView->text.toString().contains(s);is ViewGroup->(0 until childCount).any{getChildAt(it).hasText(s)};else->false}
 api.clear();step="register"
 val name="app"+uuid().take(7);val auth=json("email" to "$name@example.invalid","password" to uuid())
 api.call(1,b=J(auth.toString()).put("name",name));api.call(6)
 api.call(2,b=auth);api.call(5);val me=api.call(7)
 val uid=me.obj("user").s("userId")
 say("registration, login, refresh")
 step="social"
 val inv=J(get("invite/$uid",18229))
 val room=api.call(26,inv.s("invitationId"),json("decision" to "accept")).obj("room")
 val host=room.s("ownerId");api.call(72,host,json("following" to true));check(api.all(75).isNotEmpty())
 api.call(30,b=json("userId" to host));api.call(80,b=json("bio" to "mobile"))
 val r=api.call(14,b=json("title" to "Mobile")).obj("room")
 api.call(16,r.s("roomId"),json("title" to "Mobile test"))
 say("profile, follows, DM, room create, edit and invite")
 step="home"
 runOnMainSync{a.enter(me)}
 waitFor{a.root.hasText("인기 클립")}
 step="chat"
 runOnMainSync{a.openRoom(room)}
 waitFor{a.root.hasText("보러 가기")}
 val cid=room.s("conversationId")
 Thread.sleep(1500)
 get("reply",18229)
 waitFor{a.root.hasText("PC reply")}
 api.call(32,cid,json("text" to "Android reply","clientEventId" to uuid()))
 waitFor{a.root.hasText("Android reply")}
 say("WebSocket two-way chat")
 step="player"
 val lid=room.s("liveId");val l=api.call(35,lid)
 runOnMainSync{a.watch(l)}
 waitFor{a.rtc?.connection?.isNotEmpty()==true}
 say("WebRTC signaling")
 step="media"
 Thread.sleep(4500);runOnMainSync{a.rtc?.let{say("status="+it.label+" tracks="+it.tracks+" sent="+it.usb?.sent+" got="+it.usb?.received+" error="+it.usb?.failure)}};waitFor{(a.rtc?.frames?:0)>5};say("WebRTC decoded "+a.rtc?.frames+" frames")
 step="mission"
 api.call(43,lid,json("text" to "test","streamId" to lid))
 api.call(46,lid,json("message" to "hi","streamId" to lid))
 api.call(52,lid,q="?streamId=$lid")
 step="clip"
 val edit=api.call(53,lid,q="?streamId=$lid")
 val end=edit.optLong("anchorMs")
 val job=api.call(55,edit.s("editId"),json("title" to "Android clip","startMs" to end-2500,"endMs" to end,"includeEffects" to true))
 var id=""
 for(i in 1..60){Thread.sleep(500);val j=api.call(56,job.s("jobId"));if(j.has("clipId")){id=j.s("clipId");break};check(j.s("status")!="failed"){j.s("failureCode")}}
 check(id!="");api.call(59,id,json("visibility" to "public"))
 api.call(68,id,json("liked" to true));api.call(70,id,json("text" to "hello"))
 check(api.all(69,id).isNotEmpty());val clips=api.all(66)
 say("mission, cheer, replay, encoding, likes, comments")
 step="playback"
 runOnMainSync{a.openClips(clips,0)}
 waitFor{a.movie?.isPlaying==true}
 say("MP4 playback")
 runOnMainSync{a.show("내 정보")}
 waitFor{a.root.hasText("Android clip")}
 api.call(6)
 }catch(e:Throwable){result=step+" "+e.javaClass.simpleName+" "+e.message?.take(80);say(e.stackTrace.take(4).joinToString())}
 Api(targetContext).clear();finish(if(result=="OK")-1 else 0,Bundle().apply{putString("result",result)})
 }
}



