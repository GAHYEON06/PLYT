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
  var stage="launch"
  try{
   val a=startActivitySync(Intent(targetContext,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) as MainActivity
   val icon=targetContext.packageManager.getApplicationIcon(targetContext.packageName)
   val bitmap=android.graphics.Bitmap.createBitmap(1024,1024,android.graphics.Bitmap.Config.ARGB_8888)
   icon.setBounds(0,0,1024,1024)
   icon.draw(android.graphics.Canvas(bitmap))
   val runs=(1..1023).count{android.graphics.Color.green(bitmap.getPixel(it,535))>180 && android.graphics.Color.green(bitmap.getPixel(it-1,535))<=180}
   check(runs>=4){"missing letters"}
   val api=a.api
   check(!api.stored()){"Use an empty test installation"}
   stage="coffee"
   runOnMainSync {
    val sheet=checkNotNull(a.coffee())
    val number=sheet.window!!.decorView.findViewWithTag<android.widget.TextView>("coffee-account")
    check(number.text.toString()==BuildConfig.ACCOUNT && sheet.isShowing)
    sheet.dismiss()
   }
   stage="login"
   val x=J(URL("http://127.0.0.1:18415/$nonce").readText())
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
   runOnMainSync{a.disconnect()}
   check(frames>5)
   stage="logout"
   api.call(6)
   runOnMainSync{a.finish()}
   result.putString("result","PASS")
  }catch(e:Throwable){if(nonce.isNotEmpty() && stage !="launch" && stage !="coffee")Api(targetContext).clear();result.putString("result","FAIL "+stage+" "+e.javaClass.simpleName)}
  finish(0,result)
 }
}
