package com.plyt.mobile

import android.content.Context
import android.security.keystore.*
import android.util.Base64
import java.security.KeyStore
import java.util.UUID
import java.util.concurrent.TimeUnit
import javax.crypto.*
import javax.crypto.spec.GCMParameterSpec
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.*

typealias J=JSONObject
fun json(vararg kv:Pair<String,Any>)=J().apply{for((k,v) in kv)put(k,v)}
fun J.s(k:String)=if(isNull(k))"" else optString(k)
fun J.obj(k:String)=optJSONObject(k)?:J()
fun J.rows(k:String="items"):List<J>{val a=optJSONArray(k)?:return emptyList();return List(a.length()){a.getJSONObject(it)}}
fun uuid()=UUID.randomUUID().toString()
class Api(context:Context){
 val prefs=context.getSharedPreferences(if(BuildConfig.BUILD_TYPE=="internetQA")"instrumentation-only" else "online-v1",0)
 val online=if(BuildConfig.DIRECT)"https://plyt-cloud-06.vercel.app" else "http://127.0.0.1:18414"
 val origin=online
 val http=OkHttpClient.Builder().pingInterval(20,TimeUnit.SECONDS).followRedirects(false).retryOnConnectionFailure(false).readTimeout(35,TimeUnit.SECONDS).connectTimeout(6,TimeUnit.SECONDS).build()
 private val routes=J(context.assets.open("routes.json").bufferedReader().use{it.readText()})
 @Volatile private var access=""
 val relay get()=!BuildConfig.DIRECT
 fun token()=access
 fun cloudUrl(url:String)=url.startsWith("https://tlztstoqrouyffmikjgq.supabase.co/storage/v1/object/sign/plyt13-private/")
 fun socketRequest()=Request.Builder().url(origin+(if(BuildConfig.DIRECT)"/api/ws" else "/ws/v1")).header("Origin",origin).build()
 fun mediaRequest(id:String)=Request.Builder().url(origin+"/ws/v1/mobile/"+id).header("Origin",origin).header("Authorization","Bearer "+access).build()
 fun clearOAuth(){prefs.edit().remove("pending-auth").apply()}
 fun pendingOAuth():J?{
  if(!prefs.contains("pending-auth"))return null
  val flow=runCatching{J(crypt(entry="pending-auth"))}.getOrNull()
  if(flow==null||flow.optLong("expires")<=System.currentTimeMillis()){clearOAuth();return null}
  return flow
 }
 private val key by lazy{
 val ks=KeyStore.getInstance("AndroidKeyStore").apply{load(null)}
 ks.getKey("plyt.refresh",null) as? SecretKey ?: KeyGenerator.getInstance("AES","AndroidKeyStore").apply{
 init(KeyGenParameterSpec.Builder("plyt.refresh",KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT).setBlockModes("GCM").setEncryptionPaddings("NoPadding").build())
 }.generateKey()}
 fun stored()=prefs.contains("refresh")
 fun clear(){access="";clearOAuth();prefs.edit().remove("refresh").commit()}
 private fun crypt(value:String?=null,entry:String="refresh"):String{
 val cipher=Cipher.getInstance("AES/GCM/NoPadding")
 val aad=(if(entry=="refresh")origin else "$origin/$entry").toByteArray()
 if(value!=null){cipher.init(Cipher.ENCRYPT_MODE,key);cipher.updateAAD(aad);return Base64.encodeToString(cipher.iv+cipher.doFinal(value.toByteArray()),2)}
 val bytes=Base64.decode(prefs.getString(entry,""),2)
 cipher.init(Cipher.DECRYPT_MODE,key,GCMParameterSpec(128,bytes,0,12));cipher.updateAAD(aad)
 return String(cipher.doFinal(bytes.copyOfRange(12,bytes.size)))}
 fun path(url:String)=if(cloudUrl(url))url else if(url.startsWith("/cloud/"))origin+url else origin+"/api/v1/"+url.substringAfter("/api/v1/")
 @Synchronized fun call(i:Int,id:String="",b:J?=null,q:String="",upload:RequestBody?=null,retry:Boolean=true,ident:String=uuid()):J{
 val route=if(i==111) JSONArray().put("GET").put("/me/recordings").put(false) else routes.getJSONArray(i.toString())
 var path=route.getString(1)
 for(part in id.split('/'))path=path.replaceFirst(Regex("\\{\\w+\\}"),android.net.Uri.encode(part))
 val m=route.getString(0)
 val req=Request.Builder().url(origin+"/api/v1"+path+q).header("Origin",origin)
 if(relay && i in 37..38)req.header("X-PLYT-USB","1")
 if(i==4){
  val flow=pendingOAuth()
  check(flow!=null&&id==flow.s("provider")&&b?.s("state")==flow.s("state")){"OAUTH_FAILED"}
  req.header("Cookie","plyt_oauth="+flow.s("cookie"))
  clearOAuth()
 }
 if(i==5){check(stored()){"SESSION_EXPIRED"};req.header("Cookie","plyt="+crypt())}
 else if(access.isNotBlank()&&i !in 1..4)req.header("Authorization","Bearer "+access)
 if(route.getBoolean(2))req.header("Idempotency-Key",ident)
 val body=upload?:b?.toString()?.toRequestBody("application/json".toMediaType())?:if(m in listOf("POST","PUT","PATCH"))ByteArray(0).toRequestBody() else null
 http.newCall(req.method(m,body).build()).execute().use{r->
 val res=J(r.body!!.string())
 if(r.code==401&&retry&&i>5&&i!=64&&stored()){call(5);return call(i,id,b,q,upload,false,ident)}
 if(!res.optBoolean("ok"))error(res.obj("error").s("code").ifEmpty{"HTTP "+r.code})
 val d=res.obj("data")
 if(i==3){
  val cookie=r.headers("Set-Cookie").first{it.startsWith("plyt_oauth=")}.substringBefore(";").substringAfter("=")
  val flow=json("state" to d.s("state"),"provider" to id,"cookie" to cookie,"expires" to (System.currentTimeMillis()+300000L))
  check(prefs.edit().putString("pending-auth",crypt(flow.toString(),"pending-auth")).commit()){"OAUTH_FAILED"}
 }
 if(d.has("accessToken")){
 clearOAuth()
 val refresh=r.headers("Set-Cookie").first{it.startsWith("plyt=")}.substringBefore(";").substringAfter("=")
 prefs.edit().putString("refresh",crypt(refresh)).apply();access=d.s("accessToken")}
 if(i==6||i==90)clear()
 return d}
 }
 fun all(i:Int,id:String="",q:String=""):List<J>{
 val out=mutableListOf<J>();var cursor=""
 do{val d=call(i,id,q=q+(if(q.isEmpty())"?" else "&")+"limit=50"+cursor)
 out.addAll(d.rows());cursor=d.s("nextCursor").let{if(it.isBlank())"" else "&cursor="+android.net.Uri.encode(it)}
 }while(cursor.isNotEmpty()&&out.size<1000)
 return out}
 fun file(i:Int,id:String,tag:String,name:String,bytes:ByteArray):J{
 val form=MultipartBody.Builder().setType(MultipartBody.FORM).addFormDataPart(if(i==47)"usage" else "clientEventId",tag)
 .addFormDataPart("file",name,bytes.toRequestBody("application/octet-stream".toMediaType())).build()
 return call(i,id,upload=form)}
}
fun WebSocket.sendEvent(t:String,p:J)=send(json("type" to t,"payload" to p,"clientEventId" to uuid()).toString())
