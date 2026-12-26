package com.plyt.mobile
import android.graphics.*
import android.view.*
import org.json.JSONArray
class Ink(val a:MainActivity):View(a){
 var drawing=false;var points=JSONArray()
 val strokes=mutableMapOf<String,J>()
 fun event(t:String,d:J){
 val key=d.s("strokeId")
 when(t){
 "drawing.created"->{strokes[key]=d;postDelayed({strokes.remove(key);invalidate()},30000)}
 "drawing.removed"->strokes.remove(key)
 else->strokes.clear()}
 invalidate()}
 override fun onTouchEvent(e:MotionEvent):Boolean{
 if(!drawing)return false
 if(e.action==0)points=JSONArray()
 if(points.length()<1500)points.put(json("x" to (e.x/width).coerceIn(0f,1f),"y" to (e.y/height).coerceIn(0f,1f)))
 if(e.action==1){a.socket?.sendEvent("drawing.stroke",json("strokeId" to uuid(),"liveId" to a.lid,"streamId" to a.sid,"color" to a.accent,"width" to 4,"points" to points));points=JSONArray()}
 invalidate();return true}
 override fun onDraw(c:Canvas){
 for(d in strokes.values+json("points" to points,"color" to a.accent,"width" to 4)){
 val p=Paint(1).apply{color=Color.parseColor(d.s("color"));strokeWidth=d.optInt("width")*resources.displayMetrics.density;style=Paint.Style.STROKE;strokeCap=Paint.Cap.ROUND}
 val path=Path()
 d.rows("points").forEachIndexed{i,v->val x=v.optDouble("x").toFloat()*width;val y=v.optDouble("y").toFloat()*height;if(i==0)path.moveTo(x,y) else path.lineTo(x,y)}
 c.drawPath(path,p)}
 }
}
