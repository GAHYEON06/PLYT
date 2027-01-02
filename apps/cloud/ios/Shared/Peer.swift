import Foundation
import WebRTC

final class Peer: NSObject, RTCPeerConnectionDelegate {
    private let factory = RTCPeerConnectionFactory(encoderFactory: RTCDefaultVideoEncoderFactory(), decoderFactory: RTCDefaultVideoDecoderFactory())
    private var socket: URLSessionWebSocketTask?
    private var connections = [String:RTCPeerConnection]()
    private var sent = Set<String>()
    private var local: RTCVideoTrack?
    private var voice: RTCAudioTrack?
    private var stopped = false
    private var failures = 0
    private var relays: [RTCIceServer] = []
    private let token: String
    private let live: String
    private let stream: String
    private let publishing: Bool
    private let constraints = RTCMediaConstraints(mandatoryConstraints:nil,optionalConstraints:nil)
    var onVideo: ((RTCVideoTrack)->Void)?
    var onStatus: ((String)->Void)?
    var onFailure: (()->Void)?
    init(_ info:JSON, publish:Bool) {
        token=info.text("token"); live=info.text("liveId"); stream=info.text("streamId"); publishing=publish
        super.init()
    }
    func makeCapture() -> RTCVideoCapturer {
        let source=factory.videoSource(forScreenCast:true)
        source.adaptOutputFormat(toWidth:854,height:480,fps:20)
        local=factory.videoTrack(with:source,trackId:"screen")
        return RTCVideoCapturer(delegate:source)
    }
    func mute(_ muted:Bool){voice?.isEnabled = !muted}
    func start() {
        guard !stopped else { return }
        let task=URLSession.shared.webSocketTask(with:URL(string:"wss://plyt-cloud-06.vercel.app/api/ws")!)
        socket=task
        task.resume()
        send(["type":"open","token":token,"liveId":live,"streamId":stream,"publish":publishing,"drawing":publishing])
        receive(task)
    }
    func stop(){
        stopped=true
        clear()
        if publishing {
            let path="lives/"+live+"/streams/"+stream, auth=token
            Task { _ = try? await Cloud.request(path,method:"DELETE",token:auth) }
        }
    }
    private func clear(){
        socket?.cancel(with:.normalClosure,reason:nil);socket=nil
        connections.values.forEach{$0.close()}
        connections.removeAll();sent.removeAll()
        voice?.isEnabled=false;voice=nil
    }
    private func send(_ packet:JSON){
        guard let bytes=try? JSONSerialization.data(withJSONObject:packet) else {return}
        socket?.send(.string(String(decoding:bytes,as:UTF8.self))){_ in}
    }
    private func receive(_ task:URLSessionWebSocketTask) {
        task.receive { [weak self] result in
            DispatchQueue.main.async {
                guard let self, self.socket === task else { return }
                if case .success(.string(let text))=result,let msg=(try? JSONSerialization.jsonObject(with:Data(text.utf8))) as? JSON {
                    self.handle(msg); self.receive(task)
                } else {
                    self.clear(); self.failures+=1
                    guard self.failures<=3 else { self.onStatus?("연결 종료");self.onFailure?();return }
                    self.onStatus?("다시 연결 중")
                    DispatchQueue.main.asyncAfter(deadline:.now()+(self.publishing ? 0.5 : 2.5)){[weak self] in self?.start()}
                }
            }
        }
    }
    private func handle(_ msg:JSON){
        let id=msg.text("id")
        switch msg.text("kind"){
        case "ready":
            relays = (msg["iceServers"] as? [JSON] ?? []).compactMap { item in
                guard let urls = item["urls"] as? [String], !urls.isEmpty else { return nil }
                return RTCIceServer(urlStrings: urls, username: item.text("username"), credential: item.text("credential"))
            }
            if !publishing { create("host",offer:nil) }
            else { onStatus?("송출 중") }
        case "offer" where publishing: create(id,offer:msg.text("sdp"))
        case "answer": connections["host"]?.setRemoteDescription(RTCSessionDescription(type:.answer,sdp:msg.text("sdp"))){_ in}
        case "left": connections.removeValue(forKey:id)?.close();sent.remove(id)
        case "error": onStatus?("접속 권한을 확인하세요.");onFailure?();clear()
        case "ended": onStatus?("방송 연결 종료")
        default: break
        }
    }
    private func create(_ id:String,offer:String?){
        let config=RTCConfiguration()
        config.sdpSemantics = .unifiedPlan
        config.iceServers=[RTCIceServer(urlStrings:["stun:stun.l.google.com:19302","stun:stun.cloudflare.com:3478"])] + relays
        guard let pc=factory.peerConnection(with:config,constraints:constraints,delegate:self) else{return}
        connections[id]?.close(); connections[id]=pc;sent.remove(id)
        let done: (RTCSessionDescription?, Error?)->Void = { [weak self,weak pc] sdp,_ in
            guard let pc,let sdp else{return}
            pc.setLocalDescription(sdp){_ in
                DispatchQueue.main.asyncAfter(deadline:.now()+4){ [weak self,weak pc] in if let pc{ self?.signal(pc) } }
            }
        }
        if let offer {
            pc.setRemoteDescription(RTCSessionDescription(type:.offer,sdp:offer)){[weak self,weak pc] error in
                DispatchQueue.main.async {
                    guard let self,let pc,error==nil,let local=self.local else{return}
                    pc.add(local,streamIds:["plyt"])
                    pc.answer(for:self.constraints,completionHandler:done)
                }
            }
        }else{
            let video=RTCRtpTransceiverInit()
            video.direction = .recvOnly
            pc.addTransceiver(of:.video,init:video)
            let audio=factory.audioTrack(withTrackId:"microphone")
            audio.isEnabled=false;voice=audio
            pc.add(audio,streamIds:["talk"])
            pc.offer(for:constraints,completionHandler:done)
        }
    }
    private func signal(_ pc:RTCPeerConnection){
        guard let id=connections.first(where:{$0.value===pc})?.key,let sdp=pc.localDescription?.sdp,sent.insert(id).inserted else{return}
        send(["kind":publishing ? "answer":"offer","id":id,"sdp":sdp])
    }
    func peerConnection(_ pc:RTCPeerConnection,didChange state:RTCIceGatheringState){if state == .complete{DispatchQueue.main.async {self.signal(pc)}}}
    func peerConnection(_ pc:RTCPeerConnection,didChange state:RTCIceConnectionState){
        DispatchQueue.main.async {
            if state == .connected || state == .completed { self.failures=0; self.onStatus?("LIVE") }
            if state == .failed { self.onStatus?("직접 연결 실패 · 네트워크를 확인하세요.") }
        }
    }
    func peerConnection(_ pc:RTCPeerConnection,didAdd receiver:RTCRtpReceiver,streams:[RTCMediaStream]){
        if let video=receiver.track as? RTCVideoTrack {DispatchQueue.main.async {self.onVideo?(video)}}
    }
    func peerConnection(_ pc:RTCPeerConnection,didChange state:RTCSignalingState){}
    func peerConnection(_ pc:RTCPeerConnection,didAdd stream:RTCMediaStream){}
    func peerConnection(_ pc:RTCPeerConnection,didRemove stream:RTCMediaStream){}
    func peerConnectionShouldNegotiate(_ pc:RTCPeerConnection){}
    func peerConnection(_ pc:RTCPeerConnection,didGenerate candidate:RTCIceCandidate){}
    func peerConnection(_ pc:RTCPeerConnection,didRemove candidates:[RTCIceCandidate]){}
    func peerConnection(_ pc:RTCPeerConnection,didOpen dataChannel:RTCDataChannel){}
}
