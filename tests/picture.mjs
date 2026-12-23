// Ways to keep the picture a video stands at: how close each is to the video, and what it leaves in memory.
import fs from 'node:fs';
import path from 'node:path';
import { launch, connect, sleep, poll, profileDir, OUT } from './lib/browser.mjs';
import { makeProfile } from './lib/profiles.mjs';
import { pixels } from './lib/png.mjs';
import { sidesOf } from './lib/sides.mjs';
const [side] = sidesOf(['.']);
const END = `shot.style.display='block'; stood=bgv.currentTime; bgv.removeAttribute('src'); bgv.load();`, SMALL = `const by=Math.min(1,Math.max(innerWidth/bgv.videoWidth,innerHeight/bgv.videoHeight)*devicePixelRatio), w=Math.round(bgv.videoWidth*by), h=Math.round(bgv.videoHeight*by);`;
const WAYS = {
  bytes: `const f=new VideoFrame(bgv), w=f.displayWidth, h=f.displayHeight, b=new Uint8ClampedArray(w*h*4); console.log(JSON.stringify([f.format, f.colorSpace.toJSON()])); window.__f=JSON.stringify([f.format, f.colorSpace.toJSON()]); await f.copyTo(b,{format:'RGBA'}); f.close(); shot.width=w; shot.height=h; shot.getContext('2d',{alpha:false}).putImageData(new ImageData(b,w,h),0,0); ${END}`,
  bytesCpu: `const f=new VideoFrame(bgv), w=f.displayWidth, h=f.displayHeight, b=new Uint8ClampedArray(w*h*4); await f.copyTo(b,{format:'RGBA'}); f.close(); shot.width=w; shot.height=h; shot.getContext('2d',{alpha:false,willReadFrequently:true}).putImageData(new ImageData(b,w,h),0,0); ${END}`,
  draw: `shot.width=bgv.videoWidth; shot.height=bgv.videoHeight; shot.getContext('2d',{alpha:false}).drawImage(bgv,0,0); ${END}`,
  drawFrame: `const f=new VideoFrame(bgv); shot.width=f.displayWidth; shot.height=f.displayHeight; shot.getContext('2d',{alpha:false}).drawImage(f,0,0); f.close(); ${END}`,
  drawSmall: `${SMALL} shot.width=w; shot.height=h; shot.getContext('2d',{alpha:false}).drawImage(bgv,0,0,w,h); ${END}`,
  drawSmallHigh: `${SMALL} shot.width=w; shot.height=h; const x=shot.getContext('2d',{alpha:false}); x.imageSmoothingQuality='high'; x.drawImage(bgv,0,0,w,h); ${END}`
};
for (const [name, code] of Object.entries(WAYS)) {
  const dir = path.join(profileDir(), 'pic-' + name); await makeProfile('clean', { dir, settings: { lang: 'en', memorySaverMin: 0 } });
  const br = launch({ ...side.plain, port: 9467, profile: dir }); await br.toolbar();
  const t = await poll(async () => (await br.targets()).find(x => /newtab\.html/.test(x.url)), 15000, 200), c = await connect(t); await sleep(5000);
  const pic = async n => { const b = Buffer.from((await c.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'); fs.writeFileSync(path.join(OUT, `${name}-${n}.png`), b); return pixels(b); };
  await c.ev(`document.getElementById('clock').style.visibility='hidden'; away=true; rest(); clearTimeout(storing); 1`); await sleep(800);
  const again = await pic('video'), a = await pic('video'); await c.ev(`(async () => { ${code} })().then(() => 1)`, true); await sleep(1000); const b = await pic('shot');
  const say = (x, y) => { let n8 = 0, n = 0, sum = [0, 0, 0], abs = 0, most = 0; for (let j = 0; j < x.height; j++) for (let i = 0; i < x.width; i++) { const p = x.at(i, j), q = y.at(i, j); let m = 0; for (let k = 0; k < 3; k++) { const d = q[k] - p[k]; sum[k] += d; abs += Math.abs(d); m = Math.max(m, Math.abs(d)); } if (m > 8) n8++; most = Math.max(most, m); n++; } return `over 8: ${(100 * n8 / n).toFixed(2)} %, mean ${(abs / n / 3).toFixed(2)}, signed ${sum.map(s => (s / n).toFixed(2))}, most ${most}`; };
  const kinds = () => br.usage().priv; const mem = [];
  for (let i = 0; i < 6; i++) { await c.ev(`goOn(true), clearTimeout(asking), 1`); await sleep(1500); await c.ev(`away=true; rest(); clearTimeout(storing); (async () => { ${code} })().then(() => 1)`, true); await sleep(1200); mem.push(kinds()); }
  console.log(`${name}: ${a.width}x${a.height} video twice: ${say(again, a)} | in its place: ${say(a, b)} | ${await c.ev('window.__f || ""')} | all processes, resting: ${mem.join(' ')}`);
  await br.quit(); await sleep(1500);
}
process.exit();
