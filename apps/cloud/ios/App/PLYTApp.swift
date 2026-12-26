import SwiftUI
import WebRTC
import ReplayKit
import AVKit

@MainActor final class Store: ObservableObject {
    @Published var hub = Hub()
    @Published var token = ""
    @Published var name = ""
    @Published var userId = ""
    @Published var rooms = [JSON]()
    @Published var friends = [JSON]()
    @Published var clips = [JSON]()
    @Published var privateClips = [JSON]()
    @Published var error = ""
    @Published var busy = false
    var googleExchange = false
    private var refreshing:Task<(JSON,String?),Error>?
    func run(_ task:@escaping @MainActor () async throws -> Void){
        Task {
            do{try await task()}catch is CancellationError{}catch{
                let code=error.localizedDescription
                if code == "OAUTH_FAILED" || code == "OAUTH_EXCHANGE_FAILED" {
                    self.error="Google 로그인 요청을 확인할 수 없어요. 다시 시작해 주세요."
                    return
                }
                if code == "OAUTH_CANCELLED" { return }
                self.error=["EMAIL_CONFIRMATION_REQUIRED":"이메일 인증 후 로그인하세요.","INVALID_CREDENTIALS":"이메일과 비밀번호를 확인하세요.","INVALID_INVITE":"초대 링크가 만료됐어요.","SESSION_EXPIRED":"다시 로그인해 주세요.","FORBIDDEN":"이 방에 접근할 권한이 없어요."][code] ?? code
            }
        }
    }
    func session(_ response:(JSON,String?)) throws {
        let (data,refresh)=response
        guard let refresh, !data.text("accessToken").isEmpty else{throw Issue("SESSION_EXPIRED")}
        try Vault.save(refresh)
        GoogleLogin.clear()
        token=data.text("accessToken")
        profile(data.obj("me"))
    }
    func profile(_ me:JSON){hub.me=me;name=me.obj("user").text("name");userId=me.obj("user").text("userId")}
    func resume() async throws {
        guard let refresh=Vault.read() else{return}
        if let refreshing {try session(await refreshing.value);return}
        let task=Task{try await Cloud.request("auth/refresh",method:"POST",refresh:refresh)}
        refreshing=task
        defer {refreshing=nil}
        do{try session(await task.value)}catch let e as Issue where e.message=="SESSION_EXPIRED"{reset();throw e}
    }
    func reset(){
        try? Vault.save(nil)
        GoogleLogin.clear()
        if let file=Cloud.handoff {try? FileManager.default.removeItem(at:file)}
        refreshing?.cancel();hub=Hub();token="";name="";userId="";rooms=[];friends=[];clips=[];privateClips=[]
    }
    func api(_ path:String,_ method:String="GET",_ body:JSON?=nil)async throws -> JSON{
        do{return try await Cloud.request(path,method:method,body:body,token:token).0}
        catch let e as Issue where e.message=="SESSION_EXPIRED" {
            try await resume()
            return try await Cloud.request(path,method:method,body:body,token:token).0
        }
    }
    func load()async throws{
        try await dashboard()
        #if PLYT_OAUTH_PROBE && targetEnvironment(simulator)
        guard userId == "simulator", GoogleLogin.pending() == nil,
              Vault.read() == token + "-refresh" else { throw Issue("Session validation failed") }
        try SimulatorProbe.mark(token)
        #endif
    }
}
@main struct PLYTApp:App{
    @StateObject var s=Store()
    var body:some Scene{WindowGroup{
        Group{
            if s.token.isEmpty || s.name.isEmpty {SignIn()}
            else {
                #if PLYT_OAUTH_PROBE && targetEnvironment(simulator)
                if ProcessInfo.processInfo.environment["PLYT_PAGE"] == "monitor" {
                    VStack {
                        Text("PLYT · 실시간 댓글과 그림")
                        LiveLayer(info:["streamId":"probe"],host:true,ratio:16.0/9.0)
                            .aspectRatio(16.0/9.0,contentMode:.fit).background(Color.black)
                    }
                } else { Home().task { await s.refreshHub() } }
                #else
                Home().task { await s.refreshHub() }
                #endif
            }
        }
        .environmentObject(s).preferredColorScheme(.dark).tint(lime)
        .onOpenURL { s.handleGoogleURL($0) }
        .alert("PLYT",isPresented:Binding(get:{!s.error.isEmpty},set:{if !$0{s.error=""}})){Button("확인"){s.error=""}}message:{Text(s.error)}
        .task{
            #if PLYT_OAUTH_PROBE && targetEnvironment(simulator)
            if ProcessInfo.processInfo.arguments.contains("--prepare-oauth") && Vault.read() == nil && !s.busy {
                s.run {
                    _ = try await GoogleLogin.begin()
                    guard let flow = GoogleLogin.pending() else { throw Issue("Pending flow not saved") }
                    let valid = "com.plyt.mobile.cloud.ios://oauth/google?state=" + flow.state + "&code=test-code"
                    for invalid in [valid + "&state=duplicate", valid + "&code=second",
                                    valid.replacingOccurrences(of: flow.state, with: "wrong"),
                                    valid.replacingOccurrences(of: "/google?", with: "/other?"),
                                    valid.replacingOccurrences(of: "://oauth/", with: "://other/"),
                                    valid.replacingOccurrences(of: ".ios:", with: ".internet:"),
                                    valid + "&error=access_denied"] {
                        precondition((try? flow.code(from: URL(string: invalid)!)) == nil)
                    }
                    let old = GoogleLogin(state: flow.state, cookie: flow.cookie, expiry: .distantPast)
                    precondition((try? old.code(from: URL(string: valid)!)) == nil)
                    try SimulatorProbe.mark("ready")
                }
                return
            }
            #endif
            if s.token.isEmpty && Vault.read() != nil && !s.busy {
                s.busy = true
                s.run{defer{s.busy=false}; try await s.resume()}
            }
        }
    }}
}
struct LiveInfo:Identifiable{let id=UUID();let live:String;let stream:String}
struct BroadcastPicker:UIViewRepresentable{
    func makeUIView(context:Context)->RPSystemBroadcastPickerView{
        let v=RPSystemBroadcastPickerView(frame:.zero)
        v.preferredExtension="com.plyt.mobile.cloud.broadcast";v.showsMicrophoneButton=false
        return v
    }
    func updateUIView(_ view:RPSystemBroadcastPickerView,context:Context){}
}
struct Viewer:View{
    let info:JSON
    @State var peer:Peer?
    @State var status="연결 중"
    @State var talk=false
    @State var videoRatio: CGFloat = 16.0/9.0
    @State var renderer=RTCMTLVideoView(frame:.zero)
    var body:some View{
        VStack{
            Text(status).foregroundStyle(lime)
            VideoSurface(renderer:renderer,ratio:$videoRatio)
                .overlay { LiveLayer(info:info,host:false,ratio:videoRatio) }
            Button(talk ? "마이크 끄기":"방송자에게 말하기"){
                if talk{peer?.mute(true);talk=false}
                else{Task{if await AVAudioApplication.requestRecordPermission(){talk=true;peer?.mute(false)}}}
            }
        }.padding().onAppear{
            let p=Peer(info,publish:false);peer=p
            p.onStatus={status=$0}
            p.onVideo={track in track.add(renderer)}
            p.start()
        }.onDisappear{peer?.stop();peer=nil}
    }
}
struct VideoSurface:UIViewRepresentable{
    let renderer:RTCMTLVideoView
    @Binding var ratio:CGFloat
    final class SizeListener:NSObject, RTCVideoViewDelegate {
        var ratio:Binding<CGFloat>
        init(_ value:Binding<CGFloat>){ratio=value}
        func videoView(_ videoView: RTCVideoRenderer, didChangeVideoSize size: CGSize) {
            guard size.width>0,size.height>0 else {return}
            DispatchQueue.main.async { self.ratio.wrappedValue=size.width/size.height }
        }
    }
    func makeCoordinator()->SizeListener { SizeListener($ratio) }
    func makeUIView(context:Context)->RTCMTLVideoView{renderer.delegate=context.coordinator;renderer.videoContentMode = .scaleAspectFit;return renderer}
    func updateUIView(_ view:RTCMTLVideoView,context:Context){}
}
