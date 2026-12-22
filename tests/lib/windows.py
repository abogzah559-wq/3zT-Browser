# Windows helper for tests/measure.mjs. Starts a program and says how long it took until its first window was on
# screen, seen from outside, so 3zT and Chrome are timed the same way.
#
#   python tests/lib/windows.py start [--cold] <program> [arguments]     prints {"pid": …, "ms": …}
#
# --cold first empties the memory Windows keeps files in, so everything is read from the disk again, like the first
# start after switching the computer on (needs administrator rights; test machines have them).
import ctypes
import json
import subprocess
import sys
import time
from ctypes import wintypes as w

u32, k32, adv = (ctypes.WinDLL(n, use_last_error=True) for n in ('user32', 'kernel32', 'advapi32'))
ntdll, dwm = ctypes.WinDLL('ntdll'), ctypes.WinDLL('dwmapi')
ENUM = ctypes.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)
k32.GetCurrentProcess.restype = w.HANDLE


def empty_file_memory():
    class Privilege(ctypes.Structure):
        _fields_ = [('count', w.DWORD), ('luid', w.LARGE_INTEGER), ('attributes', w.DWORD)]
        _pack_ = 4
    token = w.HANDLE()
    adv.OpenProcessToken(w.HANDLE(k32.GetCurrentProcess()), 0x28, ctypes.byref(token))
    p = Privilege(1, 0, 2)
    adv.LookupPrivilegeValueW(None, 'SeProfileSingleProcessPrivilege', ctypes.byref(p, 4))
    adv.AdjustTokenPrivileges(token, False, ctypes.byref(p), 0, None, None)
    for command in (3, 4):   # write changed pages out, then drop the standby list
        r = ntdll.NtSetSystemInformation(80, ctypes.byref(ctypes.c_int(command)), 4)
        if r:
            sys.exit('could not empty the file memory: %#x' % (r & 0xffffffff))


def window_of(pid):
    found = []

    def look(hwnd, _):
        owner, r, cloaked = w.DWORD(), w.RECT(), w.DWORD()
        u32.GetWindowThreadProcessId(hwnd, ctypes.byref(owner))
        if owner.value != pid or not u32.IsWindowVisible(hwnd):
            return True
        u32.GetWindowRect(hwnd, ctypes.byref(r))
        dwm.DwmGetWindowAttribute(hwnd, 14, ctypes.byref(cloaked), 4)
        if r.right - r.left > 300 and r.bottom - r.top > 200 and not cloaked.value:
            found.append(hwnd)
        return not found
    u32.EnumWindows(ENUM(look), 0)
    return found


args = sys.argv[2:]
if args[0] == '--cold':
    empty_file_memory()
    args = args[1:]
t = time.perf_counter()
pid = subprocess.Popen(args, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).pid
while not window_of(pid):
    if time.perf_counter() - t > 60:
        print(json.dumps({'pid': pid, 'ms': None}))
        sys.exit()
    time.sleep(0.002)
print(json.dumps({'pid': pid, 'ms': round((time.perf_counter() - t) * 1000, 1)}))
