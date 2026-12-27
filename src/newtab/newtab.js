tzt.mark('js 1');
const THEMES = {
  space:'فضاء ونجوم', black:'أسود حقيقي', galaxy:'مجرة ملوّنة', matrix:'ماتريكس',
  aurora:'شفق', sunset:'غروب', ocean:'محيط', fireflies:'يراعات', anime:'أنمي (فيديو)', media:'صورة / فيديو', custom:'لون مخصص'
};
const TEN={space:'Space & stars',black:'True black',galaxy:'Galaxy',matrix:'Matrix',aurora:'Aurora',sunset:'Sunset',ocean:'Ocean',fireflies:'Fireflies',anime:'Anime (video)',media:'Image / video',custom:'Custom color'};
const FONTS = {
  def:   {ar:'الافتراضي (طويل)', en:'Default (condensed)', css:'Bahnschrift,"Arial Narrow","Roboto Condensed",Oswald,Impact,sans-serif'},
  thmanyah:{ar:'ثمانية', en:'Thmanyah', css:'"Thmanyah",Tajawal,sans-serif'},
  tajawal:{ar:'تجوال', en:'Tajawal', css:'Tajawal,Tahoma,sans-serif',g:'Tajawal:wght@400;500;700'},
  kufi:  {ar:'ريم كوفي', en:'Reem Kufi', css:'"Reem Kufi",Tajawal,sans-serif',g:'Reem+Kufi:wght@400;600'},
  orbit: {ar:'أوربترون (رقمي)', en:'Orbitron (digital)', css:'Orbitron,Tajawal,sans-serif',g:'Orbitron:wght@500;700'},
  mine:  {ar:'خطي المرفوع', en:'My uploaded font', css:'TztUserFont,system-ui,sans-serif'},
  sys:   {ar:'خط من جهازي (بالاسم)', en:'PC font (by name)', css:null}
};
/* ---- extra Google fonts (loaded on demand). a = has Arabic glyphs. Latin-only fonts fall back to Tajawal for Arabic text ---- */
(()=>{
  const tail={mine:FONTS.mine,sys:FONTS.sys}; delete FONTS.mine; delete FONTS.sys;
  const add=(name,a)=>{ const k='g_'+name.toLowerCase().replace(/[^a-z0-9]/g,'');
    FONTS[k]={ar:name+(a?' (عربي)':''),en:name+(a?' (Arabic)':''),css:`"${name}",Tajawal,sans-serif`,g:name.replace(/ /g,'+'),w:400,wide:/^(Press|Major|IBM|Noto)/.test(name)}; };
  ['Cairo','Almarai','Changa','El Messiri','Lalezar','Aref Ruqaa','Amiri','Rakkas','Lemonada','Mada','Readex Pro',
   'IBM Plex Sans Arabic','Noto Kufi Arabic','Katibeh','Jomhuria','Harmattan','Marhey','Noto Naskh Arabic'].forEach(n=>add(n,true));
  ['Bebas Neue','Oswald','Rajdhani','Audiowide','Michroma','Share Tech Mono','Poppins','Montserrat','Righteous','Bungee','Syncopate',
   'Teko','Anton','Pacifico','Space Grotesk','Playfair Display','Major Mono Display','Press Start 2P','VT323','Exo 2','Russo One',
   'Monoton','Chakra Petch','Big Shoulders Display','Staatliches','Dancing Script'].forEach(n=>add(n,false));
  Object.assign(FONTS,tail);
})();
const DEF = {theme:'anime',density:160,speed:1,accent:'#8ab4f8',color:'#000000',clockOn:true,searchOn:true,clock:180,h24:false,dim:35,src:'bm',lang:'ar',dateOn:true,
  dateSize:24,shiftX:0,shiftY:0,clockFont:'def',dateFont:'def',fontName:'',maxTiles:999,tileSize:40,names:false,hidden:[],mine:[],order:[],aiDest:'gemini',clockOp:100,dateOp:100};
let S = Object.assign({}, DEF);
tzt.mark('js 30');
try { Object.assign(S, JSON.parse(localStorage.getItem('ntp') || '{}')); } catch(e){}
if(S.v!==2){S.clock=180;S.v=2;}
/* v1.7: shortcuts come from the bookmarks bar, all of them; the count slider trims them */
if(S.sc3===undefined){ S.sc3=1; S.src='bm'; S.maxTiles=999; S.hidden=[]; }
if(S.src!=='bm'&&S.src!=='off') S.src='bm'; /* only bookmarks bar / hidden now */
for (const k in DEF) if (S[k]===undefined) S[k]=Array.isArray(DEF[k])?[]:DEF[k];
const save = () => { try { localStorage.setItem('ntp', JSON.stringify(S)); } catch(e){} };
const $ = id => document.getElementById(id);
const en = () => S.lang==='en';

tzt.mark('js 40');
const cv = $('c'), ctx = cv.getContext('2d');
tzt.mark('js 41');
let W, H, raf, items = [], shooters = [], away = false;   // away: nobody is at the computer (the end of this file)
function resize(){ if (!CANVAS.includes(S.theme)) return; W = cv.width = innerWidth; H = cv.height = innerHeight; init(); }   // (asking for the size lays the whole page out)
addEventListener('resize', resize);

function init(){
  items = []; shooters = [];
  const n = S.density;
  if (S.theme==='space' || S.theme==='galaxy')
    for (let i=0;i<n;i++) items.push({x:Math.random()*W,y:Math.random()*H,z:Math.random()*.9+.1,t:Math.random()*6.28,
      h: S.theme==='galaxy' ? Math.random()*360 : 210});
  if (S.theme==='fireflies')
    for (let i=0;i<n/3;i++) items.push({x:Math.random()*W,y:Math.random()*H,a:Math.random()*6.28,t:Math.random()*6.28,r:Math.random()*2+1});
  if (S.theme==='matrix'){
    const cols = Math.floor(W/16);
    for (let i=0;i<cols;i++) items.push({y:Math.random()*H/16,s:Math.random()*.5+.5});
  }
}

function frame(){
  const sp = +S.speed;
  if (S.theme==='space' || S.theme==='galaxy'){
    ctx.fillStyle = S.theme==='galaxy' ? '#05010f' : '#000'; ctx.fillRect(0,0,W,H);
    if (S.theme==='galaxy'){
      const g = ctx.createRadialGradient(W*.7,H*.4,0,W*.7,H*.4,W*.5);
      g.addColorStop(0,'rgba(120,40,200,.35)'); g.addColorStop(.5,'rgba(30,60,200,.15)'); g.addColorStop(1,'transparent');
      ctx.fillStyle = g; ctx.fillRect(0,0,W,H);
    }
    for (const s of items){
      s.x -= s.z*sp*.4; if (s.x<0){ s.x = W; s.y = Math.random()*H; }
      s.t += .03*sp+.01;
      const a = .4+.6*Math.abs(Math.sin(s.t));
      ctx.fillStyle = S.theme==='galaxy' ? `hsla(${s.h},90%,75%,${a})` : `rgba(255,255,255,${a})`;
      ctx.beginPath(); ctx.arc(s.x,s.y,s.z*1.6,0,6.28); ctx.fill();
    }
    if (sp>0 && Math.random()<.008*sp) shooters.push({x:Math.random()*W,y:Math.random()*H*.5,l:0});
    shooters = shooters.filter(s=>s.l<40);
    for (const s of shooters){
      s.x += 14; s.y += 7; s.l++;
      const gr = ctx.createLinearGradient(s.x,s.y,s.x-90,s.y-45);
      gr.addColorStop(0,'rgba(255,255,255,.9)'); gr.addColorStop(1,'transparent');
      ctx.strokeStyle = gr; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(s.x,s.y); ctx.lineTo(s.x-90,s.y-45); ctx.stroke();
    }
  } else if (S.theme==='matrix'){
    ctx.fillStyle = 'rgba(0,0,0,.08)'; ctx.fillRect(0,0,W,H);
    ctx.font = '16px monospace';
    items.forEach((c,i)=>{
      const ch = String.fromCharCode(0x30A0+Math.random()*96);
      ctx.fillStyle = S.accent; ctx.fillText(ch,i*16,c.y*16);
      c.y += c.s*sp; if (c.y*16>H && Math.random()>.975) c.y = 0;
    });
  } else if (S.theme==='fireflies'){
    ctx.fillStyle = '#050a08'; ctx.fillRect(0,0,W,H);
    for (const f of items){
      f.a += (Math.random()-.5)*.2; f.x += Math.cos(f.a)*sp*.6; f.y += Math.sin(f.a)*sp*.6; f.t += .03;
      if (f.x<0) f.x=W; if (f.x>W) f.x=0; if (f.y<0) f.y=H; if (f.y>H) f.y=0;
      const a = .2+.8*Math.abs(Math.sin(f.t));
      const g = ctx.createRadialGradient(f.x,f.y,0,f.x,f.y,f.r*8);
      g.addColorStop(0,`rgba(220,255,120,${a})`); g.addColorStop(1,'transparent');
      ctx.fillStyle = g; ctx.fillRect(f.x-f.r*8,f.y-f.r*8,f.r*16,f.r*16);
    }
  }
  raf = requestAnimationFrame(frame);
}

const CANVAS = ['space','galaxy','matrix','fireflies'];
function apply(){ show(); save(); }
function show(){
  cancelAnimationFrame(raf);
  document.body.className = ['aurora','sunset','ocean'].includes(S.theme) ? S.theme : '';
  document.documentElement.style.setProperty('--accent', S.accent);
  cv.style.display = CANVAS.includes(S.theme) ? 'block' : 'none';
  document.body.style.background = S.theme==='black' ? '#000' : S.theme==='custom' ? S.color : '';
  $('clock').style.display = S.clockOn ? '' : 'none';
  $('date').style.display = S.dateOn ? '' : 'none';
  $('search').style.display = S.searchOn ? '' : 'none';
  const shown = ['clock','date','search'].filter(id => $(id).style.display!=='none'); for (const id of shown) $(id).classList.toggle('last', id===shown.at(-1));
  extraApply();   // (it measures what is shown)
  if (CANVAS.includes(S.theme)){ resize(); frame(); if (away || document.hidden) cancelAnimationFrame(raf); }
  fillPanel();
}

function buildThemes(){
  const box = $('themes'); box.innerHTML = '';
  for (const k in THEMES){
    const b = document.createElement('button'); b.textContent = (en()?TEN:THEMES)[k];
    if (k===S.theme) b.className = 'on';
    b.onclick = () => { S.theme = k; apply(); };
    box.appendChild(b);
  }
}

tzt.mark('js 132');
syncPanel();
$('density').oninput = e => { S.density = +e.target.value; initF(); saveSoon(); };
$('speed').oninput = e => { S.speed = +e.target.value; saveSoon(); };
$('accent').oninput = e => { S.accent = e.target.value; apply(); };
$('color').oninput = e => { S.color = e.target.value; apply(); };
$('clockOn').onchange = e => { S.clockOn = e.target.checked; apply(); };
$('searchOn').onchange = e => { S.searchOn = e.target.checked; apply(); };
$('gear').onclick = () => { $('panel').hidden = !$('panel').hidden; fillPanel(); };
$('reset').onclick = () => {
  const was=S; S = Object.assign({}, DEF, {hidden:[],mine:[],order:[],lang:was.lang,v:2,sc3:1}); lastSrc=null; apply(); syncPanel();
  tzt.note(en()?'Reset':'رجع كل شي مثل أول',0,was);
};

/* ---- search + AI mode ---- */
/* where the AI button goes (S.aiDest). ask: an address that carries the text; Gemini has none: the text is copied for it */
const AI={
  chatgpt:{name:'ChatGPT',home:'https://chatgpt.com/',ask:t=>'https://chatgpt.com/?q='+encodeURIComponent(t)},
  gemini:{name:'Gemini',home:'https://gemini.google.com/app'},
  google:{name:'Google AI',home:'https://www.google.com/ai',ask:t=>'https://www.google.com/search?udm=50&q='+encodeURIComponent(t)},
  grok:{name:'Grok',home:'https://grok.com/',ask:t=>'https://grok.com/?q='+encodeURIComponent(t)}
};
if(!AI[S.aiDest]) S.aiDest=DEF.aiDest;
/* ---- AI Mode state: toggle button, paste an image, Enter ---- */
let aiMode=false, aiImg=null, aiThumbURL=null;
function updPh(){
  const to=AI[S.aiDest].name;
  $('q').placeholder = aiImg ? (en()?'Image ready: Enter, then Ctrl+V':'الصورة جاهزة: Enter ثم Ctrl+V')
    : aiMode ? (en()?'Ask ':'اسأل ')+to
    : (en()?'Search Google or type a URL':'ابحث في Google أو اكتب رابط');
}
function clearImg(){ aiImg=null; if(aiThumbURL){ URL.revokeObjectURL(aiThumbURL); aiThumbURL=null; } $('thumb').hidden=true; $('search').classList.remove('hasImg'); updPh(); }
function attach(f){ clearImg(); aiImg=f; aiThumbURL=URL.createObjectURL(f); $('thumbImg').src=aiThumbURL; $('thumb').hidden=false; $('search').classList.add('hasImg'); updPh(); }
function setAI(on){
  aiMode=on; if(!on) clearImg(); $('search').classList.toggle('ai',on); updPh(); sugSel=-1;
  $('q').focus(); loadRecent().then(updateSug);
}
async function toPng(f){ if(f.type==='image/png') return f; const bm=await createImageBitmap(f); const c=document.createElement('canvas'); c.width=bm.width; c.height=bm.height; c.getContext('2d').drawImage(bm,0,0); return new Promise(r=>c.toBlob(r,'image/png')); }
async function runAI(t){
  t=(t||'').trim(); const to=AI[S.aiDest];
  if(!aiImg&&t&&to.ask){ location.href=to.ask(t); return; }
  if(aiImg||t){ /* an address can't carry a picture, nor text to Gemini: copied here, pasted there */
    try{ if(aiImg) await navigator.clipboard.write([new ClipboardItem({'image/png':await toPng(aiImg)})]); else await navigator.clipboard.writeText(t);
      tzt.note(en()?'Paste it with Ctrl+V':'الصق بـ Ctrl+V'); }catch(e){} }
  location.href=to.home;
}
async function go(t){
  t=(t||'').trim();
  if (aiMode||aiImg) return runAI(t);
  const u=t&&await tzt.urlOf(t); if (u) location.href=u;   /* as in the address bar: an address, or a search */
}
$('search').onsubmit = e => { e.preventDefault(); go($('q').value); };
$('ai').addEventListener('mousedown',e=>e.preventDefault());
$('ai').onclick = () => runAI($('q').value);
/* the arrow beside it: the list of where it goes */
const aiMenu=$('aiMenu'), aiMore=$('aiMore'), aiItems=()=>[...aiMenu.children];
function showAiMenu(on,back){
  if(on) aiMenu.replaceChildren(...Object.keys(AI).map(k=>{
    const b=document.createElement('button'), i=document.createElement('i'), t=document.createElement('span');
    b.type='button'; b.className='sg'; b.tabIndex=-1; b.setAttribute('role','menuitemradio'); b.setAttribute('aria-checked',k===S.aiDest);
    i.textContent='✓'; t.textContent=AI[k].name; b.append(i,t);
    b.onclick=()=>{ S.aiDest=k; save(); setLang(); showAiMenu(false,true); };
    return b; }));
  aiMenu.hidden=!on; aiMore.setAttribute('aria-expanded',on);
  if(on) aiItems().find(b=>b.getAttribute('aria-checked')==='true').focus(); else if(back) aiMore.focus();
}
aiMore.onclick=()=>showAiMenu(aiMenu.hidden,true);
aiMore.addEventListener('keydown',e=>{ if(e.key==='ArrowDown'||e.key==='ArrowUp'){ e.preventDefault(); showAiMenu(true); } });
aiMenu.addEventListener('keydown',e=>{
  const a=aiItems(), i=a.indexOf(document.activeElement), to={ArrowDown:(i+1)%a.length,ArrowUp:(i+a.length-1)%a.length,Home:0,End:a.length-1}[e.key];
  if(to!==undefined){ e.preventDefault(); a[to].focus(); }
  else if(e.key==='Escape'){ e.preventDefault(); showAiMenu(false,true); }
});
$('aiBox').parentNode.addEventListener('focusout',e=>{ if(!aiMenu.hidden&&!aiMenu.contains(e.relatedTarget)&&e.relatedTarget!==aiMore) showAiMenu(false); });
document.addEventListener('pointerdown',e=>{ if(!aiMenu.hidden&&!aiMenu.contains(e.target)&&!aiMore.contains(e.target)) showAiMenu(false); });
addEventListener('blur',()=>{ if(!aiMenu.hidden) showAiMenu(false); });
$('thumbX').onclick = () => { clearImg(); setAI(false); };
$('q').addEventListener('paste',e=>{
  const its=(e.clipboardData&&e.clipboardData.items)||[];
  for(const it of its){ if(it.type&&it.type.startsWith('image/')){ const f=it.getAsFile(); if(f){ e.preventDefault(); attach(f); if(!aiMode) setAI(true); return; } } }
});
$('q').addEventListener('keydown', e => { if (e.key==='Enter' && (e.ctrlKey||e.metaKey)) { e.preventDefault(); runAI($('q').value); } });

/* ---- suggestions: your previous Google searches (browser history) + live Google suggestions ---- */
tzt.mark('js 215');
const sug=$('sug'); let sugItems=[], sugSel=-1, recent=[], recentAI=[], sugSeq=0, sugTimer=0;
/* a history entry -> {q, ai}: ai=true when it is an AI Mode conversation (udm=50), otherwise a normal search */
const parseG=it=>{ try{ const x=new URL(it.url); if(!/(^|\.)google\.[a-z.]+$/i.test(x.hostname)||x.pathname!=='/search') return null;
  const ai=x.searchParams.get('udm')==='50'; let q=(x.searchParams.get('q')||'').trim();
  if(!q&&ai) q=(it.title||'').replace(/^\s*(Google Search|بحث Google)\s*[-–—]\s*/i,'').replace(/\s*[-–—]\s*(Google Search|بحث Google)\s*$/i,'').trim();
  if(!q||/^(Google Search|بحث Google)$/i.test(q)) return null; return {q,ai}; }catch(e){ return null; } };
const pool=()=>aiMode?recentAI:recent;
async function loadRecent(){
  try{
    const a=await tzt.searchHistory('google.',900);
    const sS=new Set(), sA=new Set(); recent=[]; recentAI=[];
    for(const it of a.sort((x,y)=>(y.lastVisitTime||0)-(x.lastVisitTime||0))){
      const p=parseG(it); if(!p) continue; const L=p.ai?recentAI:recent, SS=p.ai?sA:sS, k=p.q.toLowerCase();
      if(SS.has(k)||L.length>=40) continue; SS.add(k); L.push(p.q);
    }
  }catch(e){ recent=[]; recentAI=[]; }
}
async function fetchSug(q){
  try{ return (await tzt.suggest(q,en()?'en':'ar'))||[]; }catch(e){ return []; }
}
function renderSug(){
  sug.innerHTML='';
  if(!sugItems.length){ sug.hidden=true; return; }
  sugItems.forEach((it,i)=>{
    const d=document.createElement('div'); d.className='sg'+(i===sugSel?' on':'');
    const ic=document.createElement('i'); ic.textContent=it.h?(aiMode?'\u2726':'\u27F2'):'\u2315';
    const t=document.createElement('span'); t.textContent=it.t; d.append(ic,t);
    d.onmousedown=e=>{ e.preventDefault(); go(it.t); };
    sug.appendChild(d);
  });
  sug.style.setProperty('--n',sugItems.length); sug.hidden=false; sug.querySelector('.on')?.scrollIntoView({block:'nearest'});
}
async function updateSug(){
  const q=$('q').value.trim(), my=++sugSeq;
  if(!q){ sugItems=pool().slice(0,8).map(t=>({t,h:1})); sugSel=-1; renderSug(); return; }
  const lq=q.toLowerCase();
  const hist=pool().filter(t=>t.toLowerCase().includes(lq)&&t.toLowerCase()!==lq).slice(0,3).map(t=>({t,h:1}));
  sugItems=hist; sugSel=-1; renderSug();
  const live=await fetchSug(q); if(my!==sugSeq) return;
  const have=new Set(hist.map(x=>x.t.toLowerCase()));
  sugItems=hist.concat(live.filter(t=>!have.has(t.toLowerCase())).slice(0,7).map(t=>({t,h:0}))); renderSug();   // (one that is chosen already stays so)
}
$('q').addEventListener('focus',()=>{ loadRecent().then(updateSug); });
$('q').addEventListener('click',()=>{ if(sug.hidden) loadRecent().then(updateSug); });
$('q').addEventListener('input',()=>{ clearTimeout(sugTimer); sugTimer=setTimeout(updateSug,60); });
$('q').addEventListener('blur',()=>{ sug.hidden=true; });
$('q').addEventListener('keydown',e=>{
  if(e.key==='Escape'){ sug.hidden=true; return; }
  if(!sugItems.length||sug.hidden) return;
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault(); const n=sugItems.length;
    sugSel=e.key==='ArrowDown'?(sugSel+1)%n:(sugSel<=0?n-1:sugSel-1); renderSug();
  } else if(e.key==='Enter'&&!e.ctrlKey&&!e.metaKey&&sugSel>=0){ e.preventDefault(); go(sugItems[sugSel].t); }
});

tzt.mark('js 270');
function tick(later){const d=new Date(),p=n=>String(n).padStart(2,'0');let h=d.getHours();if(!S.h24)h=h%12||12;
  const text=[(S.h24?p(h):h)+':'+p(d.getMinutes()),d.toLocaleDateString(en()?'en-GB':'ar-SA-u-ca-gregory-nu-latn',{weekday:'long',day:'numeric',month:'long'})];
  if(text[0]!==$('clock').textContent||text[1]!==$('date').textContent){ $('clock').textContent=text[0]; $('date').textContent=text[1]; if(!later) place(); }}
/* Where the ink of the clock and the date really is, for newtab.css: a font says how tall its capitals are, but not how far
   the digits and the Arabic letters of today's text go around them, nor how much air is beside the first and the last one.
   Every system rounds letters its own way, so the text is drawn once, unseen, and its edges are looked for. Asked again only
   when something changed: the text, a font (also one that has just arrived), a size, the window. */
const ink=document.createElement('canvas').getContext('2d',{willReadFrequently:true}), R=document.documentElement.style, known={};
tzt.mark('js 278');
function measure(el){
  const c=getComputedStyle(el), px=devicePixelRatio, text=el.textContent, font=`${c.fontWeight} ${parseFloat(c.fontSize)*px}px ${c.fontFamily}`, key=text+font+S.clockFont, set=()=>{
    ink.font=font; ink.fontStretch=el.id==='clock'&&S.clockFont==='def'?'condensed':'normal';
    ink.letterSpacing=(parseFloat(c.letterSpacing)||0)*px+'px'; ink.direction=c.direction; ink.textAlign='center'; };
  if(known[el.id]?.key===key) return known[el.id];
  set(); const m=ink.measureText(text), x=Math.ceil(m.actualBoundingBoxLeft)+2, y=Math.ceil(m.actualBoundingBoxAscent)+2,   // (roughly, with room to spare)
    w=ink.canvas.width=x+Math.ceil(m.actualBoundingBoxRight)+2, h=ink.canvas.height=y+Math.ceil(m.actualBoundingBoxDescent)+2;
  set(); ink.fillText(text,x,y); const d=ink.getImageData(0,0,w,h).data;
  // from one side inwards, to the first line of points with ink: a faint one is only partly covered
  const edge=(n,len,at)=>{ for(let k=0;k<n;k++){ let a=0; for(let i=0;i<len;i++) a=Math.max(a,d[at(k,i)*4+3]); if(a>8) return k+1-a/255; } return n/2; };
  return known[el.id]={key,up:(y-edge(h,w,(k,i)=>k*w+i))/px,down:(h-y-edge(h,w,(k,i)=>(h-1-k)*w+i))/px,left:(x-edge(w,h,(k,i)=>i*w+k))/px,right:(w-x-edge(w,h,(k,i)=>i*w+w-1-k))/px};
}
function place(){
  const px=devicePixelRatio; let above=null; R.setProperty('--snap','0px');
  // the room of the shortcuts, if there are any; in a low window a smaller clock, so that all of it has its place under them
  const taken=S.src==='off'?0:(parseFloat(R.getPropertyValue('--strip'))||56)+S.tileSize+(S.names?40:26), low=(innerHeight-taken-108-S.dateSize*.8)/1.16;
  R.setProperty('--room',taken+'px');
  for(const [id,name,size] of [['clock','--clock',Math.min(S.clock,Math.max(40,Math.floor(low)))],['date','--date',S.dateSize]]){
    const el=$(id); R.setProperty(name,size+'px'); if(el.style.display==='none') continue;
    let m=measure(el);
    const room=innerWidth-32, wide=m.left+m.right;   // (a very wide font at a very large size: smaller, so that it is not cut off)
    if(wide>room){ R.setProperty(name,Math.floor(size*room/wide)+'px'); m=measure(el); }
    el.style.setProperty('--up',m.up+'px'); el.style.setProperty('--down',m.down+'px'); el.style.setProperty('--side',(m.left-m.right)/2+'px');
    // letters stand on whole points of the screen: the lines are put there, or each would be rounded its own way
    if(above){ const far=parseFloat(getComputedStyle(above.el).marginBottom)+m.up; above.el.style.setProperty('--down',above.down+Math.round(far*px)/px-far+'px'); }
    else above={el,down:m.down};
  }
  if(above){ const line=above.el.getBoundingClientRect().bottom*px; R.setProperty('--snap',(Math.round(line)-line)/px+'px'); }
}
const fontCame=()=>{ delete known.clock; delete known.date; place(); };
tzt.mark('js 308');
addEventListener('resize',place); document.fonts.addEventListener('loadingdone',fontCame);
/* minutes are shown, so it is asked for at the start of each; and when the page is looked at again */
(function minute(){ setTimeout(()=>{ if(!document.hidden) tick(); minute(); },60010-Date.now()%60000); })();

/* ---- storage for uploaded media + font ---- */
const idb=()=>new Promise((res,rej)=>{const r=indexedDB.open('ntp',1);r.onupgradeneeded=()=>r.result.createObjectStore('f');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
async function put(key,f){const d=await idb();return new Promise(r=>{const t=d.transaction('f','readwrite');t.objectStore('f').put(f,key);t.oncomplete=()=>r(true);
  t.onabort=()=>{tzt.note(en()?'Could not save it, the disk may be full':'ما انحفظ، يمكن القرص مليان');r(false);};});}
async function get(key){const d=await idb();return new Promise(r=>{const q=d.transaction('f').objectStore('f').get(key);q.onsuccess=()=>r(q.result);q.onerror=()=>r(null);});}

/* ---- background media (uploaded or the built-in anime video) ---- */
tzt.mark('js 319');
const bgi=$('bgi'),bgv=$('bgv'),box=$('tiles');
box.addEventListener('wheel',e=>{box.scrollLeft+=en()?e.deltaY:-e.deltaY;},{passive:true});
let shownMedia=null,mediaURL,lastSrc=null;
let film='', stood=0;   // the video's address, and where it stood when it was put away (rest)
const shot=$('shot'), hold=shot.getContext('bitmaprenderer',{alpha:false}), still=()=>{ shot.style.display='none'; hold.transferFromImageBitmap(null); shot.width=shot.height=0; };   // (the picture it stood at, and away with it)
tzt.mark('js 324');
const moving=(t,m)=>{ if(m.mediaTime+.5<stood&&m.presentedFrames<30) bgv.requestVideoFrameCallback(moving); else still(); };   // (not at the frames before the place it goes on from)
function playVideo(src){ film=src; stood=0; still(); bgi.style.display='none'; bgv.src=src; bgv.style.display='block'; if(!away&&!document.hidden) bgv.play().catch(()=>{}); }
const painted=new Promise(r=>requestAnimationFrame(()=>setTimeout(r)));   // the clock and search box are on screen first
tzt.mark('js 327');
async function showMedia(kind){
  await painted; if(shownMedia!==kind) return;
  if(kind==='anime'){ playVideo('media/anime.mp4'); return; }
  const b=await get('bg'); if(!b) return;
  if(mediaURL) URL.revokeObjectURL(mediaURL); mediaURL=URL.createObjectURL(b);
  if(b.type.startsWith('video')) playVideo(mediaURL);
  else{film='';still();bgv.pause();bgv.removeAttribute('src');bgv.style.display='none';bgi.src=mediaURL;bgi.style.display='block';}
}

/* ---- fonts ---- */
let userFontLoaded=false;
tzt.mark('js 338');
async function loadUserFont(){
  if(userFontLoaded) return; const b=await get('font'); if(!b) return;
  try{ const ff=new FontFace('TztUserFont',await b.arrayBuffer()); await ff.load(); document.fonts.add(ff); userFontLoaded=true; fontCame(); }catch(e){ console.warn('font',e); }
}
const fontCss=k=>{ if(k==='sys') return S.fontName?`"${S.fontName.replace(/"/g,'')}",system-ui,sans-serif`:FONTS.def.css; return (FONTS[k]||FONTS.def).css; };
/* Google fonts: one <link> per font, injected only when used (or when a font menu is opened, to preview them), so the
   page never waits for them. Tajawal comes along: it writes the Arabic of the fonts that have none */
const gLoaded=new Set();
function loadG(k){ const f=FONTS[k]; if(!f||gLoaded.has(k)||!f.css||!f.css.includes('Tajawal')) return; gLoaded.add(k); loadG('tajawal'); if(!f.g) return;
  const l=document.createElement('link'); l.rel='stylesheet'; l.href='https://fonts.googleapis.com/css2?family='+f.g+'&display=swap'; document.head.appendChild(l); }
document.querySelectorAll('.fontSel').forEach(sel=>{ const all=()=>Object.keys(FONTS).forEach(loadG); sel.addEventListener('mousedown',all); sel.addEventListener('focus',all); });
tzt.mark('js 349');
function buildFontSelects(){
  document.querySelectorAll('.fontSel').forEach(sel=>{ const v=S[sel.id]; sel.innerHTML='';
    for(const k in FONTS){ const o=document.createElement('option'); o.value=k; o.textContent=FONTS[k][en()?'en':'ar']; if(k!=='sys'&&k!=='mine') o.style.fontFamily=FONTS[k].css; if(FONTS[k].wide) o.className='wide'; sel.appendChild(o); }
    sel.value=v; });
}
function applyFonts(){
  if(S.clockFont==='mine'||S.dateFont==='mine') loadUserFont();
  loadG(S.clockFont); loadG(S.dateFont);
  const w=k=>(FONTS[k]&&FONTS[k].w)||'';
  R.setProperty('--clockW',w(S.clockFont)); R.setProperty('--dateW',w(S.dateFont));
  R.setProperty('--clockFont',fontCss(S.clockFont)); R.setProperty('--dateFont',fontCss(S.dateFont));
  document.body.classList.toggle('plainClock',S.clockFont!=='def');
}

/* ---- shortcuts ---- */
const norm=u=>{ try{ const x=new URL(u); return x.origin+x.pathname.replace(/\/$/,'')+x.search; }catch(e){ return u; } };
const bare=u=>String(u).replace(/^([^?#]*?)\/(#|$)/,'$1$2');   // (whole; a.b/ is a.b)
const isHidden=u=>S.hidden.includes(norm(u));
/* icons: the browser gives us Chrome's own icons (and icons of sites you visited); otherwise ask Google's icon service
   (for this once: the browser keeps what it says, src/icons.js) */
let favMap={};
const fav=u=>favMap[u]||'https://www.google.com/s2/favicons?sz=64&domain_url='+encodeURIComponent(u);
async function loadFavs(node){ const urls=[]; (function walk(n){ for(const c of (n&&n.children)||[]){ if(c.url) urls.push(c.url); if(c.children) walk(c); } })(node);
  for(const m of S.mine) urls.push(m.url);
  return (await tzt.favicons(urls).catch(()=>0))||{}; }
/* ✕: the shortcut is gone for good, and its bookmark with it, wherever it is in the folders (the star goes out).
   The note offers it back: the browser puts the bookmarks in their place, and this page what it keeps itself */
async function gone(taken,change,text){
  const id=await taken, was={mine:S.mine,hidden:S.hidden}; if(id===null) return loadTiles(true);   // (a folder that is not there any more)
  change(); save(); loadTiles(true); tzt.note(text||(en()?'Deleted':'انحذف'),id,was);
}
const back=was=>{ Object.assign(S,was); if(was.theme){ syncPanel(); apply(); } else save(); loadTiles(true); };
const removeUrl=u=>gone(tzt.removeBookmarks([u]),()=>{ S.mine=S.mine.filter(m=>bare(m.url)!==bare(u)); });
/* the second press of a double click on a ✕: the next shortcut is under the mouse by then */
tzt.mark('js 383');
let cut=-1e4; const second=e=>e.detail===2&&e.timeStamp-cut<1000;
/* key: of a folder; every shortcut has its address */
function tile(title,url,fn,glyph,key=url&&norm(url),drop=url&&(()=>removeUrl(url))){
  const a=document.createElement('a'); a.className='tile'; a.href=url||'#'; a.url=url;
  const i=document.createElement('i');
  if(url){const im=document.createElement('img');im.decoding='sync'; if(box.childElementCount*(S.tileSize+2)<screen.width) im.src=fav(url); else painted.then(()=>{ im.src=fav(url); });im.alt='';im.draggable=false;
    /* icon could not load (offline, blocked): show the site's first letter instead */
    im.onerror=()=>{ let h=''; try{ h=new URL(url).hostname.replace(/^www\./,''); }catch(e){} i.textContent=([...(title||h).trim()][0]||'?').toUpperCase(); i.classList.add('letter'); };
    i.appendChild(im);} else i.textContent=glyph;
  /* drag-to-reorder: every real shortcut / folder has a key; the "Back" tile has none and stays first */
  if(key){ a.dataset.key=key; a.draggable=true; }
  const sp=document.createElement('span'); sp.textContent=title||url; a.title=(title||'')+(url?'\n'+url:''); a.append(i,sp);
  a.onclick=e=>{ if(fn||second(e)) e.preventDefault(); if(fn&&!second(e)) fn(); }; if(fn) a.onauxclick=e=>e.preventDefault();
  if(drop){ const x=document.createElement('b'); x.className='x'; x.textContent='✕'; x.title=en()?'Delete':'حذف'; x.draggable=false;
    x.onclick=e=>{ e.preventDefault(); e.stopPropagation(); if(!second(e)){ cut=e.timeStamp; drop(); } }; a.appendChild(x); }
  return a;
}
/* apply the saved order (S.order = list of keys). Keys not in the list keep their natural order after the known ones */
function orderTiles(){
  const idx=k=>{ const i=S.order.indexOf(k); return i<0?1e9:i; };
  const els=[...box.children], fixed=els.filter(e=>!e.dataset.key), mv=els.filter(e=>e.dataset.key);
  mv.sort((a,b)=>idx(a.dataset.key)-idx(b.dataset.key));
  box.replaceChildren(...fixed,...mv);
}
let dragEl=null, dragAt=null;   // dragAt: what came after it
box.addEventListener('dragstart',e=>{
  const t=e.target.closest&&e.target.closest('.tile');
  if(!t||!t.dataset.key){ e.preventDefault(); return; }
  dragEl=t; dragAt=t.nextSibling; e.dataTransfer.effectAllowed='move'; try{ e.dataTransfer.setData('text/plain',t.dataset.key); }catch(err){}
  setTimeout(()=>t.classList.add('drag'),0);
});
box.addEventListener('dragover',e=>{
  if(!dragEl) return; e.preventDefault(); e.dataTransfer.dropEffect='move';
  const t=e.target.closest&&e.target.closest('.tile'); if(!t||t===dragEl||!t.dataset.key) return;
  const r=t.getBoundingClientRect(), rtl=getComputedStyle(box).direction==='rtl', mid=r.left+r.width/2;
  const before=rtl?e.clientX>mid:e.clientX<mid;
  box.insertBefore(dragEl,before?t:t.nextSibling);
});
box.addEventListener('dragend',e=>{
  if(!dragEl) return; dragEl.classList.remove('drag');
  const t=dragEl; dragEl=null;
  if(e.dataTransfer.dropEffect==='none'){ if(t.parentNode===box) box.insertBefore(t,dragAt); return; }   /* given up (Escape) */
  const vis=[...box.querySelectorAll('.tile[data-key]')].map(t=>t.dataset.key);
  S.order=vis.concat(S.order.filter(k=>!vis.includes(k))); save();
});
/* never let a dropped tile navigate the page */
document.addEventListener('dragover',e=>{ if(dragEl) e.preventDefault(); });
document.addEventListener('drop',e=>{ if(dragEl) e.preventDefault(); });
tzt.mark('js 431');
let bmNode=null,bmStack=[];
function showBM(node,stack){
  bmNode=node; bmStack=stack; box.innerHTML='';
  if(stack.length) box.append(tile(en()?'Back':'رجوع',null,()=>showBM(stack[stack.length-1],stack.slice(0,-1)),'↩'));
  else S.mine.forEach(m=>box.append(tile(m.title,m.url)));
  let n=0; const all=node.children||[], way=[...stack,node], keys=new Set();
  for(const c of all){ if(n>=S.maxTiles) break;
    if(c.url){ if(isHidden(c.url)) continue; box.append(tile(c.title,c.url)); n++; }
    else { let key='f:'+c.title; while(keys.has(key)) key+='+'; keys.add(key);   // (folders may have one name)
      box.append(tile(c.title,null,()=>showBM(c,way),'📁',key,()=>gone(tzt.removeFolder([...way.slice(1).map((f,i)=>way[i].children.indexOf(f)),all.indexOf(c)],c.title),()=>{}))); n++; } }
  orderTiles();
}
/* renderTiles = cheap (no browser calls, no panel list): used while dragging the count slider */
let srcCache=null, tseq=0, drawn='';
const renderTiles=bar=>showBM(bar,[]);
/* the row, from the bookmarks and the icons there are. stay: in the folder that is open. Nothing is touched when nothing changed */
function draw(bar,icons,stay){
  const was=favMap, key=JSON.stringify([bar,S.mine,S.hidden,S.order,S.maxTiles,S.lang]); favMap=icons; srcCache=bar;
  if(key===drawn&&(stay||!bmStack.length)&&!box.querySelector('.letter')&&[...box.children].every(t=>was[t.url]===icons[t.url])) return;
  // (two folders may have one name: the first or the second of them)
  const named=(n,t)=>(n.children||[]).filter(c=>c.children&&c.title===t), way=[...bmStack,bmNode];
  const open=stay&&bmStack.length?way.slice(1).map((n,i)=>[n.title,named(way[i],n.title).indexOf(n)]):[];
  drawn=key; $('maxTiles').max=Math.max(1,(bar.children||[]).length); $('maxTiles').value=S.maxTiles; renderTiles(bar);
  for(const [name,i] of open){ const c=named(bmNode,name)[i]; if(!c) break; showBM(c,[...bmStack,bmNode]); }
}
async function loadTiles(stay){
  const my=++tseq; buildList();
  if(S.src==='off'){ box.innerHTML=''; srcCache=null; drawn=''; return; }
  const bar=(await tzt.getBookmarks().catch(()=>0))||{children:[]}, icons=await loadFavs(bar); if(my===tseq) draw(bar,icons,stay);
}
/* the first picture has the shortcuts in it, with their icons and in their place: these are here already, the rest (the icons
   inside the folders) comes after it. An icon that is still being loaded is waited for, a moment at most */
function firstTiles(){
  const f=S.src!=='off'&&tzt.first; if(!f) return loadTiles();
  R.setProperty('--strip',f[1]+'px'); buildList(); draw(...JSON.parse(f[0])); painted.then(()=>loadTiles(true));
  const late=[...box.querySelectorAll('img[src^=data]')].filter(i=>!i.complete), b=document.body.style; if(!late.length) return;
  b.visibility='hidden'; Promise.race([Promise.all(late.map(i=>i.decode().catch(()=>{}))),new Promise(r=>setTimeout(r,150))]).then(()=>{ b.visibility=''; });
}
/* what ✕ had only hidden, before it deleted: it stays hidden until one of these two is pressed */
function buildList(){
  const n=S.hidden.length; $('scOld').hidden=!n; if(!n) return;
  $('scRestore').textContent=(en()?'Restore deleted':'إرجاع المحذوفة')+' ('+n+')'; $('scGone').textContent=en()?'Delete for good':'حذفها نهائياً';
}
$('scRestore').onclick=()=>{ S.hidden=[]; save(); loadTiles(); };
$('scGone').onclick=async()=>{
  const at={}; (function walk(n){ for(const c of (n&&n.children)||[]){ if(c.url&&isHidden(c.url)) (at[norm(c.url)]||=[]).push(c.url); walk(c); } })(await tzt.getBookmarks());
  // (it hid every part of a page at once: which one was meant is not known)
  const all=Object.values(at), sure=all.filter(l=>new Set(l.map(bare)).size===1);
  gone(tzt.removeBookmarks(sure.flat()),()=>{ S.hidden=[]; },sure.length<all.length&&(en()?'Some are back: press ✕ on what should go':'بعضها رجع: اضغط ✕ على اللي تبي تحذفه'));
};
tzt.mark('js 481');
tzt.onUndo(back);
tzt.onBookmarks(()=>{ if(!document.hidden) loadTiles(true); });

function extraApply(){
  $('shiftX').value=S.shiftX; $('shiftY').value=S.shiftY; $('clockOp').value=S.clockOp; $('dateOp').value=S.dateOp;
  $('clockSize').value=S.clock; $('dateSize').value=S.dateSize; $('lang').value=S.lang; $('dateOn').checked=S.dateOn;
  $('h24').checked=S.h24; $('dimR').value=S.dim; $('src').value=S.src;
  $('maxTiles').value=S.maxTiles; $('tileSize').value=S.tileSize; $('names').checked=S.names; $('fontName').value=S.fontName;
  box.classList.toggle('names',S.names);
  applyFonts(); setLang(true); cssVars();   // (the clock and the date are measured once, at the end)
  const kind=S.theme==='media'?'media'+(S.pic||''):S.theme==='anime'?'anime':null;
  $('bgm').style.display=kind?'block':'none';
  if(kind&&shownMedia!==kind){ shownMedia=kind; showMedia(kind); }
  if(!kind&&shownMedia){ shownMedia=null; film=''; still(); bgv.removeAttribute('src'); bgv.load(); }
  if(S.src!==lastSrc){ const was=lastSrc; lastSrc=S.src; if(was) loadTiles(); else firstTiles(); }
}
/* sliders: only touch what changed (one update per frame, save a moment later) instead of rebuilding the whole page */
let _saveT=0; const saveSoon=()=>{ clearTimeout(_saveT); _saveT=setTimeout(save,250); };
tzt.mark('js 499');
addEventListener('pagehide',save); document.addEventListener('visibilitychange',()=>{ if(document.hidden) save(); });
const perFrame=fn=>{ let r=0; return ()=>{ if(r) return; r=requestAnimationFrame(()=>{ r=0; fn(); }); }; };
function cssVars(){
  R.setProperty('--tile',S.tileSize+'px'); R.setProperty('--shiftX',S.shiftX+'px'); R.setProperty('--shiftY',S.shiftY+'px'); place();
  R.setProperty('--clockOp',S.clockOp/100); R.setProperty('--dateOp',S.dateOp/100);
  const kind=S.theme==='media'?'media':S.theme==='anime'?'anime':null;
  $('dim').style.opacity=(kind==='anime'?Math.min(S.dim,60):S.dim)/100;
}
const cssVarsF=perFrame(cssVars), tilesF=perFrame(()=>{ if(srcCache&&S.src!=='off') renderTiles(srcCache); else loadTiles(); }), initF=perFrame(init);
$('clockSize').oninput=e=>{S.clock=+e.target.value;cssVarsF();saveSoon();};
$('dateSize').oninput=e=>{S.dateSize=+e.target.value;cssVarsF();saveSoon();};
$('shiftX').oninput=e=>{S.shiftX=+e.target.value;cssVarsF();saveSoon();};
$('shiftY').oninput=e=>{S.shiftY=+e.target.value;cssVarsF();saveSoon();};
$('clockFont').onchange=e=>{S.clockFont=e.target.value;apply();};
$('dateFont').onchange=e=>{S.dateFont=e.target.value;apply();};
$('fontName').onchange=e=>{S.fontName=e.target.value.trim(); if(S.fontName){ if(S.clockFont!=='sys'&&S.dateFont!=='sys'){S.clockFont='sys';S.dateFont='sys';} } apply();};
$('fontFile').onchange=async e=>{const f=e.target.files[0];if(!f||!await put('font',f))return;forgetFont();
  S.clockFont='mine';S.dateFont='mine';apply();};
$('h24').onchange=e=>{S.h24=e.target.checked;apply();tick();};
$('clockOp').oninput=e=>{S.clockOp=+e.target.value;cssVarsF();saveSoon();};
$('dateOp').oninput=e=>{S.dateOp=+e.target.value;cssVarsF();saveSoon();};
$('dimR').oninput=e=>{S.dim=+e.target.value;cssVarsF();saveSoon();};
$('src').onchange=e=>{S.src=e.target.value;apply();};
$('maxTiles').oninput=e=>{S.maxTiles=(+e.target.value>=+e.target.max)?999:+e.target.value;tilesF();saveSoon();};
$('tileSize').oninput=e=>{S.tileSize=+e.target.value;cssVarsF();saveSoon();};
$('names').onchange=e=>{S.names=e.target.checked;apply();};
$('file').onchange=async e=>{const f=e.target.files[0];if(!f||!await put('bg',f))return;S.theme='media';S.pic=Date.now();apply();};   // (pic: the other new tab pages see that it is another one)

const EN={'الثيم':'Theme','⬆ ارفع صورة أو فيديو متحرك':'⬆ Upload animated image / video','تعتيم الصورة':'Background dim','عدد النجوم / الكثافة':'Stars / density','السرعة':'Speed','حجم الساعة':'Clock size','لون التمييز':'Accent color','لون الخلفية (لون مخصص)':'Background (custom color)','الاختصارات':'Shortcuts','شريط المفضلة':'Bookmarks bar','إخفاء':'Hidden','إظهار الساعة':'Show clock','إظهار التاريخ':'Show date','نظام 24 ساعة':'24-hour clock','إظهار البحث':'Show search','إعادة الضبط':'Reset',
 'الساعة والتاريخ':'Clock & date','حجم التاريخ':'Date size','شفافية الساعة':'Clock opacity','شفافية التاريخ':'Date opacity','إزاحة أفقية (محاذاة مع الشريط العلوي)':'Horizontal offset (align with top bar)','إزاحة عمودية':'Vertical offset','خط الساعة':'Clock font','خط التاريخ':'Date font','⬆ ارفع خطك (TTF / OTF / WOFF)':'⬆ Upload your font (TTF / OTF / WOFF)','أو اكتب اسم خط من جهازك':'Or type a font installed on your PC',
 'المصدر':'Source','عدد الاختصارات':'Number of shortcuts','حجم الأيقونات':'Icon size','إظهار الأسماء':'Show names'};
/* what is in the settings panel: filled in when it is open (an entry per font, twice) */
tzt.mark('js 531');
tzt.mark('js 531');
function fillPanel(){
  if($('panel').hidden) return;
  buildThemes(); buildFontSelects();
  const w=document.createTreeWalker($('panel'),NodeFilter.SHOW_TEXT);
  for(let n;n=w.nextNode();){ if(n.parentNode.closest('#themes,.fontSel,#scOld'))continue; if(!n.nodeValue.trim())continue; if(n._ar===undefined)n._ar=n.nodeValue; const a=n._ar.trim(); n.nodeValue=en()?n._ar.replace(a,EN[a]||a):n._ar; }
}
function setLang(later){
  $('panel').dir=en()?'ltr':'rtl'; updPh();
  const to=AI[S.aiDest].name; $('ai').textContent='✦ '+to; $('ai').title=en()?`Ask ${to} (Ctrl+Enter)`:`اسأل ${to} (Ctrl+Enter)`;
  $('aiMore').title=en()?'Where the AI button goes':'وجهة زر الـ AI'; $('aiMore').setAttribute('aria-label',$('aiMore').title); $('thumbX').title=en()?'Remove the picture':'إزالة الصورة'; showAiMenu(false);
  $('fontName').placeholder='Segoe UI'; $('gear').title=en()?'Customize':'تخصيص';
  document.title=en()?'New tab':'تبويب جديد';
  document.documentElement.lang=S.lang; document.documentElement.dir=en()?'ltr':'rtl'; tick(later);
}
$('lang').onchange=e=>{S.lang=e.target.value;try{tzt.setLang(S.lang);}catch(err){}apply();if(S.src!=='off')loadTiles();};
/* the new tab pages share their settings: what another one has written is taken over
   (shown, not saved: two pages in sight would answer each other without end) */
tzt.mark('js 548');
let stale=false;
function take(){ stale=false; syncPanel(); show(); if(S.src!=='off') loadTiles(true); }
const takeF=perFrame(take);
addEventListener('storage',e=>{ if(e.key!=='ntp'||!e.newValue) return; S=JSON.parse(e.newValue); if(document.hidden) stale=true; else takeF(); });
/* the browser keeps one language for the toolbar and this page */
try{ tzt.onLang(l=>{ if(l!==S.lang){ S.lang=l; apply(); } }); }catch(e){}
$('dateOn').onchange=e=>{S.dateOn=e.target.checked;apply();};

apply();
/* ---- one-time import of the Black Chrome look from Chrome ---- */
tzt.mark('js 558');
function forgetFont(){ userFontLoaded=false; try{ document.fonts.forEach(ff=>{ if(ff.family==='TztUserFont') document.fonts.delete(ff); }); }catch(err){} }
function syncPanel(){
  $('density').value=S.density; $('speed').value=S.speed; $('accent').value=S.accent;
  $('color').value=S.color; $('clockOn').checked=S.clockOn; $('searchOn').checked=S.searchOn;
}
tzt.mark('js 563');
async function takeImport(){
  let imp=null; try{ imp=await tzt.takeImport(); }catch(e){}
  if(imp&&imp.undo) back(imp.undo);
  if(!imp||!imp.settings) return;
  const b=imp.blobs||{};
  if(b.font&&b.font.data){ await put('font',new Blob([b.font.data],{type:b.font.type})); forgetFont(); }
  if(b.bg&&b.bg.data){ await put('bg',new Blob([b.bg.data],{type:b.bg.type})); }
  const lang=S.lang;
  S=Object.assign({},DEF,imp.settings,{shiftX:0,shiftY:0,lang});
  for(const k in DEF) if(S[k]===undefined) S[k]=Array.isArray(DEF[k])?[]:DEF[k];
  shownMedia=null; lastSrc=null; save(); syncPanel(); apply();
}
takeImport();
/* a new tab nobody looks at stops its video and its moving background: it is hidden, or for a minute nobody has touched
   the mouse or the keyboard, in this program or another. With the first touch they go on from where they were */
tzt.mark('js 578');
const AWAY=60; let asking=0, storing=0;
function rest(){
  cancelAnimationFrame(raf); raf=0; try{ bgv.pause(); }catch(e){} document.documentElement.classList.add('rest');
  clearTimeout(storing); storing=setTimeout(putAway,8000);
}
/* a video that stands still keeps some 100 MB of pictures ready: a while later it is let go, with the one it stood at in its place.
   (Its bytes are copied: where there is no graphics card every other way leaves 12 MB behind in this process each time. A video
   that is turned or stretched when it plays has other bytes than what is shown. And the picture is as large as it is shown: one
   that is scaled again looks different from the video.) */
async function putAway(){
  if(!film||!bgv.getAttribute('src')||bgv.readyState<2) return;
  const src=film, W=bgv.videoWidth, H=bgv.videoHeight, by=Math.min(1,Math.max(innerWidth/W,innerHeight/H)*devicePixelRatio); let from=bgv, f, bytes;
  try{
    f=new VideoFrame(bgv); const v=f.visibleRect;
    if(v.width===W&&v.height===H&&!f.rotation&&!f.flip){ bytes=new Uint8ClampedArray(W*H*4); await f.copyTo(bytes,{format:'RGBA'}); from=new ImageData(bytes,W,H); }
  }catch(e){} finally{ if(f) f.close(); }
  if(!bgv.getAttribute('src')) return;
  const b=await createImageBitmap(from,{resizeWidth:Math.round(W*by),resizeHeight:Math.round(H*by),resizeQuality:'low'});
  if(bytes) bytes.buffer.transfer(0);   // (12 MB, given back now: a page that rests does not tidy up by itself for long)
  if(film===src&&bgv.paused&&(away||document.hidden)){
    shot.width=b.width; shot.height=b.height; hold.transferFromImageBitmap(b);   // (handed over: drawn, it would be there twice)
    shot.style.display='block'; stood=bgv.currentTime; bgv.removeAttribute('src'); bgv.load(); setTimeout(tzt.tidy,2000);
  }
  b.close();
}
function goOn(touched){
  clearTimeout(asking); if(document.hidden) return; away=false; tick(); document.documentElement.classList.remove('rest');
  if(touched) asking=setTimeout(present,AWAY*1000); else present();
  if(CANVAS.includes(S.theme)){ cancelAnimationFrame(raf); frame(); }
  clearTimeout(storing); if(!film) return;
  if(!bgv.getAttribute('src')){ bgv.src=film; bgv.currentTime=stood; bgv.requestVideoFrameCallback(moving); }
  bgv.play().catch(()=>{});
}
tzt.mark('js 611');
async function present(){
  clearTimeout(asking); const s=await tzt.idle(); clearTimeout(asking); if(document.hidden||away) return;
  if(s<AWAY){ asking=setTimeout(present,(AWAY-s)*1000); return; }
  away=true; rest(); tzt.back().then(()=>{ if(away) goOn(true); });
}
document.addEventListener('visibilitychange',()=>{ if(document.hidden) rest(); else goOn(); });
tzt.mark('js 617');
for(const ev of ['pointermove','keydown','pointerdown','wheel']) addEventListener(ev,e=>{ if(away&&(ev!=='pointermove'||e.movementX||e.movementY)) goOn(true); },{capture:true,passive:true});
if(document.hidden) rest(); else present();
/* the toolbar grows when the tabs row shows: keep the shortcuts bar just under it */
try{ tzt.onStrip(h=>{R.setProperty('--strip',h+'px'); place();}); }catch(e){}
try{ tzt.onImportReady(takeImport); }catch(e){}
tzt.mark('js 622');
try{ tzt.getLang().then(l=>{ if(l&&l!==S.lang){ S.lang=l; apply(); } }); }catch(e){}
/* the new tab gets a fresh page each time; refresh shortcuts when you come back to it */
document.addEventListener('visibilitychange',()=>{ if(document.hidden) return; if(stale) take(); else if(S.src!=='off') loadTiles(true); });

tzt.mark('js end');