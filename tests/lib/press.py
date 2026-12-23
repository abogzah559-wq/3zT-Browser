# Presses a button in a window of a program, like a person (Windows only; for the setup's own pages).
#
#   python tests/lib/press.py <part of the program's file name> <button text>     prints what was there to press
import ctypes
import json
import sys
from ctypes import wintypes as w

u32, k32 = ctypes.WinDLL('user32'), ctypes.WinDLL('kernel32')
ENUM = ctypes.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)
k32.OpenProcess.restype = w.HANDLE


def text(hwnd):
    b = ctypes.create_unicode_buffer(400)
    u32.GetWindowTextW(hwnd, b, 400)
    return b.value


def program(hwnd):
    pid, b, n = w.DWORD(), ctypes.create_unicode_buffer(1000), w.DWORD(1000)
    u32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    h = w.HANDLE(k32.OpenProcess(0x1000, False, pid.value))
    k32.QueryFullProcessImageNameW(h, 0, b, ctypes.byref(n))
    k32.CloseHandle(h)
    return b.value.replace('\\', '/').split('/')[-1].lower()


def each(call, *first):
    out = []
    call(*first, ENUM(lambda hwnd, _: out.append(hwnd) or True), 0)
    return [h for h in out if u32.IsWindowVisible(h)]


windows = [h for h in each(u32.EnumWindows) if sys.argv[1].lower() in program(h)]
seen = [{'window': text(h), 'parts': [t for t in (text(c) for c in each(u32.EnumChildWindows, h)) if t]} for h in windows]
pressed = False
for h in windows:
    for c in each(u32.EnumChildWindows, h):
        if not pressed and text(c).replace('&', '') == sys.argv[2] and u32.IsWindowEnabled(c):
            pressed = bool(u32.PostMessageW(c, 0xF5, 0, 0))   # BM_CLICK
    # a message drawn by Windows itself has no buttons of its own: it is told which one (TDM_CLICK_BUTTON)
    if not pressed and sys.argv[2] == 'OK' and not any(text(c) for c in each(u32.EnumChildWindows, h) if text(c) in ('OK', '&OK')) and u32.IsWindowEnabled(h):
        pressed = bool(u32.PostMessageW(h, 0x466, 1, 0))
print(json.dumps({'pressed': pressed, 'seen': seen}))
