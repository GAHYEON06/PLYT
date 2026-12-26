"""Local Windows sender. Launch after Start-PLYT-v12.cmd."""

import asyncio, tkinter as tk
from tkinter import ttk, messagebox
from media import Capture, Input, sources
from overlay import Overlay
from publish import Client
from bridge import Bridge
from hotkey import PanicKey


class App:
    def __init__(self):
        self.overlay = None
        self.root = w = tk.Tk()
        w.title("PLYT   |   Windows 방송")
        w.geometry("710x790")
        w.minsize(660, 735)
        self.closed = False
        self.client = Client()
        self.task = None
        self.stop = asyncio.Event()
        self.active = []
        self.rows = []
        self.rooms = []
        frame = ttk.Frame(w, padding=22)
        frame.pack(fill="both", expand=True)
        frame.columnconfigure(1, weight=1)
        ttk.Label(
            frame, text="PLYT    /    게임 방송", font=("Malgun Gothic", 17, "bold")
        ).grid(row=0, columnspan=2, sticky="w", pady=8)

        def field(row, title, widget):
            ttk.Label(frame, text=title, width=15).grid(
                row=row, column=0, sticky="w", pady=7
            )
            widget.grid(row=row, column=1, sticky="ew")
            return widget

        self.email = field(1, "이메일", ttk.Entry(frame))
        self.password = field(2, "비밀번호", ttk.Entry(frame, show="•"))
        self.login = ttk.Button(
            frame, text="로그인 · 방 불러오기", command=lambda: self.run(self.signin)
        )
        self.login.grid(row=3, column=1, sticky="e", pady=4)
        box = ttk.Frame(frame)
        box.grid(row=3, column=0, columnspan=2, sticky="w")
        ttk.Label(box, text="웹 연결 코드").pack(side="left")
        self.code = ttk.Entry(box, width=14, show="•")
        self.code.pack(side="left", padx=6)
        self.pair = ttk.Button(
            box, text="기기 연결", command=lambda: self.run(self.pair_web)
        )
        self.pair.pack(side="left")
        self.room = field(4, "대화방", ttk.Combobox(frame, state="readonly"))
        self.screen = field(
            5, "게임 창 / 모니터", ttk.Combobox(frame, state="readonly")
        )
        self.audio = field(
            6,
            "소리 범위",
            ttk.Combobox(
                frame,
                state="readonly",
                values=[
                    "선택한 창의 프로세스와 하위 프로세스",
                    "전체 시스템 소리",
                    "소리 제외",
                ],
            ),
        )
        self.audio.current(0)
        self.mic = field(7, "마이크", ttk.Combobox(frame, state="readonly"))
        self.refresh = ttk.Button(
            frame, text="창 · 장치 새로고침", command=lambda: self.run(self.scan)
        )
        from media import PROFILES

        self.refresh.grid(row=8, column=0, sticky="w")
        self.quality = ttk.Combobox(frame, state="readonly", values=list(PROFILES))
        self.quality.grid(row=8, column=1, sticky="ew")
        self.quality.current(0)
        self.volumes = []
        for i, label in enumerate(["게임 볼륨", "마이크 볼륨"]):
            box = ttk.Frame(frame)
            field(9 + i, label, box)
            level = tk.IntVar(value=70)
            self.volumes.append(level)
            ttk.Scale(box, from_=0, to=100, variable=level).pack(
                side="left", fill="x", expand=True
            )
            ttk.Label(box, textvariable=level, width=4).pack(side="left")
            ttk.Button(box, text="음소거", command=lambda x=level: x.set(0)).pack(
                side="right"
            )
        ttk.Label(
            frame,
            text="전체 모니터에는 알림과 다른 창도 포함됩니다. 마이크는 기본 꺼짐입니다.\n방송 중 창을 닫으면 캡처를 종료합니다.",
            foreground="#5b6474",
        ).grid(row=11, columnspan=2, sticky="w", pady=10)
        actions = ttk.Frame(frame)
        actions.grid(row=12, columnspan=2, sticky="ew")
        self.start = ttk.Button(
            actions, text="방송 시작", command=lambda: self.run(self.broadcast)
        )
        self.start.pack(side="left", fill="x", expand=True)
        self.end = ttk.Button(
            actions, text="방송 종료", command=self.stop.set, state="disabled"
        )
        self.end.pack(side="left", fill="x", expand=True)
        self.message = tk.StringVar(value="기존 PLYT 계정으로 로그인하세요.")
        ttk.Label(
            frame, textvariable=self.message, wraplength=560, foreground="#245dcc"
        ).grid(row=13, columnspan=2, sticky="w", pady=10)
        bar = ttk.Frame(frame)
        bar.grid(row=14, columnspan=2, sticky="ew")
        self.control = tk.StringVar(value="효과 수신 꺼짐")
        ttk.Label(bar, textvariable=self.control).pack(side="left")
        self.allow = ttk.Button(
            bar, text="게임 창 효과 허용", command=self.enable, state="disabled"
        )
        self.allow.pack(side="right")
        self.panic_button = tk.Button(
            bar, text="긴급 중지 (F8)", bg="#ab2941", fg="white", command=self.panic
        )
        self.panic_button.pack(side="right", padx=8)
        self.last = tk.StringVar()
        ttk.Label(frame, textvariable=self.last).grid(row=15, columnspan=2, sticky="w")
        w.bind("<F8>", lambda _: self.panic())
        w.protocol("WM_DELETE_WINDOW", self.quit)

    def effect(self, p):
        if self.overlay:
            self.overlay.receive(p)
        label = {
            "cheer": "응원",
            "ink": "먹물",
            "stone": "돌",
            "custom": "커스텀",
            "stroke": "그림",
            "clear": "그림 초기화",
            "remove": "그림 삭제",
        }
        self.last.set("최근 수신 · " + label[p["kind"]])

    def enable(self):
        if not self.overlay:
            return
        if self.client.bridge:
            self.client.bridge.enable()

    def panic(self):
        if self.overlay:
            self.overlay.clear()
        if self.client.bridge:
            self.client.bridge.stop()
        self.last.set("효과 수신을 중지했습니다.")

    async def pair_web(self):
        code = self.code.get().strip()
        self.code.delete(0, "end")
        if not code:
            raise ValueError("웹에서 발급한 연결 코드를 입력하세요.")
        try:
            await Bridge(self.client, self.effect).connect(code)
        except RuntimeError:
            raise ValueError(
                "코드가 만료됐거나 올바르지 않습니다. 웹에서 다시 발급하세요."
            )
        await self.signin()

    def quit(self):
        self.closed = True
        self.panic()
        self.stop.set()
        self.root.withdraw()

    def run(self, fn):
        if self.task and not self.task.done():
            return

        async def action():
            self.stop.clear()
            self.pair.configure(state="disabled")
            for b in (self.start, self.login, self.refresh):
                b.configure(state="disabled")
            for box in (self.room, self.screen, self.audio, self.mic, self.quality):
                box.configure(state="disabled")
            try:
                await fn()
            except Exception as e:
                self.message.set(str(e) or "서버와 장치 연결을 확인해 주세요.")
            finally:
                if not self.client.token:
                    self.pair.configure(state="normal")
                self.active = []
                self.end.configure(state="disabled")
                for b in (self.start, self.login, self.refresh):
                    b.configure(state="normal")
                for box in (self.room, self.screen, self.audio, self.mic, self.quality):
                    box.configure(state="readonly")

        self.task = asyncio.create_task(action())

    async def scan(self):
        rows = await sources()
        self.rows = [
            row for row in rows if row[0] != "mic" and row[2] != self.root.title()
        ]
        self.mics = [row for row in rows if row[0] == "mic"]
        self.screen.configure(
            values=[
                ("모니터  " if k == "monitor" else "창  ") + name + "   [" + key + "]"
                for k, key, name in self.rows
            ]
        )
        self.screen.set("")
        self.mic.configure(values=["꺼짐"] + [x[2] for x in self.mics])
        self.mic.current(0)

    async def signin(self):
        if not self.client.token:
            password = self.password.get()
            self.password.delete(0, "end")
            await self.client.call(
                2, dict(email=self.email.get().strip(), password=password)
            )
        if not self.client.bridge:
            await Bridge(self.client, self.effect).connect()
        if self.client.bridge:
            self.pair.configure(state="disabled")
            self.code.configure(state="disabled")
            self.email.configure(state="disabled")
            self.password.configure(state="disabled")
            self.login.configure(text="방 목록 새로고침")
        me = await self.client.call(7)
        self.email.configure(state="normal")
        self.email.delete(0, "end")
        self.email.insert(0, me["email"])
        self.email.configure(state="disabled")
        self.rooms = []
        cursor = None
        while True:
            page = await self.client.call(
                10, query={"cursor": cursor} if cursor else {}
            )
            self.rooms.extend(page["items"])
            cursor = page.get("nextCursor")
            if not cursor:
                break
        self.room.configure(
            values=[x["title"] + "   [" + x["roomId"][:8] + "]" for x in self.rooms]
        )
        self.room.set("")
        if len(self.rooms) == 1:
            self.room.current(0)
        self.message.set(
            "방과 화면을 선택하세요."
            if self.rooms
            else "웹에서 대화방을 만든 후 방 목록을 새로고침하세요."
        )

    def update_levels(self):
        for index, source in self.active:
            source.volume = self.volumes[index].get() / 100

    async def broadcast(self):
        if self.room.current() < 0 or self.screen.current() < 0:
            raise ValueError("대화방과 게임 창을 선택하세요.")
        room = self.rooms[self.room.current()]
        mode, key, title = self.rows[self.screen.current()]
        scope = self.audio.current()
        if scope == 0 and mode != "window":
            raise ValueError(
                "모니터 공유는 전체 시스템 소리 또는 소리 제외를 선택하세요."
            )
        if scope == 0:
            self.active.append((0, Input("process", key.split(":")[1])))
        if scope == 1:
            self.active.append((0, Input("system", "default")))
        if self.mic.current() > 0:
            self.active.append((1, Input("mic", self.mics[self.mic.current() - 1][1])))
        warning = "모든 앱의 소리가 공유됩니다." if scope == 1 else ""
        if mode == "monitor":
            warning += " 모니터 전체가 보입니다."
        if not messagebox.askokcancel(
            "송출 범위 확인",
            f"{room['title']} 방에 공유합니다.\n{title}\n{self.audio.get()}\n마이크 · {self.mic.get()}\n{warning}",
        ):
            return
        self.update_levels()
        source = Capture(Input(mode, key), *[x for _, x in self.active])
        source.profile = self.quality.get()
        self.message.set("화면과 오디오를 준비하고 있습니다.")
        self.end.configure(state="normal")

        def status(text, live):
            levels = "  ".join(
                ("게임" if i == 0 else "마이크")
                + (" ●" if x.level > 30 and x.volume else " ○")
                for i, x in self.active
            )
            self.message.set(f"{text}   ·   {room['title']}   {levels}")

        try:
            if mode == "window":
                try:
                    self.overlay = Overlay(key, self.client)
                except OSError:
                    self.last.set("효과 창을 만들 수 없습니다.")
            else:
                self.last.set("게임 창 송출에서만 효과를 허용할 수 있습니다.")
            await self.client.publish(room["roomId"], source, self.stop, status)
        finally:
            if self.overlay:
                self.overlay.close()
                self.overlay = None
        self.message.set("방송이 종료되었습니다.")

    async def main(self, smoke=False):
        key = PanicKey()
        if key.available:
            self.panic_button.configure(text="긴급 중지 · Ctrl+Alt+F8")
        else:
            self.last.set(
                "전역 단축키 사용 불가 · 앱에서 F8 또는 긴급 중지 버튼을 사용하세요."
            )
        try:
            await self.loop(smoke, key)
        finally:
            key.close()

    async def loop(self, smoke, key):
        self.run(self.scan)
        while not self.closed:
            if key.pressed.is_set():
                key.pressed.clear()
                self.panic()
            self.root.update()
            self.update_levels()
            bridge = self.client.bridge
            if self.overlay:
                try:
                    self.overlay.tick(
                        bridge
                        and bridge.enabled
                        and bridge.online
                        and not bridge.revoked
                        and not self.stop.is_set()
                    )
                except Exception as error:
                    self.panic()
                    self.overlay.close()
                    self.overlay = None
                    self.last.set(f"효과 중지 · {error}")
            if bridge:
                if bridge.revoked:
                    self.stop.set()
                    self.control.set("기기 해제됨 · 다시 연결하세요")
                    if not self.task or self.task.done():
                        await self.client.close()
                        self.client = Client()
                        self.rooms = []
                        self.room.set("")
                        self.last.set("")
                        self.allow.configure(state="disabled")
                        self.room.configure(values=[])
                        for field in (self.email, self.password, self.pair, self.code):
                            field.configure(state="normal")
                        self.email.delete(0, "end")
                        self.login.configure(text="로그인 · 방 불러오기")
                else:
                    state = "연결됨" if bridge.online else "재연결 중"
                    self.control.set(
                        f"{bridge.device[:8]} · {state} · 효과 {'켜짐' if bridge.enabled else '꺼짐'} · {bridge.received}건"
                    )
                    self.allow.configure(
                        state=(
                            "normal"
                            if self.overlay and bridge.ready and not bridge.allowed
                            else "disabled"
                        )
                    )
            if smoke and self.task.done():
                assert self.mic.current() == 0 and self.audio.current() == 0
                self.quit()
            await asyncio.sleep(0.025)
        try:
            if self.task:
                await asyncio.wait_for(self.task, 15)
        finally:
            await self.client.close()
            self.root.destroy()


async def main():
    import sys

    app = App()
    if "--smoke" in sys.argv:
        app.root.withdraw()
    await app.main("--smoke" in sys.argv)


if __name__ == "__main__":
    asyncio.run(main())
