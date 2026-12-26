"""Register a single Windows shortcut on a dedicated message queue."""

import ctypes
from ctypes import wintypes
import threading

WM_HOTKEY = 0x0312
ID = 0x504C


class PanicKey:
    def __init__(self):
        self.ready = threading.Event()
        self.pressed = threading.Event()
        self.quit = threading.Event()
        self.available = False
        self.thread = threading.Thread(target=self.listen, daemon=True)
        self.thread.start()
        self.ready.wait(1)

    def listen(self):
        self.thread_id = threading.get_native_id()
        user = ctypes.windll.user32
        msg = wintypes.MSG()
        user.PeekMessageW(ctypes.byref(msg), None, 0, 0, 0)
        # MOD_NOREPEAT | MOD_CONTROL | MOD_ALT, VK_F8.
        self.available = bool(user.RegisterHotKey(None, ID, 0x4003, 0x77))
        self.ready.set()
        if not self.available:
            return
        try:
            while not self.quit.wait(0.02):
                while user.PeekMessageW(
                    ctypes.byref(msg), None, WM_HOTKEY, WM_HOTKEY, 1
                ):
                    if msg.wParam == ID:
                        self.pressed.set()
        finally:
            user.UnregisterHotKey(None, ID)

    def close(self):
        self.quit.set()
        self.thread.join(timeout=1)
