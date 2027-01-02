import SwiftUI

enum Page: String,CaseIterable {
    case home="홈", chats="대화", friends="친구", profile="내 정보"
    func icon(_ active:Bool)->String{
        switch self {
        case .home:return active ? "House5":"House12"
        case .chats:return active ? "MessageCircle18":"MessageCircle6"
        case .friends:return "Users7"
        case .profile:return active ? "User13":"User8"
        }
    }
}
enum Route: Hashable {
    case officialBot, chat(String), person(String), library, shorts(String), clip(String)
}
enum Popup: String, Identifiable {
    case create="대화방 만들기", join="초대 링크로 참여", search="검색", inbox="알림", invite="친구 초대", addFriend="친구 추가", edit="프로필 수정", settings="계정 설정"
    var id:String {rawValue}
}
struct Hub {
    var me=JSON(), stats=JSON()
    var dms=[JSON](), lives=[JSON](), recent=[JSON](), mine=[JSON](), notices=[JSON]()
    var page=Page.home, path=[Route]()
    var popup:Popup?
    var pins=[String]()
    var loading=false, loaded=false, banner=true
}
extension Store {
    var allRooms:[JSON] {
        (rooms+hub.dms).sorted{ a,b in
            let pa=hub.pins.contains(a.chatID),pb=hub.pins.contains(b.chatID)
            if pa != pb {return pa}
            return a.text("lastActivityAt") > b.text("lastActivityAt")
        }
    }
    func pin(_ id:String){
        if hub.pins.contains(id){hub.pins.removeAll{$0==id}}else{hub.pins.append(id)}
        UserDefaults.standard.set(hub.pins,forKey:"plyt.pins."+userId)
    }
    func go(_ page:Page){hub.path=[];hub.page=page}
    func openChat(_ room:JSON){
        let id=room.chatID
        guard !id.isEmpty else{error="대화방을 찾을 수 없어요.";return}
        if room.isDM {hub.dms.removeAll{$0.chatID==id};hub.dms.insert(room,at:0)}
        else {rooms.removeAll{$0.chatID==id};rooms.insert(room,at:0)}
        hub.popup=nil
        hub.path.append(.chat(id))
    }
    func dm(_ user:JSON){
        if let existing=hub.dms.first(where:{$0.obj("peer").text("userId")==user.text("userId")}){openChat(existing);return}
        run{self.openChat(try await self.api("dms","POST",["userId":user.text("userId")]))}
    }
    func refreshHub() async {
        guard !hub.loading else{return}
        hub.loading=true
        defer{hub.loading=false}
        do{try await load()}catch{if !Task.isCancelled{self.error=error.localizedDescription}}
    }
    func dashboard() async throws {
        let account=userId
        hub.pins=UserDefaults.standard.stringArray(forKey:"plyt.pins."+account) ?? []
        async let groups=api("rooms?limit=50")
        async let direct=api("dms?limit=50")
        async let people=api("friends?limit=50")
        async let popular=api("feed?sort=popular")
        let core=try await (groups,direct,people,popular)
        guard account==userId else{return}
        rooms=core.0.list("items");hub.dms=core.1.list("items");friends=core.2.list("items").sorted { $0.friendRank < $1.friendRank };clips=core.3.list("items")
        async let broadcasts=api("home/lives")
        async let feed=api("home/clips")
        async let messages=api("notifications")
        let extra=try await (broadcasts,feed,messages)
        guard account==userId else{return}
        hub.lives=extra.0.list("items");hub.recent=extra.1.list("items");hub.notices=extra.2.list("items")
        async let files=api("me/recordings")
        async let mine=api("me/clips?limit=50")
        async let profile=api("users/"+account)
        let details=try await (files,mine,profile)
        guard account==userId else{return}
        privateClips=details.0.list("items");hub.mine=details.1.list("items");hub.stats=details.2
        hub.loaded=true
        #if PLYT_OAUTH_PROBE && targetEnvironment(simulator)
        if let page=ProcessInfo.processInfo.environment["PLYT_PAGE"] {
            if page=="profile"{go(.profile)}
            if page=="chats"{go(.chats)}
            if page=="friends"{go(.friends)}
            if page=="room"{go(.chats);hub.path=[.chat("r1")]}
        }
        #endif
    }
}

struct Home:View{
    @EnvironmentObject var s:Store
    @Environment(\.scenePhase) var phase
    var body:some View {
        GeometryReader{g in
            let wide=g.size.width>=820
            VStack(spacing:0){
                if wide {
                    TopLine()
                    if s.hub.banner && s.hub.path.isEmpty && s.hub.page == .home {
                        Support(close:{s.hub.banner=false})
                    }
                }
                HStack(spacing:0) {
                    if wide {Rail().frame(width:min(g.size.width*0.26,266))}
                    NavigationStack(path:$s.hub.path){
                        Group {
                            switch s.hub.page{
                            case .home:Dashboard(wide:wide)
                            case .chats:Conversations()
                            case .friends:People()
                            case .profile:PersonPage(uid:s.userId)
                            }
                        }
                        .toolbar(.hidden,for:.navigationBar)
                        .navigationDestination(for:Route.self){route in
                            switch route {
                            case .officialBot:
                                BotConversation {
                                    UserDefaults.standard.set(true, forKey: "plyt.bot.hidden." + s.userId)
                                    s.hub.path.removeLast()
                                }
                            case .chat(let id):
                                if let room=s.allRooms.first(where:{$0.chatID==id}) {Room(room:room)}
                                else {Text("대화방을 찾을 수 없어요.")}
                            case .person(let uid):PersonPage(uid:uid)
                            case .library:Library()
                            case .shorts(let id):Shorts(start:id)
                            case .clip(let id):ClipDetail(id:id)
                            }
                        }
                        .background(base.ignoresSafeArea())
                    }.tint(lime)
                }
                if !wide && (s.hub.path.isEmpty || isShorts){BottomLine(shorts:isShorts)}
            }
        }.background(base.ignoresSafeArea()).foregroundStyle(bright)
            .sheet(item:$s.hub.popup){popup in Panels(kind:popup)}
            .onChange(of:phase){_,new in
                if new == .active && s.hub.loaded && s.hub.path.isEmpty {Task{await s.refreshHub()}}
            }
    }
    var isShorts:Bool{if case .shorts?=s.hub.path.last{return true};return false}
}

struct TopLine:View {
    @EnvironmentObject var s:Store
    var body:some View{
        HStack(spacing:18){
            Button{ s.go(.home) }label:{Text("PLYT").font(.title3.bold()).tracking(1).foregroundStyle(lime)}
            ForEach(Page.allCases,id:\.self){page in
                Button(page==Page.chats ? "대화방":page.rawValue){s.go(page)}
                    .foregroundStyle(s.hub.page==page && s.hub.path.isEmpty ? bright:muted)
            }
            Button("내 클립"){s.hub.path=[.library]}.foregroundStyle(muted)
            Spacer(minLength:2)
            Button{ s.hub.popup = .search }label:{
                HStack{ Wire("Search32");Text("클립, 친구 검색").font(.subheadline).foregroundStyle(muted);Spacer() }
                    .padding(.horizontal,12).frame(maxWidth:420,minHeight:42).slab(card,10)
            }
            Spacer(minLength:1)
            InboxBell(wide:true)
            Button{s.go(.profile)}label:{Avatar(user:s.hub.me.obj("user"))}.accessibilityLabel("내 프로필")
        }.lineLimit(1).font(.system(size:15,weight:.medium)).padding(.horizontal,20).frame(height:66).background(panel)
    }
}
struct InboxBell:View{
    @EnvironmentObject var s:Store
    var wide=false
    var body:some View{
        IconAction(wide ? "Bell33":"Bell1","알림"){s.hub.popup = .inbox}.overlay(alignment:.topTrailing){
            if s.hub.notices.contains(where:{$0.text("readAt").isEmpty}){Circle().fill(onAir).frame(width:8,height:8).padding(8).allowsHitTesting(false)}
        }
    }
}
struct ModeSwitch:View {
    @EnvironmentObject var s:Store
    var shorts=false
    var body:some View {
        HStack(spacing:0){
            ForEach(["숏츠","라이브"],id:\.self){name in
                let chosen=(name=="숏츠")==shorts
                Button(name){
                    if name=="라이브"{s.go(.home)}
                    else if !shorts{s.hub.path=[.shorts("")]}
                }.foregroundStyle(chosen ? ink:muted)
                    .padding(.horizontal,10).frame(height:34)
                    .background(chosen ? (shorts ? lime:bright):.clear,in:Capsule())
            }
        }.font(.caption.weight(.medium)).padding(4).background(card,in:Capsule()).fixedSize()
    }
}
struct BottomLine:View{
    @EnvironmentObject var s:Store
    let shorts:Bool
    var body:some View{
        HStack(spacing:0){
            ForEach(Page.allCases,id:\.self){page in
                if page == .friends && (shorts || s.hub.page != .home){ModeSwitch(shorts:shorts)}
                let active=page==s.hub.page && !shorts
                Button{s.go(page)}label:{
                    VStack(spacing:4){
                        if active && page == .friends {
                            Image("WireUsers7").renderingMode(.template).foregroundStyle(lime)
                        } else {Wire(page.icon(active))}
                        Text(page.rawValue).font(.caption2).foregroundStyle(active ? lime:muted)
                    }.frame(maxWidth:.infinity,minHeight:57).contentShape(Rectangle())
                }
            }
        }.padding(.horizontal,6).background(panel.ignoresSafeArea(edges:.bottom))
    }
}
struct Rail: View{
    @EnvironmentObject var s:Store
    var body: some View{
        ScrollView{
            VStack(spacing:12){
                VStack(spacing:4) {
                    HStack {Button("대화방"){s.go(.chats)}.foregroundStyle(bright);Spacer();CreateMenu(rail:true)}
                    if s.allRooms.isEmpty {Button("새 대화방 만들기"){s.hub.popup = .create}.font(.subheadline).padding(.vertical,8)}
                    ForEach(s.allRooms.prefix(8).map(\.chatID),id:\.self){ id in
                        if let room=s.allRooms.first(where:{$0.chatID==id}){ChatRow(room:room,rail:true)}
                    }
                }.padding(.horizontal,14).padding(.vertical,10).slab()
                VStack(spacing:12){
                    HStack{Button("친구"){s.go(.friends)}.foregroundStyle(bright);Spacer()
                        Text("\(s.friends.filter{$0.yes("online")}.count)명 접속 중").font(.caption).foregroundStyle(muted)}
                    if s.friends.isEmpty {Button("친구 초대"){s.hub.popup = .invite}.font(.subheadline)}
                    ForEach(s.friends.indices,id:\.self){i in
                        FriendRow(friend:s.friends[i],rail:true)
                    }
                }.padding(14).slab()
            }.font(.subheadline.weight(.medium)).padding(10)
        }.scrollIndicators(.hidden).background(base)
    }
}
struct Dashboard:View{
    @EnvironmentObject var s:Store
    let wide:Bool
    var body:some View{
        ScrollView{
            VStack(alignment:.leading,spacing:21){
                if !wide {
                    HStack(spacing:0) {
                        Text("PLYT").font(.title3.bold()).tracking(1).foregroundStyle(lime)
                        Spacer();ModeSwitch();Spacer()
                        IconAction("Search0","검색"){s.hub.popup = .search}
                        InboxBell()
                    }
                    if s.hub.banner{Support(small:true,close:{s.hub.banner=false}).clipShape(RoundedRectangle(cornerRadius:14))}
                }
                HStack{
                    Text(wide ? "지금 라이브 중인 친구":"라이브 중인 친구").font(.headline)
                    Spacer()
                    if s.hub.loading{ProgressView().controlSize(.small)}
                    if wide {Button("숏츠"){s.hub.path=[.shorts("")]}.font(.subheadline)}
                }
                if s.hub.lives.isEmpty{
                    Button{s.go(.friends)}label:{Blank(text:"지금 방송 중인 친구가 없어요. 친구 목록 보기")}.buttonStyle(.plain)
                }else{
                    ScrollView(.horizontal,showsIndicators:false) {
                        HStack(alignment:.top,spacing:10) {
                            ForEach(s.hub.lives.indices,id:\.self){i in
                                let live=s.hub.lives[i]
                                Button{s.hub.path.append(.chat(live.text("roomId")))}label:{
                                    LiveTile(live:live,wide:wide)
                                }.buttonStyle(.plain)
                            }
                        }.padding(.vertical,4).padding(.horizontal,4)
                    }
                }
                HStack{Text("인기 클립").font(.headline);Spacer();Button("더 보기"){s.hub.path.append(.library)}.font(.subheadline)}
                ClipGrid(items:Array(s.clips.prefix(wide ? 4 : 2)))
                Text("친구들의 새로운 클립").font(.headline)
                let friends=Set(s.friends.map{$0.obj("user").text("userId")})
                ClipGrid(items:Array(s.hub.recent.filter{friends.contains($0.obj("author").text("userId"))}.prefix(wide ? 8 : 2)),empty:"친구들이 공개한 클립이 여기에 표시돼요.")
            }.padding(.horizontal,wide ? 24:20).padding(.vertical,16)
        }.background(base.ignoresSafeArea()).refreshable{await s.refreshHub()}
    }
}
struct LiveTile:View{
    @EnvironmentObject var s:Store
    let live:JSON
    let wide:Bool
    var body:some View{
        let host=live.obj("publisher")
        if wide{
            VStack(alignment:.leading,spacing:10){
                ZStack(alignment:.topLeading){
                    ZStack{well;Wire("Gamepad338")
                        if let url=URL(string:live.text("thumbnailUrl")),url.scheme=="https" {AsyncImage(url:url){i in i.resizable().scaledToFill()}placeholder:{Color.clear}}
                    }.frame(width:242,height:126).clipped()
                    Text("LIVE").font(.caption2.bold()).foregroundStyle(.white).padding(.horizontal,8).padding(.vertical,4).slab(onAir,8).padding(10)
                }.clipShape(RoundedRectangle(cornerRadius:17))
                HStack{Avatar(user:host)
                    VStack(alignment:.leading){Text(live.text("title").or("라이브")).font(.subheadline.bold())
                        Text([host.text("name"),live.text("gameName")].filter{!$0.isEmpty}.joined(separator:" · ")).font(.caption).foregroundStyle(muted)}}
                HStack{Wire("MessageCircle39");Text(s.rooms.first{$0.chatID==live.text("roomId")}?.chatName ?? "대화방")}.font(.caption).padding(7).slab(card,10)
            }.lineLimit(1).frame(width:242,alignment:.leading)
        }else{
            VStack{Avatar(user:host,size:56,ring:true).padding(4); Text(host.text("name")).font(.caption).lineLimit(1)}.frame(width:70)
        }
    }
}
