import SwiftUI

struct PersonPage:View{
    @EnvironmentObject var s:Store
    let uid:String
    @State private var detail=JSON()
    @State private var publicClips=[JSON]()
    var own:Bool{uid==s.userId}
    var data:JSON{own ? s.hub.stats:detail}
    var user:JSON{own ? s.hub.me.obj("user"):detail.obj("user")}
    var items:[JSON]{own ? s.hub.mine:publicClips}
    var body:some View{
        ScrollView{
            VStack(alignment:.leading,spacing:20){
                HStack{
                    Text(own ? "내 정보":"프로필").font(.title3.bold())
                    Spacer()
                    if let url=URL(string:Cloud.origin+"/v1#profile="+uid){
                        ShareLink(item:url){Wire("Share210").frame(width:40,height:42)}.accessibilityLabel("프로필 공유")
                    }
                    if own{IconAction("Settings11","계정 설정"){s.hub.popup = .settings}}
                }
                VStack(spacing:13){
                    Avatar(user:user,size:86)
                    Text(user.text("name")).font(.title3.bold())
                    if !data.text("bio").isEmpty{Text(data.text("bio")).foregroundStyle(muted).font(.subheadline)}
                    ViewThatFits(in:.horizontal){
                        HStack(spacing:6){stats}
                        VStack{stats}
                    }
                    if own{Button("프로필 수정"){s.hub.popup = .edit}.buttonStyle(Primary()).frame(maxWidth:385)}
                    else if !detail.isEmpty {
                        HStack{
                            if detail.yes("mutual"){Button("DM"){s.dm(user)}.subtle()}
                            Button(detail.yes("following") ? "팔로우 취소":"팔로우"){
                                s.run{
                                    _=try await s.api("users/"+uid+"/follow","PUT",["following":!detail.yes("following")])
                                    try await load()
                                    await s.refreshHub()
                                }
                            }.buttonStyle(Primary(compact:true))
                        }
                    }
                }.padding(22).frame(maxWidth:.infinity).slab(panel,24)
                HStack{Text(own ? "내 클립":"공개 클립").font(.headline);Spacer()
                    if own{Button("비공개 녹화 \(s.privateClips.count)"){s.hub.path.append(.library)}.font(.subheadline)}}
                ClipGrid(items:items,empty:"등록한 클립이 없어요.")
                if own{Support(small:true).clipShape(RoundedRectangle(cornerRadius:14))}
            }.padding(20)
        }.background(base.ignoresSafeArea()).navigationBarTitleDisplayMode(.inline)
            .task(id:uid){if !own{do{try await load()}catch{if !Task.isCancelled{s.error=error.localizedDescription}}}}
            .refreshable{ if own {await s.refreshHub()} else{try? await load()} }
    }
    @ViewBuilder var stats:some View{
        metric("팔로워","followerCount");metric("팔로잉","followingCount");metric("조회수","totalViews")
    }
    func metric(_ title:String,_ key:String)->some View{
        HStack(spacing:5){Text(title).foregroundStyle(muted);Text(data[key] == nil ? "—":data.num(key).formatted())}
            .fixedSize().font(.caption).padding(9).slab(card,12)
    }
    func load()async throws{
        detail=try await s.api("users/"+uid)
        publicClips=try await s.api("users/"+uid+"/clips").list("items")
    }
}

struct Panels:View{
    @EnvironmentObject var s:Store
    let kind:Popup
    @State private var input=""
    @State private var bio=""
    @State private var generated=""
    @State private var status=""
    @State private var selected=Set<String>()
    @State private var saving=false
    @State private var signOut=false
    @State private var found=[JSON]()
    var body:some View{
        NavigationStack{
            ScrollView{
                VStack(alignment:.leading,spacing:16){
                    if !status.isEmpty{Text(status).foregroundStyle(liveText).font(.subheadline)}
                    if saving{ProgressView()}
                    switch kind{
                    case .create:create
                    case .join,.invite:invite
                    case .addFriend:addFriend
                    case .search:search
                    case .inbox:inbox
                    case .edit:edit
                    case .settings:settings
                    }
                }.padding(20).disabled(saving)
            }.background(base.ignoresSafeArea()).foregroundStyle(bright)
            .navigationTitle(kind.rawValue).navigationBarTitleDisplayMode(.inline)
            .toolbar{ToolbarItem(placement:.cancellationAction){Button("닫기"){s.hub.popup=nil}.disabled(saving)}}
        }.tint(lime).interactiveDismissDisabled(saving)
         .onAppear{if kind == .edit{input=s.name;bio=s.hub.me.text("bio")}}
    }
    func save(_ action:@escaping @MainActor () async throws->Void){
        guard !saving else{return}
        status="";saving=true
        Task{@MainActor in
            defer{saving=false}
            do{try await action()}catch{
                status=["INVALID_INVITE":"만료됐거나 잘못된 초대 링크예요.","FORBIDDEN":"이 요청을 처리할 권한이 없어요.","NAME_TAKEN":"이미 사용 중인 닉네임이에요."][error.localizedDescription] ?? error.localizedDescription
            }
        }
    }
    @ViewBuilder var create:some View{
        TextField("대화방 이름",text:$input).entry()
        Text("친구 초대 \(selected.count)/19").font(.headline)
        ForEach(s.friends.indices,id:\.self){i in
            let user=s.friends[i].obj("user")
            let id=user.text("userId")
            Button{
                if selected.contains(id){selected.remove(id)}else if selected.count<19{selected.insert(id)}
            }label:{
                HStack{Avatar(user:user);Text(user.text("name")).foregroundStyle(bright);Spacer()
                    Image(systemName:selected.contains(id) ? "checkmark.circle.fill":"circle")}
            }
        }
        Button("대화방 만들기"){
            save{
                let result=try await s.api("rooms","POST",["title":input.clean,"inviteeIds":Array(selected)])
                s.openChat(result.obj("room"))
            }
        }.buttonStyle(Primary()).disabled(!(1...80).contains(input.clean.count))
    }
    @ViewBuilder var addFriend:some View {
        TextField("닉네임#숫자 4자리",text:$input)
            .textInputAutocapitalization(.never).autocorrectionDisabled().entry()
            .onChange(of:input){_,_ in found=[];status=""}
        if let match=found.first {
            let user=match.obj("user")
            Text(user.text("name")+"#"+user.text("tag")).bold()
            if match.yes("following") {
                Text(match.yes("mutual") ? "이미 친구예요." : "상대방도 팔로우하면 친구가 돼요.")
            } else {
                Button("팔로우"){
                    save {
                        _=try await s.api("users/"+user.text("userId")+"/follow","PUT",["following":true])
                        await s.refreshHub()
                        var updated=match
                        updated["following"]=true
                        updated["mutual"]=s.friends.contains{$0.obj("user").text("userId")==user.text("userId")}
                        found=[updated]
                    }
                }.buttonStyle(Primary())
            }
        } else {
            Text("서로 팔로우하면 친구 목록에 표시돼요.").font(.caption).foregroundStyle(muted)
            Button("친구 찾기"){
                let handle=input.clean
                guard handle.range(of:"^.{2,20}#[0-9]{4}$",options:.regularExpression) != nil,
                      let path=handle.addingPercentEncoding(withAllowedCharacters:.alphanumerics)
                else {status="닉네임 뒤에 #과 숫자 4자리를 붙여 주세요.";return}
                save {
                    let match=try await s.api("users/"+path)
                    let id=match.obj("user").text("userId")
                    guard !id.isEmpty,!match.yes("blocked") else {throw Issue("사용자를 찾지 못했어요.")}
                    guard id != s.userId else {throw Issue("나 자신은 친구로 추가할 수 없어요.")}
                    found=[match]
                }
            }.buttonStyle(Primary())
        }
    }
    @ViewBuilder var invite:some View{
        if kind == .invite{
            if let url=URL(string:generated),!generated.isEmpty{
                ShareLink(item:url){Label("친구 초대 링크 공유",systemImage:"square.and.arrow.up")}.buttonStyle(Primary())
                Button("링크 복사"){UIPasteboard.general.string=generated;status="링크를 복사했어요."}
            }else{
                Button("친구 초대 링크 만들기"){
                    save{generated=try await s.api("friend-invites","POST",[:]).text("url")}
                }.buttonStyle(Primary())
            }
            Divider()
        }
        TextField("대화방 또는 친구 초대 링크",text:$input).entry().keyboardType(.URL)
        Button("초대 수락"){
            save{
                guard let url=URL(string:input.clean),url.scheme=="https",url.host=="plyt-cloud-06.vercel.app",
                      let fragment=url.fragment,let pos=fragment.firstIndex(of:"=") else{throw Issue("PLYT 초대 링크를 확인하세요.")}
                let key=String(fragment[..<pos]),token=String(fragment[fragment.index(after:pos)...])
                guard ["invite","friend"].contains(key),!token.isEmpty else{throw Issue("올바른 초대 링크를 입력해 주세요.")}
                let result=try await s.api(key=="invite" ? "invites/accept":"friend-invites/accept","POST",["token":token])
                if key=="invite"{s.openChat(result)}
                else{s.hub.popup=nil;s.go(.friends);await s.refreshHub()}
            }
        }.buttonStyle(Primary()).disabled(input.clean.isEmpty)
    }
    @ViewBuilder var edit:some View{
        Text("닉네임").font(.headline)
        TextField("2~20자",text:$input).entry()
        HStack{Text("\(input.clean.count)/20").foregroundStyle(muted);Spacer()
            Button("중복 확인"){save{
                if input.clean==s.name{status="현재 닉네임이에요.";return}
                status=try await s.api("auth/names/check","POST",["name":input.clean]).yes("available") ? "사용 가능한 닉네임이에요.":"이미 사용 중이에요."
            }}}
        Text("자기소개").font(.headline)
        TextField("자기소개를 입력해 주세요.",text:$bio,axis:.vertical).lineLimit(3...6).entry()
        Text("\(bio.count)/300").font(.caption).foregroundStyle(muted)
        Button("저장"){save{
            s.profile(try await s.api("me","PATCH",["name":input.clean,"bio":bio.clean]))
            s.hub.stats["bio"]=bio.clean;s.hub.popup=nil
        }}.buttonStyle(Primary()).disabled(!(2...20).contains(input.clean.count) || bio.count>300)
    }
    @ViewBuilder var settings:some View{
        HStack{Avatar(user:s.hub.me.obj("user"),size:52)
            VStack(alignment:.leading){Text(s.name).font(.headline);Text(s.hub.me.text("email")).foregroundStyle(muted)}}
        let providers=(s.hub.me["providers"] as? [String]) ?? []
        if !providers.isEmpty{Text("로그인 방법  "+providers.joined(separator:" · "))}
        Support(small:true).clipShape(RoundedRectangle(cornerRadius:14))
        Button("로그아웃",role:.destructive){signOut=true}
            .confirmationDialog("이 기기에서 로그아웃할까요?",isPresented:$signOut,titleVisibility:.visible){
                Button("로그아웃",role:.destructive){save{_=try? await s.api("auth/logout","POST",[:]);s.reset()}}
                Button("취소",role:.cancel){}
            }
    }
    @ViewBuilder var search:some View{
        TextField("클립, 친구, 대화방 검색",text:$input).entry().submitLabel(.search)
            .task(id:input){
                found=[]
                guard !input.clean.isEmpty else{return}
                do{
                    try await Task.sleep(for:.milliseconds(360))
                    var parts=URLComponents()
                    parts.queryItems=[URLQueryItem(name:"type",value:"clips"),URLQueryItem(name:"q",value:input.clean)]
                    let hits=try await s.api("search?"+(parts.percentEncodedQuery ?? ""))
                    try Task.checkCancellation()
                    found=hits.list("items")
                }catch{if !Task.isCancelled{status="클립 검색에 실패했어요."}}
            }
        let people=s.friends.map{$0.obj("user")}.filter{input.clean.isEmpty || $0.text("name").localizedCaseInsensitiveContains(input.clean)}
        let rooms=s.allRooms.filter{input.clean.isEmpty || $0.chatName.localizedCaseInsensitiveContains(input.clean)}
        Text("친구 \(people.count)").font(.headline)
        ForEach(people.indices,id:\.self){i in
            Button{s.hub.popup=nil;s.hub.path=[.person(people[i].text("userId"))]}label:{
                HStack{Avatar(user:people[i]);Text(people[i].text("name"))}}
        }
        Text("대화방 \(rooms.count)").font(.headline)
        ForEach(rooms.indices,id:\.self){i in Button(rooms[i].chatName){s.openChat(rooms[i])}}
        Text(input.clean.isEmpty ? "인기 클립":"클립 \(found.count)").font(.headline)
        ClipGrid(items:input.clean.isEmpty ? Array(s.clips.prefix(6)):found,empty:"검색한 클립이 없어요.")
    }
    @ViewBuilder var inbox:some View{
        if s.hub.notices.isEmpty{Blank(text:"새로운 알림이 없어요.",icon:"Bell1")}
        ForEach(s.hub.notices.indices,id:\.self){i in
            let item=s.hub.notices[i]
            let kind=item.text("kind")
            let info=["roomInvite":"대화방에 초대했어요.","comment":"클립에 댓글을 남겼어요.","follow":"회원님을 팔로우했어요."][kind] ?? "새 알림을 보냈어요."
            VStack(alignment:.leading,spacing:10){
                HStack{Avatar(user:item.obj("actor"));Text(item.obj("actor").text("name")+" 님이 "+info);Spacer()
                    if item.text("readAt").isEmpty{Circle().fill(lime).frame(width:7,height:7)}}
                HStack{
                    Text(item.text("createdAt").timeLabel).font(.caption).foregroundStyle(muted);Spacer()
                    if kind=="roomInvite" && item.text("readAt").isEmpty {
                        Button("거절"){respond(item,"decline")}.subtle()
                        Button("수락"){respond(item,"accept")}.buttonStyle(Primary(compact:true))
                    }else if kind != "roomInvite"{
                        Button("확인"){respond(item,"")}.subtle()
                    }
                }
            }.padding(14).slab()
        }
    }
    func respond(_ item:JSON,_ choice:String){
        save{
            let id=item.text("resourceId"),nid=item.text("notificationId")
            var room=JSON()
            if !choice.isEmpty{room=try await s.api("invitations/"+id+"/respond","POST",["decision":choice]).obj("room")}
            _=try await s.api("notifications/"+nid+"/read","PUT",[:])
            if let i=s.hub.notices.firstIndex(where:{$0.text("notificationId")==nid}){s.hub.notices[i]["readAt"]="read"}
            if !room.isEmpty{s.openChat(room)}
            else if item.text("kind")=="comment"{s.hub.popup=nil;s.hub.path=[.clip(id)]}
            else if item.text("kind")=="follow"{s.hub.popup=nil;s.hub.path=[.person(id)]}
        }
    }
}
