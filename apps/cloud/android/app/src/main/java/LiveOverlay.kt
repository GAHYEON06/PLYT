package com.plyt.mobile

import android.content.Intent
import android.graphics.Canvas
import android.graphics.PixelFormat
import android.graphics.RectF
import android.net.Uri
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import kotlin.math.min

class LiveOverlay(private val a:MainActivity){
    private val windows=a.applicationContext.getSystemService(WindowManager::class.java)
    private var layer:View?=null
    private var requested=false
    var enabled=false
        private set
    fun toggle(){
        if(enabled){close();a.msg("플로팅을 껐어요.");return}
        if(!a.casting)return
        if(Settings.canDrawOverlays(a)){
            enabled=true
            a.msg("다른 앱으로 이동하면 댓글·응원·그림이 표시돼요.")
        }else{
            a.confirm("게임 위에 댓글·응원·그림을 표시하려면 PLYT Cloud의 ‘다른 앱 위에 표시’를 허용하고 돌아와 주세요."){
                requested=true
                try{a.startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:"+a.packageName)))}
                catch(_:Exception){requested=false;a.msg("설정에서 다른 앱 위에 표시 권한을 확인해 주세요.")}
            }
        }
    }
    fun resume(){
        detach()
        if(requested){
            requested=false
            enabled=a.casting && Settings.canDrawOverlays(a)
            a.msg(if(enabled)"게임으로 이동하면 플로팅이 표시돼요." else "표시 권한이 없어 앱 안에서만 보여요.")
        }
        if(!Settings.canDrawOverlays(a))enabled=false
    }
    private var visible=true
    fun targetVisible(on:Boolean){
        visible=on
        if(!on)detach() else if(!a.hasWindowFocus())background()
    }
    fun background(){
        val ink=a.ink?:return
        if(!visible || !enabled || !a.casting || layer!=null || !Settings.canDrawOverlays(a))return
        val view=object:View(a.applicationContext){
            override fun onDraw(canvas:Canvas){
                val w=min(width.toFloat(),height*ink.ratio)
                val h=w/ink.ratio
                ink.render(canvas,RectF((width-w)/2,(height-h)/2,(width+w)/2,(height+h)/2),width,height)
            }
        }
        val params=WindowManager.LayoutParams(-1,-1,WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT).apply{
            gravity=Gravity.TOP or Gravity.START
            alpha=.76f
            if(android.os.Build.VERSION.SDK_INT>=30){
                layoutInDisplayCutoutMode=WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                setFitInsetsTypes(0)
            }
            if(android.os.Build.VERSION.SDK_INT>=31){
                alpha=min(alpha,a.getSystemService(android.hardware.input.InputManager::class.java).maximumObscuringOpacityForTouch)
            }
        }
        try{
            windows.addView(view,params)
            layer=view
            ink.mirror=view
        }catch(_:RuntimeException){enabled=false}
    }
    private fun detach(){
        a.ink?.mirror=null
        layer?.let{runCatching{windows.removeViewImmediate(it)}}
        layer=null
    }
    fun close(){visible=true;enabled=false;requested=false;detach()}
}
