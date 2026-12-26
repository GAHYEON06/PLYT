package com.plyt.mobile

import android.graphics.*
import android.view.MotionEvent
import android.view.View
import org.json.JSONArray
import kotlin.math.*

class Ink(val a:MainActivity):View(a){
    var drawing=false
    var ratio=16f/9f
        set(value){if(value.isFinite() && value>0){field=value;repaint()}}
    private var points=JSONArray()
    val strokes=linkedMapOf<String,J>()
    private val cards=mutableListOf<J>()
    var mirror:View?=null
    val messageCount get()=cards.size
    private fun repaint(){invalidate();mirror?.invalidate()}
    fun event(t:String,d:J){
        val key=d.s("strokeId")
        when(t){
            "drawing.created"->{
                if(!Regex("#[0-9a-fA-F]{6}").matches(d.s("color")))return
                strokes[key]=d
                if(strokes.size>100)strokes.remove(strokes.keys.first())
                val until=runCatching{java.time.Instant.parse(d.s("expiresAt")).toEpochMilli()-System.currentTimeMillis()}.getOrDefault(30000L)
                postDelayed({if(strokes[key]===d)strokes.remove(key);repaint()},until.coerceIn(0,30000))
            }
            "drawing.removed"->strokes.remove(key)
            "drawing.cleared"->strokes.clear()
            "message.created","cheer.created"->{
                val cheer=t=="cheer.created"
                if(!cheer && !d.isNull("liveId") && d.s("liveId").isNotBlank() && d.s("liveId")!=a.lid)return
                if(!cheer && d.s("messageId").isNotBlank() && cards.any{it.s("messageId")==d.s("messageId")})return
                if(!cheer && d.s("kind")!="text")return
                val card=json("messageId" to d.s("messageId"),"name" to d.obj(if(cheer)"sender" else "author").s("name"),
                    "text" to (if(cheer)d.s("message").ifBlank{"응원합니다!"} else d.s("text")).replace(10.toChar(),' '),
                    "cheer" to cheer)
                cards.add(card)
                if(cards.size>4)cards.removeAt(0)
                postDelayed({cards.remove(card);repaint()},6000)
            }
        }
        repaint()
    }
    private fun bounds():RectF{
        val w=min(width.toFloat(),height*ratio)
        val h=w/ratio
        return RectF((width-w)/2,(height-h)/2,(width+w)/2,(height+h)/2)
    }
    override fun onTouchEvent(e:MotionEvent):Boolean{
        if(!drawing||width<=0||height<=0||!e.x.isFinite()||!e.y.isFinite())return false
        val box=bounds()
        if(e.actionMasked==MotionEvent.ACTION_DOWN){
            if(!box.contains(e.x,e.y))return false
            parent.requestDisallowInterceptTouchEvent(true)
            points=JSONArray()
        }
        if(e.actionMasked==MotionEvent.ACTION_CANCEL){points=JSONArray();invalidate();return true}
        if(points.length()>=1500)points=JSONArray((0 until points.length() step 2).map{points.getJSONObject(it)})
        points.put(json("x" to ((e.x-box.left)/box.width()).coerceIn(0f,1f),"y" to ((e.y-box.top)/box.height()).coerceIn(0f,1f)))
        if(e.actionMasked==MotionEvent.ACTION_UP){
            val limited=if(points.length()<=256)points else JSONArray((0..255).map{points.getJSONObject((it*(points.length()-1)/255.0).roundToInt())})
            val stroke=json("strokeId" to uuid(),"liveId" to a.lid,"streamId" to a.sid,"color" to a.accent,"width" to 5,"points" to limited)
            a.socket?.sendEvent("drawing.stroke",stroke)
            event("drawing.created",stroke)
            points=JSONArray()
            parent.requestDisallowInterceptTouchEvent(false)
        }
        invalidate()
        return true
    }
    override fun onDraw(c:Canvas){render(c,bounds(),width,height)}
    fun render(c:Canvas,box:RectF,w:Int,h:Int){
        val dp=resources.displayMetrics.density
        val p=Paint(Paint.ANTI_ALIAS_FLAG).apply{
            style=Paint.Style.STROKE;strokeCap=Paint.Cap.ROUND;strokeJoin=Paint.Join.ROUND
        }
        c.save()
        c.clipRect(box)
        for(d in strokes.values+json("points" to points,"color" to a.accent,"width" to 5)){
            p.color=Color.parseColor(d.s("color"))
            p.strokeWidth=max(2*dp,d.optInt("width")*box.width()/1000)
            val path=Path()
            d.rows("points").forEachIndexed{i,v->
                val x=box.left+v.optDouble("x").toFloat()*box.width()
                val y=box.top+v.optDouble("y").toFloat()*box.height()
                if(i==0){path.moveTo(x,y);path.lineTo(x+.01f,y)}else path.lineTo(x,y)
            }
            c.drawPath(path,p)
        }
        c.restore()
        p.style=Paint.Style.FILL
        val start=12*dp
        val right=min(w-start,282*dp)
        var y=min(h*.09f,56*dp)
        for(card in cards.takeLast(((h-y)/(54*dp)).toInt().coerceIn(1,4))){
            val cheer=card.optBoolean("cheer")
            p.color=Color.parseColor("#ED17191E")
            c.drawRoundRect(start,y,right,y+48*dp,10*dp,10*dp,p)
            p.color=Color.parseColor(if(cheer)a.accent else "#74E1CC")
            p.textSize=12*dp;p.isFakeBoldText=true
            c.drawText((if(cheer)"♥ 응원 · " else "")+card.s("name").take(12),start+12*dp,y+18*dp,p)
            p.color=Color.WHITE;p.isFakeBoldText=false;p.textSize=13*dp
            val text=card.s("text")
            val length=p.breakText(text,true,max(1f,right-start-34*dp),null)
            c.drawText(text.take(length)+(if(length<text.length)"…" else ""),start+12*dp,y+37*dp,p)
            y+=54*dp
        }
    }
}
