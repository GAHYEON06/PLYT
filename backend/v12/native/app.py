"""Local Windows sender. Launch after Start-PLYT-v12.cmd."""

import asyncio, tkinter as tk
from tkinter import ttk, messagebox
from media import Capture, Input, sources
from publish import Client


class App:
    def __init__(self):
        self.root = w = tk.Tk()
        w.title("PLYT   |   Windows 방송")
        w.geometry("690x680")
        w.minsize(600, 590)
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
        w.protocol("WM_DELETE_WINDOW", self.quit)

    def quit(self):
        self.closed = True
        self.stop.set()
        self.root.withdraw()

    def run(self, fn):
        if self.task and not self.task.done():
            return

        async def action():
            self.stop.clear()
            for b in (self.start, self.login, self.refresh):
                b.configure(state="disabled")
            for box in (self.room, self.screen, self.audio, self.mic, self.quality):
                box.configure(state="disabled")
            try:
                await fn()
            except Exception as e:
                self.message.set(str(e) or "서버와 장치 연결을 확인해 주세요.")
            finally:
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
            self.email.configure(state="disabled")
            self.password.configure(state="disabled")
            self.login.configure(text="방 목록 새로고침")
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

        await self.client.publish(room["roomId"], source, self.stop, status)
        self.message.set("방송이 종료되었습니다.")

    async def main(self, smoke=False):
        self.run(self.scan)
        while not self.closed:
            self.root.update()
            self.update_levels()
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
