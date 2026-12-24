#!/usr/bin/env python3
"""
Build the Windows app folder dist/3zT from the official Electron release zip.
Works on Windows and Linux (no npm needed).

usage: python scripts/build_win.py <electron-vX-win32-x64.zip, or the folder it was unpacked to>
result: dist/3zT/3zT.exe (+ Chromium files, resources/app = this project)
"""
import json, os, shutil, struct, subprocess, sys, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
pkg = json.load(open(os.path.join(ROOT, 'package.json'), encoding='utf-8'))
VER = pkg['version']
NAME = '3zT'
OUT = os.path.join(ROOT, 'dist', NAME)

shutil.rmtree(os.path.join(ROOT, 'dist'), ignore_errors=True)
if os.path.isdir(sys.argv[1]):
    shutil.copytree(sys.argv[1], OUT)
else:
    os.makedirs(OUT)
    with zipfile.ZipFile(sys.argv[1]) as z:
        z.extractall(OUT)
os.rename(os.path.join(OUT, 'electron.exe'), os.path.join(OUT, NAME + '.exe'))

# our icon + name inside the .exe (Explorer, taskbar, Task Manager)
subprocess.check_call([sys.executable, os.path.join(ROOT, 'scripts', 'patch_exe.py'),
                       os.path.join(OUT, NAME + '.exe'), os.path.join(ROOT, 'assets', 'icon.png'), NAME, VER,
                       '--small', os.path.join(ROOT, 'assets', 'icon-small.png')])

# the video downloader's tools (yt-dlp, gallery-dl, FFmpeg) from scripts/fetch_tools.mjs, outside the app folder
TOOLS = os.path.join(ROOT, 'tools-cache')
if os.path.isdir(TOOLS):
    shutil.copytree(TOOLS, os.path.join(OUT, 'resources', 'tools'), dirs_exist_ok=True)
    print('tools included:', ', '.join(sorted(os.listdir(TOOLS))))

# which program file this is (icon, Electron): light updates only go to copies with the same one
with open(os.path.join(ROOT, 'package.json'), encoding='utf-8') as f:
    EXE_GEN = str(json.load(f).get('exeGen', 1))
with open(os.path.join(OUT, 'resources', 'exegen.txt'), 'w') as f:
    f.write(EXE_GEN)

# Electron's sample app is not needed
try: os.remove(os.path.join(OUT, 'resources', 'default_app.asar'))
except FileNotFoundError: pass

# keep only the Arabic and English UI languages of Chromium (smaller download)
loc = os.path.join(OUT, 'locales')
for f in os.listdir(loc):
    if f.endswith('.pak') and f not in ('ar.pak', 'en-US.pak', 'en-GB.pak'):
        os.remove(os.path.join(loc, f))

# the app itself
app = os.path.join(OUT, 'resources', 'app')
os.makedirs(app)
shutil.copy(os.path.join(ROOT, 'package.json'), app)
shutil.copytree(os.path.join(ROOT, 'src'), os.path.join(app, 'src'), ignore=shutil.ignore_patterns('__pycache__'))
shutil.copytree(os.path.join(ROOT, 'assets'), os.path.join(app, 'assets'), ignore=shutil.ignore_patterns('screen-*', '*.png'))   # (the README's pictures, and what the exe and Linux take)
# its windows take icons of 16 to 128 dots from that file; the one of 256 is the exe's already (src/main.js)
ico = os.path.join(app, 'assets', 'icon.ico')
with open(ico, 'rb') as f:
    d = f.read()
kept = [e for e in struct.iter_unpack('<4BHHII', d[6:6 + 16 * struct.unpack_from('<H', d, 4)[0]]) if e[0]]   # (0 stands for 256)
head, body = struct.pack('<HHH', 0, 1, len(kept)), b''
for *what, size, at in kept:
    head += struct.pack('<4BHHII', *what, size, 6 + 16 * len(kept) + len(body))
    body += d[at:at + size]
with open(ico, 'wb') as f:
    f.write(head + body)
shutil.copy(os.path.join(ROOT, 'LICENSE'), os.path.join(OUT, 'LICENSE.3zT.txt'))
print('built', OUT, VER)
