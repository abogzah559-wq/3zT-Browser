'use strict';
/*
 * The downloader's tools: yt-dlp (video, sound), gallery-dl (photos) and FFmpeg.
 *  - they come with the setup; without it they are fetched the first time from their official releases. A file is only
 *    used when it has the checksum its release publishes
 *  - sites change all the time and an old yt-dlp stops working with them, YouTube first of all. So the newest yt-dlp and
 *    gallery-dl are looked for while the downloader is used: once a day, and when a download fails. Never otherwise
 *  - a newer one gets a name of its own (yt-dlp-1a2b3c4d.exe), so what is running is never touched; the older one goes later
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pipeline } = require('stream/promises');

const isWin = process.platform === 'win32';
const exe = n => n + (isWin ? '.exe' : '');
const ofWindows = f => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', f);   // (never by its bare name)
const MINE = /^(yt-dlp|gallery-dl)-[0-9a-f]{8}(\.exe)?$/;   // the name of a newer one
const DAY = 24 * 3600e3, HOUR = 3600e3, SOON = 5 * 60e3;
const FROM = {
  ytdlp: { file: exe('yt-dlp'), name: 'yt-dlp.exe', url: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe', sums: 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/SHA2-256SUMS', share: [0, 15] },
  gallerydl: { file: exe('gallery-dl'), name: 'gallery-dl.exe', api: 'https://codeberg.org/api/v1/repos/mikf/gallery-dl/releases/latest', share: [15, 30] },
  ffmpeg: { name: 'ffmpeg-master-latest-win64-gpl-shared.zip', url: 'https://github.com/yt-dlp/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl-shared.zip', sums: 'https://github.com/yt-dlp/FFmpeg-Builds/releases/download/latest/checksums.sha256', share: [30, 95] }
};
const SELF = ['ytdlp', 'gallerydl'];   // the two that follow the sites
const hashOf = f => new Promise((res, rej) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('data', d => h.update(d)).on('error', rej).on('end', () => res(h.digest('hex'))); });

class Tools {
  /* o: { dir, packedDir (what came with the setup), fetch, run(program, args), log, changed(), from and quiet (tests) } */
  constructor(o) {
    this.o = o; this.dir = o.dir; this.from = o.from || FROM;
    this.stampF = path.join(this.dir, 'packed.json');   // the setup's files that were copied, the newer ones, when they were last looked for
    this.setup = null;        // running first-time setup (a promise)
    this.setupState = null;   // { stage, pct } while it runs
    this.looking = null;      // running look for newer ones: { all, ytdlp, gallerydl } (promises)
    this.coming = new Set();  // of these, the ones a newer version was found for: it is being fetched
    this.failed = 0;          // when a look was in vain last
    this.count = { ytdlp: 0, gallerydl: 0 };   // how often each was replaced since the start
  }
  stamp() { if (!this.known) { this.known = {}; try { this.known = JSON.parse(fs.readFileSync(this.stampF, 'utf8')) || {}; } catch (e) {} } return this.known; }
  note(more) { this.known = { ...this.stamp(), ...more }; try { fs.writeFileSync(this.stampF, JSON.stringify(this.known)); } catch (e) {} }
  /* yt-dlp and gallery-dl are copied next to the profile, a newer one is put beside them; FFmpeg is used where it is */
  file(k) { const n = this.stamp()[k]; return path.join(this.dir, typeof n === 'string' && MINE.test(n) && fs.existsSync(path.join(this.dir, n)) ? n : FROM[k].file); }
  packed() { const d = this.o.packedDir; return d && fs.existsSync(path.join(d, FROM.ytdlp.file)) ? d : null; }
  paths() {
    const pk = this.packed();
    const ff = pk && fs.existsSync(path.join(pk, 'ffmpeg', exe('ffmpeg'))) ? path.join(pk, 'ffmpeg') : path.join(this.dir, 'ffmpeg');
    return { ytdlp: this.file('ytdlp'), gallerydl: this.file('gallerydl'), ffmpegDir: ff };
  }
  copyPacked() {
    // copied again only when a setup brought different files (the newest are then looked for at the first use, and one
    // fetched after that setup was made stays); the note is written only for files that were really copied
    const pk = this.packed(); if (!pk) return;
    fs.mkdirSync(this.dir, { recursive: true });
    const stamp = this.stamp();
    for (const k of SELF) {
      const f = FROM[k].file, src = path.join(pk, f), dst = path.join(this.dir, f);
      let id = '', made = 0; try { const st = fs.statSync(src); made = st.mtimeMs; id = st.size + ':' + Math.round(made); } catch (e) { continue; }
      if (fs.existsSync(dst) && stamp[f] === id) continue;
      const mine = this.file(k), keep = mine !== dst && fs.statSync(mine).mtimeMs > made;
      try { fs.copyFileSync(src, dst); this.note({ [f]: id, ...(keep ? {} : { [k]: '', looked: 0 }) }); } catch (e) { this.o.log('tool copy failed', f, e.message); }
    }
    this.tidy();
  }
  tidy() {   // (at the start only: later an older one may be running)
    const used = SELF.map(k => path.basename(this.file(k)));
    for (const f of fs.readdirSync(this.dir)) if (MINE.test(f) && !used.includes(f)) fs.rm(path.join(this.dir, f), { force: true }, () => {});
  }
  ready() {
    const p = this.paths();
    return fs.existsSync(p.ytdlp) && fs.existsSync(p.gallerydl) && fs.existsSync(path.join(p.ffmpegDir, exe('ffmpeg')));
  }
  ensure() {
    if (!this.copied) { this.copied = true; try { this.copyPacked(); } catch (e) {} }   // tools from the setup: instant
    if (this.ready()) return Promise.resolve(true);
    if (!isWin) return Promise.reject(new Error('The download tools are only set up automatically on Windows'));
    if (!this.setup) this.setup = this.install().finally(() => { this.setup = null; this.setupState = null; this.o.changed(); });
    return this.setup;
  }

  /* ---------- fetching ---------- */
  async get(url, what) {
    const r = await this.o.fetch(url, { headers: { 'User-Agent': '3zT' }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`${what}: HTTP ${r.status}`);
    return r;
  }
  async sum(url, name) {
    const line = (await (await this.get(url, 'checksums')).text()).split(/\r?\n/).find(l => l.trim().endsWith(name) && /^[0-9a-f]{64}\s/i.test(l.trim()));
    if (!line) throw new Error('no checksum published for ' + name);
    return line.trim().split(/\s+/)[0].toLowerCase();
  }
  /* the newest one: its address and its checksum */
  async newest(k) {
    const t = this.from[k];
    if (!t.api) return { url: t.url, sum: await this.sum(t.sums, t.name) };
    const all = (await (await this.get(t.api, t.name)).json()).assets || [], at = n => (all.find(x => x.name === n) || {}).browser_download_url;
    if (![t.name, 'SHA256SUMS'].every(n => String(at(n)).startsWith(new URL(t.api).origin + '/'))) throw new Error(t.name + ': release files not found');
    return { url: at(t.name), sum: await this.sum(at('SHA256SUMS'), t.name) };
  }
  /* downloaded and checked; what does not have the published checksum is deleted, never used. A connection that goes
     quiet for half a minute is given up */
  async fetch(k, dest, n) {
    const { share, name } = this.from[k], stop = new AbortController(), h = crypto.createHash('sha256');
    let timer = 0, got = 0, last = 0, quiet; const silence = new Promise((res, rej) => { quiet = () => { rej(new Error(name + ': the connection went quiet')); stop.abort(); }; }), alive = () => { clearTimeout(timer); timer = setTimeout(quiet, this.o.quiet || 30000); };
    silence.catch(() => {}); alive();
    try {
      const r = await Promise.race([this.o.fetch(n.url, { headers: { 'User-Agent': '3zT' }, signal: stop.signal }), silence]);
      if (!r.ok || !r.body) throw new Error(`${name}: HTTP ${r.status}`);
      const total = +r.headers.get('content-length') || 0, reader = r.body.getReader();
      await pipeline(async function* () {
        for (;;) {
          const { done, value } = await Promise.race([reader.read(), silence]); if (done) return;
          alive(); h.update(value); got += value.length; yield Buffer.from(value);
          if (this.setup && total && Date.now() - last > 300) { last = Date.now(); this.setupState = { stage: name, pct: Math.round(share[0] + (share[1] - share[0]) * got / total) }; this.o.changed(); }
        }
      }.bind(this), fs.createWriteStream(dest));
      if (h.digest('hex') !== n.sum) throw new Error(`${name}: checksum mismatch (download damaged or changed)`);
    } catch (e) { try { fs.rmSync(dest, { force: true }); } catch (x) {} throw e; } finally { clearTimeout(timer); }
  }
  async install() {
    fs.mkdirSync(this.dir, { recursive: true });
    const p = this.paths();
    for (const k of SELF) if (!fs.existsSync(p[k])) { await this.fetch(k, p[k] + '.new', await this.newest(k)); fs.renameSync(p[k] + '.new', p[k]); }
    // FFmpeg (yt-dlp's own Windows builds), unpacked with Windows' tar
    if (!fs.existsSync(path.join(p.ffmpegDir, exe('ffmpeg')))) {
      const zip = path.join(this.dir, 'ffmpeg.zip'), work = path.join(this.dir, 'ffmpeg-unpack');
      await this.fetch('ffmpeg', zip, await this.newest('ffmpeg'));
      this.setupState = { stage: 'ffmpeg', pct: 96 }; this.o.changed();
      fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(work);
      await new Promise((res, rej) => { const pr = this.o.run(ofWindows('tar.exe'), ['-xf', zip, '-C', work]); pr.on('error', e => rej(new Error('ffmpeg unpack: ' + e.message))); pr.on('close', code => (code === 0 ? res() : rej(new Error('ffmpeg unpack failed (' + code + ')')))); });
      const top = fs.readdirSync(work).find(d => fs.statSync(path.join(work, d)).isDirectory()), bin = top && path.join(work, top, 'bin');
      if (!bin || !fs.existsSync(path.join(bin, 'ffmpeg.exe'))) throw new Error('ffmpeg: unexpected package');
      const next = p.ffmpegDir + '.new';
      fs.rmSync(next, { recursive: true, force: true }); fs.mkdirSync(next);
      for (const f of fs.readdirSync(bin)) if (/^(ffmpeg|ffprobe)\.exe$|\.dll$/i.test(f)) fs.copyFileSync(path.join(bin, f), path.join(next, f));
      fs.rmSync(p.ffmpegDir, { recursive: true, force: true });
      fs.renameSync(next, p.ffmpegDir);
      fs.rmSync(work, { recursive: true, force: true }); fs.rmSync(zip, { force: true });
    }
    this.note({ looked: Date.now() });
    this.o.log('media tools ready');
    return true;
  }

  /* ---------- staying current ---------- */
  /* looks for newer ones unless that was done less than `age` ago, or in vain a few minutes ago. Answers { ytdlp,
     gallerydl }: 'new', 'same' or what went wrong; null when it is too early to look again. With `only`: as soon as that
     one is known */
  refresh(age, only) {
    if (!this.looking) {
      const since = t => (Date.now() < t ? Infinity : Date.now() - t);
      if (!isWin && !this.o.from || since(this.stamp().looked || 0) < age || age && since(this.failed) < SOON) return Promise.resolve(null);
      const look = async k => {
        try {
          const n = await this.newest(k);
          if (n.sum === await hashOf(this.file(k))) return 'same';
          this.coming.add(k);
          const part = path.join(this.dir, k + '.new'), name = `${path.parse(FROM[k].file).name}-${n.sum.slice(0, 8)}${path.extname(FROM[k].file)}`;
          await this.fetch(k, part, n);
          if (!isWin) fs.chmodSync(part, 0o755);
          fs.renameSync(part, path.join(this.dir, name));
          this.note({ [k]: name }); this.count[k]++; return 'new';
        } catch (e) { return String(e.message || e); } finally { this.coming.delete(k); }
      };
      const [ytdlp, gallerydl] = SELF.map(look);
      this.looking = { ytdlp, gallerydl, all: Promise.all([ytdlp, gallerydl]).then(([a, b]) => {
        const r = { ytdlp: a, gallerydl: b }; this.looking = null;
        this.o.log('newest tools:', JSON.stringify(r));
        if (/^(same|new)$/.test(a)) this.note({ looked: Date.now() }); else this.failed = Date.now();
        return r;
      }) };
    }
    return only ? this.looking[only] : this.looking.all;
  }
}

module.exports = { Tools, exe, ofWindows, DAY, HOUR };
