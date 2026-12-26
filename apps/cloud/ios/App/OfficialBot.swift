import SwiftUI
import AVKit

struct OfficialBot: View {
    @EnvironmentObject var s: Store
    @AppStorage private var hidden: Bool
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
                Button { s.hub.path.append(.officialBot) } label: {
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
            }
        }
    }
}

struct BotConversation: View {
    @Environment(\.dismiss) var dismiss
    @State private var draft = ""
    @State private var messages = ["어서 오세요! 👋 저는 PLYT의 첫 번째 친구예요. 혼자서도 해볼 수 있는 체험을 골라 보세요."]
    @State private var video: Bool?
    @State private var practicing = false
    private let topics = ["대화방 체험", "라이브 체험", "샘플 클립", "친구 추가 방법"]
    private let reply = "저도 같이 할래요!"
    let hide: () -> Void

    private func send(_ value: String) {
        let text = value.clean
        guard !text.isEmpty else { return }
        messages.append(text)
        draft = ""
        video = nil
        practicing = false
        if text == reply {
            messages.append("좋아요! 대화 탭에서 + 버튼으로 방을 만들고 초대 링크를 공유해 보세요.")
        } else if text.contains("라이브") || text.contains("방송") || text.contains("클립") {
            video = !text.contains("클립")
            messages.append("샘플 영상을 재생할게요.")
        } else if text.contains("친구") {
            messages.append("친구 탭에서 친구 초대 링크를 공유하세요. 서로 팔로우하면 친구가 돼요.")
        } else if text.contains("대화") || text.contains("연습") {
            practicing = true
            messages.append("오늘 같이 한 판 할까요?")
        } else {
            messages.append("대화방, 라이브, 클립, 친구 추가 중 궁금한 걸 골라 주세요.")
        }
    }

    var body: some View {
        VStack(spacing: 10) {
            HStack {
                IconAction("ChevronLeft19", "뒤로") { dismiss() }
                Text("P").bold().foregroundStyle(ink).frame(width: 42, height: 42).slab(lime, 14)
                VStack(alignment: .leading) {
                    Text("PLYT  ✓ 공식 BOT").font(.headline)
                    Text("사용법 안내 · 체험 전용").font(.caption).foregroundStyle(muted)
                }
                Spacer()
                Menu {
                    Button("이 기기에서 봇 숨기기", action: hide)
                } label: { Image(systemName: "ellipsis").frame(width: 40, height: 40).background(card, in: Circle()) }
                .accessibilityLabel("대화 메뉴")
            }
            ScrollView {
                VStack(spacing: 14) {
                    Text("오늘").font(.caption).padding(6).slab(card, 14)
                    ForEach(messages.indices, id: \.self) { index in
                        let mine = !index.isMultiple(of: 2)
                        HStack(alignment: .top) {
                            if mine { Spacer(minLength: 36) }
                            else { Text("P").bold().foregroundStyle(ink).frame(width: 28, height: 28).background(lime, in: Circle()) }
                            Text(messages[index]).font(.subheadline).foregroundStyle(mine ? ink : bright)
                                .padding(12).slab(mine ? lime : card, 18)
                            if !mine { Spacer(minLength: 36) }
                        }
                    }
                    if let live = video { BotRally(live: live).id(messages.count) }
                    if practicing { Button(reply) { send(reply) }.buttonStyle(.bordered) }
                    Text("체험 내용은 다른 사람에게 전송되지 않아요.").font(.caption).foregroundStyle(muted)
                }
            }.defaultScrollAnchor(.bottom).scrollDismissesKeyboard(.interactively)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack {
                    ForEach(topics, id: \.self) { topic in
                        Button(topic) { send(topic) }.font(.subheadline).padding(9).slab(card, 18)
                    }
                }
            }
            HStack {
                TextField("메시지 보내기", text: $draft).padding(.horizontal, 15).frame(height: 43)
                    .slab(card, 22).onSubmit { send(draft) }
                Button { send(draft) } label: { Wire("Send23").frame(width: 40, height: 40).background(lime, in: Circle()) }
                    .accessibilityLabel("보내기").disabled(draft.clean.isEmpty)
            }
        }.padding(12).background(panel.ignoresSafeArea()).toolbar(.hidden, for: .navigationBar)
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
