import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
const pages=[
['privacy','개인정보처리방침','PLYT 운영팀이 PLYT와 PLYT Cloud에서 어떤 정보를 왜 처리하고, 누구와 공유하는지 안내합니다.',[
['가입과 로그인','만 14세 이상만 이용할 수 있습니다. 계정 확인과 접속 유지를 위해 계정 식별자, 로그인 제공자, 인증 세션과 로그인에 사용하는 이메일 등 인증 정보를 처리합니다. Google 또는 카카오로 로그인하면 동의한 범위에서 식별 정보와 프로필을 전달받습니다. 소셜 계정의 비밀번호는 해당 제공자 화면에서만 입력하세요.'],
['프로필과 대화','닉네임, 선택한 사진·소개·효과 이미지, 팔로우 관계, 초대와 방 참여 기록을 프로필 표시와 이용자 연결에 사용합니다. 대화방 참여자에게 메시지와 공유한 자료가 보이며, 클립·댓글과 프로필은 공개 범위에 따라 다른 이용자가 볼 수 있습니다. 신고 대상과 신고 내용은 운영팀이 이용자 보호와 부정 이용 대응에 사용합니다.'],
['음성 채팅과 화면 공유','마이크를 허용하면 음성이, 화면 공유를 승인하면 선택한 화면과 공유 설정에 따른 소리가 실시간으로 참여자에게 전달됩니다. 알림과 다른 앱의 정보까지 보일 수 있습니다. 공유 전 민감한 창을 닫고, 전송을 끝내려면 공유를 중지하거나 통화에서 나가세요. Android 설정에서 마이크 권한을 철회할 수 있습니다. 실시간 전송을 중단해도 이미 저장·공유된 클립이나 상대방이 만든 사본은 자동 삭제되지 않습니다.'],
['연결 정보와 기기 저장소','로그인 유지와 화면 설정을 위해 기기에 세션 정보와 방별 설정을 저장합니다. 접속과 오류 대응 과정에서 IP 주소, 요청 시각, 브라우저·기기 정보가 서버 로그에 남을 수 있습니다. WebRTC 연결 과정에서 Google 및 Cloudflare의 STUN 서버와 통신하며, 직접 연결된 상대방에게 네트워크 주소가 노출될 수 있습니다.'],
['외부 서비스와 국외 처리','Supabase는 인증·데이터베이스·파일 저장을, Vercel은 웹 호스팅과 API 요청 처리를 담당합니다. 로그인 시 선택한 Google 또는 카카오와 인증 정보를 교환합니다. 해외 인프라를 이용하는 과정에서 정보가 국외에서 처리될 수 있습니다. 서비스별 처리 국가와 보관 기간은 현재 확인 중입니다.'],
['보관과 탈퇴 후 처리','계정과 서비스 기록은 서비스 제공을 위해 보관합니다. 탈퇴 시 프로필 일부를 초기화하고 팔로우·초대·방 참여 기록을 삭제합니다. 인증 계정 및 탈퇴 식별 기록은 남고, 클립은 비공개로 전환됩니다. 메시지와 댓글도 남습니다. 이들 잔존 자료와 백업의 최종 파기 기한은 아직 확정되지 않았습니다. <a href="/delete-account">탈퇴 전 확인 사항 보기</a>'],
['정보 보호와 이용자 권리','웹과 API 통신에 HTTPS를 사용하며 로그인과 방 참여 권한에 따라 접근을 제한합니다. 내 정보에서 프로필을 열람·수정하고 계정 관리에서 탈퇴할 수 있습니다. <a href="/delete-account#request">계정 및 관련 데이터 삭제 요청</a> 시 계정 식별자, 접수번호, 신청 시각과 요청 범위를 접수 관리에 사용합니다. 요청 기록 보관 기한은 미정입니다. 추가 열람·정정·처리정지 요청을 위한 별도 연락처는 준비 중입니다. 변경 사항과 적용일은 이 페이지에 게시합니다.']]],
['terms','서비스 이용약관','PLYT는 함께 게임할 사람을 찾고 대화와 라이브 화면을 나눌 수 있는 서비스입니다.',[
['이용 대상과 계정','만 14세 이상부터 가입하고 이용할 수 있습니다. 본인이 관리하는 계정으로 로그인하고 인증 코드와 초대 링크를 안전하게 관리해 주세요. 다른 사람의 계정을 도용하거나 타인을 사칭해서는 안 됩니다.'],
['대화방과 라이브','대화방의 참여 범위와 초대 대상을 확인해 주세요. 음성이나 화면을 공유할 때는 참여자의 사생활을 존중하고, 다른 사람의 대화·얼굴·개인정보를 허락 없이 녹화하거나 배포하지 마세요.'],
['콘텐츠와 권리','게시한 콘텐츠의 권리는 원래 권리자에게 있습니다. 이용자는 게시하거나 송출할 권리가 있는 자료만 공유해야 합니다. 운영팀은 서비스를 제공하는 데 필요한 범위에서 콘텐츠를 저장하고 변환하여 공개 설정에 맞게 전달합니다.'],
['금지 행위와 신고','괴롭힘, 혐오 표현, 성적 착취, 불법 촬영물 공유, 사기, 스팸, 개인정보 유출, 서비스 운영 방해를 금지합니다. 피해를 발견하면 이용자 메뉴에서 신고해 주세요. 운영팀은 피해 확산을 막기 위해 게시물 노출이나 계정 이용을 제한할 수 있습니다.'],
['베타 운영과 변경','테스트 중에는 기능이 바뀌거나 점검으로 연결이 끊길 수 있습니다. 중요한 자료는 별도 보관해 주세요. 서비스 이용에 중대한 영향을 주는 변경은 적용 시점과 함께 안내합니다.'],
['탈퇴와 분쟁','언제든 <a href="/delete-account">회원 탈퇴 절차</a>를 진행할 수 있습니다. 탈퇴 후 남는 기록은 개인정보처리방침에서 확인하세요. 이용자의 법령상 권리는 보장되며 분쟁은 관계 법령에 따라 해결합니다.']]],
['delete-account','계정 삭제 및 회원 탈퇴','PLYT와 PLYT Cloud는 같은 온라인 계정을 사용합니다. 앱을 삭제했더라도 웹에서 직접 탈퇴할 수 있습니다.',[
['기존 회원 탈퇴와의 차이','<strong>현재 회원 탈퇴는 계정과 모든 개인정보의 완전 삭제를 지원하지 않습니다.</strong> 탈퇴 후에는 다시 로그인할 수 없습니다. 지우고 싶은 클립이나 댓글은 탈퇴 전에 각 항목의 삭제 메뉴에서 먼저 정리하세요.'],
['기존 웹 회원 탈퇴만 진행하기','<ol><li>아래 버튼으로 PLYT 웹을 열고 탈퇴할 계정으로 다시 로그인하세요.</li><li>로그인 후 5분 안에 <b>내 정보 → 계정 관리 → 회원 탈퇴</b>를 선택하세요.</li><li>안내 내용을 확인하고 현재 닉네임을 정확하게 입력한 뒤 탈퇴를 확정하세요.</li></ol><a class="cta" href="/v1">PLYT 웹에서 시작하기 ↗</a>'],
['Android 앱에서 탈퇴하기','내 정보 오른쪽 위의 설정 버튼을 누르고 <b>회원 탈퇴</b>를 선택하세요. 확인 창에서 계속 진행한 뒤 현재 닉네임을 입력하세요. 시간이 지났다는 안내가 나오면 로그아웃 후 다시 로그인하세요.'],
['삭제되거나 초기화되는 정보','팔로우 관계, 초대, 방 참여 기록과 연결 정보를 삭제하고 닉네임을 대체합니다. 소개와 프로필 사진 연결, 효과 설정을 초기화합니다.'],
['남는 정보','인증 계정은 차단 상태로 유지되고 탈퇴 식별 기록이 남습니다. 기존 메시지와 댓글은 유지되며 클립은 비공개로 바뀝니다. 업로드 원본의 삭제는 보장되지 않습니다. 남는 자료의 보관 기한은 확정되지 않았습니다. 전체 삭제는 탈퇴 전 위 신청 양식을 이용하세요. 로그인 불가 시 별도 접수 창구는 준비 중입니다.']]]]
for(const [id,title,intro,sections] of pages){
const html=`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | PLYT</title>
<style>*{box-sizing:border-box}body{margin:0;background:#15161b;color:#f7f7fa;font:16px/1.8 system-ui,sans-serif;word-break:keep-all;overflow-wrap:anywhere}main{max-width:820px;padding:0 22px 60px;margin:auto}header,nav{display:flex;align-items:center;gap:16px;flex-wrap:wrap}header{padding:26px 0;justify-content:space-between;border-bottom:1px solid #393a42}a,small,strong{color:#fcfe81}header a{text-decoration:none;font-size:14px;color:#c6c7d0}header>a{font:bold italic 30px system-ui;letter-spacing:-2px}a[aria-current],header>a{color:#fcfe81}h1{line-height:1.25;font-size:clamp(29px,6vw,46px);margin:12px 0;letter-spacing:-.05em}article{padding:48px 0 24px}section,footer{border-top:1px solid #363740;padding:24px 0;color:#c8c9d2}h2{font-size:20px;margin:0 0 10px;color:white}small{font-weight:700;margin-right:12px}p{color:#c8c9d2}button{border:0;font:inherit;cursor:pointer;margin:12px 6px}#result{overflow-wrap:anywhere;color:#fcfe81}.cta{display:inline-block;background:#fcfe81;color:#17181b;font-weight:bold;text-decoration:none;padding:10px 18px;border-radius:12px}ol{padding-left:24px}footer{font-size:14px}@media(max-width:480px){nav{gap:10px}nav a{font-size:13px}}</style>
<main><header><a href="/v1">PLYT</a><nav>${pages.map(([key,name])=>`<a href="/${key}" ${key===id?'aria-current="page"':''}>${key==='delete-account'?'계정 삭제':name}</a>`).join('')}</nav></header><article><small>시행일 2026년 12월 24일</small><h1>${title}</h1><p>${intro}</p></article>${id==='delete-account'?readFileSync('release/deletion-form.html','utf8'):''}${sections.map(([heading,body],i)=>`<section><h2><small>0${i+1}</small>${heading}</h2>${body}</section>`).join('')}<footer>PLYT 운영팀 · 개인정보 보호책임자 PLYT<br>만 14세 이상 이용 가능</footer></main></html>`
writeFileSync('public/'+id+'.html',html)
copyFileSync('public/'+id+'.html','.publish/public/'+id+'.html')
}
