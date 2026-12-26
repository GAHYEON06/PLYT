import SwiftUI
import UIKit

let base = Color("Bg"), card = Color("Raised"), lime = Color("Accent")
let panel = Color("Panel"), muted = Color("Sub"), well = Color("Media")
let edge = Color("Line"), ink = Color("Onaccent"), bright = Color("Text")
let online = Color("Online"), onAir = Color("Live"), liveText = Color("Livetext")

extension Dictionary where Key == String, Value == Any {
    func num(_ name: String) -> Int { (self[name] as? NSNumber)?.intValue ?? 0 }
    func yes(_ name: String) -> Bool { (self[name] as? Bool) == true }
    var chatID: String { text("conversationId").or(text("roomId")) }
    var chatName: String { text("title").or(obj("peer").text("name")) }
    var isDM: Bool { !obj("peer").isEmpty }
}
extension String {
    var clean: String { trimmingCharacters(in: .whitespacesAndNewlines) }
    func or(_ replacement: String) -> String { isEmpty ? replacement : self }
    var timeLabel: String {
        let parser = ISO8601DateFormatter()
        parser.formatOptions = [.withInternetDateTime,.withFractionalSeconds]
        guard let d = parser.date(from: self) ?? ISO8601DateFormatter().date(from:self) else { return "" }
        if Calendar.current.isDateInYesterday(d) { return "어제" }
        if Calendar.current.isDateInToday(d) { return d.formatted(date:.omitted,time:.shortened) }
        return d.formatted(Date.FormatStyle().locale(Locale(identifier:"ko_KR")).month().day())
    }
}
struct Wire: View {
    let icon: String
    init(_ icon: String){ self.icon=icon }
    var body: some View { Image("Wire"+icon).renderingMode(.original).accessibilityHidden(true) }
}
struct IconAction: View {
    let icon: String, title: String, action: ()->Void
    init(_ icon:String,_ title:String,action:@escaping ()->Void){self.icon=icon;self.title=title;self.action=action}
    var body: some View {
        Button(action:action){ Wire(icon).frame(width:40,height:44).contentShape(Rectangle()) }
            .accessibilityLabel(title)
    }
}
struct Avatar: View {
    let user: JSON
    var size: CGFloat = 36
    var ring = false
    var body: some View {
        ZStack {
            Circle().fill(edge)
            Text(String(user.text("name").or("나").prefix(1))).font(.system(size:size*0.37,weight:.medium)).foregroundStyle(bright)
            if let url=URL(string:user.text("avatarUrl")),url.scheme=="https" {
                AsyncImage(url:url){ image in image.resizable().scaledToFill() } placeholder:{ Color.clear }
            }
        }.frame(width:size,height:size).clipShape(Circle())
            .overlay { if ring { Circle().stroke(onAir,lineWidth:2.5).padding(-3) } }
    }
}
struct Primary: ButtonStyle {
    var compact=false
    func makeBody(configuration c:Configuration)->some View {
        c.label.font(.system(size:compact ? 13:15,weight:.semibold))
            .frame(maxWidth:compact ? nil:.infinity).padding(.horizontal,14)
            .frame(minHeight:compact ? 36:46).foregroundStyle(ink)
            .background(lime.opacity(c.isPressed ? 0.75:1),in:RoundedRectangle(cornerRadius:14))
    }
}
extension View {
    func slab(_ shade:Color = panel, _ corner: CGFloat = 19)->some View {
        background(shade,in:RoundedRectangle(cornerRadius:corner,style:.continuous))
    }
    func entry()->some View {
        self.padding(.horizontal,15).frame(minHeight:46).slab(card,14)
            .textInputAutocapitalization(.never).autocorrectionDisabled()
    }
    func subtle()->some View {
        self.font(.subheadline).padding(.horizontal,13).frame(minHeight:36).foregroundStyle(bright).slab(card,12)
    }
}
struct Blank: View {
    let text:String
    var icon="Gamepad229"
    var body: some View {
        HStack(spacing:14) {
            Wire(icon)
            Text(text).foregroundStyle(muted).font(.subheadline).fixedSize(horizontal:false,vertical:true)
        }.padding(18).frame(maxWidth:.infinity,minHeight:100,alignment:.center).slab()
    }
}
struct Support: View {
    @State private var show=false
    @State private var copied=false
    var small=false
    var close:(()->Void)?=nil
    var account:String { Bundle.main.object(forInfoDictionaryKey:"PLYTCoffee") as? String ?? "" }
    var body:some View {
        HStack(spacing:8){
            Spacer(minLength:0)
            Wire(small ? "Coffee9":"Coffee34")
            Text(small ? "가난한 대학생 개발팀에 커피 한 잔":"가난한 대학생 개발팀에게 커피 한 잔 후원해 주세요")
                .font(.system(size:small ? 12:14,weight:.medium)).lineLimit(2).minimumScaleFactor(0.8)
            if small { Spacer(minLength:0) }
            Button(small ? "후원하기":"커피 후원하기"){copied=false;show=true}
                .font(.caption.bold()).padding(.horizontal,12).frame(height:32).foregroundStyle(lime).slab(ink,13)
            Spacer(minLength:0)
            if let close { IconAction("X35","후원 배너 닫기",action:close) }
        }.padding(.horizontal,small ? 8:14).frame(minHeight:48).foregroundStyle(ink).background(lime)
            .sheet(isPresented:$show){
                NavigationStack{
                    VStack(spacing:18){
                        Text("개발팀 커피 후원").font(.title2.bold())
                        if account.isEmpty {
                            Link("PLYT 웹에서 후원하기",destination:URL(string:Cloud.origin+"/v1")!).buttonStyle(Primary())
                        } else {
                            Text("토스뱅크").foregroundStyle(muted)
                            Text(account).font(.title3.monospacedDigit()).textSelection(.enabled)
                            Button(copied ? "복사했어요":"계좌번호 복사"){
                                UIPasteboard.general.string=account.filter(\.isNumber);copied=true
                            }.buttonStyle(Primary())
                            Text("복사 후 은행 앱에서 직접 송금할 수 있어요.").font(.caption).foregroundStyle(muted)
                        }
                    }.padding(26).toolbar{Button("닫기"){show=false}}
                }.presentationDetents([.medium]).tint(lime)
            }
    }
}
struct SignIn: View {
    @EnvironmentObject var s:Store
    @State private var email=""
    @State private var password=""
    @State private var nick=""
    @State private var register=false
    @State private var check=""
    var body:some View {
        GeometryReader { geo in
            VStack(spacing:0){
                Support(small:geo.size.width<600)
                ScrollView{
                    VStack(spacing:12) {
                        Text("PLYT").font(.system(size:geo.size.width>600 ? 36:28,weight:.bold)).tracking(1).foregroundStyle(lime).padding(.bottom,28)
                        if s.token.isEmpty {
                            TextField("이메일",text:$email).keyboardType(.emailAddress).textContentType(.emailAddress).entry()
                            SecureField("비밀번호",text:$password).textContentType(register ? .newPassword:.password).entry()
                            Button(register ? "회원가입":"로그인",action:auth).buttonStyle(Primary())
                            Button{register.toggle()}label:{
                                HStack(spacing:5){
                                    Text(register ? "이미 계정이 있나요?":"계정이 없나요?").foregroundStyle(muted)
                                    Text(register ? "로그인":"회원가입").foregroundStyle(lime).bold()
                                }.font(.subheadline)
                            }
                            GoogleButton().padding(.top,22)
                        } else {
                            Text("프로필 설정").font(.headline)
                            TextField("닉네임 2~20자",text:$nick).entry().onChange(of:nick){_,_ in check=""}
                            HStack { Text(check).font(.caption);Spacer();Text("\(nick.clean.count)/20").foregroundStyle(muted)
                                Button("중복 확인"){s.run{check=try await s.api("auth/names/check","POST",["name":nick.clean]).yes("available") ? "사용 가능":"다른 닉네임을 입력하세요."}}
                            }.font(.subheadline)
                            Button("시작하기"){s.run{s.profile(try await s.api("me","PATCH",["name":nick.clean]))}}
                                .buttonStyle(Primary()).disabled(!(2...20).contains(nick.clean.count))
                            Button("다른 계정으로 로그인"){s.reset()}
                        }
                        if s.busy{ProgressView()}
                    }.disabled(s.busy).padding(.horizontal,24).padding(.vertical,36)
                        .frame(maxWidth:430).frame(maxWidth:.infinity,minHeight:max(0,geo.size.height-60))
                }.scrollBounceBehavior(.basedOnSize)
            }
        }.background(base.ignoresSafeArea()).foregroundStyle(bright)
    }
    func auth(){
        guard !email.clean.isEmpty,!password.isEmpty else{s.error="이메일과 비밀번호를 입력해 주세요.";return}
        s.busy=true
        s.run{
            defer{s.busy=false}
            try s.session(await Cloud.request(register ? "auth/register":"auth/login",method:"POST",body:["email":email.clean,"password":password]))
        }
    }
}
