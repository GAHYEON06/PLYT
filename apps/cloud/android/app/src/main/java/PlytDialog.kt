package com.plyt.mobile

import android.app.Dialog
import android.content.DialogInterface
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.view.*
import android.widget.*

private typealias Tap = (DialogInterface, Int) -> Unit

class PlytDialog(private val a: MainActivity): Dialog(a) {
    private var heading = ""
    private var content: View? = null
    private var choices = emptyArray<String>()
    private var choose: Tap? = null
    private val actions = linkedMapOf<Int, Pair<String, Tap?>>()
    private val buttons = mutableMapOf<Int,TextView>()
    fun heading(s:String)=apply { heading=s }
    fun setMessage(s:String)=apply { heading=s }
    fun setView(v:View)=apply { content=v }
    fun setItems(items:Array<String>, action:Tap)=apply { choices=items; choose=action }
    fun setNegativeButton(s:String,f:Tap?)=apply { actions[-2]=s to f }
    fun setPositiveButton(s:String,f:Tap?)=apply { actions[-1]=s to f }
    fun setNeutralButton(s:String,f:Tap?)=apply { actions[-3]=s to f }
    fun getButton(id:Int)=buttons.getValue(id)
    private fun surface(color:String,r:Int,stroke:Boolean=false)=GradientDrawable().apply {
        setColor(Color.parseColor(color));cornerRadius=a.dp(r).toFloat()
        if(stroke)setStroke(a.dp(1),Color.parseColor("#343944"))
    }
    fun present():PlytDialog = with(a) {
        val dialog=this@PlytDialog
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
        val scroller=ScrollView(a).apply {isVerticalScrollBarEnabled=false}
        val card=scroller.col().apply {pad(20,16)}
        val head=card.row()
        head.put(TextView(a).apply {
            text=heading.ifEmpty{"다시보기"}
            textSize=19f;setTypeface(typeface,1);setTextColor(Color.parseColor(white))
            gravity=Gravity.CENTER_VERTICAL;minHeight=dp(48)
        },0,-2,1f)
        head.t("×",26,gray,48,48){dialog.cancel()}.contentDescription="창 닫기"
        card.g(10)
        content?.let { v ->
            if(v is EditText){
                v.background=surface(field,10,true);v.pad(14,12)
                v.setTextColor(Color.parseColor(white));v.setHintTextColor(Color.parseColor(gray))
                v.hint=heading;v.setSingleLine();v.setSelection(v.length())
            }
            if(v is LinearLayout)v.pad(0)
            card.put(v,-1,if(v is VideoView)200 else -2)
        }
        choices.forEachIndexed { i,label ->
            val danger=listOf("삭제","탈퇴","회원 탈퇴","신고","강제 퇴장","내보내기").any{label.startsWith(it)}
            val primary=label.startsWith("계좌번호만")||label.startsWith("＋")||label.startsWith("라이브 방송")
            val line=card.row().apply {
                minimumHeight=dp(50);pad(14,11)
                background=surface(if(primary)accent else field,12)
                setOnClickListener{dialog.dismiss();choose?.invoke(dialog,i)}
            }
            val color=if(primary)bg else if(danger)"#FF737B" else white
            line.put(TextView(a).apply {
                text=label;textSize=15f;setTextColor(Color.parseColor(color));gravity=Gravity.START
            },0,-2,1f)
            line.t("›",20,if(primary)bg else gray,24)
            card.g(6)
        }
        if(actions.isNotEmpty()){
            card.g(12)
            val row=card.row()
            listOf(-2,-3,-1).filter{it in actions}.forEachIndexed { index,id ->
                if(index>0)row.g(8)
                val (label,tap)=actions.getValue(id)
                val action=row.put(TextView(a).apply {
                    text=label;gravity=Gravity.CENTER;textSize=14f;setTypeface(typeface,1)
                    background=surface(if(id==-1)accent else tile,12)
                    setTextColor(Color.parseColor(if(id==-1)bg else white))
                    setOnClickListener{dialog.dismiss();tap?.invoke(dialog,id)}
                },0,48,1f)
                buttons[id]=action
            }
        }
        dialog.setContentView(scroller)
        dialog.window?.apply{
            setBackgroundDrawable(surface(panel,20,true))
            setDimAmount(.68f)
            setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        }
        dialog.setCanceledOnTouchOutside(true)
        dialog.show()
        dialog.window?.setLayout(minOf(dp(480),resources.displayMetrics.widthPixels-dp(36)), -2)
        (content as? EditText)?.requestFocus()
        dialog
    }
}

fun MainActivity.notice(text:String){
    if(isDestroyed||isFinishing)return
    val container=window.decorView as ViewGroup
    container.findViewWithTag<View>("plyt-notice")?.let{container.removeView(it)}
    val toast=TextView(this).apply {
        tag="plyt-notice";this.text=text;textSize=14f;pad(18,14)
        setTextColor(Color.parseColor(white));gravity=Gravity.CENTER
        background=GradientDrawable().apply{setColor(Color.parseColor(field));cornerRadius=dp(14).toFloat();setStroke(dp(1),Color.parseColor("#464B58"))}
        elevation=dp(10).toFloat();accessibilityLiveRegion=View.ACCESSIBILITY_LIVE_REGION_POLITE
    }
    container.addView(toast,FrameLayout.LayoutParams(-2,-2,Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply{setMargins(dp(16),0,dp(16),dp(90))})
    toast.postDelayed({container.removeView(toast)},3000)
}
