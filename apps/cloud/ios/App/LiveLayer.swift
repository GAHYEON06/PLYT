import SwiftUI
import Foundation

@MainActor final class LiveEvents: ObservableObject {
    struct Line: Identifiable {
        let id: String
        let points: [CGPoint]
        let color: Color
        let width: CGFloat
        let expiry: Date
    }
    struct Card: Identifiable {
        let id = UUID()
        let label: String
        let expiry = Date().addingTimeInterval(6)
    }
    @Published var lines = [Line]()
    @Published var cards = [Card]()
    @Published var connected = false
    @Published var warning = ""
    private var socket: URLSessionWebSocketTask?
    private func send(_ packet: JSON) async throws {
        guard let socket else { throw Issue("연결 대기 중") }
        let bytes = try JSONSerialization.data(withJSONObject: packet)
        try await socket.send(.string(String(decoding: bytes, as: UTF8.self)))
    }
    func action(_ type: String, _ info: JSON, _ points: [CGPoint] = []) async {
        guard connected else { return }
        var data: JSON = ["streamId":info.text("streamId"),"liveId":info.text("liveId")]
        if !points.isEmpty {
            data["strokeId"] = UUID().uuidString
            data["width"] = 5
            data["color"] = "#52f4d0"
            data["points"] = points.map { ["x":Double($0.x),"y":Double($0.y)] }
        }
        do { try await send(["type":type,"payload":data]) }
        catch { warning = "전송 실패 · 다시 시도해 주세요" }
    }
    func run(_ info: JSON) async {
        let sid = info.text("streamId"), live = info.text("liveId"), room = info.text("room")
        #if PLYT_OAUTH_PROBE && targetEnvironment(simulator)
        if sid == "probe" {
            connected = true
            let points = (0...32).map { i -> JSON in
                let t = Double(i)/32.0
                return ["x":0.1+0.8*t,"y":0.54-0.19*sin(2*Double.pi*t)]
            }
            update("drawing.created",["strokeId":"demo","points":points,"width":6,"color":"#52f4d0"])
            precondition(lines.first?.points.count == 33)
            cards = [Card(label:"시청자  여기 보세요!")]
            try? SimulatorProbe.mark("monitor")
            return
        }
        #endif
        guard !sid.isEmpty, !room.isEmpty else { return }
        while !Task.isCancelled {
            let ws = URLSession.shared.webSocketTask(with: URL(string:"wss://plyt-cloud-06.vercel.app/api/ws")!)
            socket = ws
            ws.resume()
            await withTaskCancellationHandler(operation: {
                do {
                    try await send(["type":"session.auth","token":info.text("token")])
                    while !Task.isCancelled {
                        let raw = try await ws.receive()
                        guard case .string(let text) = raw,
                              let event = try JSONSerialization.jsonObject(with: Data(text.utf8)) as? JSON else { continue }
                        let type = event.text("type"), d = event.obj("payload")
                        if type == "session.ready" {
                            for (topic,key) in [("conversation",room),("live",live)] {
                                try await send(["type":"subscription.add","payload":["topic":topic,"resourceId":key]])
                            }
                            continue
                        }
                        if type == "subscription.ready" { connected = true; warning = ""; continue }
                        if type == "error" { warning = "그림 권한과 연결을 확인해 주세요"; continue }
                        if type == "message.created" {
                            guard d.text("conversationId") == room, d.text("kind") == "text",
                                  d.text("liveId").isEmpty || d.text("liveId") == live else { continue }
                            cards = Array(cards.suffix(2)) + [Card(label:d.obj("author").text("name")+"  "+d.text("text"))]
                        } else if d.text("streamId") == sid {
                            update(type,d)
                        }
                    }
                } catch { }
            }, onCancel: { ws.cancel(with:.goingAway,reason:nil) })
            ws.cancel(with:.goingAway,reason:nil)
            if socket !== ws { return }
            socket = nil
            connected = false
            try? await Task.sleep(for:.seconds(2))
        }
    }
    private func update(_ type:String, _ d:JSON) {
        let id = d.text("strokeId")
        switch type {
        case "drawing.cleared": lines.removeAll()
        case "drawing.removed": lines.removeAll { $0.id == id }
        case "drawing.created":
            guard let rgb = UInt32(d.text("color").dropFirst(),radix:16) else { return }
            let color = Color(red:Double(rgb >> 16)/255,green:Double((rgb >> 8)&255)/255,blue:Double(rgb&255)/255)
            let pts = d.list("points").compactMap { p -> CGPoint? in
                guard let x = p["x"] as? Double, let y = p["y"] as? Double,
                      (0...1).contains(x), (0...1).contains(y) else { return nil }
                return CGPoint(x:x,y:y)
            }
            let fmt = ISO8601DateFormatter()
            fmt.formatOptions = [.withInternetDateTime,.withFractionalSeconds]
            let end = fmt.date(from:d.text("expiresAt")) ?? Date().addingTimeInterval(30)
            lines = Array(lines.filter{$0.id != id && $0.expiry > Date()}.suffix(99)) +
                [Line(id:id,points:pts,color:color,width:CGFloat(d.num("width")),expiry:end)]
            warning = ""
        default: break
        }
    }
}

struct LiveLayer: View {
    let info: JSON
    let host: Bool
    let ratio: CGFloat
    @StateObject private var feed = LiveEvents()
    @State private var pen = false
    @State private var path = [CGPoint]()
    @Environment(\.scenePhase) private var phase
    var body: some View {
        GeometryReader { geo in
            let width = min(geo.size.width,geo.size.height * ratio)
            let height = width / ratio
            ZStack(alignment:.topLeading) {
                TimelineView(.periodic(from:.now,by:0.3)) { time in
                    ZStack(alignment:.topLeading) {
                        Canvas { ctx, size in
                            func stroke(_ pts:[CGPoint],_ color:Color,_ weight:CGFloat) {
                                guard let first = pts.first else { return }
                                var curve = Path()
                                curve.move(to:CGPoint(x:first.x*size.width+0.01,y:first.y*size.height))
                                for p in pts { curve.addLine(to:CGPoint(x:p.x*size.width,y:p.y*size.height)) }
                                ctx.stroke(curve,with:.color(color),style:StrokeStyle(lineWidth:max(2,weight*size.width/1000),lineCap:.round,lineJoin:.round))
                            }
                            for line in feed.lines where line.expiry > time.date { stroke(line.points,line.color,line.width) }
                            stroke(path,.mint,5)
                        }
                        .frame(width:width,height:height)
                        .contentShape(Rectangle())
                        .gesture(DragGesture(minimumDistance:0).onChanged { value in
                            guard width>0,height>0 else {return}
                            if path.count >= 256 { path = stride(from:0,to:path.count,by:2).map{path[$0]} }
                            path.append(CGPoint(x:min(1,max(0,value.location.x/width)),y:min(1,max(0,value.location.y/height))))
                        }.onEnded { _ in
                            let points = path
                            path = []
                            if !points.isEmpty { Task { await feed.action("drawing.stroke",info,points) } }
                        }).allowsHitTesting(pen && !host)
                        .frame(maxWidth:.infinity,maxHeight:.infinity)
                        VStack(alignment:.leading,spacing:3) {
                            ForEach(feed.cards) { item in
                                if item.expiry > time.date {
                                    Text(item.label).lineLimit(1).padding(5).background(.black.opacity(0.8),in:RoundedRectangle(cornerRadius:6))
                                }
                            }
                        }.padding(5).allowsHitTesting(false)
                    }
                }
                VStack {
                    Spacer()
                    HStack {
                        if !feed.connected { Text("댓글 연결 중…") }
                        else if !feed.warning.isEmpty { Text(feed.warning) }
                        Spacer()
                        Button(host ? "그림 지우기" : (pen ? "펜 끄기" : "펜 켜기")) {
                            if host { Task { await feed.action("drawing.clear",info) } }
                            else { path = []; pen.toggle() }
                        }.disabled(!feed.connected).padding(6).background(.black.opacity(0.8),in:Capsule())
                    }
                }.padding(5)
            }.font(.caption.bold()).foregroundStyle(.white)
        }.task(id:phase) { if phase == .active { await feed.run(info) } }
    }
}
