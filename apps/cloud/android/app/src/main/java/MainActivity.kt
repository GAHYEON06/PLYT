package com.plyt.mobile

import android.app.*
import android.os.Bundle
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.view.*
import android.widget.*
import android.content.Intent
import android.text.InputType
import android.view.Gravity.*

import android.net.Uri
import android.graphics.BitmapFactory
import okhttp3.*
import java.util.concurrent.Executors
import android.media.projection.MediaProjectionManager

class MainActivity: Activity() {
 val bg="#0f1114"; val white="#f2f3f5"; val accent="#ffff68"; val gray="#a9afbc"
 val panel="#17191e"; val field="#22252c"; val tile="#2b303a"; val face="#343944"; val red="#f0414b"
 val prefs by lazy { getSharedPreferences("mobile",0) }

 val api by lazy{Api(applicationContext)}
 val queue=Executors.newSingleThreadExecutor()
 var page="로그인";var query="";var generation=0
 var uid="";var room=J();var live=J();var stream=J()
 var socket:WebSocket?=null
 var rtc:Media?=null
 var movie:VideoView?=null
 var onEvent:(String,J)->Unit={_,_->}
 var picker:((Uri)->Unit)?=null
 var roomRefresh:(()->Unit)?=null
 var casting=false
 val roomId get()=room.s("roomId")
 val cid get()=room.s("conversationId")
 val lid get()=live.s("liveId")
 val sid get()=stream.s("streamId")
 lateinit var root:LinearLayout
 fun dp(n:Int)=if(n<0)n else (n*resources.displayMetrics.density+.5f).toInt()
 fun View.box(c:String,r:Int=14){background=GradientDrawable().apply{setColor(Color.parseColor(c));cornerRadius=dp(r).toFloat()}}
 fun View.pad(x:Int,v:Int=x){setPadding(dp(x),dp(v),dp(x),dp(v))}
 fun <T:View> ViewGroup.put(v:T,w:Int=-1,h:Int=-2,f:Float=0f):T{addView(v,LinearLayout.LayoutParams(dp(w),dp(h),f));return v}
 fun ViewGroup.col(w:Int=-1,h:Int=-2,f:Float=0f)=put(LinearLayout(context).apply{orientation=1},w,h,f)
 fun ViewGroup.row(h:Int=-2,w:Int=-1)=put(LinearLayout(context).apply{gravity=CENTER_VERTICAL},w,h)
 fun ViewGroup.g(n:Int){put(View(context),n,n)}
 fun ViewGroup.t(s:String,size:Int=14,c:String=white,w:Int=-2,h:Int=-2,b:Boolean=false,action:(()->Unit)?=null)=put(TextView(context).apply{
 text=s;textSize=size.toFloat();setTextColor(Color.parseColor(c));gravity=CENTER;includeFontPadding=false
 if(b)setTypeface(typeface,1)
 if(action!=null)setOnClickListener{action()}
 },w,h)
 fun ViewGroup.btn(s:String,act:()->Unit)=t(s,13,bg,-1,46,true,act).apply{box(accent)}
 fun ViewGroup.icon(key:String,n:Int,slot:Int=n,desc:String=key,act:(()->Unit)?=null)=put(ImageView(context).apply{
 setImageResource(resources.getIdentifier("icon$key","drawable",packageName));contentDescription=desc
 pad((slot-n)/2);if(act!=null)setOnClickListener{act()}
 },slot,slot)
 fun ViewGroup.input(s:String,weight:Float=0f)=put(EditText(context).apply{
 hint=s;setHintTextColor(Color.parseColor(gray));setTextColor(Color.WHITE);textSize=14f;box(field);pad(16,0);setSingleLine()
 },if(weight>0)0 else -1,46,weight)
 fun msg(s:String){notice(s)}
 fun prompt(title:String,init:String="",act:(String)->Unit){
 val e=EditText(this);e.setText(init)
 PlytDialog(this).heading(title).setView(e).setNegativeButton("취소",null).setPositiveButton("확인"){_,_->act(e.text.toString().trim())}.present()
 }
 fun save(k:String,v:String){prefs.edit().putString(k,v).apply()}
 fun read(k:String,d:String="")=prefs.getString(k,d)!!
 fun share(s:String){startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,s),"공유"))}
 override fun onCreate(state:Bundle?){
 super.onCreate(state)
 root=LinearLayout(this).apply{isFocusableInTouchMode=true;orientation=1;setBackgroundColor(Color.parseColor(bg))}
 setContentView(root)
 root.setOnApplyWindowInsetsListener{v,i->
 if(android.os.Build.VERSION.SDK_INT>=30){
 val a=i.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.ime() or WindowInsets.Type.displayCutout())
 v.setPadding(a.left,a.top,a.right,a.bottom)}
 i}

 remember(intent.data)
 if(api.stored())resumeLogin() else {show("로그인");finishSocial(intent.data)}
 }
 fun resumeLogin(){
 show("로그인")
 work({api.call(5);api.call(7)}){enter(it)}
 }
 fun enter(me:J){if(me.optBoolean("needsProfile")){profileSetup();return};playlist=emptyList();shared=null;room=J();live=J();stream=J();uid=me.obj("user").s("userId");show("홈");consume()}
 fun problem(e:Throwable){
 val code=e.message?:""
 if(code=="SESSION_EXPIRED"||code=="UNAUTHORIZED"){api.clear();uid="";show("로그인")}
 msg(when(code){
 "RELOGIN_REQUIRED"->"다시 로그인하고 5분 안에 탈퇴해 주세요."
 "TRANSFER_ROOMS_FIRST"->"먼저 방장 권한을 넘기거나 방을 삭제해 주세요."
 "STOP_STREAM_FIRST"->"방송을 먼저 종료해 주세요."
 "EMAIL_CONFIRMATION_REQUIRED"->"가입 이메일에서 인증한 뒤 로그인해 주세요."
 "INVALID_CREDENTIALS"->"이메일 또는 비밀번호를 확인해 주세요"
 "INVALID_INPUT"->"입력값과 글자 수를 확인해 주세요"
 "EMAIL_TAKEN"->"이미 가입된 이메일입니다"
 "INVITE_EXPIRED"->"만료되었거나 이미 사용한 링크입니다. 새 초대를 요청하세요."
 "NAME_TAKEN"->"이미 쓰고 있는 닉네임입니다"
 "SESSION_EXPIRED","UNAUTHORIZED"->"다시 로그인해 주세요"
 "FORBIDDEN"->"접근 권한이 없어요"
 "REPLAY_NOT_READY"->"방송을 녹화하는 중이에요. 잠시 후 다시 시도하세요"
 "OAUTH_NOT_CONFIGURED"->"서버에 소셜 로그인 키가 설정되지 않았어요"
 "OAUTH_FAILED","OAUTH_EXCHANGE_FAILED"->"소셜 로그인이 만료되었거나 인증에 실패했어요. 다시 시작해 주세요."
 else->if(e is java.io.IOException)"서버에 연결할 수 없어요. 인터넷 연결을 확인한 후 다시 시도하세요" else code.take(90).ifEmpty{"처리하지 못했습니다"}
 })}
 fun <T> work(task:()->T,done:(T)->Unit){
 val g=generation
 queue.execute{if(g==generation){
 val result=runCatching(task)
 runOnUiThread{if(g==generation&&!isDestroyed)result.fold(done,::problem)}
 }}
 }
 fun call(i:Int,id:String="",b:J?=null,q:String="",done:(J)->Unit={msg("완료")}){work({api.call(i,id,b,q)},done)}
 fun menu(title:String,vararg opts:Pair<String,()->Unit>){
 val entries=opts.filter{it.first.isNotBlank()}
 if(entries.isEmpty()){msg("표시할 항목이 없습니다");return}
 PlytDialog(this).heading(title).setItems(entries.map{it.first}.toTypedArray()){_,i->entries[i].second()}.present()}
 fun confirm(title:String,yes:()->Unit){PlytDialog(this).setMessage(title).setNegativeButton("취소",null).setPositiveButton("확인"){_,_->yes()}.present()}
 val overlay by lazy {LiveOverlay(this)}
 override fun onPause(){movie?.pause();super.onPause()}
 override fun onConfigurationChanged(config:android.content.res.Configuration){
    super.onConfigurationChanged(config)
    if(casting && android.os.Build.VERSION.SDK_INT<34)resources.displayMetrics.run{rtc?.resize(widthPixels,heightPixels)}
 }
 override fun onStop(){if(!isFinishing)overlay.background();super.onStop()}
 override fun onResume(){super.onResume();overlay.resume();movie?.start()}
 fun disconnect(){
 overlay.close()
 generation++;socket?.cancel();socket=null;onEvent={_,_->}
 movie?.stopPlayback();movie=null;rtc?.close();rtc=null
 if(casting){casting=false;CastService.ready=null;stopService(Intent(this,CastService::class.java))}
 }
 override fun onDestroy(){disconnect();queue.shutdown();super.onDestroy()}
 override fun onBackPressed(){when(page){"공식 봇"->show("친구");"로그인","홈"->finish();"방"->show("대화");"라이브"->show("방");else->show("홈")}}
 fun show(p:String){
 if(casting){confirm("송출을 종료할까요?"){disconnect();show(p)};return}
 disconnect()
 if(page!=p)query=""
 if(p!="숏츠"){playlist=emptyList();shared=null}
 ink=null
 page=p;root.removeAllViews()
 topBar(p!="로그인" && uid.isNotBlank())
 if(p=="로그인"){login();return}
 if(uid.isBlank()){show("로그인");return}
 when(p){
 "공식 봇"->botDM()
 "방","라이브"->chat()
 "숏츠"->feed()
 else->root.put(ScrollView(this),-1,0,1f).col().apply{
 pad(18,0)
 when(p){"홈"->home();"대화"->rooms();"친구"->friends();"내 정보"->profile();"알림"->notes();"방송"->broadcasts()}
 g(18)}
 }
 if(p!="방" && p!="공식 봇")nav()
 connect()
 }
 fun connect(){
 val g=generation
 fun again(){root.postDelayed({if(g==generation&&!isDestroyed)connect()},4000)}
 queue.execute{
 val ticket=if(BuildConfig.DIRECT)api.token() else runCatching{api.call(81).s("ticket")}.getOrElse{again();return@execute}
 if(g!=generation)return@execute
 val ws=api.http.newWebSocket(api.socketRequest(),object:WebSocketListener(){
 override fun onOpen(w:WebSocket,r:Response){if(BuildConfig.DIRECT)w.send(json("type" to "session.auth","token" to ticket).toString()) else w.sendEvent("session.auth",json("ticket" to ticket))}
 override fun onMessage(w:WebSocket,text:String){
 val ev=runCatching{J(text)}.getOrNull()?:return
 runOnUiThread{if(g==generation){
 val type=ev.s("type");val data=ev.obj("payload")
 if(type=="session.ready"){
 fun sub(t:String,k:String){if(k.isNotEmpty())w.sendEvent("subscription.add",json("topic" to t,"resourceId" to k))}
 sub("personal",uid);if(page=="방"||page=="라이브")sub("conversation",cid);if(page=="라이브")sub("live",lid)
 }
 if(type=="notification.created")msg(data.obj("actor").s("name")+" · 새 알림")
 if(type=="error")msg(data.s("code"))
 onEvent(type,data)
 }}}
 override fun onFailure(w:WebSocket,t:Throwable,r:Response?){again()}
 override fun onClosing(w:WebSocket,code:Int,reason:String){w.close(1000,null);again()}
 })
 runOnUiThread{if(g==generation)socket=ws else ws.cancel()}
 }}
 private var exchanging=false
 fun social(p:String){
 if(exchanging)return
 val options=json("returnPath" to "/v1")
 if(BuildConfig.DIRECT)options.put("client","android-online")
 call(3,p,options){d->
 val u=Uri.parse(d.s("authorizationUrl"))
 if(u.scheme=="https"&&u.host in listOf("tlztstoqrouyffmikjgq.supabase.co")){
 startActivity(Intent(Intent.ACTION_VIEW,u))}else msg("로그인 주소 오류")}
 }
 override fun onNewIntent(intent:Intent){
 super.onNewIntent(intent)
 if(remember(intent.data)){
 if(uid.isNotBlank())consume() else msg("로그인하면 링크가 열립니다")
 return}
 finishSocial(intent.data)
 }
 private fun finishSocial(u:Uri?){
 val scheme=if(BuildConfig.DIRECT)"com.plyt.mobile.cloud.internet" else "plyt-cloud"
 if(u==null||!u.isHierarchical||u.scheme!=scheme||u.encodedAuthority!="oauth"||page!="로그인"||uid.isNotBlank()||exchanging)return
 val flow=api.pendingOAuth()?:run{msg("로그인 요청이 만료됐어요. 다시 시작해 주세요.");return}
 val provider=flow.s("provider")
 val state=flow.s("state")
 if(provider !in listOf("google","kakao")||u.path!="/$provider"||state.isBlank()||u.getQueryParameter("state")!=state)return
 val code=u.getQueryParameter("code")
 if(code.isNullOrBlank()||u.getQueryParameter("error")!=null){
 api.clearOAuth();msg("인증이 취소되었어요. 다시 시작해 주세요.");return
 }
 exchanging=true
 work({runCatching{api.call(4,provider,json("code" to code,"state" to state))}}){result->
 exchanging=false
 result.fold({enter(it.obj("me"))},{problem(it)})
 }
 }
 val coffeeMessage="가난한 대학생 개발팀에게 커피 한 잔 후원해 주세요"
 fun coffee():PlytDialog? {
     val number=BuildConfig.ACCOUNT
     val digits=number.filter { it.isDigit() }
     if(digits.length !in 10..14){msg("후원 계좌를 준비 중이에요");return null}
     val apps=listOf("com.kbstar.kbbank","com.shinhan.sbanking","com.wooribank.smart.npib","com.kebhana.hanapush","nh.smart.banking","com.kakaobank.channel","viva.republica.toss","com.ibk.neobanking").mapNotNull { pkg ->
         runCatching {
             packageManager.getLaunchIntentForPackage(pkg)?.let { intent ->
                 packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg,0)).toString() to intent
             }
         }.getOrNull()
     }
     val card=LinearLayout(this).apply {orientation=LinearLayout.VERTICAL}
     card.t(coffeeMessage,14,white,-1,-2).gravity=START
     card.g(16)
     card.col().apply {
         box(field,14);pad(16,16)
         t("토스뱅크",14,gray,-1,24).gravity=START or CENTER_VERTICAL
         t(number,22,white,-1,38,true).apply {
             gravity=START or CENTER_VERTICAL
             setTextIsSelectable(true)
             tag="coffee-account"
         }
     }
     card.g(12)
     card.t("은행 앱에서 받는 분과 금액을 확인해 주세요.",13,gray,-1,-2)
     card.g(18)
     fun copyNumber(){
         getSystemService(android.content.ClipboardManager::class.java)
             .setPrimaryClip(android.content.ClipData.newPlainText("토스뱅크",digits))
     }
     lateinit var copy:TextView
     copy=card.btn("계좌번호 복사"){
         copyNumber()
         copy.text="복사했어요"
         copy.postDelayed({copy.text="계좌번호 복사"},2200)
     }
     copy.tag="coffee-copy"
     val dialog=PlytDialog(this).heading("개발팀 커피 후원").setView(card)
     if(apps.isNotEmpty()){
         card.g(10)
         card.t("복사하고 은행 앱 열기",15,white,-1,48,true){
             PlytDialog(this).heading("은행 앱 선택").setItems(apps.map {it.first}.toTypedArray()){_,idx->
                 copyNumber()
                 try {startActivity(apps[idx].second)}
                 catch (_:Exception){msg("계좌번호를 복사했어요. 은행 앱을 직접 열어 주세요.")}
             }.present()
         }.box(field,14)
     }
     return dialog.present()
 }
 fun openPolicy(path:String){
     val url="https://plyt-cloud-06.vercel.app/"+path
     runCatching { startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(url))) }
       .onFailure { msg("브라우저에서 열어 주세요 · "+url) }
 }
 fun policyMenu(){
     menu("Plyt · "+BuildConfig.VERSION_NAME,
        "서비스 이용약관" to {openPolicy("terms")},
        "개인정보처리방침" to {openPolicy("privacy")},
        "계정 및 관련 데이터 삭제 요청" to {openPolicy("delete-account#request")})
 }
 fun ageCheck(next:()->Unit){
     PlytDialog(this).setMessage("Plyt는 만 14세 이상만 이용할 수 있어요. 만 14세 이상이며 서비스 이용약관에 동의하시나요?")
       .setNegativeButton("취소",null).setPositiveButton("동의하고 계속"){_,_->next()}.present()
 }
 fun login(){
 val sc=root.put(ScrollView(this),-1,-1);sc.isFillViewport=true
 sc.col().apply{gravity=CENTER;pad(24,20)
 t(coffeeMessage,13,bg,-1,-2,true){coffee()}.apply{pad(12,12);box(accent,12);tag="login-coffee"}
 g(20)
 t("로그인",24,white,-1,48,true)
 t(if(pending.isEmpty())"친구들과 함께하는 게임 라이브" else "로그인 후 초대 링크로 이동합니다",14,gray,-1,38);g(24)
 val email=input("이메일");email.inputType=33;g(12);val pw=input("비밀번호");pw.inputType=129;pw.imeOptions=android.view.inputmethod.EditorInfo.IME_ACTION_DONE
 val status=row(48).run {
     val online=col(0,-1,1f).t("연결 확인 중…",12,gray,-1,48)
     t("비밀번호 보기",13,accent,112,48).apply {
         setOnClickListener {
             val reveal=pw.transformationMethod!=null
             val pos=pw.selectionStart.coerceIn(0,pw.length())
             pw.transformationMethod=if(reveal)null else android.text.method.PasswordTransformationMethod.getInstance()
             pw.setSelection(pos)
             text=if(reveal)"비밀번호 숨기기" else "비밀번호 보기"
         }
     }
     online
 }
 fun checkOnline(){work({runCatching{api.http.newCall(Request.Builder().url(api.origin+"/online").build()).execute().use{it.isSuccessful&&J(it.body!!.string()).s("service")=="PLYT"}}.getOrDefault(false)}){status.text=if(it)"●  온라인" else "서버 연결 실패 · 다시 시도"}}
 status.setOnClickListener{checkOnline()};checkOnline()
 fun sign(register:Boolean){
 val b=json("email" to email.text.toString().trim(),"password" to pw.text.toString())
 if(!b.s("email").contains("@")||b.s("password").length !in 8..128){msg("이메일과 8~128자 비밀번호를 입력하세요");return}


 fun submit(){call(if(register)1 else 2,b=b){enter(it.obj("me"))}}
 if(register)ageCheck{submit()} else submit()}
 pw.setOnEditorActionListener { _, action, _ ->
     if(action==android.view.inputmethod.EditorInfo.IME_ACTION_DONE){sign(false);true}else false
 }
 btn("로그인"){sign(false)}
 t("계정이 없나요?  회원가입",14,accent,-1,52){sign(true)}
 t("카카오로 시작하기",14,white,-1,46){ageCheck{social("kakao")}}.box(field);g(10)
 t("Google로 시작하기",14,white,-1,46){ageCheck{social("google")}}.box(field)
 t("만 14세 이상 · 이용약관 및 개인정보처리방침",13,gray,-1,52){policyMenu()}
 t("계정 및 관련 데이터 삭제 요청",13,accent,-1,48){openPolicy("delete-account#request")}
 if(api.stored())t("저장된 계정으로 다시 연결",14,white,-1,42){resumeLogin()}

 }
 }
 fun LinearLayout.mode(top:Boolean=false){
 row(42,110).apply{box(field,24);pad(4,4)
 for(s in listOf("숏츠","라이브")){
 val active=s==page||page=="방송"&&s=="라이브"||top&&s=="라이브"
 val v=t(s,12,if(active)bg else gray,if(s=="숏츠")46 else 56,34){show(if(s=="라이브")"방송" else s)}
 if(active)v.box(if(top)"#ffffff" else accent,20)
 }}
 }
 fun nav(){root.row(74).apply{setBackgroundColor(Color.parseColor(panel));pad(6,0)
 listOf("홈","대화","친구","내 정보").forEachIndexed{i,s->
 if(i==2&&page!="홈")mode()
 col(0,-1,1f).apply{gravity=CENTER;setOnClickListener{show(s)}
 val c=if(page==s)accent else gray
 icon(listOf("house26788","messagecircle27146","users26788","user26911")[i],21,24,s).setColorFilter(Color.parseColor(c))
 g(3);t(s,11,c)}
 }}}
 fun LinearLayout.search(){icon("search26788",20,36,"검색"){prompt("검색어를 입력하세요",query){query=it;show(page)}}}

 fun LinearLayout.header(title:String,plus:(()->Unit)?=null){
 row(60).apply{col(0,-2,1f).t(title,19,b=true);search();if(plus!=null)icon("plus27146",20,40,"추가",plus)}
 if(query!="")t("검색  $query   ×",13,accent,-2,38){query="";show(page)}}
 fun LinearLayout.empty(s:String){t(s,14,gray,-1,84)}
 fun LinearLayout.entry(label:String,desc:String="",badge:String="",pic:String="",act:()->Unit){
 row(78).apply{box(panel,18);pad(12,0);setOnClickListener{act()}
 if(pic.isNotEmpty())photo(pic,46) else t(label.take(1),17,accent,46,46,true).box(face,20)
 g(12);col(0,-2,1f).apply{t(label.take(24),14).maxLines=1;if(desc!=""){g(5);t(desc.take(32),12,gray).maxLines=1}}
 if(badge.isNotEmpty())t(badge,12,accent)};g(10)}
 fun ViewGroup.photo(url:String,n:Int,h:Int=n):ImageView{
 val im=put(ImageView(context),n,h);im.scaleType=ImageView.ScaleType.CENTER_CROP;im.box(tile,16);im.clipToOutline=true
 if(api.cloudUrl(url)||url.startsWith("/cloud/")||url.contains("/api/v1/"))api.http.newCall(Request.Builder().url(api.path(url)).build()).enqueue(object:Callback{
 override fun onFailure(c:Call,e:java.io.IOException){}
 override fun onResponse(c:Call,r:Response){r.use{val bmp=BitmapFactory.decodeStream(it.body!!.byteStream());im.post{im.setImageBitmap(bmp)}}}
 });return im}
 fun LinearLayout.home(){
 row(56).apply{mode(true)
 col(0,-2,1f).apply{gravity=END;row().apply{gravity=END;search();icon("bell26788",20,34,"알림"){show("알림")}}}}
 if(query!=""){t("검색  $query   ×",14,accent,-2,42){query="";show(page)}
 call(84,q="?type=clips&q="+Uri.encode(query)){grid("클립 검색",it.rows())};return}
 val slot=col()
 call(8){d->slot.apply{
 t("라이브 중인 친구",16,white,-2,46)
 val list=d.rows("liveFriends")
 if(list.isEmpty())empty("현재 방송 중인 친구가 없어요")
 else put(HorizontalScrollView(context)).row(94,-2).apply{for(l in list){
 val u=l.obj("publisher")
 col(66).apply{gravity=CENTER;setOnClickListener{watch(l)}
 col(64,64).apply{box(red,32);pad(4);if(u.has("avatarUrl"))photo(u.s("avatarUrl"),56) else t(u.s("name").take(1),16,white,-1,-1).box(face,30)}
 g(5);t(u.s("name").take(6),12)};g(12)}}
 if(d.optInt("unreadCount")>0)t("읽지 않은 알림 "+d.optInt("unreadCount")+"개",13,accent,-1,40){show("알림")}
 }}
 call(66,q="?sort=popular&limit=6"){grid("인기 클립",it.rows())}
 call(11){grid("친구들의 새로운 클립",it.rows())}
 }
 fun LinearLayout.grid(title:String,items:List<J>){
 t(title,16,white,-2,50)
 if(items.isEmpty())empty("아직 클립이 없어요")
 items.chunked(2).forEach{pair->row().apply{pair.forEachIndexed{j,c->
 if(j==1)g(12)
 col(0,-2,1f).apply{
 setOnClickListener{openClips(items,items.indexOf(c))}
 put(FrameLayout(context),-1,110).apply{
 box(tile,18);clipToOutline=true
 photo(c.s("thumbnailUrl"),-1,110)
 icon("play26788",24,28,"재생").layoutParams=FrameLayout.LayoutParams(dp(28),dp(28),CENTER)
 val seconds=c.optInt("durationMs")/1000
 if(seconds>0)t("%d:%02d".format(seconds/60,seconds%60),12).apply{
 box("#aa000000",8);pad(7,4)
 layoutParams=FrameLayout.LayoutParams(-2,-2,BOTTOM or START).apply{setMargins(dp(12),0,0,dp(12))}
 }
 };g(8);t(c.s("title"),14).maxLines=1;g(4)
 t(c.obj("author").s("name").take(8)+"   조회 "+c.optInt("viewCount")+"   ♡ "+c.optInt("likeCount"),11,gray)
 }};if(pair.size==1)col(0,1,1f)};g(16)}
 }
 fun openRoom(x:J){room=x;show("방")}
 fun LinearLayout.rooms(){
 header("대화방"){menu("대화방","새 대화방 만들기" to {prompt("대화방 이름"){call(14,b=json("title" to it)){openRoom(it.obj("room"))}}},
 "초대 링크로 입장" to {acceptLink()},"삭제한 방 복구" to {call(20){d->menu("복구할 방",*d.rows().map{x->x.s("title") to {call(21,x.s("roomId")){show(page)}}}.toTypedArray())}})}
 work({Triple(api.all(10),api.all(29),api.call(8).rows("recentRooms"))}){(rs,ds,last)->
 val items=(rs+ds).sortedByDescending{it.s("lastActivityAt")}
 if(items.isEmpty())empty("＋ 버튼으로 첫 대화방을 만들어 보세요")
 for(r in items){
 val title=r.s("title").ifEmpty{r.obj("peer").s("name")}
 if(!title.contains(query,true))continue
 val z=last.find{it.s("roomId")==r.s("roomId")}?:r
 entry(title,z.s("lastMessage").ifEmpty{if(r.has("peer"))"개인 메시지" else "멤버 "+r.optInt("memberCount")+"명"},if(r.s("liveId").isNotBlank())"LIVE" else z.optInt("unreadCount").takeIf{it>0}?.toString()?:"",r.s("imageUrl")){openRoom(r)}
 }}
 }
 private var pending=""
 private fun remember(u:Uri?):Boolean{
 if(u==null||!u.isHierarchical)return false
 val raw=when{
 u.scheme=="https"&&u.host==Uri.parse(api.origin).host&&u.path in listOf("/","/join","/v1")->u.fragment.orEmpty()
 u.scheme=="plyt-cloud"&&u.host=="open"->u.lastPathSegment+"="+u.getQueryParameter("token")
 else->return false}
 if(!Regex("(invite|friend|share)=[A-Za-z0-9_-]{10,180}").matches(raw))return false
 pending="#"+raw;return true}
 fun consume(){val link=pending;if(link.isBlank())return;pending="";resolveLink(link)}
 fun acceptLink(){prompt("친구 · 대화방 · 클립 링크 붙여넣기"){link->resolveLink(link)}}
 fun resolveLink(link:String){
 val token=json("token" to link.substringAfterLast("="))
 when{
 link.contains("#friend=")->confirm("초대한 친구의 프로필을 열까요? 새 계정은 자동으로 팔로우할 수 있어요."){call(77,b=token){if(it.s("inviterId").isBlank())msg("초대한 친구를 팔로우했어요.")else user(it.s("inviterId"))}}
 link.contains("#share=")->call(64,b=token){openClips(listOf(it.obj("clip")),0,it)}
 else->call(83,b=token){d->confirm(d.s("title")+" · "+d.optInt("memberCount")+"명\n이 대화방에 참여할까요?"){call(25,b=token){openRoom(it)}}}
 }}
 fun botDM(){
    root.row(62).apply{
        pad(10,0)
        icon("chevronleft27211",18,36,"뒤로"){show("친구")}
        t("P",18,bg,40,40,true).box(accent,14)
        g(10)
        col(0,-2,1f).apply{
            t("PLYT  ✓ 공식 BOT",15,white,-2,22,true)
            t("사용법 안내 · 체험 전용",12,gray)
        }
        t("⋮",24,white,40,40){
            menu("대화 메뉴","이 기기에서 봇 숨기기" to {save("bot.hidden.$uid","1");show("친구")})
        }.box(field,20)
    }
    val sc=root.put(ScrollView(this),-1,0,1f)
    sc.isFillViewport=true
    val bubbles=sc.col().apply{gravity=BOTTOM;pad(14,10)}
    fun bubble(text:String,mine:Boolean=false){
        bubbles.row().apply{
            gravity=if(mine) END else START
            if(!mine){t("P",14,bg,30,30,true).box(accent,15);g(8)}
            t(text,14,if(mine)bg else white).apply{
                maxWidth=dp(240);gravity=START;box(if(mine)accent else "#333740",20);pad(14,10)
            }
        }
        bubbles.g(12)
    }
    bubbles.t("오늘",12,gray,-1,36)
    bubble("어서 오세요! 👋 저는 PLYT의 첫 번째 친구예요. 혼자서도 해볼 수 있는 체험을 골라 보세요.")
    val reply="저도 같이 할래요!"
    val extra=bubbles.col()
    fun send(text:String){
        if(text.isBlank())return
        movie?.stopPlayback()
        movie=null
        bubbles.removeView(extra)
        extra.removeAllViews()
        bubble(text,true)
        when{
            text==reply -> bubble("좋아요! 대화 탭에서 + 버튼으로 방을 만들고 초대 링크를 공유해 보세요.")
            "라이브" in text || "방송" in text || "클립" in text -> {
                val loop="클립" !in text
                bubble(if(loop)"DEMO · 모의 라이브 (녹화 반복)" else "DEMO · 랠리 하이라이트 10초")
                val player=extra.put(VideoView(this),-1,190)
                movie=player
                player.setMediaController(MediaController(this).apply{setAnchorView(player)})
                player.setOnPreparedListener{it.isLooping=loop;player.start()}
                player.setVideoURI(Uri.parse("android.resource://$packageName/${R.raw.rally}"))
            }
            "친구" in text -> {
                bubble("친구 탭에서 + 버튼으로 친구 초대 링크를 공유하세요. 서로 팔로우하면 친구가 돼요.")
                extra.btn("초대 링크 공유"){inviteFriend()}
            }
            "대화" in text || "연습" in text -> {
                bubble("오늘 같이 한 판 할까요?")
                extra.btn(reply){send(reply)}
            }
            else -> bubble("대화방, 라이브, 클립, 친구 추가 중 궁금한 걸 골라 주세요.")
        }
        bubbles.put(extra)
        sc.post{sc.fullScroll(View.FOCUS_DOWN)}
    }
    root.t("체험 내용은 다른 사람에게 전송되지 않아요.",12,gray,-1,30)
    root.put(HorizontalScrollView(this),-1,44).row(44,-2).apply{
        pad(12,0)
        for(topic in listOf("대화방 체험","라이브 체험","샘플 클립","친구 추가 방법")){
            t(topic,13,accent,-2,38){send(topic)}.apply{pad(12,0);box(field,20)}
            g(8)
        }
    }
    root.row(62).apply{
        pad(14,0)
        val e=input("메시지 보내기",1f)
        e.box(field,24);g(8)
        fun submit(){send(e.text.toString().trim());e.setText("")}
        e.setOnEditorActionListener{_,_,_->submit();true}
        icon("send27211",18,38,"보내기"){submit()}.box(accent,22)
    }
 }
 fun LinearLayout.friends(){
 val title=row(64).run {
    val count=col(0,-2,1f).t("친구",19,b=true)
    t("친구 추가",14,white,84,42,true){addFriendByTag()}.box(field,14)
    g(6)
    t("친구 초대",14,bg,88,42,true){inviteFriend()}.box(accent,14)
    count
 }
 if(prefs.getString("bot.hidden.$uid","")=="1")
    t("공식 봇 다시 표시",13,gray,-1,48){save("bot.hidden.$uid","");show("친구")}
 else entry("PLYT  ✓ 공식 BOT","사용법 안내 · 샘플 체험","DM"){show("공식 봇")}
 work({api.all(75)}){xs->
    title.text="친구 ${xs.size}명"
    fun rank(x:J)=when{
        x.obj("live").s("roomId").isNotEmpty()->0
        x.optBoolean("online")->1
        else->2
    }
    for(x in xs.sortedBy{rank(it)}){
        val u=x.obj("user")
        val id=u.s("userId")
        val broadcast=x.obj("live")
        val name=u.s("name")
        val state=rank(x)
        row(74).apply{
            box(panel,20);pad(10,0)
            setOnClickListener{user(id)}
            if(u.s("avatarUrl").isNotBlank())photo(u.s("avatarUrl"),36)
            else t(name.take(1),14,white,36,36,true).box(face,18)
            g(8)
            col(0,-2,1f).apply{
                t(name,14).maxLines=1
                g(4)
                val status=when(state){
                    0->listOf(broadcast.s("title"),broadcast.s("gameName")).filter{it.isNotBlank()}.joinToString(" · ").ifEmpty{"라이브 중"}
                    1->"접속 중"
                    else->"오프라인"
                }
                t(status,12,when(state){0->"#ff767d";1->"#46dea1";else->gray}).maxLines=1
            }
            if(state==0){
                t("시청하기",12,bg,64,40){call(35,broadcast.s("liveId")){watch(it,x.s("streamId"))}}.box(accent,14)
                g(6)
            }
            t("DM",13,white,46,40){call(30,b=json("userId" to id)){openRoom(it)}}.box(field,14)
            g(6)
            t("•••",12,white,38,38){user(id)}.apply{box(field,19);contentDescription="친구 메뉴"}
        }
        g(10)
    }
 }
 }
 fun addFriendByTag(){
    prompt("닉네임#숫자 4자리"){handle->
        if(!Regex(".{2,20}#[0-9]{4}").matches(handle)){
            msg("닉네임 뒤에 #과 숫자 4자리를 붙여 주세요.")
            return@prompt
        }
        call(78,handle){match->
            val account=match.obj("user")
            val id=account.s("userId")
            when{
                id.isBlank() || match.optBoolean("blocked")->msg("사용자를 찾지 못했어요.")
                id==uid->msg("나 자신은 친구로 추가할 수 없어요.")
                match.optBoolean("mutual")->msg("이미 친구예요.")
                match.optBoolean("following")->msg("상대방도 팔로우하면 친구가 돼요.")
                else->confirm(account.s("name")+"#"+account.s("tag")+"님을 팔로우할까요?"){
                    call(72,id,json("following" to true)){
                        show("친구")
                        msg("서로 팔로우하면 친구 목록에 표시돼요.")
                    }
                }
            }
        }
    }
 }
 fun inviteFriend(){call(76){share(it.s("url"))}}
 fun follows(dir:String){work({api.all(74,q="?direction=$dir")}){xs->menu("계정 선택",*xs.map{x->x.s("name") to {user(x.s("userId"))}}.toTypedArray())}}
 fun user(id:String){
 if(id==uid){show("내 정보");return}
 call(78,id){d->
 val f=d.optBoolean("following");val blocked=d.optBoolean("blocked")
 menu(d.obj("user").s("name")+" · "+d.s("bio"),
 (if(f)"팔로우 취소" else "팔로우") to {call(72,id,json("following" to !f)){show(page)}},
 (if(d.optBoolean("mutual"))"메시지 보내기" else "") to {call(30,b=json("userId" to id)){openRoom(it)}},
 "공개 클립" to {call(79,id){openClips(it.rows(),0)}},
 (if(blocked)"차단 해제" else "차단") to {confirm("차단 상태를 변경할까요?"){call(73,id,json("blocked" to !blocked)){show(page)}}},
 "신고" to {prompt("신고 사유"){call(89,id,json("reason" to "other","detail" to it))}})
 }}
 fun LinearLayout.notes(){
 header("알림")
 work({api.all(12)}){ns->if(ns.isEmpty())empty("새 알림이 없어요")
 for(n in ns){
 val k=n.s("kind");val a=n.obj("actor")
 val label=a.s("name")+" · "+(mapOf("roomInvite" to "대화방 초대","comment" to "댓글","follow" to "팔로우","liveStarted" to "방송 시작")[k]?:k)
 if(label.contains(query,true))entry(label,n.s("createdAt").take(16).replace("T"," "),if(n.has("readAt"))"" else "●"){
 val id=n.s("resourceId")
 call(13,n.s("notificationId")){when(k){
 "roomInvite"->menu("대화방 초대","수락" to {call(26,id,json("decision" to "accept")){openRoom(it.obj("room"))}},"거절" to {call(26,id,json("decision" to "decline")){show(page)}})
 "comment"->call(67,id){openClips(listOf(it.obj("clip")),0,it)}
 "liveStarted"->call(35,id){watch(it)}
 else->user(a.s("userId"))}}
 }}}}
 fun retire(){
     call(7){me->
         val account=me.obj("user")
         confirm("탈퇴하면 로그인할 수 없고 클립은 비공개가 됩니다. 기존 메시지와 댓글은 남습니다. 계속할까요?"){
             prompt("탈퇴 확인 · 현재 닉네임을 입력해 주세요"){
                 if(it!=account.s("name"))msg("닉네임이 일치하지 않아요.")
                 else call(90,b=json("confirmUserId" to account.s("userId"))){
                     uid="";room=J();live=J();pending="";show("로그인")
                 }
             }
         }
     }
 }
 fun logout(){
   confirm("이 기기에서 로그아웃할까요?"){
      call(6){uid="";room=J();live=J();pending="";show("로그인")}
   }
 }
 fun LinearLayout.profile(){
 row(58).apply{col(0,-2,1f).t("내 정보",19,b=true);t("로그아웃",13,"#FF9898",72,42){logout()}.apply{box(field,12);tag="profile-logout"};g(6);icon("share226911",20,36,"공유"){inviteFriend()};icon("settings26911",20,36,"설정"){
 menu("설정","약관 · 개인정보 · 계정 삭제 요청" to {policyMenu()},"커피 후원하기" to {coffee()},"효과 이미지" to {effects()},"초대 링크 입력" to {acceptLink()},"로그아웃" to {logout()},"회원 탈퇴" to {menu("전체 삭제 요청은 탈퇴 전에 신청해 주세요","계정 및 관련 데이터 삭제 요청" to {openPolicy("delete-account#request")},"기존 회원 탈퇴 진행" to {retire()})})}}
 call(78,uid){d->val u=d.obj("user");val name=u.s("name")
 col().apply{box(panel,24);gravity=CENTER;pad(16)
 if(u.has("avatarUrl"))photo(u.s("avatarUrl"),80) else t(name.take(1),27,white,80,80,true).box(face,40)
 g(10);t(name,20,b=true);if(d.s("bio")!="")t(d.s("bio"),13,gray);g(12)
 row().apply{gravity=CENTER
 t("팔로워 "+d.optInt("followerCount"),12,white,-2,34){follows("followers")};g(16)
 t("팔로잉 "+d.optInt("followingCount"),12,white,-2,34){follows("following")};g(16);t("조회수 "+d.optInt("totalViews"),12)}
 g(12);btn("프로필 수정"){menu("프로필 수정",
 "닉네임" to {prompt("닉네임",name){call(80,b=json("name" to it)){show(page)}}},
 "소개" to {prompt("소개",d.s("bio")){call(80,b=json("bio" to it)){show(page)}}},
 "사진 선택" to {upload("avatar")},"사진 삭제" to {call(80,b=json("removeAvatar" to true)){show(page)}})}
 }}
 if(BuildConfig.DIRECT)call(111){result->
  t("비공개 녹화",16,white,-2,48)
  if(result.rows().isEmpty())empty("클라우드에 저장한 녹화가 없어요")
  for(file in result.rows())entry("PLYT · "+file.s("createdAt").take(10),"내 계정에서만 볼 수 있어요","재생"){
   call(111){fresh->
    fresh.rows().find{it.s("id")==file.s("id")}?.let{preview(json("playlistUrl" to it.s("playbackUrl")))}
   }
  }
 }
 work({api.all(58)}){grid("내 클립",it)}
 }
 fun effects(){menu("효과 선택",*listOf("win","lose","cheer").mapIndexed{i,k->listOf("성공","실패","응원")[i] to {menu("이미지","선택" to {upload(k)},"기본값" to {call(88,k,json("reset" to true))})}}.toTypedArray())}

 fun upload(kind:String){
 val conv=cid;val rid=roomId
 picker={uri->work({
 val name=contentResolver.query(uri,null,null,null,null)?.use{c->if(c.moveToFirst())c.getString(c.getColumnIndexOrThrow("_display_name")) else null}?:"image.jpg"
 val bytes=contentResolver.openInputStream(uri)!!.use{input->
 val out=java.io.ByteArrayOutputStream();val buf=ByteArray(8192)
 while(true){val n=input.read(buf);if(n<0)break;out.write(buf,0,n);check(out.size()<=2000000){"파일은 2MB까지 보낼 수 있어요"}}
 out.toByteArray()}
 if(kind=="chat")api.file(32,conv,uuid(),name,bytes)
 else{
 val a=api.file(47,"",kind,name,bytes).s("assetId")
 for(i in 0..50){
 val status=api.call(48,a).s("status")
 if(status=="approved")break
 check(status!="rejected"){"서버가 이미지 형식을 거부했습니다"}
 if(i==50)error("이미지 승인 대기 중입니다")
 Thread.sleep(250)}
 when(kind){"avatar"->api.call(80,b=json("avatarId" to a));"room"->api.call(16,rid,json("imageId" to a));else->api.call(88,kind,json("assetId" to a))}
 }
 }){if(kind=="chat")onEvent("message.created",it) else show(page)}}
 startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply{type=if(kind=="chat")"*/*" else "image/*";addCategory(Intent.CATEGORY_OPENABLE)},10)
 }
 fun download(m:J){val c=cid
 picker={uri->work({val d=api.call(31,c,q="?fileId="+m.s("fileId"));contentResolver.openOutputStream(uri)!!.use{it.write(android.util.Base64.decode(d.s("content"),0))}}){msg("저장했습니다")}}
 startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE,m.s("text")),10)}
 fun roomMenu(){
 val owner=room.s("ownerId")==uid
 fun admin(s:String)=if(owner)s else ""
 menu(room.s("title"),"방송 시작" to {askCast()},
 "멤버" to {call(22,roomId){d->menu("멤버",*d.rows().map{x->val u=x.obj("user");val id=u.s("userId")
 u.s("name") to {menu(u.s("name"),"프로필" to {user(id)},admin("방장 위임") to {confirm("이 멤버에게 위임할까요?"){call(17,roomId,json("userId" to id)){show(page)}}},admin("내보내기") to {confirm("이 멤버를 내보낼까요?"){call(28,"$roomId/$id"){show(page)}}})}}.toTypedArray())}},
 admin("초대 링크 공유") to {call(23,roomId){share(it.s("url"))}},
 admin("친구 초대") to {call(75){d->menu("친구 선택",*d.rows().map{x->x.obj("user").s("name") to {call(24,roomId,json("recipientId" to x.obj("user").s("userId")))}}.toTypedArray())}},
 admin("보낸 초대 취소") to {call(85,roomId){d->menu("초대 취소",*d.rows().map{x->x.s("recipientId") to {call(27,x.s("invitationId"))}}.toTypedArray())}},
 admin("이름 변경") to {prompt("방 이름",room.s("title")){call(16,roomId,json("title" to it)){openRoom(it)}}},
 admin("사진 변경") to {upload("room")},
 admin("대화방 삭제") to {confirm("대화방을 삭제할까요?"){call(19,roomId){show("대화")}}},
 "나가기" to {confirm("대화방에서 나갈까요?"){call(18,roomId){show("대화")}}})
 }

 fun chat(){
 roomRefresh=null;val watching=page=="라이브"
 if(watching)player() else{
 val title=root.row(58).apply{pad(8,0);icon("chevronleft27211",18,36,"뒤로"){show("대화")}}
 if(roomId.isEmpty()){
    title.t(room.obj("peer").s("name").take(1),16,bg,38,38,true).box(accent,14)
    title.g(8)
 }
 val label=title.col(0,-2,1f).t(room.s("title").ifEmpty{room.obj("peer").s("name")},15)
 title.search();title.icon("filetext27211",20,36,"파일 모아보기"){query="파일만";show(page)}
 val banner=root.col()
 if(roomId!=""){
 title.t("⋮",24,accent,34,44){roomMenu()}
 fun refresh(){call(15,roomId){d->room=d;label.text=d.s("title")+"  ·  "+d.optInt("memberCount")
 banner.removeAllViews()
 banner.apply{pad(16,0);row(50).apply{box(field);pad(12,0)
 val active=d.s("liveId")!=""
 col(0,-2,1f).t(if(active)"라이브 중" else "대화방 라이브",13,if(active)red else gray)
 t(if(active)"보러 가기" else "방송 시작",13,bg,86,34,true){if(active)call(35,d.s("liveId")){watch(it)} else askCast()}.box(accent,12)}}}}
 refresh();label.setOnClickListener{refresh()};roomRefresh={refresh()}
 }else label.setOnClickListener{user(room.obj("peer").s("userId"))}
 if(query!="")root.t("$query   ×",13,accent,-1,38){query="";show(page)}
 }
 val sc=root.put(ScrollView(this),-1,0,1f);sc.isFillViewport=true
 val bubbles=sc.col().apply{gravity=BOTTOM;pad(16,10)}
 val displayed=mutableSetOf<String>();var last=0;var count=50
 fun bubble(x:J){
 val mine=x.obj("author").s("userId")==uid
 bubbles.row().apply{gravity=if(mine)END else START
 if(!mine && (watching || roomId.isNotEmpty())){t(x.obj("author").s("name").take(4),11,gray,-2,36){user(x.obj("author").s("userId"))};g(8)}
 t((if(x.s("fileId").isNotBlank())"↓ " else "")+x.s("text").ifEmpty{"▶ 클립 보기"},14,if(mine)bg else white).apply{
 maxWidth=dp(246);gravity=START;box(if(mine)accent else field,16);pad(12,10)
 if(x.s("fileId").isNotBlank())setOnClickListener{download(x)}
 if(x.s("clipId").isNotBlank())setOnClickListener{call(67,x.s("clipId")){openClips(listOf(it.obj("clip")),0,it)}}
 }}
 bubbles.g(10)}
 fun loadMessages(){
 val c=cid
 val q=when(query){"파일만"->"&search=&files=1";""->"";else->"&search="+Uri.encode(query)}
 val n=count
 work({
 var data=api.call(31,c,q="?limit=50$q");val items=data.rows().toMutableList()
 while(items.size<n&&data.s("nextCursor")!=""){data=api.call(31,c,q="?limit=50$q&cursor="+Uri.encode(data.s("nextCursor")));items.addAll(0,data.rows())}
 items to data.s("nextCursor").isNotEmpty()
 }){(items,more)->
 val bottom=sc.scrollY+sc.height>=bubbles.height-dp(55)
 if(displayed.isEmpty()||items.any{it.s("messageId") !in displayed}){
 displayed.clear();bubbles.removeAllViews()
 if(more)bubbles.t("이전 메시지",13,accent,-1,38){count+=50;loadMessages()}
 items.forEach{displayed.add(it.s("messageId"));bubble(it)}
 if(bottom&&count==50)sc.post{sc.fullScroll(View.FOCUS_DOWN)}
 val seq=items.lastOrNull()?.optInt("seq")?:0
 if(seq>last&&query==""){last=seq;call(33,c,json("lastReadSeq" to seq)){}}
 }}
 }
 onEvent={type,d->when(type){
 "message.created"->{if(watching && d.s("conversationId")==cid)ink?.event(type,d);loadMessages()}
 "subscription.ready"->if(d.s("topic")=="conversation")loadMessages()
 "live.changed"->if(watching)mediaEvent(type,d) else if(d.s("roomId")==roomId)roomRefresh?.invoke()
 "notification.created"->if(!watching&&d.s("kind")=="liveStarted")msg("방송이 시작됐어요")
 else->if(watching)mediaEvent(type,d)
 }}
 loadMessages()
 root.row(62).apply{pad(14,0)
 icon("plus27211",16,38,"첨부 및 메뉴"){menu("추가","파일 보내기 · 최대 2MB" to {upload("chat")},(if(watching)"라이브 메뉴" else if(roomId!="")"대화방 관리" else "") to {if(watching)liveMenu() else roomMenu()})}.box(field,22)
 g(8);val e=input("메시지 보내기",1f);e.box(field,24);g(8)
 fun send(){val text=e.text.toString().trim();if(text.isEmpty()||!e.isEnabled)return
 val b=json("clientEventId" to uuid(),"text" to text);if(watching)b.put("liveId",lid)
 e.isEnabled=false;e.postDelayed({e.isEnabled=true},1800)
 call(32,cid,b){e.isEnabled=true;e.setText("");loadMessages();sc.postDelayed({sc.fullScroll(View.FOCUS_DOWN)},250)}}
 e.setOnEditorActionListener{_,_,_->send();true}
 icon("send27211",18,38,"보내기"){send()}.box(accent,22)}
 }
 var playlist=listOf<J>();var index=0;var shared:J?=null
 fun openClips(xs:List<J>,i:Int,d:J?=null){if(xs.isEmpty()){msg("클립이 없습니다");return};playlist=xs;index=i;shared=d;show("숏츠")}
 fun feed(){
 if(playlist.isEmpty())work({api.all(66)}){if(it.isEmpty()){msg("공개된 클립이 없습니다");show("홈")}else openClips(it,0)}
 else{
 val stage=root.put(FrameLayout(this),-1,0,1f)
 val c=playlist[index]
 if(shared!=null)stage.playClip(shared!!) else call(67,c.s("clipId")){stage.playClip(it)}
 }}
 fun FrameLayout.playClip(d:J){
 val c=d.obj("clip");val id=c.s("clipId");val a=c.obj("author");val person=a.s("userId")
 setBackgroundColor(Color.parseColor(tile))
 val v=VideoView(context);movie=v;addView(v,FrameLayout.LayoutParams(-1,-1,CENTER))
 v.setVideoURI(Uri.parse(api.path(d.s("playbackUrl"))),mapOf("ngrok-skip-browser-warning" to "PLYT"));v.setOnPreparedListener{it.isLooping=true;v.start()}
 var start=0f
 v.setOnTouchListener{_,e->if(e.action==0)start=e.y
 if(e.action==1){if(kotlin.math.abs(e.y-start)>dp(55)){index=(index+playlist.size+(if(e.y<start)1 else -1))%playlist.size;show("숏츠")}else if(v.isPlaying)v.pause() else v.start()};true}
 col().apply{layoutParams=FrameLayout.LayoutParams(-1,-2,BOTTOM or START);pad(20);setBackgroundColor(0x66000000)
 row().apply{t(a.s("name").take(14),15){user(person)};g(10)
 if(person==uid)t("관리",13,bg,68,34){manageClip(c)}.box(accent)
 else if(shared==null)call(78,person){u->var f=u.optBoolean("following")
 val button=t(if(f)"팔로잉" else "팔로우",13,bg,68,34);button.box(accent)
 button.setOnClickListener{call(72,person,json("following" to !f)){f=it.optBoolean("following");button.text=if(f)"팔로잉" else "팔로우"}}}}
 g(10);t(c.s("title"),16);g(8);t("위로 밀면 다음 숏츠",12,gray)}
 col().apply{layoutParams=FrameLayout.LayoutParams(dp(78),-2,BOTTOM or END);gravity=CENTER;g(10)
 var liked=c.optBoolean("liked")
 val heart=icon("heart27027",26,42,"좋아요");val likes=t(c.s("likeCount"),12)
 fun tint(){heart.setColorFilter(Color.parseColor(if(liked)accent else white))}
 tint();heart.setOnClickListener{call(68,id,json("liked" to !liked)){liked=it.optBoolean("liked");tint();likes.text=it.s("likeCount")}}
 g(12);icon("messagecircle27027",26,42,"댓글"){comments(id)};t(c.s("commentCount"),12);g(12)
 icon("eye27027",26,42);t(c.s("viewCount"),12);g(12)
 if(uid==person){icon("share227027",26,42,"공유"){call(62,id){share(it.s("url"))}};t("공유",12)}
 g(134)}
 }
 fun comments(id:String){call(69,id){d->
 val xs=d.rows()
 val names=listOf("＋ 댓글 쓰기")+xs.map{it.obj("author").s("name")+"   "+it.s("text")}
 PlytDialog(this).heading("댓글").setItems(names.toTypedArray()){_,i->
 if(i==0)prompt("댓글"){call(70,id,json("text" to it)){comments(id)}}
 else{val x=xs[i-1];if(x.obj("author").s("userId")==uid)confirm("댓글을 지울까요?"){call(71,x.s("commentId")){comments(id)}}else user(x.obj("author").s("userId"))}
 }.present()}}
 fun manageClip(c:J){
 val id=c.s("clipId");val pub=c.s("visibility")=="public"
 menu("내 클립","제목 변경" to {prompt("제목",c.s("title")){call(59,id,json("title" to it)){show(page)}}},
 (if(pub)"비공개로 전환" else "공개하기") to {call(59,id,json("visibility" to if(pub)"private" else "public")){show(page)}},
 "원래 방에 공유" to {call(10){xs->menu("녹화한 방 선택",*xs.rows().map{x->x.s("title") to {call(61,x.s("roomId"),json("clipId" to id))}}.toTypedArray())}},
 "삭제" to {confirm("클립을 영구 삭제할까요?"){call(60,id){playlist=emptyList();show("내 정보")}}})}

 var projection:Intent?=null;var mic=false
 fun LinearLayout.broadcasts(){
 header("라이브"){show("대화")}
 work({api.all(10)}){rs->
 if(rs.isEmpty())empty("대화방에서 방송을 시작해 보세요")
 for(r in rs.filter{it.s("title").contains(query,true)}){
 entry(r.s("title"),if(r.s("liveId").isNotBlank())"방송 보기" else "대화방으로 이동",if(r.s("liveId").isNotBlank())"LIVE" else ""){
 if(r.s("liveId").isNotBlank())call(35,r.s("liveId")){watch(it)} else openRoom(r)}
 }}}
 fun watch(l:J,target:String=""){
 val streams=l.rows("streams")
 val selected=streams.find{it.s("streamId")==target}?:streams.firstOrNull{it.s("state")=="live"}
 if(selected==null){msg("현재 시청 가능한 방송이 없습니다");return}
 if(selected.obj("publisher").s("userId")==uid){msg("다른 기기에서 송출 중인 본인 방송입니다");return}
 call(15,l.s("roomId")){room=it;live=l;stream=selected;projection=null;show("라이브")}}
 fun askCast(){
 menu("화면 공유 · 알림과 개인정보에 주의하세요. 시청자 그림은 라이브 메뉴에서 끌 수 있어요.",
 "화면만 공유" to {mic=false;requestProjection()},
 "화면과 마이크 공유" to {mic=true;if(checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)==0)requestProjection() else requestPermissions(arrayOf(android.Manifest.permission.RECORD_AUDIO),22)})}
 override fun onRequestPermissionsResult(code:Int,p:Array<out String>,r:IntArray){super.onRequestPermissionsResult(code,p,r);if(code==22&&r.firstOrNull()==0)requestProjection()}
 fun requestProjection(){startActivityForResult(getSystemService(MediaProjectionManager::class.java).createScreenCaptureIntent(),20)}
 override fun onActivityResult(code:Int,result:Int,data:Intent?){
 super.onActivityResult(code,result,data)
 if(code==10){val f=picker;picker=null;if(result==RESULT_OK)data?.data?.let{f?.invoke(it)}}
 if(code==20&&result==RESULT_OK&&data!=null){
 val current=room.s("liveId")
 if(current=="")call(34,roomId,json("title" to room.s("title"))){begin(it,it.rows("streams").first(),data)}
 else call(86,current,json("title" to room.s("title"))){s->call(35,current){begin(it,s,data)}}
 }}
 fun begin(l:J,s:J,data:Intent){
    live=l;stream=s;projection=data;room.put("liveId",l.s("liveId"));show("라이브")
 }
 var ink:Ink?=null
 fun player(){
 casting=projection!=null
 val stage=root.put(FrameLayout(this),-1,200);stage.setBackgroundColor(Color.parseColor(tile))
 val renderer=org.webrtc.SurfaceViewRenderer(this);stage.addView(renderer,FrameLayout.LayoutParams(-1,-1))
 if(casting)stage.t("공유 중 · 댓글과 그림이 여기에 표시돼요",15,white,-1,-1)
 val status=stage.t("연결 중",12,white,-2,28);status.box(red,8);status.pad(10,0)
 val drawing=Ink(this);if(casting)drawing.ratio=resources.displayMetrics.run{widthPixels.toFloat()/heightPixels};stage.addView(drawing,FrameLayout.LayoutParams(-1,-1));ink=drawing
 if(casting)root.t("다른 앱 위에 댓글·그림 표시 켜기 / 끄기",13,accent,-1,42){overlay.toggle()}.box(field,10)
 root.row(54).apply{pad(12,0);col(0,-2,1f).apply{t(stream.s("title").take(18),14);t(stream.obj("publisher").s("name"),12,gray)}
 if(!BuildConfig.DIRECT)t("클립",13,white,54,36){edit()}.box(field);g(6);t("메뉴",13,white,54,36){liveMenu()}.box(field);g(6)
 t(if(casting)"종료" else "나가기",13,accent,56,36){show("방")}}
 root.put(HorizontalScrollView(this),-1,40).row(40,-2).apply{g(12)
 for(s in live.rows("streams")){
 t(s.obj("publisher").s("name"),13,if(s.s("streamId")==sid)accent else gray,-2,32){
 if(!casting)call(35,lid){watch(it,s.s("streamId"))}}.apply{pad(12,0);box(field,10)};g(6)}
 }
 fun launchMedia(){
 val request=projection;projection=null
 runCatching{rtc=Media(this,lid,sid,request,mic,renderer){status.text=it};rtc?.start()}.onFailure{problem(it)}
 }
 if(casting){CastService.ready={launchMedia()};startForegroundService(Intent(this,CastService::class.java).putExtra("mic",mic))}else launchMedia()
 }
 fun mediaEvent(type:String,d:J){
 if(d.has("streamId")&&d.s("streamId")!=sid)return
 when(type){
 "drawing.created","drawing.removed","drawing.cleared"->ink?.event(type,d)
 "cheer.created"->ink?.event(type,d)
 "drawing.settings"->{stream.put("drawingEnabled",d.optBoolean("enabled"));if(!d.optBoolean("enabled"))ink?.drawing=false}
 "error"->msg(d.s("message").ifBlank{"요청을 처리할 수 없어요."})
 "effect.play"->msg("미션 "+if(d.s("result")=="success")"성공!" else "실패")
 "mission.created"->msg("새 미션 · "+d.s("text"))
 "live.changed"->if(d.s("liveId")==lid){
   val current=d.rows("streams").find{it.s("streamId")==sid}
   if(d.s("state")=="ended"||current==null){disconnect();show("방");msg("방송이 종료됐습니다")}
   else stream=current
 }
 "live.ended"->if(!casting){msg("방송이 종료됐습니다");show("방")}
 }}
 fun liveMenu(){
 menu("라이브",
 "시청자 목록" to {call(39,lid){d->menu("시청자",*d.rows().map{x->x.s("name") to {user(x.s("userId"))}}.toTypedArray())}},
 (if(!casting)"응원하기" else "") to {prompt("응원 메시지"){call(46,lid,json("streamId" to sid,"message" to it))}},
 (if(!casting)"미션 보내기" else "") to {prompt("미션"){call(43,lid,json("streamId" to sid,"text" to it))}},
 "미션 목록" to {missions()},
 (if(casting)if(overlay.enabled)"플로팅 끄기" else "플로팅 켜기" else "") to {overlay.toggle()},
 (if(!casting)"그리기 켜기 / 끄기" else "") to {if(!stream.optBoolean("drawingEnabled"))msg("방송자가 그림을 허용하면 그릴 수 있어요.")else ink?.apply{drawing=!drawing;msg(if(drawing)"영상 위에 그려 보세요" else "그리기 종료")}},
 (if(casting)"그림 권한" else "") to {menu("권한","허용" to {drawPermission(true)},"차단" to {drawPermission(false)},"전체 지우기" to {socket?.sendEvent("drawing.clear",json("liveId" to lid,"streamId" to sid));Unit})},
 (if(BuildConfig.DIRECT)"" else "다시보기") to {call(52,lid,q="?streamId=$sid"){preview(it)}},
 (if(!casting)"함께 송출" else "") to {askCast()})
 }
 fun drawPermission(on:Boolean){call(51,lid,json("enabled" to on,"streamId" to sid)){stream.put("drawingEnabled",on);if(!on)ink?.drawing=false}}
 fun missions(){call(42,lid){d->menu("미션",*d.rows().filter{it.s("streamId")==sid}.map{m->
 (m.s("state")+" · "+m.s("text")) to {
 val pending=m.s("state")=="pending"
 fun decide(v:String){call(if(pending)44 else 45,m.s("missionId"),json("version" to m.optInt("version"),(if(pending)"decision" else "result") to v)){missions()}}
 if(casting&&m.s("state") in listOf("pending","accepted"))menu(m.s("text"),(if(pending)"수락" else "성공") to {decide(if(pending)"accept" else "success")},(if(pending)"거절" else "실패") to {decide(if(pending)"reject" else "failure")})
 else msg(m.s("text"))
 }}.toTypedArray())}}
 fun preview(d:J){
 val v=VideoView(this);val controls=MediaController(this);v.setMediaController(controls)
 val dialog=PlytDialog(this).setView(v).setPositiveButton("닫기",null).present()
 dialog.setOnDismissListener{v.stopPlayback()};v.setVideoURI(Uri.parse(api.path(d.s("playlistUrl"))),mapOf("ngrok-skip-browser-warning" to "PLYT"));v.start()}
 fun edit(){call(53,lid,q="?streamId=$sid"){d->
 val id=d.s("editId");val end=d.optLong("anchorMs");val max=((end-d.optLong("earliestMs"))/1000).toInt()
 if(max<1){msg("녹화 구간이 부족합니다");call(54,id){};return@call}
 val box=LinearLayout(this).apply{orientation=1;pad(18)}
 val title=box.input("제목");val start=box.input("시작 · 몇 초 전");start.setText(minOf(15,max).toString());val stop=box.input("끝 · 몇 초 전");stop.setText("0")
 val fx=box.put(CheckBox(this));fx.text="효과 포함";fx.isChecked=true
 val dlg=PlytDialog(this).heading("최근 ${max}초에서 클립 만들기").setView(box).setNeutralButton("미리보기",null).setPositiveButton("저장",null).setNegativeButton("취소"){_,_->call(54,id){}}.present()
 dlg.setOnCancelListener{call(54,id){}}
 dlg.getButton(-3).setOnClickListener{preview(d)}
 dlg.getButton(-1).setOnClickListener{
 val x=start.text.toString().toIntOrNull()?:0;val z=stop.text.toString().toIntOrNull()?:-1
 if(x !in 1..max||z !in 0 until x||title.text.isBlank())msg("제목과 시작·끝 시간을 확인하세요")
 else {dlg.dismiss();call(55,id,json("title" to title.text.toString(),"startMs" to end-x*1000L,"endMs" to end-z*1000L,"includeEffects" to fx.isChecked)){job(it.s("jobId"))}}}
 }}
 fun job(id:String){val g=generation;root.postDelayed({if(g==generation)call(56,id){d->when(d.s("status")){
 "ready"->msg("내 클립에 저장했습니다")
 "failed"->confirm("인코딩을 다시 시도할까요?"){call(57,id){job(it.s("jobId"))}}
 else->job(id)}}},1800)}
}
