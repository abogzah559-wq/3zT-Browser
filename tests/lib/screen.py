# The whole screen and the real mouse, for what the system draws in windows of its own (lists, tooltips): the DevTools
# protocol sees the page alone. Windows, and Linux with X11 (ImageMagick's import) while the tests are written.
#
#   python tests/lib/screen.py shot <file.png>     python tests/lib/screen.py move|press <x> <y>
#   python tests/lib/screen.py touch <x> <y>       a finger, short (Windows only)
#   python tests/lib/screen.py theme [light|dark]  prints the theme for programs that was there before (Windows only)
import ctypes
import struct
import subprocess
import sys
import time
import zlib

WIN, cmd, args = sys.platform == 'win32', sys.argv[1], sys.argv[2:]


def shot(file):
    if not WIN:
        return subprocess.check_call(['import', '-window', 'root', 'png24:' + file])
    from ctypes import wintypes as w
    u32, gdi = ctypes.WinDLL('user32'), ctypes.WinDLL('gdi32')
    u32.SetProcessDPIAware()
    for f in (u32.GetDC, gdi.CreateCompatibleDC, gdi.CreateCompatibleBitmap, gdi.SelectObject):
        f.restype = ctypes.c_void_p
    width, height = u32.GetSystemMetrics(0), u32.GetSystemMetrics(1)
    screen = ctypes.c_void_p(u32.GetDC(None))
    mem, bmp = ctypes.c_void_p(gdi.CreateCompatibleDC(screen)), ctypes.c_void_p(gdi.CreateCompatibleBitmap(screen, width, height))
    gdi.SelectObject(mem, bmp)
    if not gdi.BitBlt(mem, 0, 0, width, height, screen, 0, 0, 0x40CC0020):   # with the windows that lie over others
        sys.exit('no picture of the screen')
    raw, head = ctypes.create_string_buffer(width * height * 4), ctypes.create_string_buffer(struct.pack('<IiiHHIIiiII', 40, width, -height, 1, 32, 0, 0, 0, 0, 0, 0), 64)
    gdi.GetDIBits(mem, bmp, 0, w.UINT(height), raw, head, 0)
    rgb = bytearray(width * height * 3)
    for i in range(3):
        rgb[i::3] = raw.raw[2 - i::4]
    part = lambda name, data: struct.pack('>I', len(data)) + name + data + struct.pack('>I', zlib.crc32(name + data))
    rows = b''.join(b'\0' + rgb[y * width * 3:(y + 1) * width * 3] for y in range(height))
    with open(file, 'wb') as out:
        out.write(b'\x89PNG\r\n\x1a\n' + part(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0)) + part(b'IDAT', zlib.compress(rows, 1)) + part(b'IEND', b''))


def mouse(x, y, press):
    if WIN:
        u32 = ctypes.WinDLL('user32')
        u32.SetProcessDPIAware()
        u32.SetCursorPos(x - 3, y - 3)
        time.sleep(.05)
        u32.mouse_event(1, 3, 3, 0, 0)   # (moved, not put there: that is what a program hears of)
        for flag in (2, 4) if press else ():
            time.sleep(.05)
            u32.mouse_event(flag, 0, 0, 0, 0)
        return
    x11, tst = ctypes.CDLL('libX11.so.6'), ctypes.CDLL('libXtst.so.6')
    x11.XOpenDisplay.restype = ctypes.c_void_p
    d = ctypes.c_void_p(x11.XOpenDisplay(None))
    for dx in (3, 0):
        tst.XTestFakeMotionEvent(d, -1, x - dx, y - dx, 0)
        x11.XSync(d, 0)
        time.sleep(.05)
    for down in (1, 0) if press else ():
        tst.XTestFakeButtonEvent(d, 1, down, 0)
        x11.XSync(d, 0)
        time.sleep(.05)


def touch(x, y):
    u32 = ctypes.WinDLL('user32', use_last_error=True)
    u32.SetProcessDPIAware()
    if not u32.InitializeTouchInjection(1, 1):
        sys.exit('no touch: %d' % ctypes.get_last_error())
    spot = (x - 2, y - 2, x + 2, y + 2)
    # down (in range, in contact), held, up: POINTER_TOUCH_INFO, 144 bytes
    for flags in (0x10006, 0x20006, 0x40000):
        info = struct.pack('<4I2Q8i2IiIQi4x', 2, 0, 0, flags, 0, 0, x, y, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)
        info += struct.pack('<2I8i2I', 0, 7, *spot, *spot, 90, 32000)
        if len(info) != 144:
            sys.exit('%d bytes' % len(info))
        if not u32.InjectTouchInput(1, info):
            sys.exit('touch not taken: %d' % ctypes.get_last_error())
        time.sleep(.04)


def theme(to=None):
    import winreg
    names = ('AppsUseLightTheme', 'SystemUsesLightTheme')
    with winreg.CreateKeyEx(winreg.HKEY_CURRENT_USER, r'Software\Microsoft\Windows\CurrentVersion\Themes\Personalize', 0, winreg.KEY_ALL_ACCESS) as k:
        try:
            print('light' if winreg.QueryValueEx(k, names[0])[0] else 'dark')
        except OSError:
            print('light')
        if to:
            for n in names:
                winreg.SetValueEx(k, n, 0, winreg.REG_DWORD, int(to == 'light'))
    if to:
        ctypes.WinDLL('user32').SendMessageTimeoutW(0xFFFF, 0x1A, 0, ctypes.c_wchar_p('ImmersiveColorSet'), 2, 2000, None)


if cmd == 'shot':
    shot(args[0])
elif cmd == 'theme':
    theme(*args)
elif cmd == 'touch':
    touch(int(args[0]), int(args[1]))
else:
    mouse(int(args[0]), int(args[1]), cmd == 'press')
