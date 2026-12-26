import ReplayKit
import WebRTC

final class SampleHandler: RPBroadcastSampleHandler {
    private var peer:Peer?
    private var capture:RTCVideoCapturer?
    private var previous:Double=0
    private var paused=false
    override func broadcastStarted(withSetupInfo setupInfo:[String:NSObject]?) {
        do {
            guard let path=Cloud.handoff else{throw Issue("App Group을 확인하세요.")}
            let raw=try Data(contentsOf:path)
            try FileManager.default.removeItem(at:path)
            guard let info=try JSONSerialization.jsonObject(with:raw) as? JSON,
                  let expires=info["expires"] as? Double,expires>Date().timeIntervalSince1970 else{throw Issue("PLYT에서 방송을 다시 준비하세요.")}
            let p=Peer(info,publish:true)
            capture=p.makeCapture();peer=p
            p.onFailure={ [weak self] in self?.finishBroadcastWithError(Issue("방송 연결이 종료됐습니다.")) }
            DispatchQueue.main.async { p.start() }
        }catch{finishBroadcastWithError(error)}
    }
    override func broadcastPaused(){paused=true}
    override func broadcastResumed(){paused=false}
    override func broadcastFinished(){peer?.stop();capture=nil;peer=nil}
    override func processSampleBuffer(_ sampleBuffer:CMSampleBuffer,with sampleBufferType:RPSampleBufferType) {
        guard !paused,sampleBufferType == .video,let capture,let buffer=CMSampleBufferGetImageBuffer(sampleBuffer) else{return}
        let now=CMSampleBufferGetPresentationTimeStamp(sampleBuffer).seconds
        guard now.isFinite,now-previous>0.048 else{return}
        previous=now
        let orientation=(CMGetAttachment(sampleBuffer,key:RPVideoSampleOrientationKey as CFString,attachmentModeOut:nil) as? NSNumber)?.intValue
        let rotation:RTCVideoRotation
        switch orientation {case 6:rotation = ._90;case 8:rotation = ._270;case 3:rotation = ._180;default:rotation = ._0}
        let frame=RTCVideoFrame(buffer:RTCCVPixelBuffer(pixelBuffer:buffer),rotation:rotation,timeStampNs:Int64(now*1e9))
        capture.delegate?.capturer(capture,didCapture:frame)
    }
}
