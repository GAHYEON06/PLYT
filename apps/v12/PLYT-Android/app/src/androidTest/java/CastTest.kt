package com.plyt.mobile
import android.app.Instrumentation
import android.content.Intent
import android.os.Bundle
import okhttp3.Request
import android.view.*
import android.widget.*
class CastTest:Instrumentation(){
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
 val room=api.call(14,b=json("title" to "PLYT 비공개 송출 확인")).obj("room")
 runOnMainSync{a.uid=uid;a.openRoom(room)}
 waitFor{a.root.hasText("방송 시작")}
 step="projection"
 runOnMainSync{a.mic=false;a.requestProjection()}
 say("APPROVE NOW")
 for(i in 0..360){Thread.sleep(500);if(a.rtc!=null)break}
 check(a.rtc!=null){"승인 대기 종료"}
 try{
 step="publish"
 waitFor{a.rtc?.connection?.isNotEmpty()==true}
 say("published")
 val l=a.lid;val sid=a.sid
 var recorded=0L
 for(i in 1..35){
 Thread.sleep(500)
 if(i%8==0)say("ICE "+a.rtc?.label+" sent="+a.rtc?.usb?.sent+" got="+a.rtc?.usb?.received)
 val d=runCatching{api.call(52,l,q="?streamId=$sid")}.getOrNull()?:continue
 recorded=d.optLong("latestMs")-d.optLong("earliestMs")
 if(recorded>=1900)break
 }
 check(recorded>=1900){"no replay"}
 say("server recorded "+recorded+" ms")
 }finally{runOnMainSync{a.disconnect();a.show("로그인")}}
 Thread.sleep(1200)
 check(!api.call(15,room.s("roomId")).has("liveId"))
 say("stream stopped")
 api.call(6)
 }catch(e:Throwable){result=step+" "+e.javaClass.simpleName+" "+e.message?.take(80);say(e.stackTrace.take(4).joinToString())}
 Api(targetContext).clear();finish(if(result=="OK")-1 else 0,Bundle().apply{putString("result",result)})
 }
}
