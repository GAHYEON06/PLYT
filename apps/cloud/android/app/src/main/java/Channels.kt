package com.plyt.mobile

import android.app.Dialog
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.view.Gravity
import android.view.View
import android.view.Window
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

fun MainActivity.topBar(allowRooms:Boolean=true) {
    root.row(48).apply {
        setBackgroundColor(Color.parseColor(panel))
        pad(10,0)
        if (allowRooms) t("☰",20,white,40,46){channelDrawer()}.contentDescription="대화방 사이드바 열기"
        t("PLYT",17,accent,64,46,true){if(allowRooms)show("홈")}
        put(View(context),0,1,1f)
        row(36,98).apply {
            gravity=Gravity.CENTER
            box(field,18)
            contentDescription="개발팀 커피 후원"
            tag="coffee-button"
            setOnClickListener{coffee()}
            icon("coffee26757",17,24,"커피").setColorFilter(Color.parseColor(accent))
            t("커피 후원",13,accent)
        }
    }
}

fun MainActivity.channelDrawer():Dialog {
    val drawer=Dialog(this)
    drawer.requestWindowFeature(Window.FEATURE_NO_TITLE)
    val body=LinearLayout(this).apply { orientation=LinearLayout.HORIZONTAL }
    val rail=body.put(ScrollView(this),60,-1).apply{setBackgroundColor(Color.parseColor(bg))}
        .col().apply {gravity=Gravity.CENTER_HORIZONTAL;pad(0,14)}
    body.put(View(this),1,-1).setBackgroundColor(Color.parseColor(tile))
    val info=body.put(ScrollView(this),0,-1,1f).apply{setBackgroundColor(Color.parseColor(panel))}
        .col().apply { pad(10,12) }
    val active=if(page=="방"||page=="라이브")roomId else ""
    fun leave(action:()->Unit){
        drawer.dismiss()
        if(casting)confirm("송출을 종료할까요?"){disconnect();action()} else action()
    }
    rail.icon("house26788",20,42,"홈"){drawer.dismiss();show("홈")}.apply {
        box(field,21);setColorFilter(Color.parseColor(white))
    }
    rail.g(10)
    rail.put(View(this),26,2).setBackgroundColor(Color.parseColor(face))
    rail.g(10)
    val slots=rail.col().apply{gravity=Gravity.CENTER_HORIZONTAL}
    rail.icon("plus27146",20,42,"대화방 만들기"){
        leave{prompt("대화방 이름"){name->call(14,b=json("title" to name)){openRoom(it.obj("room"))}}}
    }.apply {box(field,21);setColorFilter(Color.parseColor(accent))}
    fun LinearLayout.link(text:String, color:String=white, action:()->Unit) {
        t(text,14,color,-1,42,false,action).apply{
            gravity=Gravity.START or Gravity.CENTER_VERTICAL;pad(9,0);maxLines=1
        }
    }
    fun LinearLayout.section(text:String){
        g(12)
        t(text,12,gray,-1,28).gravity=Gravity.START or Gravity.CENTER_VERTICAL
    }
    work({api.all(10)}) { rooms ->
        if(!drawer.isShowing)return@work
        for(x in rooms){
            val title=x.s("title")
            val selected=x.s("roomId")==active
            slots.t(title.take(2),13,if(selected)bg else white,42,42,true){
                if(selected)drawer.dismiss() else leave{openRoom(x)}
            }.apply {
                box(if(selected)accent else field,if(selected)12 else 21)
                contentDescription=title;maxLines=1
            }
            slots.g(10)
            if(active.isEmpty())info.link(title){leave{openRoom(x)}}
        }
        if(active.isEmpty() && rooms.isEmpty())info.link("새 대화방 만들기",accent){drawer.dismiss();show("대화")}
    }
    if(active.isEmpty()){
        info.link("대화방 전체 보기"){drawer.dismiss();show("대화")}
        info.link("친구"){drawer.dismiss();show("친구")}
        info.section("내 대화방")
    }else{
        info.row(42).apply{
            col(0,-2,1f).t(room.s("title"),15,white,-1,42,true).apply{
                maxLines=1;gravity=Gravity.START or Gravity.CENTER_VERTICAL
            }
            t("•••",15,gray,40,42){drawer.dismiss();roomMenu()}.contentDescription="방 설정"
        }
        info.section("채팅")
        info.link("#   대화"){drawer.dismiss();if(page!="방")show("방")}
        info.section("라이브 방")
        val broadcasts=info.col()
        val members=info.col()
        work({api.all(22,active)}) { rows ->
            if(!drawer.isShowing)return@work
            members.section("멤버 "+rows.size)
            members.tag="channel-members"
            val states=mutableMapOf<String,TextView>()
            for(row in rows){
                val u=row.obj("user")
                val id=u.s("userId")
                val online=id==uid||row.optBoolean("online")
                members.row(52).apply{
                    pad(7,0)
                    setOnClickListener{leave{user(id)}}
                    if(u.s("avatarUrl").isNotEmpty())photo(u.s("avatarUrl"),32)
                    else t(u.s("name").take(1),12,white,32,32).box(face,16)
                    g(10)
                    col(0,-2,1f).apply{
                        t(u.s("name"),13,white,-2,21).maxLines=1
                        states[id]=t(if(online)"접속 중" else "오프라인",11,if(online)"#53D38B" else gray,-2,17)
                    }
                }
            }
            call(15,active){ fresh ->
                if(drawer.isShowing){
                    val current=fresh.s("liveId")
                    if(current.isEmpty())broadcasts.link("＋  라이브 시작하기"){drawer.dismiss();askCast()}
                    else call(35,current){ session ->
                        for(s in session.rows("streams").filter{it.s("state")=="live"}){
                            val actor=s.obj("publisher")
                            states[actor.s("userId")]?.apply{text="라이브 중";setTextColor(Color.parseColor("#FF7474"))}
                            broadcasts.link("◉   "+actor.s("name")+"의 라이브"){
                                drawer.dismiss()
                                if(!casting)watch(session,s.s("streamId"))
                            }
                            broadcasts.getChildAt(broadcasts.childCount-1).apply{box(field,8);tag="channel-live"}
                            broadcasts.g(4)
                        }
                        if(broadcasts.childCount==0)broadcasts.t("방송 준비 중",12,gray,-1,38)
                    }
                }
            }
        }
    }
    drawer.setContentView(body)
    drawer.setCanceledOnTouchOutside(true)
    drawer.window?.apply{setBackgroundDrawable(ColorDrawable(Color.parseColor(panel)));setGravity(Gravity.START);setDimAmount(.58f)}
    drawer.show()
    drawer.window?.setLayout(minOf(dp(284),resources.displayMetrics.widthPixels-dp(44)),-1)
    return drawer
}
