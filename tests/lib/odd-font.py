# A font whose measurements make no sense, for tests/looks.mjs: a normal one with a very tall line, a wrong height for its
# capitals and an empty space on one side of every letter.   python odd-font.py <a TTF font> <out.ttf>      (needs fonttools)
import sys
from fontTools.ttLib import TTFont
f = TTFont(sys.argv[1]); u = f['head'].unitsPerEm
f['hhea'].ascent, f['hhea'].descent = int(u * 1.9), int(-u * .05)
o = f['OS/2']; o.sTypoAscender, o.sTypoDescender, o.usWinAscent, o.usWinDescent = int(u * 1.9), int(-u * .05), int(u * 1.9), int(u * .05)
o.version = max(o.version, 2); o.sCapHeight = int(u * .2); o.sxHeight = int(u * .1)
for g, (w, left) in list(f['hmtx'].metrics.items()):
    if w: f['hmtx'].metrics[g] = (w + int(u * .25), left)
f.save(sys.argv[2])
