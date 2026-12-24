# Which form of a finger press this system takes.
import ctypes, struct, sys, time
from ctypes import wintypes as w
u32 = ctypes.WinDLL('user32', use_last_error=True)
print(sys.getwindowsversion(), sys.maxsize > 2**32, 'dpi', u32.SetProcessDPIAware(), 'digitizer', u32.GetSystemMetrics(94), 'touches', u32.GetSystemMetrics(95), 'screen', u32.GetSystemMetrics(0), u32.GetSystemMetrics(1))


class Info(ctypes.Structure):
    _fields_ = [('pointerType', w.DWORD), ('pointerId', w.UINT), ('frameId', w.UINT), ('pointerFlags', w.DWORD), ('sourceDevice', w.HANDLE), ('hwndTarget', w.HWND), ('at', w.POINT), ('himetric', w.POINT), ('raw', w.POINT), ('himetricRaw', w.POINT),
                ('dwTime', w.DWORD), ('historyCount', w.UINT), ('InputData', ctypes.c_int32), ('dwKeyStates', w.DWORD), ('PerformanceCount', ctypes.c_uint64), ('ButtonChangeType', ctypes.c_int)]


class Touch(ctypes.Structure):
    _fields_ = [('p', Info), ('touchFlags', w.DWORD), ('touchMask', w.DWORD), ('rcContact', w.RECT), ('rcContactRaw', w.RECT), ('orientation', w.UINT), ('pressure', w.UINT)]


print('sizes', ctypes.sizeof(Info), ctypes.sizeof(Touch), 'init', u32.InitializeTouchInjection(1, 1), ctypes.get_last_error())
inject = u32.InjectTouchInput
inject.argtypes = [w.UINT, ctypes.c_void_p]


def go(name, flags, mask, pressure, x=300, y=300, raw=False, bytes_=False):
    out = []
    for f in flags:
        t = Touch()
        t.p.pointerType, t.p.pointerFlags, t.p.at = 2, f, w.POINT(x, y)
        t.touchMask, t.rcContact, t.orientation, t.pressure = mask, w.RECT(x - 2, y - 2, x + 2, y + 2), 90, pressure
        if raw:
            t.rcContactRaw = t.rcContact
        ctypes.set_last_error(0)
        r = inject(1, bytes(t) if bytes_ else ctypes.byref(t))
        out.append((hex(f), r, ctypes.get_last_error()))
        time.sleep(.02)
    print(name, out)


full = (0x10006, 0x20006, 0x40000)
go('as in the documentation', full, 7, 32000)
go('pressure 512', full, 7, 512)
go('no mask', full, 0, 0)
go('raw', full, 7, 512, raw=True)
go('bytes', full, 7, 512, bytes_=True)
go('no update', (0x10006, 0x40000), 7, 512)
go('up in range, then away', (0x10006, 0x20006, 0x40002, 0x20000), 7, 512)
spot = (298, 298, 302, 302)
mine = struct.pack('<4I2Q8i2IiIQi4x', 2, 0, 0, 0x10006, 0, 0, 300, 300, *[0] * 12) + struct.pack('<2I8i2I', 0, 7, *spot, *spot, 90, 32000)
print('mine', len(mine), inject(1, mine), ctypes.get_last_error())
