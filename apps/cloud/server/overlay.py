"""Windows click-through overlay. No capture, global input hooks or network access."""
import ctypes as ct
from ctypes import wintypes as wt
import json
import queue
import re
import sys
import threading
import time
import tkinter as tk

def run():
    user=ct.WinDLL("user32", use_last_error=True)
    user.SetProcessDpiAwarenessContext(ct.c_void_p(-4))
    user.GetForegroundWindow.restype=wt.HWND
    user.GetParent.restype=wt.HWND
    user.GetWindowLongW.argtypes=[wt.HWND,ct.c_int]
    user.SetWindowLongW.argtypes=[wt.HWND,ct.c_int,wt.LONG]
    user.SetWindowPos.argtypes=[wt.HWND,wt.HWND,ct.c_int,ct.c_int,ct.c_int,ct.c_int,wt.UINT]
    user.SetWindowDisplayAffinity.argtypes=[wt.HWND,wt.DWORD]
    mode=sys.argv[1]
    ratio=max(.1,min(10,float(sys.argv[2])))
    user.GetClientRect.argtypes=[wt.HWND,ct.POINTER(wt.RECT)]
    user.ClientToScreen.argtypes=[wt.HWND,ct.POINTER(wt.POINT)]
    user.IsWindowVisible.argtypes=[wt.HWND]
    user.GetWindowTextW.argtypes=[wt.HWND,wt.LPWSTR,ct.c_int]
    user.GetWindowThreadProcessId.argtypes=[wt.HWND,ct.POINTER(wt.DWORD)]
    def title(handle):
        buf=ct.create_unicode_buffer(512)
        user.GetWindowTextW(handle,buf,len(buf))
        return buf.value
    def process(handle):
        pid=wt.DWORD()
        user.GetWindowThreadProcessId(handle,ct.byref(pid))
        return pid.value
    def is_plyt(text):
        return text=="PLYT" or text.startswith(("PLYT - ","PLYT — ","PLYT – ","PLYT –","PLYT | "))
    # Bind once. The browser does not expose a dependable HWND for a capture source.
    pinned=user.GetForegroundWindow() if mode in ("window","browser") else None
    name=title(pinned) if pinned else ""
    owner=process(pinned) if pinned else None
    if mode!="screen" and (not pinned or not name or is_plyt(name)):
        print("choose-target",flush=True)
        return
    root=tk.Tk()
    root.title("PLYT Live Overlay")
    root.overrideredirect(True)
    transparent="#010203"
    root.configure(background=transparent)
    root.attributes("-transparentcolor",transparent,"-topmost",True)
    canvas=tk.Canvas(root,bg=transparent,highlightthickness=0,borderwidth=0)
    canvas.pack(fill="both",expand=True)
    root.geometry("1x1+0+0")
    root.update_idletasks()
    hwnd=user.GetParent(root.winfo_id()) or root.winfo_id()
    # WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW
    flags=0x80000|0x20|0x08000000|0x80
    user.SetWindowLongW(hwnd,-20,user.GetWindowLongW(hwnd,-20)|flags)
    if user.GetWindowLongW(hwnd,-20)&flags != flags:
        raise RuntimeError("Unable to create a click-through overlay")
    user.SetWindowDisplayAffinity(hwnd,0x11)
    # On launch Tk can activate its initially mapped root before the flags take effect.
    if pinned and user.GetForegroundWindow()==hwnd:
        user.SetForegroundWindow(wt.HWND(pinned))
    events=queue.Queue(maxsize=256)
    def reader():
        try:
            for line in sys.stdin.buffer:
                events.put(json.loads(line))
        finally:
            events.put(None)
    threading.Thread(target=reader,daemon=True).start()
    lines={}
    cards=[]
    previous=False
    last=time.monotonic()
    def area():
        screen=(0,0,user.GetSystemMetrics(0),user.GetSystemMetrics(1))
        active=user.GetForegroundWindow()
        if not active:return None
        if is_plyt(title(active)):return None
        if mode=="screen":return screen
        if active!=pinned or process(active)!=owner:return None
        if mode=="browser" and title(active)!=name:return None
        rect=wt.RECT()
        origin=wt.POINT()
        if not active or not user.GetClientRect(active,ct.byref(rect)) or not user.ClientToScreen(active,ct.byref(origin)):
            return None
        if rect.right<240 or rect.bottom<160:return None
        if mode=="browser":
            # Chrome content occupies the client area below the tab and address bars.
            height=min(rect.bottom,round(rect.right/ratio))
            return origin.x,origin.y+rect.bottom-height,rect.right,height
        return origin.x,origin.y,rect.right,rect.bottom
    def tick():
        nonlocal previous,last,ratio
        now=time.monotonic()
        changed=False
        while not events.empty():
            d=events.get_nowait()
            if d is None:
                root.destroy()
                return
            last=now
            k=d.get("type")
            if k=="pulse":continue
            if k=="ratio":
                ratio=d["value"]
                continue
            changed=True
            if k=="clear": lines.clear()
            if k=="remove":lines.pop(d["id"],None)
            if k=="stroke" and re.fullmatch("#[a-fA-F0-9]{6}",d["color"]):
                lines[d["id"]]=(now+d["ttl"],d)
                if len(lines)>100:lines.pop(next(iter(lines)))
            if k in ("cheer","text"):
                cards.append((now+6,k,d["author"],d["text"]))
                del cards[:-4]
        if now-last>15:
            root.destroy()
            return
        for key,(expires,_) in list(lines.items()):
            if now>=expires:
                changed=True
                del lines[key]
        while cards and cards[0][0]<=now:
            cards.pop(0)
            changed=True
        target=area()
        if target!=previous or changed:
            previous=target
            canvas.delete("all")
            if target:
                left,top,w,h=target
                user.SetWindowPos(hwnd,-1,left,top,w,h,0x0010|0x0040)
                vw=min(w,h*ratio)
                vh=vw/ratio
                x,y=(w-vw)/2,(h-vh)/2
                for _,d in lines.values():
                    points=[(x+p["x"]*vw,y+p["y"]*vh) for p in d["points"]]
                    if not points:continue
                    if len(points)==1:points.append((points[0][0]+1,points[0][1]))
                    canvas.create_line(*points,fill=d["color"],width=max(2,d["width"]*vw/1000),capstyle=tk.ROUND,joinstyle=tk.ROUND)
                unit=max(.8,min(1.6,w/1500))
                bx=round(22*unit)
                by=round(60*unit)
                for _,kind,name,text in cards:
                    accent="#ffff68" if kind=="cheer" else "#74e1cc"
                    bw=int(min(w-2*bx,340*unit))
                    font=("Malgun Gothic",-int(15*unit),"bold")
                    canvas.create_rectangle(bx,by,bx+bw,by+64*unit,fill="#17191e",outline="#343944")
                    canvas.create_rectangle(bx,by,bx+4,by+64*unit,fill=accent,outline="")
                    canvas.create_text(bx+12,by+17*unit,anchor="w",font=font,fill=accent,text=("♥ 응원  " if kind=="cheer" else "")+name[:12])
                    count=max(7,int((bw-23)/(16*unit)))
                    canvas.create_text(bx+12,by+43*unit,anchor="w",font=font,fill="white",text=text[:count]+("…" if len(text)>count else ""))
                    by+=72*unit
            if not target:
                user.SetWindowPos(hwnd,-1,0,0,1,1,0x0010|0x0040)
            root.update()
            rendered=bool(target and user.IsWindowVisible(hwnd) and canvas.winfo_viewable())
            count=sum(canvas.type(item)=="line" for item in canvas.find_all())
            print(json.dumps(dict(visible=rendered,strokes=count,cards=len(cards) if rendered else 0,
                 aligned=bool(target and abs(canvas.winfo_width()-target[2])<=2 and abs(canvas.winfo_height()-target[3])<=2))),flush=True)
        root.after(65,tick)
    root.after(1,tick)
    print("ready",flush=True)
    root.mainloop()

if __name__=="__main__":
    run()
