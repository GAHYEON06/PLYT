import SwiftUI
import AVKit

struct OfficialBot: View {
    @EnvironmentObject var s: Store
    @AppStorage private var hidden: Bool
    @State private var open = false
    let query: String

    init(account: String, query: String) {
        self.query = query
        _hidden = AppStorage(wrappedValue: false, "plyt.bot.hidden." + account)
    }

    var body: some View {
        if query.isEmpty || "PLYT 공식 BOT 봇".localizedCaseInsensitiveContains(query) {
            if hidden {
                Button("공식 봇 다시 표시") { hidden = false }.font(.caption)
            } else {
                Button { open = true } label: {
                    HStack(spacing: 11) {
                        Text("P").bold().foregroundStyle(.black)
                            .frame(width: 42, height: 42).background(bright, in: Circle())
                        VStack(alignment: .leading, spacing: 4) {
                            Text("PLYT  ✓ 공식 BOT").font(.subheadline.bold())
                            Text("사용법 안내 · 샘플 체험").foregroundStyle(muted).font(.caption)
                        }
                        Spacer()
                        Text("DM").subtle()
                    }.padding(14).slab()
                }.buttonStyle(.plain)
                .sheet(isPresented: $open) {
                    BotConversation {
                        open = false
                        hidden = true
                    }
                }
            }
        }
    }
}

private struct BotConversation: View {
    @Environment(\.dismiss) var dismiss
    @State private var topic = ""
    @State private var replied = false
    let hide: () -> Void

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text("어서 오세요! 👋 저는 PLYT의 첫 번째 친구예요. 혼자서도 해볼 수 있는 체험을 골라 보세요.").padding().slab()
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 125))]) {
                        ForEach(["대화방 체험", "라이브 체험", "샘플 클립", "친구 추가 방법"], id: \.self) { label in
                            Button(label) { topic = label }.buttonStyle(Primary(compact: true))
                        }
                    }
                    if topic == "대화방 체험" {
                        Text("DEMO · 연습방\n오늘 같이 한 판 할까요?").padding().slab()
                        if replied {
                            Text("저도 같이 할래요!").foregroundStyle(bright).frame(maxWidth: .infinity, alignment: .trailing)
                            Text("좋아요! 대화 탭에서 + 버튼으로 방을 만들고 초대 링크를 공유해 보세요.")
                        } else {
                            Button("저도 같이 할래요!") { replied = true }.buttonStyle(.bordered)
                        }
                    } else if topic == "친구 추가 방법" {
                        Text("친구 탭에서 친구 초대 링크를 공유하세요. 서로 팔로우하면 친구가 돼요.")
                    } else if !topic.isEmpty {
                        BotRally(live: topic == "라이브 체험").id(topic)
                    }
                    Text("체험 내용은 다른 사람에게 전송되지 않아요.").font(.caption).foregroundStyle(muted)
                    Button("이 기기에서 봇 숨기기", action: hide).font(.footnote)
                }.padding()
            }.background(base).navigationTitle("PLYT · 공식 BOT")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("닫기") { dismiss() } }
        }.preferredColorScheme(.dark)
    }
}

private struct BotRally: View {
    let live: Bool
    @State private var player = AVPlayer()
    var body: some View {
        Text(live ? "DEMO · 모의 라이브 (녹화 반복)" : "DEMO · 랠리 하이라이트 10초")
        VideoPlayer(player: player).aspectRatio(16.0/9, contentMode: .fit)
            .onAppear {
                if let url = Bundle.main.url(forResource: "rally", withExtension: "mp4") {
                    player.replaceCurrentItem(with: AVPlayerItem(url: url))
                    player.play()
                }
            }
            .onReceive(NotificationCenter.default.publisher(for: .AVPlayerItemDidPlayToEndTime)) { event in
                if live, let item = event.object as? AVPlayerItem, item === player.currentItem {
                    player.seek(to: .zero)
                    player.play()
                }
            }
            .onDisappear { player.pause() }
    }
}
