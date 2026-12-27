# The whole screen and the real mouse, for what the system draws in windows of its own (lists, tooltips): the DevTools
# protocol sees the page alone. Windows, and Linux with X11 (ImageMagick's import) while the tests are written.
#
#   python tests/lib/screen.py shot <file.png>     python tests/lib/screen.py move|press <x> <y> [back|forward]
#   python tests/lib/screen.py pull <x> <y> <x> <y>     held down from the first to the second, and let go
#   python tests/lib/screen.py wheel <x> <y> <notches> [ctrl|shift]     below 0: towards you
#   python tests/lib/screen.py keys <name+name+…> [seconds held]        ctrl, alt, shift, escape, f4, space, enter, or a letter
#   python tests/lib/screen.py menu            waits until a menu of Windows itself is open: yes or no (Windows only)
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


BUTTONS = {'left': ((2, 4, 0), 1), 'back': ((0x80, 0x100, 1), 8), 'forward': ((0x80, 0x100, 2), 9)}   # Windows: down, up, which; X11


def mouse(x, y, press=None, to=None, key=None):
    """to the place; press: the button that is pressed there, and let go (there, or at `to`); key: pressed at `to`, before that"""
    if WIN:
        u32 = ctypes.WinDLL('user32')
        u32.SetProcessDPIAware()

        def move(x, y):
            u32.SetCursorPos(x - 3, y - 3)
            time.sleep(.05)
            u32.mouse_event(1, 3, 3, 0, 0)   # (moved, not put there: that is what a program hears of)
        button = lambda up: u32.mouse_event(BUTTONS[press][0][up], 0, 0, BUTTONS[press][0][2], 0)
    else:
        x11, tst = ctypes.CDLL('libX11.so.6'), ctypes.CDLL('libXtst.so.6')
        x11.XOpenDisplay.restype = ctypes.c_void_p
        d = ctypes.c_void_p(x11.XOpenDisplay(None))

        def move(x, y):
            for dx in (3, 0):
                tst.XTestFakeMotionEvent(d, -1, x - dx, y - dx, 0)
                x11.XSync(d, 0)
                time.sleep(.05)
        button = lambda up: (tst.XTestFakeButtonEvent(d, BUTTONS[press][1], 0 if up else 1, 0), x11.XSync(d, 0))
    move(x, y)
    if press:
        time.sleep(.05)
        button(0)
        for i in range(1, 13) if to else ():
            time.sleep(.05)
            move(x + (to[0] - x) * i // 12, y + (to[1] - y) * i // 12)
        time.sleep(.3 if to else .05)
        if key:
            hold([key], lambda: None)
            time.sleep(.3)
        button(1)


# name: (Windows' number of the key, X11's name of it)
KEYS = {'ctrl': (0x11, 'Control_L'), 'alt': (0x12, 'Alt_L'), 'shift': (0x10, 'Shift_L'), 'escape': (0x1B, 'Escape'), 'f4': (0x73, 'F4'), 'space': (0x20, 'space'), 'enter': (0x0D, 'Return')}


def hold(names, act):
    """presses the keys one after another, does act() and lets them go, the last one first"""
    all = [KEYS.get(n, (ord(n.upper()[0]), n)) for n in names]
    if WIN:
        u32 = ctypes.WinDLL('user32')
        key = lambda k, up: u32.keybd_event(k[0], u32.MapVirtualKeyW(k[0], 0), 2 if up else 0, 0)
    else:
        x11, tst = ctypes.CDLL('libX11.so.6'), ctypes.CDLL('libXtst.so.6')
        x11.XOpenDisplay.restype, x11.XStringToKeysym.restype = ctypes.c_void_p, ctypes.c_ulong
        d = ctypes.c_void_p(x11.XOpenDisplay(None))
        key = lambda k, up: (tst.XTestFakeKeyEvent(d, x11.XKeysymToKeycode(d, ctypes.c_ulong(x11.XStringToKeysym(k[1].encode()))), 0 if up else 1, 0), x11.XSync(d, 0))
    for k in all:
        key(k, False)
        time.sleep(.05)
    act()
    for k in reversed(all):
        key(k, True)
        time.sleep(.05)


def wheel(x, y, n, *held):
    mouse(x, y)

    def turn():
        for _ in range(abs(n)):
            if WIN:
                ctypes.WinDLL('user32').mouse_event(0x0800, 0, 0, ctypes.c_ulong((120 if n > 0 else -120) & 0xffffffff), 0)
            else:
                x11, tst = ctypes.CDLL('libX11.so.6'), ctypes.CDLL('libXtst.so.6')
                x11.XOpenDisplay.restype = ctypes.c_void_p
                d = ctypes.c_void_p(x11.XOpenDisplay(None))
                for down in (1, 0):
                    tst.XTestFakeButtonEvent(d, 4 if n > 0 else 5, down, 0)
                x11.XSync(d, 0)
            time.sleep(.15)
    hold(held, turn)


def menu():
    u32, end = ctypes.WinDLL('user32'), time.time() + 5
    u32.FindWindowW.restype = ctypes.c_void_p
    while time.time() < end:
        w = u32.FindWindowW('#32768', None)
        if w and u32.IsWindowVisible(ctypes.c_void_p(w)):
            return print('yes')
        time.sleep(.05)
    print('no')


def touch(x, y):
    u32 = ctypes.WinDLL('user32', use_last_error=True)
    u32.SetProcessDPIAware()
    if not u32.InitializeTouchInjection(1, 1):
        sys.exit('no touch: %d' % ctypes.get_last_error())
    # down (in range, in contact), held, up: POINTER_TOUCH_INFO, 144 bytes
    for flags in (0x10006, 0x20006, 0x40000):
        info = struct.pack('<4I2Q8i2IiIQi4x', 2, 0, 0, flags, 0, 0, x, y, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)
        info += struct.pack('<2I8i2I', 0, 7, x - 2, y - 2, x + 2, y + 2, 0, 0, 0, 0, 90, 512)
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


def items():
    u32 = ctypes.WinDLL('user32')
    u32.FindWindowW.restype = u32.SendMessageW.restype = ctypes.c_void_p
    w = u32.FindWindowW('#32768', None)
    if not w or not u32.IsWindowVisible(ctypes.c_void_p(w)):
        return print('no menu')
    m, out = ctypes.c_void_p(u32.SendMessageW(ctypes.c_void_p(w), 0x1E1, 0, 0)), []
    for i in range(u32.GetMenuItemCount(m)):
        text = ctypes.create_unicode_buffer(80)
        u32.GetMenuStringW(m, i, text, 80, 0x400)
        out.append('%s=%x' % (text.value.replace(chr(9), ' '), u32.GetMenuState(m, i, 0x400) & 0xffffffff))
    print(ascii(' | '.join(out)))


def front():
    u32 = ctypes.WinDLL('user32')
    u32.GetForegroundWindow.restype = ctypes.c_void_p
    w = ctypes.c_void_p(u32.GetForegroundWindow())
    text, cls, pid = ctypes.create_unicode_buffer(120), ctypes.create_unicode_buffer(80), ctypes.c_ulong()
    u32.GetWindowTextW(w, text, 120), u32.GetClassNameW(w, cls, 80), u32.GetWindowThreadProcessId(w, ctypes.byref(pid))
    print(ascii('in front: %s %s %d zoomed %d' % (text.value, cls.value, pid.value, u32.IsZoomed(w))))


if cmd == 'items':
    items()
elif cmd == 'front':
    front()
elif cmd == 'shot':
    shot(args[0])
elif cmd == 'menu':
    menu()
elif cmd == 'theme':
    theme(*args)
elif cmd == 'touch':
    touch(int(args[0]), int(args[1]))
elif cmd == 'wheel':
    wheel(int(args[0]), int(args[1]), int(args[2]), *args[3:])
elif cmd == 'keys':
    hold(args[0].split('+'), lambda: time.sleep(float(args[1]) if len(args) > 1 else 0))
elif cmd == 'pull':
    mouse(int(args[0]), int(args[1]), 'left', (int(args[2]), int(args[3])), *args[4:])
else:
    mouse(int(args[0]), int(args[1]), (args[2] if len(args) > 2 else 'left') if cmd == 'press' else None)
