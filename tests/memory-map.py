# What the private memory of a process on Windows is made of: python memory-map.py <pid>
import collections
import ctypes
import sys
from ctypes import wintypes as w

k = ctypes.WinDLL('kernel32', use_last_error=True)
ps = ctypes.WinDLL('psapi')


class Region(ctypes.Structure):
    _fields_ = [('base', ctypes.c_uint64), ('alloc', ctypes.c_uint64), ('allocprot', w.DWORD), ('part', w.WORD), ('size', ctypes.c_uint64), ('state', w.DWORD), ('protect', w.DWORD), ('type', w.DWORD)]


k.OpenProcess.restype = ctypes.c_void_p
k.VirtualQueryEx.argtypes = [ctypes.c_void_p, ctypes.c_uint64, ctypes.POINTER(Region), ctypes.c_size_t]
k.VirtualQueryEx.restype = ctypes.c_size_t
ps.GetMappedFileNameW.argtypes = [ctypes.c_void_p, ctypes.c_uint64, w.LPWSTR, w.DWORD]
h = ctypes.c_void_p(k.OpenProcess(0x410, False, int(sys.argv[1])))
KIND = {0x20000: 'private', 0x40000: 'mapped', 0x1000000: 'image'}
PROT = {1: 'none', 2: 'r', 4: 'rw', 8: 'wc', 0x10: 'x', 0x20: 'rx', 0x40: 'rwx', 0x80: 'xwc'}
at, sums, allocs, images = 0, collections.Counter(), {}, collections.Counter()
r = Region()
while k.VirtualQueryEx(h, at, ctypes.byref(r), ctypes.sizeof(r)):
    if r.state == 0x1000:
        kind, prot = KIND.get(r.type, r.type), PROT.get(r.protect & 0xff, hex(r.protect)) + ('+guard' if r.protect & 0x100 else '')
        sums[(kind, prot)] += r.size
        if kind == 'private':
            a = allocs.setdefault(r.alloc, [0, 0, collections.Counter()])
            a[0] += r.size
            a[1] += 1
            a[2][prot] += r.size
        elif kind == 'image' and prot in ('rw', 'wc', 'xwc'):
            name = ctypes.create_unicode_buffer(300)
            ps.GetMappedFileNameW(h, r.base, name, 300)
            images[name.value.split('\\')[-1]] += r.size
    at = r.base + r.size
    if at >= 1 << 47:
        break
MB = 1 << 20
print('committed:', ', '.join('%s %s %.1f' % (*key, v / MB) for key, v in sums.most_common() if v > MB / 4))
print('images, written:', ', '.join('%s %.1f' % (n, v / MB) for n, v in images.most_common(12)))
sizes = collections.Counter()
for a in allocs.values():
    sizes[min((s for s in (64, 256, 1024, 2048, 4096, 16384, 65536) if a[0] <= s * 1024), default='more')] += a[0]
print('private, by size of the piece (KB):', ', '.join('%s: %.1f' % (s, v / MB) for s, v in sizes.most_common()))
for base, a in sorted(allocs.items(), key=lambda x: -x[1][0])[:45]:
    print('  %14x %7.2f MB in %4d  %s' % (base, a[0] / MB, a[1], {p: round(v / MB, 2) for p, v in a[2].items()}))
