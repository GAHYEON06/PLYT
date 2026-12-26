package com.plyt.mobile

import android.graphics.Color
import android.graphics.BitmapFactory
import android.widget.*
import android.view.Gravity
import android.content.Intent
import android.text.*

fun MainActivity.profileSetup(){
    disconnect()
    page="프로필 설정"
    root.removeAllViews()
    topBar(false)
    val scroll=root.put(ScrollView(this),-1,-1)
    scroll.isFillViewport=true
    val outer=scroll.col().apply{gravity=Gravity.CENTER;pad(18,24)}

    val card=outer.col().apply{box(panel,22);pad(20,24)}
    card.t("프로필을 만들어주세요",20,white,-1,32,true).gravity=Gravity.START
    card.t("친구들에게 보이는 이름과 사진이에요.",14,gray,-1,32).gravity=Gravity.START
    card.g(10)
    val frame=card.row(100).apply{gravity=Gravity.CENTER}
    val photo=frame.put(ImageView(this).apply{
        setImageResource(R.drawable.plyt_wordmark)
        scaleType=ImageView.ScaleType.CENTER_CROP
        box(tile,50);clipToOutline=true;contentDescription="프로필 미리보기"
    },100,100)
    var image:ByteArray?=null
    card.g(10)
    val controls=card.row().apply{gravity=Gravity.CENTER}
    controls.t("사진 올리기",13,white,106,46){
        picker={uri->work({
            val raw=contentResolver.openInputStream(uri)!!.use{input->
                val out=java.io.ByteArrayOutputStream()
                val chunk=ByteArray(8192)
                while(true){val n=input.read(chunk);if(n<0)break;out.write(chunk,0,n);check(out.size()<=2000000){"사진은 2MB까지 가능해요."}}
                out.toByteArray()
            }
            val options=BitmapFactory.Options().apply{inJustDecodeBounds=true}
            BitmapFactory.decodeByteArray(raw,0,raw.size,options)
            check(options.outWidth.toLong()*options.outHeight in 1L..12000000L){"이미지를 확인해 주세요"}
            options.inJustDecodeBounds=false
            options.inSampleSize=maxOf(1,options.outWidth/400)
            raw to checkNotNull(BitmapFactory.decodeByteArray(raw,0,raw.size,options))
        }){image=it.first;photo.setImageBitmap(it.second)}}
        startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE),10)
    }.box(field,12)
    controls.g(8)
    controls.t("기본 이미지",13,white,106,46){image=null;photo.setImageResource(R.drawable.plyt_wordmark)}.box(field,12)
    card.g(18)
    val count=card.t("닉네임    0/12",14,white,-1,30).apply{gravity=Gravity.START}
    val fields=card.row()
    val nick=fields.input("닉네임",1f).apply{filters=arrayOf(InputFilter.LengthFilter(12));tag="nickname"}
    fields.g(6)
    fields.t("랜덤 돌리기",12,bg,88,46,true){
        nick.setText(listOf("졸린","다정한","씩씩한","빠른").random()+" "+listOf("고래","토끼","여우","수달").random()+(10..99).random())
    }.box(accent,12)
    val hint=card.t("2~12자로 입력해 주세요.",12,gray,-1,42).apply{gravity=Gravity.START or Gravity.CENTER_VERTICAL}
    var checking:Runnable?=null
    fun status(label:String,ok:Boolean=false){
        hint.text=label;hint.setTextColor(Color.parseColor(if(ok)"#4dd78e" else "#ff8282"))
    }
    nick.addTextChangedListener(object:TextWatcher{
        override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int){}
        override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int){}
        override fun afterTextChanged(e:Editable?){
            val n=e.toString().trim()
            count.text="닉네임    "+e.toString().length+"/12"
            checking?.let{nick.removeCallbacks(it)}
            if(n.length<2){status("두 글자 이상 입력해 주세요.");return}
            hint.text=""
            checking=Runnable{call(82,b=json("name" to n)){v->
                if(n==nick.text.toString().trim()){
                    val ok=v.optBoolean("available")
                    status(if(ok)"사용할 수 있는 닉네임이에요." else "이미 사용 중인 닉네임이에요.",ok)
                }
            }}
            nick.postDelayed(checking!!,400)
        }
    })
    var saving=false
    card.btn("시작하기"){
        val n=nick.text.toString().trim()
        if(saving)return@btn
        if(n.length !in 2..12){status("닉네임을 2~12자로 입력해 주세요.");return@btn}
        saving=true
        work({runCatching{
            check(api.call(82,b=json("name" to n)).optBoolean("available")){"이미 사용 중인 닉네임이에요."}
            val profile=api.call(80,b=json("name" to n))
            image?.let{
                runCatching{
                    val asset=api.file(47,"","avatar","avatar.jpg",it)
                    api.call(80,b=json("avatarId" to asset.s("assetId")))
                }.getOrElse{runOnUiThread{msg("사진은 내 정보에서 다시 설정해 주세요.")};profile}
            }?:profile
        }}){result->saving=false;result.fold({enter(it)},{status(it.message?:"다시 시도해 주세요.")})}
    }.tag="start-profile"
    card.t("로그아웃",13,gray,-1,48){call(6){uid="";show("로그인")}}
}
