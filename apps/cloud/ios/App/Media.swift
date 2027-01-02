import SwiftUI
import AVKit

struct ClipGrid:View{
    @EnvironmentObject var s:Store
    let items:[JSON]
    var empty="아직 공개된 클립이 없어요."
    var body:some View{
        if items.isEmpty{Blank(text:empty,icon:"Play2")}
        else{
            LazyVGrid(columns:[GridItem(.adaptive(minimum:143,maximum:300),spacing:13)],alignment:.leading,spacing:22){
                ForEach(items.indices,id:\.self){i in
                    let item=items[i]
                    Button{
                        s.hub.popup=nil
                        s.hub.path.append(.clip(item.text("clipId")))
                    }label:{ClipTile(clip:item)}.buttonStyle(.plain)
                }
            }
        }
    }
}
struct ClipTile:View{
    let clip:JSON
    func format(_ n:Int)->String{n>=10000 ? String(format:"%.1f만",Double(n)/10000):n.formatted()}
    var body:some View {
        VStack(alignment:.leading,spacing:7){
            well.aspectRatio(169.0/110.0,contentMode:.fit).overlay{
                if let url=URL(string:clip.text("thumbnailUrl")),url.scheme=="https"{
                    GeometryReader{g in
                        AsyncImage(url:url){im in im.resizable().scaledToFill()}placeholder:{Color.clear}
                            .frame(width:g.size.width,height:g.size.height).clipped()
                    }
                }
                Wire("Play2")
            }.overlay(alignment:.bottomLeading){
                let sec=max(0,clip.num("durationMs")/1000)
                if sec>0{Text(String(format:"%d:%02d",sec/60,sec%60)).font(.caption).foregroundStyle(bright)
                    .padding(.horizontal,7).padding(.vertical,4).slab(.black.opacity(0.65),8).padding(10)}
            }.clipShape(RoundedRectangle(cornerRadius:18))
            Text(clip.text("title").or("클립")).font(.subheadline.weight(.medium)).lineLimit(1)
            HStack(spacing:4){
                Text(clip.obj("author").text("name")).lineLimit(1)
                Spacer(minLength:0)
                Wire("Eye3");Text(format(clip.num("viewCount")))
                Wire("Heart4");Text(format(clip.num("likeCount")))
            }.font(.caption).foregroundStyle(muted).lineLimit(1).minimumScaleFactor(0.8)
        }.foregroundStyle(bright)
    }
}
struct Library:View{
    @EnvironmentObject var s:Store
    @State private var player:AVPlayer?
    @State private var chosen=0
    @State private var latest=[JSON]()
    var body:some View{
        ScrollView{
            VStack(alignment:.leading,spacing:18){
                Text("비공개 녹화").font(.headline)
                if s.privateClips.isEmpty{Blank(text:"비공개로 저장한 녹화가 없어요.",icon:"Play2")}
                ForEach(s.privateClips.indices,id:\.self){i in
                    let clip=s.privateClips[i]
                    Button{
                        s.run{
                            let files=try await s.api("me/recordings").list("items")
                            guard let file=files.first(where:{$0.text("id")==clip.text("id")}),
                                  let url=URL(string:file.text("playbackUrl")),url.scheme=="https" else{throw Issue("녹화를 찾을 수 없어요.")}
                            player=AVPlayer(url:url)
                        }
                    }label:{HStack{Wire("Play2");Text("녹화 · "+String(clip.text("createdAt").prefix(16)).replacingOccurrences(of:"T",with:" "));Spacer()}.padding(13).slab()}
                }
                Picker("클립 정렬",selection:$chosen){
                    Text("내 클립").tag(0);Text("인기").tag(1);Text("최신").tag(2);Text("팔로잉").tag(3)
                }.pickerStyle(.segmented)
                ClipGrid(items:[s.hub.mine,s.clips,latest,s.hub.recent][chosen],empty:"표시할 클립이 없어요.")
            }.padding(18)
        }.background(base.ignoresSafeArea()).navigationTitle("내 클립").navigationBarTitleDisplayMode(.inline)
            .task{s.run{latest=try await s.api("feed").list("items")}}
            .refreshable{await s.refreshHub();latest=(try? await s.api("feed").list("items")) ?? latest}
            .sheet(isPresented:Binding(get:{player != nil},set:{if !$0{player?.pause();player=nil}})){
                if let player{VideoPlayer(player:player).onAppear{player.play()}.onDisappear{player.pause()}}
            }
    }
}
struct Shorts:View{
    @EnvironmentObject var s:Store
    let start:String
    @State private var current:String?
    var body:some View{
        let ids=s.clips.map{$0.text("clipId")}
        GeometryReader{geo in
            if ids.isEmpty {
                VStack(spacing:20){
                    Blank(text:"공개 클립이 올라오면 위로 넘겨 볼 수 있어요.",icon:"Play24")
                    Button("홈으로"){s.go(.home)}
                }.padding(20).frame(maxWidth:.infinity,maxHeight:.infinity)
            }else{
                ScrollView(.vertical){
                    LazyVStack(spacing:0){
                        ForEach(ids,id:\.self){id in
                            ClipDetail(id:id,short:true,active:current==id)
                                .frame(width:geo.size.width,height:geo.size.height).id(id)
                        }
                    }.scrollTargetLayout()
                }.scrollIndicators(.hidden).scrollTargetBehavior(.paging).scrollPosition(id:$current)
                    .onAppear{if current==nil{current=ids.contains(start) ? start:ids.first}}
            }
        }.background(base.ignoresSafeArea()).toolbar(.hidden,for:.navigationBar)
    }
}
struct ClipDetail:View{
    @EnvironmentObject var s:Store
    let id:String
    var short=false,active=true
    @State private var clip=JSON()
    @State private var authorData=JSON()
    @State private var player:AVPlayer?
    @State private var comments=[JSON]()
    @State private var posted=""
    @State private var share=""
    @State private var problem=""
    @State private var commenting=false
    @State private var showShare=false
    @State private var liking=false
    var author:JSON{clip.obj("author")}
    var isPublic:Bool{clip.text("visibility")=="public"}
    var body:some View{
        ZStack(alignment:.bottom){
            well
            if let player{VideoPlayer(player:player).padding(.bottom,short ? 136:155)}
            else if problem.isEmpty{ProgressView().tint(lime)}
            else{Text(problem).foregroundStyle(bright).padding().frame(maxHeight:.infinity)}
            LinearGradient(colors:[.clear,base.opacity(0.96)],startPoint:.top,endPoint:.bottom).frame(height:175).allowsHitTesting(false)
            HStack(alignment:.bottom){
                VStack(alignment:.leading,spacing:12){
                    HStack{
                        Button{s.hub.path.append(.person(author.text("userId")))}label:{
                            HStack{Avatar(user:author);Text(author.text("name")).foregroundStyle(bright).lineLimit(1)}
                        }
                        if !authorData.isEmpty && author.text("userId") != s.userId{
                            Button(authorData.yes("following") ? "팔로잉":"팔로우"){s.run{
                                let follow = !authorData.yes("following")
                                _=try await s.api("users/"+author.text("userId")+"/follow","PUT",["following":follow])
                                authorData["following"]=follow
                            }}.buttonStyle(Primary(compact:true))
                        }
                    }
                    Text(clip.text("title")).font(.headline).lineLimit(2)
                    if short{Text("위로 밀면 다음 숏츠").font(.caption).foregroundStyle(muted)}
                }
                Spacer()
                if !clip.isEmpty && isPublic { actions }
            }.padding(20)
        }.frame(maxWidth:.infinity,maxHeight:.infinity)
        .navigationBarTitleDisplayMode(.inline)
        .task(id:active){
            guard active else{player?.pause();return}
            if let player {player.play();return}
            do{
                let data=try await s.api("clips/"+id)
                try Task.checkCancellation()
                guard let url=URL(string:data.text("playbackUrl")),url.scheme=="https" else{throw Issue("클립을 불러올 수 없어요.")}
                clip=data.obj("clip")
                if let original=(s.clips+s.hub.mine+s.hub.recent).first(where:{$0.text("clipId")==id}){
                    for k in ["liked","likeCount","commentCount"] where clip[k]==nil {clip[k]=original[k]}
                }
                player=AVPlayer(url:url);player?.play()
                authorData=(try? await s.api("users/"+author.text("userId"))) ?? [:]
            }catch{if !Task.isCancelled{problem="클립을 불러오지 못했어요."}}
        }.onDisappear{player?.pause()}
        .sheet(isPresented:$commenting){commentPanel}
        .sheet(isPresented:$showShare){
            if let url=URL(string:share){
                VStack(spacing:20){Text("클립 공유").font(.title2.bold())
                    ShareLink(item:url){Label("공유하기",systemImage:"square.and.arrow.up")}.buttonStyle(Primary())
                    Button("링크 복사"){UIPasteboard.general.string=share;showShare=false}
                }.padding(24).presentationDetents([.medium])
            }
        }
    }
    var actions:some View{
        VStack(spacing:17){
            Button{
                guard !liking else{return}
                liking=true
                s.run{
                    defer{liking=false}
                    let value = !clip.yes("liked")
                    _=try await s.api("clips/"+id+"/like","PUT",["liked":value])
                    clip["liked"]=value
                    clip["likeCount"]=max(0,clip.num("likeCount")+(value ? 1 : -1))
                    if let i=s.clips.firstIndex(where:{$0.text("clipId")==id}){s.clips[i]=clip}
                }
            }label:{VStack{Image("WireHeart25").renderingMode(.template).foregroundStyle(clip.yes("liked") ? lime:bright);Text(clip.num("likeCount").formatted())}}
                .accessibilityLabel(clip.yes("liked") ? "좋아요 취소":"좋아요")
            Button{commenting=true}label:{VStack{Wire("MessageCircle26");Text(clip.num("commentCount").formatted())}}.accessibilityLabel("댓글")
            VStack{Wire("Eye27");Text(clip.num("viewCount").formatted())}
            Button{s.run{share=try await s.api("clips/"+id+"/shares","POST",[:]).text("url");showShare=true}}
            label:{VStack{Wire("Share228");Text("공유")}}
        }.font(.caption).foregroundStyle(bright)
    }
    var commentPanel:some View{
        NavigationStack{
            VStack{
                List{
                    if comments.isEmpty{Text("첫 댓글을 남겨 보세요.")}
                    ForEach(comments.indices,id:\.self){i in
                        let m=comments[i]
                        VStack(alignment:.leading){Text(m.obj("author").text("name")).font(.caption).foregroundStyle(muted);Text(m.text("text"))}
                    }
                }
                HStack{
                    TextField("댓글",text:$posted).entry()
                    Button("등록"){s.run{
                        let result=try await s.api("clips/"+id+"/comments","POST",["text":posted.clean])
                        comments.append(result);posted="";clip["commentCount"]=clip.num("commentCount")+1
                    }}.buttonStyle(Primary(compact:true)).disabled(posted.clean.isEmpty)
                }.padding(14)
            }.navigationTitle("댓글").navigationBarTitleDisplayMode(.inline).toolbar{ Button("닫기"){commenting=false} }
        }.task{s.run{comments=try await s.api("clips/"+id+"/comments?limit=50").list("items")}}
    }
}
