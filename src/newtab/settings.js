'use strict';
/* 3zt://settings - everything in one tidy page, grouped into sections */
let S = null, cur = location.hash.slice(1) || 'general';

const ICO = {
  general: '<path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  perf: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
  privacy: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  youtube: '<rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 5 3-5 3z"/>',
  ext: '<path d="M14 4h-4v3a2 2 0 1 1-4 0V4H3v7h3a2 2 0 1 1 0 4H3v6h7v-3a2 2 0 1 1 4 0v3h7v-6h-3a2 2 0 1 1 0-4h3V4z"/>',
  downloads: '<path d="M12 3v12m0 0-5-5m5 5 5-5M4 21h16"/>',
  import: '<path d="M4 4h16v16H4z"/><path d="M9 12h6m-3-3v6"/>',
  about: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-5m0-3h.01"/>'
};
const SECTIONS = () => [
  ['general', L('عام', 'General')], ['perf', L('الأداء والسرعة', 'Speed & performance')], ['privacy', L('الإعلانات والخصوصية', 'Ads & privacy')],
  ['youtube', L('يوتيوب وتويتش', 'YouTube & Twitch')], ['ext', L('الإضافات', 'Extensions')], ['downloads', L('التنزيلات', 'Downloads')],
  ['import', L('الاستيراد من كروم', 'Import from Chrome')], ['about', L('حول المتصفح', 'About')]
];

const sw = (on, attrs) => `<button class="sw${on ? ' on' : ''}" ${attrs} role="switch" aria-checked="${!!on}"></button>`;
const row = (t, d, ctl, cls = '') => `<div class="row ${cls}"${cls.endsWith('dis') ? ' inert' : ''}><div class="tx"><div class="t">${t}</div>${d ? `<div class="d">${d}</div>` : ''}</div>${ctl || ''}</div>`;
// a group that opens with an arrow: header row (with its own switch if given) + hidden sub-options
const open = new Set((() => { try { return JSON.parse(localStorage.getItem('tztSetOpen') || '[]'); } catch (e) { return []; } })());
const group = (id, t, d, ctl, body, count) => `<div class="grp${open.has(id) ? ' open' : ''}">
  <div class="row gh" data-grp="${id}" role="button" tabindex="0" aria-expanded="${open.has(id)}"><span class="arr"><svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></span>
    <div class="tx"><div class="t">${t}${count != null ? ` <span class="cnt">${count}</span>` : ''}</div>${d ? `<div class="d">${d}</div>` : ''}</div>${ctl || ''}</div>
  <div class="gb">${body}</div></div>`;
const card = (id, title, body) => `<section id="s-${id}"><h2>${title}</h2><div class="card">${body}</div></section>`;

const YT_CLEAN = [
  ['shorts', 'إخفاء الشورتس', 'Hide Shorts', 'من الصفحة الرئيسية والقائمة والمقترحات', 'From home, the menu and suggestions'],
  ['comments', 'إخفاء التعليقات', 'Hide comments'], ['related', 'إخفاء الفيديوهات المقترحة جنب الفيديو', 'Hide related videos'],
  ['cards', 'إخفاء البطاقات اللي تطلع آخر الفيديو', 'Hide end-screen cards'], ['autoplay', 'إيقاف التشغيل التلقائي للفيديو التالي', 'Turn off autoplay'],
  ['home', 'إخفاء فيديوهات الصفحة الرئيسية', 'Hide the home feed'], ['liveChat', 'إخفاء دردشة البث المباشر', 'Hide live chat'],
  ['notifications', 'إخفاء زر الإشعارات', 'Hide notifications'], ['subscribe', 'إخفاء زر الاشتراك', 'Hide subscribe button'],
  ['likes', 'إخفاء الإعجابات', 'Hide likes'], ['views', 'إخفاء عدد المشاهدات', 'Hide view counts'],
  ['trends', 'إخفاء "استكشاف" و"الرائج"', 'Hide Explore & Trending'], ['playables', 'إخفاء الألعاب (Playables)', 'Hide Playables'],
  ['subscriptions', 'إخفاء الاشتراكات من القائمة', 'Hide subscriptions in the menu'],
  ['blur', 'تغبيش الصور المصغرة', 'Blur thumbnails'], ['thumbs', 'إخفاء الصور المصغرة', 'Hide thumbnails'],
  ['gray', 'يوتيوب بالأبيض والأسود', 'Black & white YouTube'], ['clean', 'الوضع النظيف (الفيديو بس)', 'Clean mode (video only)']
];
const PNAME = {
  camera: ['الكاميرا', 'Camera'], microphone: ['المايك', 'Microphone'], geolocation: ['موقعك', 'Location'], notifications: ['الإشعارات', 'Notifications'],
  'clipboard-read': ['قراءة الحافظة', 'Read the clipboard'], midi: ['أجهزة MIDI', 'MIDI devices'], 'window-management': ['أماكن النوافذ والشاشات', 'Window placement'],
  'idle-detection': ['معرفة إذا كنت بعيد عن الجهاز', 'Know when you are away'], usb: ['جهاز USB', 'USB device'], hid: ['جهاز HID', 'HID device'], serial: ['منفذ تسلسلي', 'Serial port'], screen: ['مشاركة الشاشة', 'Share your screen'],
  'local-fonts': ['الخطوط اللي في جهازك', 'The fonts of your computer'], files: ['تعديل ملفات عندك', 'Change files of yours']
};
const SB = [
  ['sponsor', 'إعلانات داخل الفيديو (رعاية)', 'Sponsors'], ['selfpromo', 'ترويج صاحب القناة لنفسه', 'Self-promotion'],
  ['interaction', 'طلب لايك واشتراك', 'Like/subscribe reminders'], ['intro', 'المقدمة', 'Intro'], ['outro', 'الخاتمة', 'Outro / end cards'],
  ['preview', 'ملخص أول الفيديو', 'Preview / recap'], ['filler', 'كلام جانبي وحشو', 'Filler / tangents'], ['music_offtopic', 'أجزاء بدون موسيقى (في الأغاني)', 'Non-music parts in music videos']
];

// (which control it is, whatever its state)
const same = e => JSON.stringify(e.dataset).replace(/allow|block/g, '');
function render() {
  if (!S) return;
  const at = document.activeElement && same(document.activeElement);   // the keyboard stays on the control it was on
  setLang(S.lang);
  document.title = L('الإعدادات', 'Settings');
  $('nav').innerHTML = `<h1>${L('الإعدادات', 'Settings')}</h1>` + SECTIONS().map(([id, name]) =>
    `<button data-nav="${id}" title="${name}" class="${cur === id ? 'on' : ''}"><svg viewBox="0 0 24 24">${ICO[id]}</svg><span>${name}</span></button>`).join('');
  const restart = need => need ? `<div class="note"><span>${L('يحتاج إعادة تشغيل المتصفح عشان يتطبق.', 'Restart the browser to apply this.')}</span><button class="pri" data-act="relaunch">${L('أعد التشغيل', 'Restart')}</button></div>` : '';
  const fast = S.perfMode === 'fast';
  const sec = {};
  sec.general = card('general', L('عام', 'General'),
    row(L('اللغة', 'Language'), '', `<div class="seg"><button class="${lang === 'ar' ? 'on' : ''}" data-set="lang" data-v="ar">عربي</button><button class="${lang === 'en' ? 'on' : ''}" data-set="lang" data-v="en">English</button></div>`) +
    row(L('مكان أزرار النافذة', 'Window buttons'), L('التصغير والتكبير والإغلاق. «تلقائي»: يسار مع العربي ويمين مع الإنجليزي.', 'Minimize, maximize and close. Automatic: left in Arabic, right in English.'),
      `<div class="seg">${[['auto', L('تلقائي', 'Automatic')], ['left', L('يسار', 'Left')], ['right', L('يمين', 'Right')]].map(([v, l]) => `<button class="${S.winSide === v ? 'on' : ''}" data-set="winSide" data-v="${v}">${l}</button>`).join('')}</div>`) +
    row(L('ارتفاع أزرار النافذة', 'Height of the window buttons'), L('حرّكه عشان تنزّل الأزرار أو ترفعها داخل الشريط.', 'Move it to lower or raise the buttons inside the bar.'),
      `<input type="range" data-range="winY" min="-4" max="54" value="${S.winY}" aria-label="${L('ارتفاع أزرار النافذة', 'Height of the window buttons')}"><button data-set="winY" data-v="0">${L('الافتراضي', 'Default')}</button>`) +
    (S.canDefault ? row(L('المتصفح الافتراضي', 'Default browser'), L('أي رابط تضغطه برا المتصفح (ديسكورد مثلاً) يفتح هنا.', 'Links you click outside the browser open here.'),
      S.isDefault ? `<span class="muted">✓ ${L('هو الافتراضي', 'It is the default')}</span>` : `<button class="pri" data-act="makeDefault">${L('خلّه الافتراضي', 'Make default')}</button>`) : '') +
    row(L('كل المواقع داكنة', 'Dark mode for every site'), L('المواقع اللي فيها وضع داكن تستخدمه، والباقي يتحول داكن تلقائياً (الصور والفيديو تبقى زي ما هي). ما فيه شاشة بيضاء وقت التحميل.', 'Sites with a dark design use it; the rest are darkened automatically (photos and video stay as they are). No white flash while loading.'), sw(S.darkPages, 'data-tog="darkPages"')) +
    restart(S.darkPages !== S.darkPagesActive) +
    row(L('خط ثمانية لكل المواقع', 'Thmanyah font on every site'), L('يحط خط ثمانية على نصوص المواقع (يوتيوب، قوقل، إكس…). الأيقونات تبقى زي ما هي، ولو موقع تخرب طفّه. يحتاج خط ثمانية مثبّت على الويندوز.', 'Puts the Thmanyah font on website text (YouTube, Google, X…). Icons keep their own font; turn it off if a site breaks. Needs the Thmanyah font installed on Windows.'), sw(S.siteFont, 'data-tog="siteFont"')) +
    row(L('رجّع تبويباتي لما أفتح المتصفح', 'Restore my tabs on start'), '', sw(S.restoreTabs, 'data-tog="restoreTabs"')) +
    row(L('وضع القراءة', 'Reader view'), L('زر كتاب في شريط العنوان يطلع في صفحات المقالات: يعرض المقال بخط مريح بدون إعلانات ولا زحمة.', 'A book button in the address bar on article pages: shows just the article, in a comfortable font, without ads or clutter.'), sw(S.reader, 'data-tog="reader"')) +
    row(L('صورة داخل صورة', 'Picture in picture'), L('Alt+P أو الزر اليمين على الفيديو: الفيديو يطلع في نافذة صغيرة فوق كل شي، وتقدر تحركها وتكبّرها وتحفظ مكانها. Alt+P مرة ثانية يرجّعه للصفحة.', 'Alt+P, or right-click the video: it moves to a small window above everything that you can move and resize, and it keeps its place. Alt+P again brings it back.'), '') +
    row(L('أعلى جودة في تيك توك وإنستقرام', 'Highest quality on TikTok and Instagram'), L('المقاطع تشتغل بأعلى جودة يرسلها الموقع بدل الجودة اللي يختارها هو. لو موقع منهم تخرب فيه المقاطع طفّه.', 'Videos play in the highest quality the site sends instead of the one it picks itself. Turn it off if videos break on one of them.'), sw(S.hqVideo, 'data-tog="hqVideo"')) +
    row(L('شكل تيك توك وإنستقرام', 'TikTok and Instagram layout'), L('أزرار اللايك والتعليق والمشاركة والوصف تصير داخل الفيديو ومخفية، وتطلعها بزر العين على طرف الفيديو. والأسهم على يسار الفيديو. يتطبق لما تفتح الصفحة من جديد.', 'The like, comment and share buttons and the caption move inside the video, hidden until you press the eye button on its edge; the arrows sit on its left edge. Applies when the page is opened again.'), sw(S.socialView, 'data-tog="socialView"')) +
    row(L('كلمات السر', 'Passwords'), L('عرض واستيراد كلمات السر المحفوظة.', 'View and import saved passwords.'), `<button data-open="passwords">${L('فتح', 'Open')}</button>`) +
    row(L('السجل', 'History'), '', `<button data-open="history">${L('فتح', 'Open')}</button>`));
  sec.perf = card('perf', L('الأداء والسرعة', 'Speed & performance'),
    `<div class="modes">
      <button class="mode${!fast ? ' on' : ''}" data-set="perfMode" data-v="normal"><b>${L('عادي', 'Normal')}</b><span>${L('متوازن: سريع وخفيف على الرام. التبويبات اللي ما تستخدمها تنام وتفضّي الذاكرة.', 'Balanced: fast and light on RAM. Tabs you are not using sleep to free memory.')}</span></button>
      <button class="mode${fast ? ' on' : ''}" data-set="perfMode" data-v="fast"><b>${L('تصفح سريع جداً ⚡', 'Very fast ⚡')}</b><span>${L('السرعة أول شي: الروابط تتحمّل قبل ما تضغط حتى وأنت على البطارية، التبويبات ما تنام، والتنزيل بأكثر من اتصال. ياخذ رام ومعالج أكثر.', 'Speed first: links load before you click them on battery too, tabs never sleep, downloads use several connections. Uses more RAM and CPU.')}</span></button>
    </div>` + restart(S.perfMode !== S.perfActive) +
    row(L('توفير الذاكرة (دقايق)', 'Memory saver (minutes)'), fast ? L('طافي في وضع التصفح السريع جداً.', 'Off in very fast mode.') : L('التبويبات اللي ما فتحتها من هالمدة تنام.', 'Tabs you have not opened for this long go to sleep.'),
      `<div class="seg">${[[0, L('إيقاف', 'Off')], [5, '5'], [15, '15'], [30, '30'], [60, '60']].map(([v, l]) => `<button class="${S.memorySaverMin === v ? 'on' : ''}" data-set="memorySaverMin" data-v="${v}">${l}</button>`).join('')}</div>`, fast ? 'dis' : '') +
    row(L('تسريع الأجهزة (كرت الشاشة)', 'Hardware acceleration (GPU)'), L('يخلي الفيديو والصفحات أنعم. طفّه بس لو فيه مشاكل في الشاشة.', 'Smoother video and pages. Turn off only if you see display problems.'), sw(S.hwAccel, 'data-tog="hwAccel"')) +
    restart(S.hwAccel !== S.hwAccelActive) +
    row(L('مدير المهام', 'Task manager'), L('شوف كل تبويب وإضافة كم ياخذ رام ومعالج. (Shift+Esc)', 'See how much RAM and CPU each tab and extension uses. (Shift+Esc)'), `<button data-open="tasks">${L('فتح', 'Open')}</button>`));
  sec.privacy = card('privacy', L('الإعلانات والخصوصية', 'Ads & privacy'),
    row(L('مانع الإعلانات والمتتبعات', 'Ad and tracker blocker'), `${L('المحظور من البداية:', 'Blocked so far:')} ${Number(S.blockedTotal).toLocaleString('en')} · ${L('القواعد:', 'Rules:')} ${Number(S.adRules).toLocaleString('en')}`, sw(S.adblock, 'data-tog="adblock"')) +
    row(L('مواقع مستثناة من المانع', 'Sites allowed to show ads'), S.adAllow.length ? '' : L('ما فيه. تقدر تطفي المانع لموقع معيّن من «مانع الإعلانات» في قائمة النقاط الثلاث.', 'None. Turn the blocker off for a site from "Ad blocker" in the ⋮ menu.'), '') +
    (S.adAllow.length ? `<div class="chips">${S.adAllow.map(x => `<span class="chip">${esc(x)}<button data-act="unallow" data-arg="${esc(x)}" title="${L('إزالة', 'Remove')}">✕</button></span>`).join('')}</div>` : '') +
    group('perms', L('صلاحيات المواقع', 'Site permissions'), L('الكاميرا والمايك والموقع والإشعارات وغيرها: وش سمحت ووش رفضت لكل موقع. اضغط على الصلاحية عشان تقلبها، و⟲ عشان يرجع يسألك.', 'Camera, microphone, location, notifications and more: what you allowed or blocked for each site. Click a permission to flip it, ⟲ to be asked again.'), '',
      (S.perms && S.perms.length ? S.perms.map(p => `<div class="row sub"><div class="tx"><div class="t"><bdi>${esc(p.origin.replace(/^https:\/\//, ''))}</bdi></div>
        <div class="chips">${Object.entries(p.kinds).map(([k, v]) => `<span class="chip ${v}"><button class="pflip" data-act="permSet" data-arg="${esc(JSON.stringify({ origin: p.origin, kind: k, value: v === 'allow' ? 'block' : 'allow' }))}" title="${L('اضغط عشان تقلبها', 'Click to flip')}">${v === 'allow' ? '✓' : '✕'} ${esc(PNAME[k] ? L(PNAME[k][0], PNAME[k][1]) : k)}</button><button data-act="permSet" data-arg="${esc(JSON.stringify({ origin: p.origin, kind: k, value: '' }))}" title="${L('يسألك مرة ثانية', 'Ask again')}">⟲</button></span>`).join('')}</div></div>
        <button data-act="permClear" data-arg="${esc(p.origin)}">${L('إعادة ضبط', 'Reset')}</button></div>`).join('')
        : row(L('ما فيه قرارات محفوظة', 'Nothing saved yet'), L('أول ما موقع يطلب صلاحية وتختار سماح أو رفض، يطلع هنا.', 'When a site asks and you choose Allow or Block, it shows up here.'), '', 'sub')),
      S.perms ? S.perms.length : 0) +
    row(L('تنظيف الروابط من التتبّع', 'Clean tracking from links'), L('يشيل الزوائد اللي تضيفها المواقع للروابط عشان تتبعك (مثل utm_source و fbclid) قبل ما تنفتح الصفحة، ولما تنسخ رابط. بقواعد ClearURLs وتتحدث لحالها.', 'Removes the parts sites add to links to track you (utm_source, fbclid…) before the page opens and when you copy a link. Uses ClearURLs\' rules, updated automatically.'), sw(S.cleanLinks, 'data-tog="cleanLinks"')) +
    row(L('الحماية من البصمة', 'Fingerprinting protection'), L('يخلي المواقع ما تقدر تتعرف عليك من رسومات وأصوات جهازك وتتبعك من موقع لموقع. خفيفة: ما تغيّر شي تشوفه، وتنطفي لأي موقع مع المانع من «مانع الإعلانات» في قائمة النقاط الثلاث.', 'Stops sites from recognising your computer by its drawing and sound output to follow you across sites. Light: nothing you see changes, and it turns off with the blocker for a site from "Ad blocker" in the ⋮ menu.'), sw(S.fpProtect, 'data-tog="fpProtect"')) +
    row(L('نوافذ الكوكيز', 'Cookie popups'), L('يرد على نوافذ «الموافقة على ملفات تعريف الارتباط» بالرفض بدالك، فتختفي وتكمل تصفحك. المواقع المستثناة من المانع ما يلمسها.', 'Answers "accept cookies" popups with "reject" for you, so they go away. Sites excluded from the blocker are left alone.'), sw(S.cookiePopups, 'data-tog="cookiePopups"')) +
    row(L('تسجيل الدخول بمفاتيح المرور (Passkeys)', 'Sign in with passkeys'), L('مطفي: المواقع ما تقدر تفتح نافذة «أمان ويندوز» (مفتاح الأمان / Windows Hello) وتكمل بكلمة السر. إلا مفتاح الأمان كخطوة تحقق ثانية لحسابك بعد ما تضغط بنفسك. شغّله إذا تدخل بمفتاح مرور. يتطبق على الصفحات اللي تفتحها بعده.', 'Off: sites cannot open the "Windows Security" window (security key / Windows Hello); you continue with your password. A security key as your account\'s second step, after you click, still works. Turn it on if you sign in with a passkey. Applies to pages you open after.'), sw(S.passkeys, 'data-tog="passkeys"')) +
    row(L('مسح بيانات التصفح', 'Clear browsing data'), L('يمسح السجل والكاش والكوكيز (بيطلعك من حساباتك).', 'Clears history, cache and cookies (signs you out).'), `<button data-act="clearData">${L('مسح…', 'Clear…')}</button>`));
  const sbOn = S.sponsorBlock;
  const cleanOn = YT_CLEAN.filter(([id]) => S.ytClean[id]).length;
  sec.youtube = card('youtube', L('يوتيوب وتويتش', 'YouTube & Twitch'),
    group('ads', L('حظر الإعلانات', 'Ad blocking'), L('إعلانات يوتيوب وتويتش.', 'YouTube and Twitch ads.'), '',
      row(L('حظر إعلانات يوتيوب', 'Block YouTube ads'), S.adblock ? '' : L('يحتاج مانع الإعلانات شغّال.', 'Needs the ad blocker on.'), sw(S.ytAds, 'data-tog="ytAds"'), 'sub' + (S.adblock ? '' : ' dis')) +
      row(L('حظر إعلانات تويتش', 'Block Twitch ads'), L('يحاول يجيب البث بدون إعلانات، ولو ما قدر يخفيها لين تخلص.', 'Tries to get an ad-free stream; if it cannot, it hides the ad until it ends.'), sw(S.twitchAds, 'data-tog="twitchAds"'), 'sub' + (S.adblock ? '' : ' dis'))) +
    group('sb', 'SponsorBlock', L('يتخطى الأجزاء المزعجة داخل الفيديوهات تلقائياً. افتح السهم واختر وش يتخطى.', 'Skips annoying parts inside videos. Open the arrow to choose what to skip.'), sw(sbOn, 'data-tog="sponsorBlock"'),
      SB.map(([id, ar, en]) => row(L(ar, en), '', sw(S.sbCats.includes(id), `data-sb="${id}"`), 'sub' + (sbOn ? '' : ' dis'))).join(''), sbOn ? `${S.sbCats.length}/${SB.length}` : null) +
    row(L('أعلى جودة تلقائياً', 'Highest quality automatically'), L('كل فيديو يبدأ بأعلى جودة متاحة بدل «تلقائي». إذا غيرتها بيدك تبقى على اختيارك.', 'Every video starts at the best quality instead of "Auto". If you change it yourself, your choice stays.'), sw(S.ytMaxQuality, 'data-tog="ytMaxQuality"')) +
    row(L('عدد عدم الإعجاب', 'Dislike count'), L('يرجّع عدد «عدم الإعجاب» تحت الفيديو، من مشروع Return YouTube Dislike (رقم الفيديو فقط يروح لهم).', 'Brings back the dislike count, from the Return YouTube Dislike project (only the video\'s ID is sent to it).'), sw(S.ytDislikes, 'data-tog="ytDislikes"')) +
    group('clean', L('تنظيف يوتيوب', 'Clean YouTube'), L('اختر وش تبي تخفي من يوتيوب. يتطبق على طول.', 'Pick what to hide on YouTube. Applies right away.'), '',
      YT_CLEAN.map(([id, ar, en, dar, den]) => row(L(ar, en), dar ? L(dar, den) : '', sw(S.ytClean[id], `data-yt="${id}"`), 'sub')).join(''), `${cleanOn}/${YT_CLEAN.length}`));
  sec.ext = card('ext', L('الإضافات', 'Extensions'),
    (S.extensions.length ? S.extensions.map(x => `<div class="row ext">${x.icon ? `<img src="${esc(x.icon)}" alt="">` : '<span class="ph"></span>'}<div class="tx"><div class="t">${esc(x.name)}</div><div class="d">${esc(x.version || '')}</div></div>
      ${x.options ? `<button data-act="extOptions" data-arg="${esc(x.options)}">${L('إعداداتها', 'Options')}</button>` : ''}<button data-act="extRemove" data-arg="${esc(x.id)}">${L('إزالة', 'Remove')}</button></div>`).join('')
      : row(L('ما فيه إضافات', 'No extensions'), L('SponsorBlock وتنظيف يوتيوب ومانع إعلانات تويتش صارت جزء من المتصفح.', 'SponsorBlock, Clean YouTube and the Twitch ad blocker are now part of the browser.'), '')) +
    row(L('متجر كروم للإضافات', 'Chrome Web Store'), L('افتح المتجر واضغط زر الإضافة إلى 3zT عند أي إضافة، وتنضاف هنا وتتحدث لحالها.', 'Open the store and press "Add to 3zT" on any extension; it is added here and kept up to date.'), `<button class="pri" data-act="openStore">${L('فتح المتجر', 'Open store')}</button>`) +
    row(L('استيراد إضافاتي من كروم', 'Import my Chrome extensions'), L('الإضافات اللي صارت جزء من المتصفح ما تنضاف مرة ثانية.', 'Extensions that are now built in are skipped.'), `<button data-act="extImport">${L('استيراد', 'Import')}</button>`));
  sec.downloads = card('downloads', L('التنزيلات', 'Downloads'),
    row(L('اسألني وين أحفظ كل ملف', 'Ask where to save each file'), L('تطلع لك نافذة ويندوز تختار فيها المكان واسم الملف.', 'A Windows window lets you pick the folder and file name.'), sw(S.dlAsk, 'data-tog="dlAsk"')) +
    row(S.dlAsk ? L('المجلد اللي تبدأ منه النافذة', 'Folder the window starts in') : L('مجلد التنزيلات', 'Downloads folder'), `<span style="direction:ltr;unicode-bidi:plaintext">${esc(S.dlDir)}</span>`, `<button data-act="dlFolder">${L('تغيير', 'Change')}</button>`) +
    row(L('صفحة التنزيلات', 'Downloads page'), L('كل التنزيلات: إيقاف مؤقت واستئناف وإعادة محاولة. والملفات الكبيرة تتحمل بأكثر من اتصال عشان تكون أسرع.', 'All downloads: pause, resume, retry. Large files download over several connections for speed.'), `<button data-act="downloads">${L('فتح', 'Open')}</button>`));
  sec.import = card('import', L('الاستيراد من كروم', 'Import from Chrome'),
    row(L('المفضلة والأيقونات', 'Bookmarks and icons'), '', `<button data-act="importBookmarks">${L('استيراد', 'Import')}</button>`) +
    row(L('شكل بلاك كروم (الخلفية والخط والإعدادات)', 'Black Chrome look (background, font, settings)'), '', `<button data-act="importLook">${L('استيراد', 'Import')}</button>`));
  sec.about = card('about', L('حول المتصفح', 'About'),
    row('3zT ' + esc(S.versions.app), 'Chromium ' + esc(S.versions.chrome), '') +
    row(L('التحقق من وجود تحديث', 'Check for updates'), upd ? esc(upd.text) : L('المتصفح يتحدث لحاله بصمت، وهنا تدوّر على تحديث الحين بدون انتظار.', 'The browser updates itself quietly; this looks for one right now.'),
      upd && upd.state === 'ready' ? `<button class="pri" data-act="installUpdate">${L('أعد التشغيل للتحديث', 'Restart to update')}</button>` : `<button data-act="checkUpdate"${upd && upd.state === 'checking' ? ' disabled' : ''}>${upd && upd.state === 'checking' ? L('جاري البحث…', 'Checking…') : L('تحقق الحين', 'Check now')}</button>`));
  $('main').innerHTML = sec[cur] || sec.general;
  for (const s of document.querySelectorAll('.sw')) s.ariaLabel = s.closest('.row').querySelector('.t').textContent;   // (a switch is named by its row)
  const to = at !== '{}' && [...document.querySelectorAll('button, [data-grp]')].find(e => same(e) === at); if (to) to.focus({ preventScroll: true });
}

let upd = null;   // update check state
// (a slider in use is not drawn again under the mouse)
async function load() { S = await tzt.settings(); if (!document.activeElement || !document.activeElement.dataset.range) render(); }

$('nav').addEventListener('click', e => { const a = e.target.closest('[data-nav]'); if (!a) return; cur = a.dataset.nav; history.replaceState(null, '', '#' + cur); render(); window.scrollTo(0, 0); });
document.addEventListener('click', async e => {
  const g = e.target.closest('[data-grp]');
  if (g && !e.target.closest('button')) {
    const id = g.dataset.grp; open.has(id) ? open.delete(id) : open.add(id);
    g.parentNode.classList.toggle('open', open.has(id)); g.setAttribute('aria-expanded', open.has(id));
    try { localStorage.setItem('tztSetOpen', JSON.stringify([...open])); } catch (x) {}
    return;
  }
  const b = e.target.closest('button'); if (!b || b.dataset.nav) return;
  if (b.dataset.tog) { tzt.set(b.dataset.tog, !S[b.dataset.tog]); return; }
  if (b.dataset.set) { const k = b.dataset.set; tzt.set(k, /^(memorySaverMin|winY)$/.test(k) ? +b.dataset.v : b.dataset.v); return; }
  if (b.dataset.yt) { const o = Object.assign({}, S.ytClean); o[b.dataset.yt] = !o[b.dataset.yt]; tzt.set('ytClean', o); return; }
  if (b.dataset.sb) { const c = new Set(S.sbCats); c.has(b.dataset.sb) ? c.delete(b.dataset.sb) : c.add(b.dataset.sb); tzt.set('sbCats', [...c]); return; }
  if (b.dataset.open) { tzt.act('open', b.dataset.open); return; }
  const act = b.dataset.act; if (!act) return;
  if (act === 'extRemove') { const n = b.closest('.row').querySelector('.t').textContent; if (!await sure(L(`إزالة "${n}"؟`, `Remove "${n}"?`), L('إزالة', 'Remove'))) return; }
  b.disabled = true;
  if (act === 'checkUpdate') { upd = { state: 'checking', text: L('أدوّر على تحديث وأنزّله إذا لقيت…', 'Looking for an update and downloading it if there is one…') }; render(); }
  const r = await tzt.act(act, b.dataset.arg);
  if (act === 'checkUpdate') {
    const st = r && r.state;
    upd = st === 'ready' ? { state: 'ready', text: L(`نزل التحديث ${r.version} وجاهز. أعد التشغيل وتثبّت في ثواني، وتبويباتك ترجع.`, `Update ${r.version} is downloaded and checked. Restart to install it; your tabs come back.`) }
      : st === 'latest' ? { state: 'latest', text: L(`عندك آخر نسخة (${r.version}) ✓`, `You have the latest version (${r.version}) ✓`) }
      : st === 'portable' ? { state: 'error', text: L('هذي النسخة غير مثبّتة بالسيت اب، فما تتحدث لحالها.', 'This copy was not installed with the setup, so it does not update itself.') }
      : st === 'busy' ? { state: 'info', text: L('فيه بحث شغال الحين، جرّب بعد شوي.', 'A check is already running, try again in a moment.') }
      : { state: 'error', text: L('ما قدرت أتحقق (تأكد من الإنترنت): ', 'Could not check (check the connection): ') + ((r && r.error) || '') };
    render(); return;
  }
  b.disabled = false; if (document.activeElement === document.body) b.focus({ preventScroll: true });   // (a button that is off lets go of the keyboard)
  if (act === 'makeDefault') tzt.note(L('اختر "3zT" من صفحة ويندوز اللي فتحت', 'Pick "3zT" on the Windows page that opened'));
  if (act === 'importBookmarks') tzt.note(r ? L(`انضافت ${r} من مفضلة كروم`, `Bookmarks imported from Chrome: ${r}`) : L('تم تحديث الأيقونات، وما فيه مفضلة جديدة', 'Icons updated, no new bookmarks'));
  if (act === 'importLook') tzt.note(r ? L('تم. افتح تبويب جديد عشان تشوف الشكل', 'Done. Open a new tab to see it') : L('ما لقيت إعدادات بلاك كروم في كروم', 'Black Chrome settings not found'));
  if (act === 'extImport' && r) tzt.note(L(`انضافت ${r.imported.length} من إضافات كروم`, `Extensions imported from Chrome: ${r.imported.length}`));
  if (act === 'clearData' && r) tzt.note(L('تم المسح', 'Cleared'));
  load();
});
document.addEventListener('input', e => { const k = e.target.dataset.range; if (k) tzt.set(k, +e.target.value); });
tzt.onSettings(load);
tzt.onLang(() => load());
addEventListener('hashchange', () => { cur = location.hash.slice(1) || 'general'; render(); });
load();
