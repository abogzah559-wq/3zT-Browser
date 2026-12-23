# Runs a program and says how long it took, its processor time and the most memory it had (Windows).
#   python tests/lib/timed.py <limit in seconds> <program> [arguments]
import json
import os
import subprocess
import sys
import threading
import time

t = time.perf_counter()
p = subprocess.Popen(sys.argv[2:], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
last = b''
end = threading.Timer(float(sys.argv[1]), p.kill)
end.start()
for line in p.stdout:
    last = (last + line)[-600:]
if os.name != 'nt':
    code, used = os.wait4(p.pid, 0)[1:]
    end.cancel()
    print(json.dumps({'ms': round((time.perf_counter() - t) * 1000), 'cpu': round(used.ru_utime + used.ru_stime, 2), 'peak': used.ru_maxrss // 1024, 'exit': code, 'tail': last.decode('utf8', 'replace')[-300:]}))
    sys.exit()
code = p.wait()
end.cancel()
ms = (time.perf_counter() - t) * 1000

import ctypes
from ctypes import wintypes as w


class Memory(ctypes.Structure):
    _fields_ = [('cb', w.DWORD), ('faults', w.DWORD)] + [(n, ctypes.c_size_t) for n in ('peak', 'now', 'a', 'b', 'c', 'd', 'page', 'peakpage')]


k32 = ctypes.WinDLL('kernel32')
made, ended, kernel, user = (w.FILETIME() for _ in range(4))
h = w.HANDLE(int(p._handle))
k32.GetProcessTimes(h, *(ctypes.byref(x) for x in (made, ended, kernel, user)))
m = Memory(cb=ctypes.sizeof(Memory))
k32.K32GetProcessMemoryInfo(h, ctypes.byref(m), m.cb)
cpu = sum((x.dwHighDateTime << 32) + x.dwLowDateTime for x in (kernel, user)) / 1e7
print(json.dumps({'ms': round(ms), 'cpu': round(cpu, 2), 'peak': round(m.peak / 1048576), 'exit': code, 'tail': last.decode('utf8', 'replace')[-300:]}))
