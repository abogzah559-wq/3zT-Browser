# Changelog

All notable changes to 3zT, newest first. Release notes are generated from this file.

## 0.25.3

### Changed
- The connection to a website is opened while the mouse is on its shortcut on the new tab page or on its line in the
  history, as on links in pages: the answer comes sooner after the click (in our measurement with 100 ms on the way: after
  112 ms instead of 219).

### Fixed
- Files of 256 MB and more from Google Drive stopped part of the way with an error, and trying again did not help. Each part
  was asked for up to the end of the file, which made many times the file's size; Google counts that, and then refuses. Each
  part is asked for by its own length now, and the file's size without the file, so it is asked for once. (A file Google has refused today can need a day.) The list says so when a website
  stops giving a file.
- A big download goes on by itself, from its place, when the network was gone for a moment or the website broke it off.
- Google Drive and other web apps stayed white for a long time before they became dark. A page that says it can be dark but
  is white is darkened, one whose own dark design comes late is darkened until then, and so is one that turns white after a
  dark start.

## 0.25.2

### Added
- Ctrl and the mouse wheel make a page larger or smaller, in the same steps and between the same ends as Ctrl with + and −,
  on websites, on 3zT's own pages and on PDF files; the number in the bar goes with it. A website that uses the wheel
  itself keeps it. The size is remembered for each website, as before.
- Chrome's shortcuts for Windows, with the keyboard and with the mouse, that were missing here or did something else: 42 of
  them. A page that uses one itself is asked first, as in Chrome, except for those of tabs and windows.
- A page with something unsaved asks before it is left, closed or restarted. A closed window comes back with Ctrl+Shift+T.
- Servers and proxies that want a name and a password ask for them.
- A right-click menu where text is typed in the bar and in small windows.
- New tab page: folders can be deleted, "Reset" can be taken back, and the search box takes an address for one.

### Changed
- The first picture of a new tab page has the bookmarks in it, with their names and icons: they came a moment later.
- Less memory (just opened: 150 MB instead of 185, with two extensions 210 instead of 265, measured on GitHub's Windows
  machines): once several tabs were closed and the computer is left alone for a moment, 3zT gives back what it no longer
  needs and what Chromium keeps of websites' databases; the bar and the new tab page hold less; and lists of an ad blocker
  from the Chrome Web Store are no longer kept in memory where nothing asks for them (3zT's own blocker decides about
  requests).
- What is typed is an address when its ending exists; everything else is searched for. The address stays as it was typed
  while you correct it, look at another program or go to another tab. Arabic addresses are shown in Arabic. The pages you
  were on are suggested without waiting for Google.
- What the blocking lists let through because a website breaks without it is let through. A link you click opens even when
  its address is on the list of pop-ups; "Off for this site" is for what the site opens, too.
- A mail link opens the mail program when it was pressed, and asks otherwise. A site asks before it changes files it was
  given, and one that was allowed a USB, HID or serial device has you pick the device once more.
- Pages opened from the disk have the rights they have in Chrome.
- Chrome Web Store: packages are checked before they are installed, every install and removal asks, updates arrive, and the
  new version works at once. Extensions have a `storage.sync` of their own, and those that follow where pages go run.

### Fixed
- Settings, tabs, bookmarks and passwords that another program holds or that are damaged at the start are never written
  over: what cannot be read is kept beside the new file, and a note says so.
- A setup that is cut off (no power, Windows switched off) is finished at the next sign-in. What was opened or changed just
  before Windows shuts down is saved, and an update that was waiting goes in at the next start.
- The tabs of last time come back also after only a private window, or the downloader, was left open.
- Downloads: one that is stopped goes on from its place after a restart, small ones too; "Retry" does what it says; one the
  website refuses stays in the list; a file that was put together wrongly is never called finished; the next
  download never lands in the file of the one before it; "Replace" in the save window replaces the old file.
- A large download that was there within a second or so could be called finished and be gone, when Windows was slow just then:
  it was seen once, right after an update. aria2 now waits until Chromium's own file is in its place.
- Private windows: their downloads stay in them, and what they ask 3zT's own services for (suggestions, translation,
  ratings) goes out without your sign-ins.
- What Chromium keeps for an extension (which of its lists are on, what it was allowed) is no longer lost now and then: the bar
  and private windows wrote into the same file.
- Downloader: a video that does not say its length is kept; of a link with several videos the first is taken; a connection
  that is gone for a while is waited for; saving to another disk does not hold the browser up; "Cancel" takes at the first
  press; "Paste" works; a failure is explained by its own reason.
- Saved passwords: the list of accounts opens on every site, has all accounts and goes with its field; another password for a
  saved account is offered once the site has taken it.
- A question of yours on YouTube is no longer answered by 3zT, and chats and forms are not taken for empty ad slots.
- TikTok: the layout and the eye button are there in both designs of its page of one video.
- A tab with typed text, a file on its way, notifications or a camera in use does not go to sleep, also when they are in a frame.
- Many tabs: the ✕ of the next one comes to where the last one was, the row stays where it was turned to, and a double click
  on a small tab no longer closes it. In a narrow window the address keeps its room beside pinned extensions.
- Dark pages: on a website left as it was made, a frame one can see through no longer covers the page with white, and frames
  the page writes itself stay as they were made.
- Menus and lists are not drawn anew under the mouse while a page works. The history, the downloads and the passwords that are
  open show what came since.
- Bookmarks brought over from Chrome a second time do not come twice.
- The music button sends a longer recording when Shazam answers that it is busy.

## 0.25.1

### Added
- Grok is in the list of the AI button in the new tab page. What was typed is in its box when it opens; Grok itself asks
  before it sends it.

### Changed
- The ✕ of a shortcut in the new tab page deletes the bookmark, not only the shortcut: the star of that website goes out
  too, in every window. For three seconds a note offers to undo it, and the bookmark comes back to the place and the
  folder it had. Shortcuts that an older version had hidden stay hidden and are not deleted; two buttons in the page's
  panel bring them back or delete them. (Where one ✕ had hidden several parts of a page, "Delete for good" brings those
  back: which one was meant is not known.)
- The star of a page that is in several folders takes every copy away, not the first one only, and offers to undo it.
- Two parts of one page (`…#inbox` and `…#sent`) are two bookmarks: the star is lit by the bookmark of that part or of the
  page as a whole, not by the one of another part, and deleting one leaves the other.
- Small notes ("Added", "Downloaded", "Deleted") leave after three seconds, or at once with Esc or a press anywhere else,
  and that press still does what it was meant for. The question about saving a password is a question, and stays as before.
- The note under the mouse is 3zT's own: Windows' was white over a dark interface.
- In a narrow window (half of a laptop's screen) the bar takes the room beside the window's buttons: its address was 8
  pixels wide in the smallest window, with the buttons over each other.

### Fixed
- The lists in the panel of the new tab page were white with white text, whatever theme Windows had.
- The panel of the new tab page lay under the row of shortcuts.
- Words in a field that is too small for them end in "…", and "Find in page" no longer begins on the round edge.
- The question about sharing the screen keeps its Cancel button in reach in a low window.
- The selected address in the bar can be read while a menu is open: it was grey on grey.
- What is changed in one new tab page is not written over by another one that is open.
- With the clock or the date switched off, the rest of the new tab page no longer moves by part of a pixel a minute later.
- Buttons in menus, questions and the new tab page's panel show that they are being pressed.
- The task manager in Arabic: numbers stand under their names, and sizes and services have Arabic names.
- One spelling and one name for one thing, in Arabic and in English.

## 0.25.0

### Added
- The next page of a website is loaded ahead when the mouse rests on its link, one at a time, and opened from memory
  when it is clicked. Links that do something (signing out, a cart, a vote, a file) are never asked for without a click,
  and nothing is loaded ahead on battery in the normal mode, with data saving on, or on websites that open their links
  themselves.
- A page that did not open says why in plain words (no internet, no such website, no answer, a certificate that cannot
  be trusted), with a button to try again. When the internet comes back it opens by itself.

### Changed
- One look for every interface: the colours, corners, shadows, sizes of text and times of movement come from one file.
  Every button shows when it is pointed at, pressed, reached with the keyboard or cannot be used, is at least 28 pixels
  to press, and every text stands out enough from what is behind it.
- The right-click menus of pages and tabs, and the questions of the browser, are its own and no longer Windows': the
  same look, the side the language reads from, and the keyboard. The list of saved passwords in a page has that look
  too, and an English version.
- Movement is short, and there is none where Windows is set to show less of it (the background of the new tab page goes
  on: it is a picture somebody chose).
- A web page waits for one short answer of the browser instead of two or more; what a page does not use at once
  (passwords, translation, empty ad slots, reader view, cookie popups) reaches it when it is needed. What 3zT puts into
  a page is a quarter of what it was, and frames of the page's own website ask nothing.
- The browser looks at a network request once, not twice, except for pages and frames, and while one of Google's sign-in
  frames is open (YouTube has one).
- The toolbar is told what changed, not everything again: with 30 tabs, about 2% of what was sent before while a page
  loads. A tab keeps its element, so nothing in the strip is made anew; going to another tab touches two tabs, not all
  of them, and a menu is laid out once.
- Files are saved while the browser goes on (only closing it waits for them), always beside the file and then renamed
  over it. History is one line added for each page instead of a file of up to 1 MB written whole. The history of the
  versions before is taken over; its old file stays beside it, as `history.json.bak`, for one version.
- A tab that went to sleep comes back as it was: scrolled to the same place, with its back and forward pages and what was
  typed into its forms. It used to be loaded again from the top. What was typed stays in memory only.
- The new tab page stands still when nobody has touched the computer for a minute, when its window is minimised or when
  another window covers it, and goes on from the same picture at the first touch. Its video gives back the memory it
  holds while it stands still.
- Downloads of 256 MB and more fetch their parts in an order that leaves no connection without work. On seven test
  networks, 1 GB took between the same time and 39% less.
- The program that downloads large files ends 45 seconds after the last download, not with the browser. Closing the
  browser while it runs takes about a third of a second instead of two and a half (a few seconds where the disk stands
  still), and the download goes on later from exactly where it was.
- The ad blocker keeps of its lists only the lines it reads: 2.4 MB instead of 3.6. It decides the same, checked on
  200,000 addresses. AdGuard's YouTube rules are read while they arrive, not kept whole in memory first.
- Everything 3zT remembers while it runs has a limit.
- Memory that closed tabs leave behind in 3zT itself is given back once nobody has touched the computer for 20 seconds.

### Fixed
- TikTok: the buttons, the caption and the eye button jumped or flickered while the window changed size, and could be
  put in place and taken away again over and over. They are placed once, when the page has settled, and stay at their
  distance from the window's edges meanwhile. A page smaller than 900 × 430 keeps TikTok's own layout.
- A page that closed itself (`window.close()`, as pages for signing in and paying do) left a dead tab behind, and the
  toolbar stopped following the tabs. Its tab closes with it. A website still cannot close a tab you opened yourself and went
  on in; the pages of extensions can close themselves, as in Chrome. A page that had the whole screen gives it back.
- A tab dragged to an edge of the screen left an invisible window behind.
- A large download that stopped because the disk was full could be gone on with and end "complete" with parts missing
  inside, or stop again every time. What it had is taken away at once, and it begins again.
- Large downloads went past the proxy that is set in Windows. They take the way the pages take.
- A video download whose temporary folder was deleted by something else, or that began on a full disk, stayed "running"
  for ever. It ends with an error.
- When the process that draws the toolbar ended by itself, the window stayed without one. The toolbar comes back, with
  its tabs and with the question that was open.
- Titles and addresses written in the other direction lost their beginning when there was no room, not their end.

## 0.23.0

### Added
- An update that cannot start no longer leaves the browser broken: when a light update does not show a window twice in a
  row, the version before it is put back and opens, and the failed one is not downloaded again.
- *This site* in the menu: shows one website the way it was made, or darkens it automatically again.
- Settings for the window buttons: their side (automatic by language, left or right) and their height in the bar.
- A list beside the AI button of the new tab page: ChatGPT, Gemini or Google AI. The choice is kept.
- *Vertical offset* for the clock, beside the horizontal one.

### Changed
- Electron 45.8.2 (from 45.1.0): the security fixes of Chromium since then.
- The window opens first, and the rest is read behind it: history, icons, downloads, the cookie popup rules, extensions
  and the block lists. Websites still wait for the last two, so nothing gets past them on the first page.
- Opening 3zT with a link loads that link alone; the tabs of last time sleep until they are opened.
- A tab opened in the background has its real size from the beginning (sites used to be laid out for a width of zero).
- Websites that are dark by themselves are recognised from what is on the screen, not guessed from their first moment,
  and remembered: the next visit is right from the first picture. It is looked at only when something changed.
- The window buttons are the same in every window with a bar, the downloader too: on the left in Arabic, on the right in
  English, the close button always in the corner. They move at once when the language changes.
- The clock and the date are centred by what is drawn, not by the box around it, with every font; the space between them
  follows the clock's size.
- `Enter` in the AI mode of the new tab page, and `Ctrl+Enter`, take the text to the AI that is chosen (they used to go
  to Google AI whatever was chosen). Gemini takes no text from an address: it is copied, to paste there.
- The toolbar takes a site's colour once the page has settled, and never shows the light colour of a page still loading.
- The new tab page shows its clock and search box before its video, and asks Google Fonts for nothing until you
  choose a font from its list or open the list.
- What 3zT adds to web pages rests while a tab is hidden: empty ad boxes, sponsor segments and the dislike count are looked
  at when something happens, not every second or two.
- The block lists are kept as tables that need no parsing: ready in 2 ms instead of 33, with a tenth of the memory.
- Extensions from the Chrome Web Store are opened by a small reader of 3zT's own instead of two libraries (3,400 lines);
  a large extension no longer holds the browser still while it is unpacked.
- `logs\startup.jsonl` keeps the times of the last 30 starts, on the computer only.
- The installer puts 3zT's own code in as a whole, beside the one in use, and swaps the two at the end: files a version
  no longer has do not stay behind.

### Fixed
- The downloader stopped working with YouTube when YouTube changed: its yt-dlp stayed as old as the setup until you
  pressed *Update*. yt-dlp and gallery-dl are now looked for while the downloader is used, once a day and when a
  download fails, checked against the checksum of their release, and a failed download is tried again with the newer
  one. YouTube is asked without your account first, and with it only when that fails.
- Fingerprinting protection: on about one site in fifty the changed points of a hidden canvas were all see-through, and
  the site read it unchanged. Solid points are chosen now.
- Dark websites that do not say they are dark had white parts turned black when they were opened in the background,
  changed their theme later or got their styles late.
- A tab that opened while its window was minimised, or was being minimised, could stay blank after the window came back,
  until its size was changed.
- A tab opened by a page (a link that opens a new tab, for one) had none of 3zT's own page handling: dark websites,
  the passkey setting, fingerprinting protection, the site features. It is a tab like any other now, and a popup window
  has the first three.
- 3zT's own dark mode and Dark Reader no longer get in each other's way.
- Extensions that use the `browser` name of Chrome's functions, uBlock Origin Lite for one, did not start: what Electron
  does not have is filled in under both names now.
- Extensions were not at work on the page 3zT started with (Dark Reader on the first page, for one): it opened before the
  scripts they put into pages had been read. It waits for them now, about a tenth of a second where a website answers
  at once. (In five test starts with two extensions, one of them was still late once.)
- A second large download of the same name (a button pressed twice, two files called `download.zip`) broke the first one
  when it was still running. Each has a file of its own now.
- The tab of the new tab page was called by its Arabic name in the English interface.
- Settings or bookmarks that could not be written because another program held the file are written again a moment later.
- The first requests of a page could pass the blocker when they came before the word that the page had opened.
- The setup: an app folder that another program is using stays whole and the update goes in the next time, the browser is
  opened again only after the new version is in place, and two setups cannot run at the same time.
- The setup waits by itself until the browser and its helper programs have ended: up to 20 seconds, and an update that finds
  them still running goes in the next time the browser is closed. It used to leave that to Windows' Restart Manager, which
  on some test machines never answered just after the browser had closed, and which could not close an open browser. Run by
  hand while 3zT is open, the setup asks for it to be closed now.
- A big download that had stopped half way and was then cleared from the list left its unfinished part on the disk. A big
  one still running left the list with *Clear*, while it went on unseen.

### Removed
- Ambient light, the glow around YouTube videos. It was half of 3zT's source and added 777 KB of script to every
  YouTube page. The extension it came from can be installed from the Chrome Web Store.

## 0.22.1

### Changed
- Source comments rewritten as concise engineering notes.
- New `SECURITY.md` with the vulnerability reporting process.

## 0.22.0

### Security
- Only the passwords page itself can list, show or delete saved passwords (before: any of the browser's own pages).
  Moving the imported Chrome CSV to the recycle bin accepts only the file just imported, for 10 minutes.
- The browser's own pages (new tab, settings, history, downloads, passwords, task manager, downloader) carry a
  Content Security Policy: scripts from the app folder only, no frames, no plugins.
- AdGuard's scriptlet library is pinned to one release (2.6.0) instead of following the latest 2.x.
- A downloaded update is checked against its SHA-256 again right before it is installed on exit.
- Weekly workflow (`electron-watch.yml`): finds new Electron patch releases of the major version in use, opens a
  branch with the update and runs the full build and test workflow on it. CI reads the Electron version from
  `package.json`.

### Added
- TikTok: the side menu is collapsed to its icons when the page opens (with TikTok's own button); opened by hand,
  it stays open.
- Instagram: black background in dark mode instead of Instagram's dark blue-grey.
- Cookie popups: the browser's own rules (`src/consent-rules.json`, Autoconsent format) for dialogs the shared
  rules do not cover yet, starting with FilGoal.
- Releases carry `latest.json`; installed copies read it to find updates (a plain download, without the GitHub
  API's limit of 60 requests an hour per address). The API remains the fallback.

### Changed
- TikTok layout: the action buttons, the caption and the eye button sit in the bottom-right corner just above the
  video bar, in the same place for every video, wide or tall; the buttons are 30 % larger. The up/down arrows are
  fixed at the screen's left edge, on TikTok as on Instagram.
- Sleeping tabs: a tab is kept awake while it uses the camera, microphone or screen, while a download it started
  is being set up, and while it holds text typed into the page and not yet sent (only that state is reported,
  never the text). Pinned tabs wait twice as long. When less than 12 % of the computer's memory is free, the idle
  tab using the most memory sleeps first.
- Internal names: the page API is `tzt`, the internal protocol `tzt-res:`, test variables `TZT_*`. Extensions
  patched by earlier versions are migrated on first start (their store-install state included). The browser's
  own pages are opened with `3zt://` addresses only.

### Fixed
- Human-verification frames (Cloudflare Turnstile, hCaptcha, reCAPTCHA) are no longer changed by fingerprint
  protection, passkey handling or the Chrome look; such frames check the page for changes.
- TikTok: a liked video's heart is red again and a saved video's icon yellow (the white icon colour overrode
  TikTok's own).

## 0.21.1

### Websites see what they would see in Chrome
- `window.chrome` on web pages now has `app`, `csi()` and `loadTimes()`, as in Google Chrome; Electron leaves it
  empty, one of the first things bot checks compare with Chrome.
- A permission nobody has answered yet reads as "ask" to the page (`Notification.permission` is `default`,
  `permissions.query` gives `prompt`) instead of "denied", so sites ask (the bar under the address bar) instead of
  treating it as blocked, e.g. a video call reporting the camera as blocked. Permissions refused for good still
  read as denied.
- The Accept-Language header lists the same languages pages read in `navigator.languages` (the browser's language,
  then Windows' preferred languages); Electron sent the browser's language only, so the two did not match.

### YouTube
- "Video unavailable … Error code: 151" (Restricted Mode, served now and then on a network and an account that
  have none, until the browser was closed and opened again) is read from the player's own answer
  (`PLAYABILITY_ERROR_CODE_VIDEO_BLOCK_BY_MRM`). The browser then clears YouTube's until-closed cookies (sign-in
  cookies stay), renews its connections and loads the page again, at most once every 10 minutes, with a line in
  `logs/3zt.log`. A plain reload does not clear the state.

### Ad blocker
- The boxes pages keep for Google's and Taboola's ads (`div-gpt-ad…`, `ins.adsbygoogle`, `google_ads_iframe_…`,
  Taboola's containers) fold away like empty ad frames already did: with those scripts stopped they stayed empty
  and showed as blank or grey blocks, most visibly on Arabic news sites.

### Instagram layout
- With the buttons and caption shown, the eye button sits above the caption instead of over its last line (the
  caption block ends with an empty element, which the placement measured). On a wide video, where the caption is
  at the top, the eye stays at the bottom.

### Picture in picture
- The *Bring it back* button shown on the tab while its video is in picture in picture works: its message to the
  browser was missing from the toolbar's list of allowed messages, so only Alt+P brought the video back.

### Speed and housekeeping
- Site icons are stored at 32 px. They were kept as sites sent them (up to 150 KB each), which grew
  `favicons.json` to about 10 MB, read whole at every start and written whole after every new icon. Icons
  already stored are shrunk once, a few at a time, 20 seconds after start.
- An extension entry whose folder no longer exists is removed instead of being tried at every start.
- A start that takes longer than 3 seconds until the window shows is written to `logs/3zt.log` with the time of
  each step, to find what makes the first start after Windows boots slow.
- Two lookups kept for the whole session (the bar colour per site, file icons in the downloads list) are bounded.

### Tests
- `tests/site-check.mjs` opens about 200 widely used websites (global and Arabic) in one 3zT session and in Google
  Chrome on the same machine; `tests/site-report.mjs` lists what goes wrong only in 3zT: bot checks, refusals,
  script errors, missing text, pages wider than the window, broken images and ads still on screen.
  `tests/fp-check.mjs` prints what a page can read about the browser in both. Both run manually
  (`site-check.yml`, `fp-check.yml`).

## 0.21.0

### TikTok and Instagram layout
- The 3zT TikTok View extension is now part of the browser (*Settings → General → TikTok and Instagram layout*, on
  by default): the like, comment, save and share buttons and the caption sit inside the playing video, at its right
  edge and bottom-right, hidden until the eye button on the video's edge is pressed; the up/down arrows sit on the
  video's left edge. Its highest-quality part was already built in. A copy added as an extension is no longer
  loaded, so the two never run together.
- Rebuilt for TikTok's new feed, which draws one set of buttons and one caption over whichever video is playing.
- Made to survive TikTok's redesigns: the styles only touch the browser's own marks on TikTok's parts, never
  TikTok's names; each part is looked for by several names and then by what it contains (the like / comment /
  share buttons, the author, the arrow buttons), and the playing video by its position on screen. Nothing is moved
  without the video, and a part that does not land in place goes back to TikTok's own layout.
- The names of TikTok's parts live in `src/social-layout.json`, downloaded from this repository every few hours and
  checked before use (CSS selectors only, size and character limits), with the built-in names kept as a fallback.
  When TikTok renames something, updating that file fixes every installed copy without a new release.

### Settings
- The ad-blocker hint under "Sites allowed to show ads" points to the ⋮ menu, where the shield moved in 0.20.0.

## 0.20.0

### Song recognition
- New music button in the bar, where the ad-blocker shield was: one press names the song playing in a tab and drops
  down its title and artist with a *Copy* button. It uses the current tab when it plays sound, otherwise another tab
  that does, so it also works while you are on a different tab.
- Music sites that publish what is playing (YouTube Music, SoundCloud and others) answer at once from the page,
  with nothing sent anywhere.
- Elsewhere the tab's own sound (not the computer's) is heard for up to 11 seconds while it keeps playing. At 4,
  7.5 and 11 seconds an audio fingerprint of what was heard is made locally, on a worker thread, and only the
  fingerprint is sent to Shazam's recognition service; the first match ends it.
- The fingerprint library (shazam-api, GPL-2.0, with fft.js) is downloaded at runtime on first use, every file
  checked against a pinned SHA-256 and checked again on each load. Nothing runs until the button is pressed.

### Ad blocker
- The shield moved from the bar into the ⋮ menu (*Ad blocker*, with the page's blocked count). It opens the same
  panel: per-site and global switches and the site's permissions. The icon that appears in the address bar when a
  site was refused a permission still opens it directly.

## 0.19.0

### YouTube
- YouTube's ad blocking now uses AdGuard's YouTube rules from **AdGuard Base filter**, with AdGuard's scriptlet
  library, in place of uBlock Origin Lite's scripts. AdGuard's rules adjust the player's data before the player
  reads it, so YouTube's "Experiencing interruptions?" check and mid-roll ads in long videos no longer appear.
- The list and the library are downloaded at runtime (both GPL-3.0, not part of 3zT or its setup), checked (the list's
  own checksum, at least 15 usable rules for `www.youtube.com`, and the three rules that answer YouTube's current
  checks), turned into one page script for each YouTube host, kept on disk and refreshed every 12 hours (a list that
  has not changed is not downloaded again). A rule that cannot be used is skipped on its own and logged. Until the
  rules are downloaded, the built-in blocking remains the fallback.

### Twitch
- The video ad tile Twitch places among the live channels on its browse pages is hidden. Stream ads were already
  blocked by the bundled `vaft` script.

### Top bar
- The bar takes the site's colour sooner: as soon as the page's first content is on screen, instead of after the
  whole page (every image and ad) has loaded, so sites that never finish loading now get their colour too.
- More reliable colour: it is read from a band just under the top edge, so a loading line or border at the very top
  no longer becomes the bar's colour, and a blank page is never read. A header without one main colour (a picture or a
  gradient) uses the site's declared theme colour, or the bar keeps its own look. It is still read once per site,
  then kept.

## 0.18.0

### YouTube
- YouTube's ad blocking now runs uBlock Origin's own YouTube scripts, the ones uBlock Origin Lite uses in
  Chrome, in both of their worlds (page and isolated). They are downloaded from the uBOL repository at runtime,
  checked (complete files of the same build), kept on disk and refreshed every 12 hours, so fixes for YouTube's
  frequent detection changes arrive without a 3zT update. The built-in blocking remains as the fallback until
  they are downloaded.
- Fixed: the next video of autoplay or a Mix stopping before it started, the "Up next" countdown stalling, and the
  first video sometimes loading paused. Causes found: YouTube's ad-check script (`ad_status.js`) being blocked,
  which made the player wait, and the hiding of the player's ad boxes, which YouTube detects. On YouTube that one
  script now loads, and with uBlock Origin's scripts only feed ad boxes (the EasyList set) are hidden.

### Privacy
- Link cleaning (on by default, Settings → Ads & privacy): tracking fields are removed before a page opens and
  tracking redirects go straight to the real address, with ClearURLs' rules (downloaded and checked against the
  project's SHA-256). "Copy link" copies the clean address.
- Fingerprinting protection (on by default): hidden canvases and offline audio read back with tiny per-site
  changes. Canvases on the page and live audio are untouched; off for sites excluded from the ad blocker.

## 0.17.0

### Downloads
- Large downloads (5 MB and up) now go to aria2 1.37.0, shipped with the setup: up to 16 connections per file,
  retries, and resuming from its own control file, also after a restart. The hand-over is safe: Chromium starts
  the download and keeps it paused until aria2 is receiving the same file (same size); if aria2 gets an error,
  a different file or nothing within 15 seconds, Chromium simply carries on. Downloads that came from a form
  (POST) always stay in Chromium. Pause, resume, cancel and retry work the same in both engines.
- On quit, aria2 is shut down cleanly (it saves its progress) before the browser exits, so a pending update can
  replace its files.
- This version installs as a full setup (new program files), not a light update.

### Ad blocking
- Ad networks that move to a new domain every few days are recognised by the fixed shape of their addresses
  (third-party requests only), so their slots are never created.
- Empty ad slots are folded sooner (checked every second while the page settles, two seconds after a slot appears).

### YouTube
- "Video paused. Continue watching?" no longer stops playback. YouTube's idle clock is kept fresh, and if the
  question still appears after YouTube paused a playing video by itself, it is answered and the video continues.
  A dialog that follows your own click or key press is left alone.

### Fixes
- Download controls in the toolbar of an incognito window used the wrong session when its first tab was asleep.

## 0.16.3

### Ad blocking
- Empty ad slots are folded away automatically. A blocked picture or frame is hidden together with the wrappers
  that held only it, and a frame without an address that a third-party script wrote next to itself is hidden
  when, a few seconds later, it still shows no picture or video. This replaces the manual "Hide this ad"
  context-menu item from 0.16.2; rules saved with it are removed.
- Blocked pop-ups no longer show a note; they are only counted on the shield.

### Interface
- New shield: soft blue, with the page's blocked count inside it (a tick while there is none), grey outline when
  the blocker is off for the site.

## 0.16.2

### Ad blocking
- Pop-up and pop-under ads are blocked. A page may open another site in a new tab only when that is the link or
  form the user clicked, a sign-in window, or a window opened with explicit window features. A script that opens
  another site on a click (the usual way video sites trigger ad tabs), or opens a blank tab and redirects it to an
  ad, is stopped; a note shows the blocked address with an option to open it. `$popup` rules from the filter
  lists are now read and applied.
- New "Hide this ad" item in the page's context menu. It hides the clicked element (grown to its surrounding ad
  box) on that site from then on, using a per-site CSS rule. Meant for ads served from rotating domains that the
  public lists do not cover. Hidden items can be restored from the context menu or from the shield panel, which
  also works on sites that disable right-click.

### Picture in picture
- Rounded corners also on videos that Windows draws as a hardware overlay. Such videos are composited outside
  the window's clipping, so their corners stayed square on some sites; the video element itself is now rounded.

### Fixes
- The per-page counters (blocked requests, page state used by reader view and media detection) were not reset on
  every full navigation.

## 0.16.1

### Browsing
- Page and frame loads now carry the browser's User-Agent Client Hints (`Sec-CH-UA`, `Sec-CH-UA-Mobile`,
  `Sec-CH-UA-Platform`). Electron sends them only with subresources, so to a server every page load came from a
  "Chrome" without hints, which bot checks treat as automated traffic. Fixed as a result: Cloudflare's "verify you
  are human" box appearing on sites that pass silently in Chrome, and video sites refusing their player ("the
  session has expired") or sending their ad tab to google.com. The values are the engine's own, copied from its
  first request that has them; nothing is spoofed.

### Downloader
- Fast (no re-encode) ranges no longer keep hidden seconds before their start. They began at the key frame before
  the chosen start, with an MP4 edit list telling players to skip the extra part; Windows Media Player ignores it, so
  clips appeared to start in the middle with picture and sound out of step. Such a range is now re-encoded from its
  exact start and checked with ffprobe.

## 0.16.0

### Browsing
- Picture in picture now uses a dedicated window instead of Chromium's built-in one: rounded corners, a thin
  frame, always on top, movable and resizable from its edges. Its position and size are stored and reused for
  every video, so the window no longer jumps or resizes between tracks.
- Picture-in-picture controls: back to tab, close, play/pause and a seek bar. The 10-second skip buttons are
  gone; on YouTube and YouTube Music previous/next track buttons are shown, always laid out left to right
  (they were mirrored in the Arabic interface).
- The picture-in-picture button over videos was removed. `Alt+P` and the video's context menu remain; `Alt+P`
  also closes the window from the browser or from the window itself.
- While a tab is in picture in picture, its place in the browser window shows a note with a button to bring
  the video back. Closing, moving or detaching the tab returns the video first; leaving the page closes the
  window.
- TikTok and Instagram play at the highest quality the site provides and the computer can decode (new
  setting, on by default).
- Sponsored posts are removed from the TikTok and Instagram feeds when the ad blocker is on (and not
  turned off for that site).
- Tab hover cards show only the page preview image; the title/address tooltip on tabs was removed.

### Downloader
- Fixed: on YouTube the selected range was ignored and the whole video was downloaded when the link contained
  extra parameters (`&list=`, `&pp=`, `&t=` …). The preview stored the site's normalised address, so the
  download no longer matched the preview and was started without the range.

## 0.15.1

### Downloader
- Range downloads are verified: a result that is not the selected range is cut locally instead of being saved as the whole video, and a site that cannot deliver a range falls back to a full download followed by a local cut.
- Videos available only in HEVC (common on TikTok) are converted to H.264 so they play in Windows' built-in players; previously Windows played the sound with no picture.
- Every download is checked with FFmpeg before it is reported as done; a "video" without a picture is retried another way instead of being saved.
- Preview metadata reuse now keeps the site's cookies (in a temporary, user-only file), which TikTok requires.
- The time fields were removed; the range is set with the timeline handles only, and the preview follows the handle being dragged.
- The preview has a volume control that starts at 25 % and remembers the last level.
- The window fits its height without scrolling; cut modes are compact buttons with tooltips and the job list shows the three latest jobs.
- Previews of sites that require their own headers (TikTok) now play inside the window.
- Cut files are named after the range, for example `Title [id] (1m57s-2m33s).mp4`.

### Browsing
- Reader view: a book button in the address bar on article pages shows the article alone, with images and captions, in a layout tuned for long Arabic and English text.
- Picture in picture: a button over videos on hover, `Alt+P`, or the video's context menu.
- Tab hover cards with a preview image, and tab search across all windows (`Ctrl+Shift+A`).
- Cookie consent popups are answered with "reject" using DuckDuckGo's Autoconsent rules (setting in Ads & privacy).
- YouTube: videos start at the highest available quality, and the dislike count is shown (Return YouTube Dislike). Both can be turned off.
- Short interface animations (tabs, menus, internal pages), disabled when Windows requests reduced motion.
- Fixed: the downloader and reader buttons could remain visible in the address bar on pages where they do not apply.

## 0.15.0

- Downloader: pick the part you want right away. A timeline appears with the video's preview, before anything downloads; only that part is downloaded (fast, or frame-exact). The preview player plays just your part. A site that can't send a part gets the whole video, cut on your computer.
- Downloads start right away: the details read for the preview are reused instead of reading the site again, and one bar shows the whole job.
- A new look for the downloader: big preview with length and site, the timeline, mode buttons with icons, a clear "Download 1080p · 0:23" button, cards with thumbnails, plain-language errors (the technical text is under "Details").
- TikTok For You: pressing the fox button while scrolling the feed now downloads the video on screen (the feed's address never changes, so 3zT builds the video's own link).
- Closing the downloader window stops everything it started, deletes its temporary files and clears its list (it asks first if something is still downloading). It opens empty next time.
- New setting: Settings → Ads & privacy → "Sign in with passkeys", off by default. While it is off, no site can open the Windows Security "insert your security key" window by itself; you continue with your password (a security key as your account's second step still works after you click).
- The passkey fix and Google's sign-in disguise now also reach the blank frames and windows a sign-in page makes, which is how the security-key window still appeared about one time in three. Fewer "Couldn't sign you in" pages from Google (it can still happen now and then: Try again).

## 0.14.0

- The video downloader has its own small window, separate from the browser's downloads. Before downloading it shows the video's picture, title, channel, length and link so you can confirm, and only offers the qualities the video really has.
- Its tools (yt-dlp, gallery-dl, FFmpeg) now come with the setup: no waiting the first time. They only run while something is downloading.
- Settings → About → Check for updates: looks for an update right away and downloads it; "Restart to update" installs it in seconds and brings your tabs back.
- A tidier bar: the fox button is smaller, and the ad-blocker shield sits next to the extensions button.
- The download button: a thin light-blue ring while downloading; when it is done the arrow turns blue until you open the list.
- Trimming: playing the video in the trim window plays only the part you picked.
- The new tab and the browser's own pages show the fox without the dark circle.
- The address bar no longer keeps the previous tab's address when you open or switch to another tab.
- Sign-in pages (Google...) no longer open the Windows Security "insert your security key" window by themselves: background passkey requests are answered "no passkey", also from embedded sign-in boxes. A passkey you choose yourself still works.

## 0.13.0

- New logo: the fox, everywhere (program, taskbar, setup, tabs). This update installs the full setup once so the program's own icon changes too.
- Video, audio and photo downloader built in (the former 3zT Download app): a fox button in the address bar on pages with a video or a post opens the downloads page with the link. Save the video (up to 4K), MP3 audio, or pick the photos of a post. The tools it needs are fetched and checked the first time you use it; nothing runs in the background.
- Trim a video before saving it, or trim any finished video in the downloads list: pick the start and end on a timeline with a preview. "Fast" keeps the quality (cuts at the nearest key frame), "Frame-exact" re-encodes to cut exactly.
- Drag a finished download from the list onto a website, the desktop or a folder.
- Downloads that failed on many sites now work: tabs opened by a site carry its exact request (form data, the page it came from, the opener), like Chrome. The empty tab that only started a download closes by itself.
- Arabic file names are kept (they used to be saved as "download").
- Sign-in pages no longer pop up the Windows Security window by themselves; a passkey you choose still works.
- Pin tabs (right-click a tab). More Chrome shortcuts: Ctrl+PgUp/PgDn, Ctrl+Shift+PgUp/PgDn, Ctrl+Shift+W, F3, Alt+Home. Save link, copy image address, save video in the right-click menu.
- Faster start (the ad lists are kept ready), the ad blocker follows each rule's resource types, private-window downloads are not kept in the list, errors are written to a small log file.

## 0.12.8

- Translate page now works in place, like Chrome: the page stays where it is and keeps working, its text is swapped for the translation, new text is translated as it appears, and other pages of the same site are translated too until you press the button again. No more trip through Google Translate's site.
- Ctrl+Shift+T after closing and reopening the browser: closed tabs are kept across restarts, and if tabs are not restored on start, the first Ctrl+Shift+T brings back all the tabs that were open.
- The browser's own pages show as 3zt://settings, 3zt://downloads... for the browser's own pages.
- Past searches under the address bar all line up on the right in the Arabic interface, English ones too.

## 0.12.7

- YouTube's suggested videos on the right of a video show again. One of the signals added in 0.12.5 against the "ad blockers are not allowed" popup stopped YouTube from drawing that list; it is removed, the rest stays (no popup, no ads).

## 0.12.6

- Keyboard shortcuts (Ctrl+T, Ctrl+W, Ctrl+L, Ctrl+Tab...) work again while the keyboard is on the Arabic layout: 3zT now reads which key is pressed, not the letter it types, like Chrome.

## 0.12.5

- YouTube's "Ad blockers are not allowed" popup no longer shows up: 3zT tells YouTube what uBlock Origin tells it, its changes look built in, and if the popup still opens it is closed and the video keeps playing.
- Much faster updates: when only 3zT's own code changed, the update is a few MB and is swapped in within a second when you close the browser, instead of reinstalling all of Chromium. The full setup is still used when Chromium itself changes.

## 0.12.4

- New switch in Settings → General: "Thmanyah font on every site". It puts the Thmanyah font on the text of websites (YouTube, Google, X...), while icons and code keep their own font. Off by default; needs the Thmanyah font installed on Windows.

## 0.12.3

- The search box and the AI button on the new tab (also when it is set to Gemini) now use the Thmanyah font too.

## 0.12.2

- The browser's own pages (top bar, new tab, settings, history, downloads, passwords, tasks) now use the Thmanyah font. It is also a new choice for the clock and date on the new tab. Install the free Thmanyah font from thmanyah.com to see it; without it, the previous font is used.

## 0.12.1

- Past searches in the address bar no longer include your Google AI Mode chats, and a search counts once even when Google opens it a few times, so the list really shows what you search most, then the latest.

## 0.12.0

- Sites that are already dark (like YouTube) now keep their own colours: white controls such as YouTube's volume bar stay white instead of turning black. Light sites are still darkened, and a site switching between light and dark is followed.
- Your past searches show only when you click the empty address bar (not by themselves on a new tab), with the ones you search most often first, then the latest.

## 0.11.0

- No more white: pages no longer flash white while loading, and every site is dark. Sites with a dark design use it; the rest are darkened automatically (photos and video stay as they are). Can be turned off in Settings → General.
- Address bar: Arabic is written right to left, and your past searches show up (all of them when the bar is empty, matching ones while you type). Arabic Google suggestions work again.
- Faster: a ready page process makes opening sites quicker, the browser connects to a link's site while your mouse is on it (before you click), and extensions load at the same time at start.

## 0.10.0

- Site permissions: a small bar under the address bar asks when a site wants your camera, microphone, location, notifications and more. It never blocks the browser and closes by itself after a few seconds (the site is refused that time). Allow and Block are remembered per site.
- The shield panel now shows this site's permissions and lets you change them; Settings lists every site.
- Screen sharing works (Meet, Discord and others): pick a screen or a window. USB, HID and serial devices can be picked too.
- Camera and microphone are asked separately, and sites can no longer read your screen layout without asking.
- Passwords are matched with the official list of web addresses, so different sites on shared hosts (like github.io) never see each other's passwords, and passwords are only ever saved encrypted.
- Updates are now signed: the browser only installs an update carrying the project's signature.
- Lighter: the address bar no longer runs a hidden animation all the time (it used a little CPU even when idle), and the ad counter no longer writes to disk on every blocked ad.

## 0.9.0

- Silent updates: 3zT downloads new versions in the background and installs them when you close it. Next time you open it, a short green note says it was updated, with a Details button.
- Download list: press the download button in the bar to see this session's downloads. Click a file to open it, or the folder button to show it in File Explorer. You can pause, resume, cancel and retry from the list.
- Ctrl+J opens the downloads page.

## 0.8.0

- Chrome Web Store: press "Add to 3zT" on any extension to install it; extensions update by themselves.
- New dark installer with a desktop shortcut option; the app is now called 3zT.
- New logo (the monkey only) and a new background video.
