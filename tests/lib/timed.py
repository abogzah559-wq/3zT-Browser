# Runs a program and says how long it took, the processor time of it and of what it started, the most memory it had itself
# (peak) and the most they had together (all, on Windows).
#   python tests/lib/timed.py <limit in seconds> <program> [arguments]
import json
import os
import subprocess
import sys
import threading
import time

WIN = os.name == 'nt'
if WIN:
    import ctypes
    from ctypes import wintypes as w
    k32 = ctypes.WinDLL('kernel32', use_last_error=True)
    k32.CreateJobObjectW.restype = k32.GetCurrentProcess.restype = w.HANDLE
    k32.AssignProcessToJobObject.argtypes = [w.HANDLE, w.HANDLE]
    k32.QueryInformationJobObject.argtypes = [w.HANDLE, ctypes.c_int, ctypes.c_void_p, w.DWORD, ctypes.c_void_p]
    job = k32.CreateJobObjectW(None, None)
    if not k32.AssignProcessToJobObject(job, k32.GetCurrentProcess()):
        raise ctypes.WinError(ctypes.get_last_error())

    def read():
        """processor time of everything in the job (100 ns), processes now in it, most memory of one process"""
        a = (ctypes.c_ubyte * 48)()
        k32.QueryInformationJobObject(job, 1, a, 48, None)
        n = [int.from_bytes(bytes(a[i:i + 8]), 'little') for i in (0, 8)]
        b = (ctypes.c_ubyte * 144)()
        k32.QueryInformationJobObject(job, 9, b, 144, None)
        return sum(n), int.from_bytes(bytes(a[40:44]), 'little'), int.from_bytes(bytes(b[136:144]), 'little')

t = time.perf_counter()
mine = time.process_time()
p = subprocess.Popen(sys.argv[2:], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
last = b''
end = threading.Timer(float(sys.argv[1]), p.kill)
end.start()
for line in p.stdout:
    last = (last + line)[-600:]
code, used = (p.wait(), None) if WIN else os.wait4(p.pid, 0)[1:]
end.cancel()
r = {'ms': round((time.perf_counter() - t) * 1000), 'exit': code, 'tail': last.decode('utf8', 'replace')[-300:]}
if WIN:
    cpu, left, every = read()
    peak = 0

    class Memory(ctypes.Structure):
        _fields_ = [('cb', w.DWORD), ('faults', w.DWORD)] + [(n, ctypes.c_size_t) for n in ('peak', 'now', 'a', 'b', 'c', 'd', 'page', 'peakpage')]
    m = Memory(cb=ctypes.sizeof(Memory))
    k32.K32GetProcessMemoryInfo(w.HANDLE(int(p._handle)), ctypes.byref(m), m.cb)
    r |= {'cpu': round(cpu / 1e7 - time.process_time(), 2), 'peak': round(m.peak / 1048576), 'left': left - 1, 'all': round(every / 1048576)}
else:
    r |= {'cpu': round(used.ru_utime + used.ru_stime, 2), 'peak': used.ru_maxrss // 1024, 'left': 0}
print(json.dumps(r))
