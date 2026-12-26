package com.plyt.mobile
import android.app.Instrumentation
import android.os.Bundle
import java.net.URL
import android.content.Intent

class CastTest:Instrumentation(){
 private var nonce=""
 override fun onCreate(args:Bundle?){nonce=args?.getString("nonce").orEmpty();super.onCreate(args);start()}
 override fun onStart(){
  val result=Bundle()
  var ownsFixture=false
  var stage="launch"
  try{
   val a=startActivitySync(Intent(targetContext,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as MainActivity
   val icon=targetContext.packageManager.getApplicationIcon(targetContext.packageName)
   val bitmap=android.graphics.Bitmap.createBitmap(1024,1024,android.graphics.Bitmap.Config.ARGB_8888)
   icon.setBounds(0,0,1024,1024)
   icon.draw(android.graphics.Canvas(bitmap))
   val runs=(1..1023).count{android.graphics.Color.green(bitmap.getPixel(it,535))>180 && android.graphics.Color.green(bitmap.getPixel(it-1,535))<=180}
   if(!BuildConfig.DIRECT)check(runs>=4){"missing letters"}
   val api=a.api
   check(!api.stored()){"Use an empty test installation"}
   if(BuildConfig.DIRECT){
    stage="QA package"
    check(targetContext.packageName.endsWith(".internet.qa"))
    stage="online coffee"
    runOnMainSync{
      checkNotNull(a.root.findViewWithTag<android.view.View>("login-coffee"))
      val sheet=checkNotNull(a.coffee())
      val view=sheet.window!!.decorView
      check(view.findViewWithTag<android.widget.TextView>("coffee-account").text.toString()==BuildConfig.ACCOUNT && sheet.isShowing)
      check(view.findViewWithTag<android.widget.TextView>("coffee-copy").isClickable)
      sheet.dismiss()
    }
    result.putString("coffee","PASS")
    if(nonce=="coffee"){runOnMainSync{a.finish()};finish(0,result);return}
    stage="online login"
    val fixture=java.io.File(targetContext.filesDir,"test.json")
    val data=J(fixture.readText())
    fixture.delete()
    check(data.s("email").matches(Regex("plyt-test-[a-z0-9-]+@example[.]com")))
    ownsFixture=true
    val me=api.call(2,b=json("email" to data.s("email"),"password" to data.s("password"))).obj("me")
    check(me.obj("user").s("userId")==data.s("uid"))
    stage="online refresh"
    api.call(5)
    val id=data.s("room")
    stage="online chat"
    check(api.call(31,id).rows().any{it.s("text")=="cloud test"})
    api.call(32,id,json("text" to "from phone","clientEventId" to uuid()))
    stage="online live"
    val live=api.call(35,data.s("live"))
    runOnMainSync{a.enter(me); checkNotNull(a.root.findViewWithTag<android.view.View>("coffee-button"));a.watch(live)}
    for(i in 0..95){Thread.sleep(250);if((a.rtc?.frames?:0)>5)break}
    result.putString("media","frames="+a.rtc?.frames+" width="+a.rtc?.frameWidth)
    check((a.rtc?.frames?:0)>5)
    runOnMainSync{a.disconnect()}
    stage="online logout"
    api.call(6)
    check(!api.stored())
    runOnMainSync{a.finish()}
    result.putString("result","PASS")
    finish(0,result)
    return
   }
   stage="coffee"
   runOnMainSync {
    val sheet=checkNotNull(a.coffee())
    val number=sheet.window!!.decorView.findViewWithTag<android.widget.TextView>("coffee-account")
    check(number.text.toString()==BuildConfig.ACCOUNT && sheet.isShowing)
    sheet.dismiss()
   }
   stage="login"
   val x=J(URL("http://127.0.0.1:18415/$nonce").readText())
   ownsFixture=true
   val me=api.call(2,b=json("email" to x.s("email"),"password" to x.s("password"))).obj("me")
   stage="profile"
   check(me.optBoolean("needsProfile"))
   runOnMainSync{
    a.enter(me)
    check(a.page=="프로필 설정")
    a.root.findViewWithTag<android.widget.EditText>("nickname").setText(x.s("name"))
   }
   Thread.sleep(1300)
   runOnMainSync{a.root.findViewWithTag<android.view.View>("start-profile").performClick()}
   for(i in 0..80){Thread.sleep(250);if(a.uid.isNotBlank())break}
   check(a.uid==x.s("userId"))
   runOnMainSync{a.disconnect()}
   stage="session"
   api.call(5)
   check(api.call(7).obj("user").s("userId")==x.s("userId"))
   stage="room"
   val id=x.s("room")
   api.call(25,b=json("token" to x.s("invite")))
   val room=api.call(15,id)
   check(room.s("roomId")==id)
   check(api.call(31,id).rows().any{it.s("text")=="from web"})
   stage="message"
   api.call(32,id,json("clientEventId" to uuid(),"text" to "from android"))
   check(api.call(31,id).rows().any{it.s("text")=="from android"})
   stage="dialog"
   runOnMainSync{
    val panel=PlytDialog(a).heading("대화방").setItems(arrayOf("초대","알림 설정")){_,_->}.present()
    check(panel.isShowing)
    panel.dismiss()
   }
   stage="sidebar"
   lateinit var drawer:android.app.Dialog
   runOnMainSync{
    a.room=room
    a.page="방"
    check(a.root.findViewWithTag<android.view.View>("coffee-button")!=null)
    drawer=a.channelDrawer()
   }
   var loaded=false
   for(i in 0..80){
    Thread.sleep(250)
    runOnMainSync{
      val view=drawer.window!!.decorView
      loaded=view.findViewWithTag<android.view.View>("channel-live")!=null &&
        (view.findViewWithTag<android.view.ViewGroup>("channel-members")?.childCount?:0)>=4
    }
    if(loaded)break
   }
   runOnMainSync{drawer.dismiss()}
   check(loaded)
   stage="watch"
   val live=api.call(35,x.s("liveId"))
   runOnMainSync{a.uid=x.s("userId");a.watch(live)}
   for(i in 0..120){Thread.sleep(250);if((a.rtc?.frames?:0)>5)break}
   val frames=a.rtc?.frames?:0
   result.putString("video","frames="+frames+" state="+a.rtc?.label+" usb="+a.rtc?.usb?.received)
   check(frames>5)
   stage="overlay events"
   Thread.sleep(1800)
   api.call(46,a.lid,json("streamId" to a.sid,"message" to "응원해요"))
   val stroke=json("streamId" to a.sid,"liveId" to a.lid,"strokeId" to uuid(),"width" to 6,"color" to "#FFFF68",
     "points" to org.json.JSONArray().put(json("x" to .2,"y" to .2)).put(json("x" to .8,"y" to .8)))
   runOnMainSync{checkNotNull(a.socket).sendEvent("drawing.stroke",stroke)}
   check(URL("http://127.0.0.1:18415/$nonce/events").readText()=="ok")
   var visible=false
   for(i in 0..60){
    Thread.sleep(150)
    runOnMainSync{
     val ink=checkNotNull(a.ink)
     visible=ink.strokes.isNotEmpty() && ink.messageCount>=2
     if(visible){
       bitmap.eraseColor(0)
       if(ink.width==0||ink.height==0)ink.layout(0,0,800,500)
       a.casting=true
       try{
         ink.draw(android.graphics.Canvas(bitmap).apply{scale(1024f/ink.width,1024f/ink.height)})
         check(android.graphics.Color.alpha(bitmap.getPixel(512,512))==0)
       }finally{a.casting=false}
       ink.render(android.graphics.Canvas(bitmap),android.graphics.RectF(0f,0f,1024f,1024f),1024,1024)
       check(android.graphics.Color.alpha(bitmap.getPixel(512,512))>0)
     }
    }
    if(visible)break
   }
   if(!visible)result.putString("counts","strokes="+a.ink?.strokes?.size+" cards="+a.ink?.messageCount)
   check(visible)
   result.putString("overlay","publisher preview clear, message cheer and stroke rendered")
   stage="phone stroke"
   runOnMainSync{
     val ink=checkNotNull(a.ink)
     if(ink.width==0||ink.height==0)ink.layout(0,0,800,500)
     ink.drawing=true
     for(i in 0..320){
        val action=if(i==0)0 else if(i==320)1 else 2
        val event=android.view.MotionEvent.obtain(0L,i.toLong(),action,ink.width*(.4f+i/1600f),ink.height*.6f,0)
        ink.onTouchEvent(event);event.recycle()
     }
   }
   Thread.sleep(900)
   runOnMainSync{
     a.show("내 정보")
     check(a.root.findViewWithTag<android.view.View>("profile-logout")!=null)
   }
   Thread.sleep(1600)
   stage="logout"
   api.call(6)
   check(!api.stored())
   runOnMainSync{a.finish()}
   result.putString("result","PASS")
  }catch(e:Throwable){if(ownsFixture)Api(targetContext).clear();result.putString("result","FAIL "+stage+" "+e.javaClass.simpleName)}
  finish(0,result)
 }
}
