import SwiftUI
import ReplayKit
import UniformTypeIdentifiers

struct CreateMenu:View{
    @EnvironmentObject var s:Store
    var rail=false
    var body:some View{
        Menu{
            Button("대화방 만들기"){s.hub.popup = .create}
            Button("초대 링크로 참여"){s.hub.popup = .join}
        }label:{Wire(rail ? "Plus36":"Plus14").frame(width:34,height:34).background(rail ? card:.clear,in:Circle())}
            .accessibilityLabel("대화방 추가")
    }
}
struct Conversations:View{
    @EnvironmentObject var s:Store
    @State private var searching=false
    @State private var query=""
    var body:some View{
        ScrollView{
            VStack(spacing:10){
                HStack{Text("대화방").font(.title3.bold());Spacer()
                    IconAction("Search0","대화방 검색"){searching.toggle();query=""}
                    CreateMenu()
                }.padding(.horizontal,4)
                if searching{TextField("대화방 이름, 최근 메시지",text:$query).entry()}
                let items=s.allRooms.filter{query.clean.isEmpty || ($0.chatName+" "+$0.text("lastMessage")).localizedCaseInsensitiveContains(query.clean)}
                if items.isEmpty{Blank(text:query.isEmpty ? "대화방을 만들거나 초대 링크로 참여하세요.":"일치하는 대화가 없어요.")
                    if query.isEmpty {Button("초대 링크로 참여"){s.hub.popup = .join}.subtle()}}
                ForEach(items.indices,id:\.self){i in ChatRow(room:items[i])}
            }.padding(16)
        }.background(base.ignoresSafeArea()).refreshable{await s.refreshHub()}
    }
}
struct ChatRow:View{
    @EnvironmentObject var s:Store
    let room:JSON
    var rail=false
    var pinned:Bool{s.hub.pins.contains(room.chatID)}
    var body:some View{
        Button{ s.hub.path=[.chat(room.chatID)] }label:{
            HStack(spacing:rail ? 8:12){
                if room.isDM {Avatar(user:room.obj("peer"),size:rail ? 40:48)}
                else{
                    ZStack{
                        Wire(rail ? "Gamepad231":(pinned ? "Gamepad215":"Gamepad317"))
                        if let url=URL(string:room.text("imageUrl")),url.scheme=="https" {
                            AsyncImage(url:url){image in image.resizable().scaledToFill()}placeholder:{Color.clear}
                        }
                    }.frame(width:rail ? 40:48,height:rail ? 40:48)
                      .background(pinned && !rail ? lime:edge).clipShape(RoundedRectangle(cornerRadius:14))
                }
                VStack(alignment:.leading,spacing:5) {
                    HStack(spacing:4) {
                        Text(room.chatName).font(.system(size:rail ? 13:15,weight:.medium))
                        if pinned{Wire(rail ? "Pin37":"Pin16")}
                    }
                    Text(room.text("lastMessage").or(room.isDM ? "개인 대화":"참여자 \(room.num("memberCount"))명"))
                        .font(.caption).foregroundStyle(muted)
                }.frame(maxWidth:.infinity,alignment:.leading)
                VStack(alignment:.trailing,spacing:4){
                    Text(room.text("lastActivityAt").timeLabel).font(.caption2).foregroundStyle(muted)
                    if room.num("unreadCount")>0 {
                        Text(room.num("unreadCount")>99 ? "99+":"\(room.num("unreadCount"))").font(.caption.bold())
                            .padding(.horizontal,6).frame(minWidth:21,minHeight:21).foregroundStyle(ink).background(lime,in:Capsule())
                    }else if !room.text("liveId").isEmpty{Text("LIVE").font(.caption2.bold()).foregroundStyle(liveText)}
                }
            }.lineLimit(1).padding(rail ? 0:14).frame(minHeight:rail ? 60:76).slab().contentShape(Rectangle())
        }.buttonStyle(.plain).contextMenu{
            Button(pinned ? "고정 해제":"상단 고정"){s.pin(room.chatID)}
        }
    }
}
extension Dictionary where Key == String, Value == Any {
    var friendRank:Int { !obj("live").text("roomId").isEmpty ? 0 : (yes("online") ? 1 : 2) }
}
struct People:View {
    @EnvironmentObject var s:Store
    var body:some View{
        ScrollView{
            VStack(spacing:10){
                HStack{
                    Text("친구 \(s.friends.count)명").font(.title3.bold())
                    Spacer()
                    Button("친구 추가"){s.hub.popup = .addFriend}.subtle()
                    Button{s.hub.popup = .invite}label:{HStack{Wire("UserPlus42");Text("친구 초대")}}.buttonStyle(Primary(compact:true))
                }.padding(.bottom,10)
                OfficialBot(account: s.userId, query: "").id(s.userId)
                ForEach(s.friends.indices,id:\.self){i in FriendRow(friend:s.friends[i]).padding(14).slab(panel,20)}
            }.padding(18)
        }.background(base.ignoresSafeArea()).refreshable{await s.refreshHub()}
    }
}
struct FriendRow:View{
    @EnvironmentObject var s:Store
    let friend:JSON
    var rail=false
    var user:JSON{friend.obj("user")}
    var live:JSON{friend.obj("live")}
    var active:Bool{!live.text("roomId").isEmpty}
    var body:some View{
        HStack(spacing:9){
            Button{s.hub.path=[.person(user.text("userId"))]}label:{
                HStack(spacing:11){
                    Avatar(user:user,size:rail ? 36:42,ring:active)
                    VStack(alignment:.leading,spacing:4){
                        Text(user.text("name")).font(.subheadline.weight(.medium))
                        Text(active ? [live.text("title"),live.text("gameName")].filter{!$0.isEmpty}.joined(separator:" · ").or("라이브 중"):(friend.yes("online") ? "접속 중":"오프라인"))
                            .foregroundStyle(active ? liveText:(friend.yes("online") ? online:muted)).font(.caption)
                    }.lineLimit(1)
                }.frame(maxWidth:.infinity,alignment:.leading).contentShape(Rectangle())
            }.buttonStyle(.plain)
            if !rail {
                if active{Button{
                    s.run {
                        var target = try await s.api("rooms/" + live.text("roomId"))
                        guard !target.text("liveId").isEmpty else { throw Issue("라이브가 끝났어요.") }
                        target["watchStream"] = friend.text("streamId")
                        s.openChat(target)
                    }
                }label:{Wire("Radio43")}.buttonStyle(Primary(compact:true)).accessibilityLabel("시청하기")}
                Button{s.dm(user)}label:{HStack{Wire("MessageCircle44");Text("DM")}.subtle()}
                Menu {Button("프로필 보기"){s.hub.path.append(.person(user.text("userId")))}
                    Button("개인 대화"){s.dm(user)}
                }label:{Wire("Ellipsis45").padding(7).background(card,in:Circle())}.accessibilityLabel("친구 메뉴")
            }
        }
    }
}
struct Room: View {
    @EnvironmentObject var s:Store
    let room:JSON
    var id:String{room.chatID}
    @State var messages=[JSON]()
    @State var streams=[JSON]()
    @State var readers=[JSON]()
    @State var message=""
    @State var invite=""
    @State var live=""
    @State var query=""
    @State var searching=false
    @State var files=false
    @State private var attaching=false
    @State private var openedStream=false
    @State var prepared=false
    @State var sending=false
    @State var sentRead=0
    @State var watching:LiveInfo?
    @State var fault=""
    @State var sharing=false
    @Environment(\.dismiss) var back
    var canBroadcast:Bool {
        guard !room.isDM,let dir=Bundle.main.builtInPlugInsURL else{return false}
        return FileManager.default.fileExists(atPath:dir.appendingPathComponent("PLYTBroadcast.appex").path)
    }
    var available:[JSON]{streams.filter{$0.text("state")=="live" && $0.obj("publisher").text("userId") != s.userId}}
    var results:[JSON]{messages.filter{m in
        (!files || !m.text("clipId").isEmpty || !m.text("fileId").isEmpty || m.text("text").contains("https://")) &&
        (query.clean.isEmpty || (m.obj("author").text("name")+" "+m.text("text")).localizedCaseInsensitiveContains(query.clean))
    }}
    var body:some View{
        VStack(spacing:10){
            HStack(spacing:2){
                IconAction("ChevronLeft19","뒤로"){back()}
                if room.isDM {Avatar(user:room.obj("peer"),size:40).padding(.trailing,8)}
                VStack(alignment:.leading,spacing:3){
                    Text(room.chatName).font(.headline).lineLimit(1)
                    Text(room.isDM ? "개인 대화":"참여자 \(room.num("memberCount"))명").font(.caption).foregroundStyle(muted)
                }
                Spacer()
                IconAction("Search20","메시지 검색"){searching.toggle();query=""}
                IconAction("FileText21","공유 항목 모아보기"){files.toggle()}
            }
            if searching{TextField("최근 50개 메시지 · 작성자 검색",text:$query).entry()}
            if files{Button("공유 항목만 표시 중 · 전체 보기"){files=false}.font(.caption)}
            if !available.isEmpty {
                ScrollView(.horizontal,showsIndicators:false){
                    HStack{ForEach(available.indices,id:\.self){i in
                        let stream=available[i]
                        Text(stream.obj("publisher").text("name")+" 라이브 중").foregroundStyle(liveText).font(.subheadline)
                        Button("보러 가기"){watching=LiveInfo(live:live,stream:stream.text("streamId"))}.buttonStyle(Primary(compact:true))
                    }}
                }.padding(10).slab(card)
            }
            if let item=watching{
                HStack{Text("LIVE").font(.caption.bold()).foregroundStyle(liveText);Spacer()
                    Button("관전 닫기"){watching=nil}}
                Viewer(info:["room":id,"token":s.token,"liveId":item.live,"streamId":item.stream]).id(item.id)
                    .frame(minHeight:170,idealHeight:270,maxHeight:340).slab()
            }
            if let mine = streams.first(where: { $0.obj("publisher").text("userId") == s.userId && $0.text("state") == "live" }) {
                let sid = mine.text("streamId")
                Text("공유 중 · 실시간 댓글과 그림").font(.caption)
                LiveLayer(info:["room":id,"token":s.token,"liveId":live,"streamId":sid],host:true,ratio:UIScreen.main.bounds.width / UIScreen.main.bounds.height)
                    .id(sid).frame(height:180).background(Color.black).clipShape(RoundedRectangle(cornerRadius:12))
            } else if prepared{
                HStack{Text("방송 중 알림과 화면이 공유돼요. 제어 센터에서 종료하세요.").font(.caption);BroadcastPicker().frame(width:48,height:48)}
            }
            if let url=URL(string:invite), !invite.isEmpty{ShareLink(item:url){Label("초대 링크 공유",systemImage:"square.and.arrow.up")}}
            if !fault.isEmpty{Text(fault).font(.caption).foregroundStyle(liveText)}
            history
            HStack(spacing:9) {
                if room.isDM {
                    Button { attaching = true } label: {
                        Wire("Plus22").frame(width:40,height:40).background(card,in:Circle())
                    }.accessibilityLabel("파일 첨부").disabled(sending)
                } else {
                Menu {
                    Button(s.hub.pins.contains(id) ? "고정 해제":"대화방 고정"){s.pin(id)}
                    if room.text("ownerId")==s.userId && !room.isDM {
                        Button("초대 링크 만들기"){s.run{invite=try await s.api("rooms/"+id+"/invites","POST",[:]).text("url")}}
                    }
                    if canBroadcast && !prepared {Button("화면 방송 준비"){s.run{try await prepare()}}}
                    Button("메시지 새로고침"){s.run{try await sync()}}
                }label:{Wire("Plus22").frame(width:40,height:40).background(card,in:Circle())}.accessibilityLabel("대화 메뉴")
                }
                TextField("메시지 보내기",text:$message,axis:.vertical).lineLimit(1...4).padding(.horizontal,15).frame(minHeight:43).slab(card,22)
                Button(action:send){Wire("Send23").frame(width:40,height:40).background(lime,in:Circle())}
                    .accessibilityLabel("보내기").disabled(message.clean.isEmpty || message.clean.count>1000 || sending)
            }
        }.padding(.horizontal,14).padding(.vertical,10).background(base.ignoresSafeArea()).toolbar(.hidden,for:.navigationBar)
        .fileImporter(isPresented:$attaching, allowedContentTypes:[.data]) { result in
            s.run {
                let url = try result.get()
                let access = url.startAccessingSecurityScopedResource()
                defer { if access { url.stopAccessingSecurityScopedResource() } }
                let handle = try FileHandle(forReadingFrom:url)
                defer { try? handle.close() }
                guard let bytes = try handle.read(upToCount:2_000_001), !bytes.isEmpty, bytes.count <= 2_000_000 else {
                    throw Issue("비어 있지 않은 2MB 이하의 파일을 선택해 주세요.")
                }
                sending = true
                defer { sending = false }
                let endpoint = "conversations/" + id + "/messages"
                let file = (name:url.lastPathComponent, bytes:bytes, event:UUID().uuidString)
                do { _ = try await Cloud.request(endpoint, method:"POST", token:s.token, attachment:file) }
                catch let issue as Issue where issue.message == "SESSION_EXPIRED" {
                    try await s.resume()
                    _ = try await Cloud.request(endpoint, method:"POST", token:s.token, attachment:file)
                }
                try await sync()
            }
        }
        .task(id:id){
            while !Task.isCancelled{
                do{try await sync();fault=""}catch{if !Task.isCancelled{fault="메시지를 불러오지 못했어요. 다시 연결 중이에요."}}
                try? await Task.sleep(for:.seconds(4))
            }
        }
    }
    var history:some View{
        ScrollViewReader{proxy in
            ScrollView{
                LazyVStack(spacing:10){
                    let shown=results
                    if shown.isEmpty{Text(searching || files ? "일치하는 메시지가 없어요.":"첫 메시지를 보내 보세요.").font(.caption).foregroundStyle(muted).padding()}
                    ForEach(shown.indices,id:\.self){i in
                        let m=shown[i]
                        let mine=m.obj("author").text("userId")==s.userId
                        HStack(alignment:.bottom,spacing:7){
                            if mine{Spacer(minLength:40)}else if !room.isDM{Avatar(user:m.obj("author"),size:29)}
                            VStack(alignment:mine ? .trailing:.leading,spacing:4){
                                if !mine && !room.isDM{Text(m.obj("author").text("name")).font(.caption).foregroundStyle(muted)}
                                if !m.text("clipId").isEmpty{
                                    Button("공유한 클립 보기"){s.hub.path.append(.clip(m.text("clipId")))}.subtle()
                                }else{
                                    Text(m.text("text").or("첨부 파일")).textSelection(.enabled).padding(.horizontal,13).padding(.vertical,10)
                                        .foregroundStyle(mine ? ink:bright).slab(mine ? lime:card,18)
                                }
                                let n=readers.filter{$0.text("userId") != s.userId && $0.num("lastReadSeq")>=m.num("seq")}.count
                                Text(m.text("createdAt").timeLabel + (mine && n>0 ? "  ·  \(n)명 읽음":"")).font(.caption2).foregroundStyle(muted)
                            }
                            if !mine{Spacer(minLength:40)}
                        }.id(m.text("messageId"))
                    }
                }
            }.defaultScrollAnchor(.bottom).scrollDismissesKeyboard(.interactively)
             .onChange(of:messages.last?.text("messageId")){_,new in if let new,!searching && !files{proxy.scrollTo(new,anchor:.bottom)}}
        }
    }
    func send(){
        let value=message.clean
        guard !value.isEmpty,!sending else{return}
        sending=true
        s.run{defer{sending=false}
            _=try await s.api("conversations/"+id+"/messages","POST",["text":value,"clientEventId":UUID().uuidString])
            if message.clean==value{message=""}
            files=false;query="";try await sync()
        }
    }
    func sync()async throws{
        let data=try await s.api("conversations/"+id+"/messages?limit=50")
        let fresh=data.list("items")
        try Task.checkCancellation()
        if let last=fresh.last,last.num("seq") >= (messages.last?.num("seq") ?? 0){
            messages=fresh;readers=data.list("readers")
            if last.num("seq")>sentRead{
                _=try await s.api("conversations/"+id+"/read","PUT",["lastReadSeq":last.num("seq")])
                sentRead=last.num("seq")
                var updated=room
                updated["unreadCount"]=0;updated["lastMessage"]=last.text("text");updated["lastActivityAt"]=last.text("createdAt")
                if let i=s.rooms.firstIndex(where:{$0.chatID==id}){s.rooms[i]=updated}
                if let i=s.hub.dms.firstIndex(where:{$0.chatID==id}){s.hub.dms[i]=updated}
            }
        }
        guard !room.isDM else{return}
        live=try await s.api("rooms/"+id).text("liveId")
        if live.isEmpty {streams=[];prepared=false;watching=nil}
        else{streams=try await s.api("lives/"+live).list("streams")
            if !openedStream, !room.text("watchStream").isEmpty {
                openedStream = true
                if let target = available.first(where: { $0.text("streamId") == room.text("watchStream") }) {
                    watching = LiveInfo(live:live,stream:target.text("streamId"))
                } else { s.error = "라이브가 끝났어요." }
            }
            if let item=watching,!available.contains(where:{$0.text("streamId")==item.stream}){watching=nil}}
    }
    func prepare()async throws{
        guard let plugins = Bundle.main.builtInPlugInsURL,
              FileManager.default.fileExists(atPath:plugins.appendingPathComponent("PLYTBroadcast.appex").path)
        else { throw Issue("이 설치본에는 화면 방송 확장이 포함되어 있지 않아요.") }
        guard let path=Cloud.handoff else{throw Issue("방송용 App Group을 설정해 주세요.")}
        try await sync()
        let sid:String
        if live.isEmpty{
            let result=try await s.api("rooms/"+id+"/lives","POST",["title":room.text("title")])
            live=result.text("liveId");sid=result.list("streams").first?.text("streamId") ?? ""
        }else{sid=try await s.api("lives/"+live+"/streams","POST",["title":room.text("title")]).text("streamId")}
        let data:JSON=["token":s.token,"liveId":live,"streamId":sid,"expires":Date().timeIntervalSince1970+55]
        try JSONSerialization.data(withJSONObject:data).write(to:path,options:[.atomic,.completeFileProtection])
        prepared=true
    }
}
