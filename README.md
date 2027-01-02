<p align="center">
  <img src="assets/logo.png" width="132" alt="3zT logo">
</p>

<h1 align="center">3zT Browser</h1>

<p align="center">
  A lightweight Chromium-based desktop browser for Windows with a built-in ad blocker, download manager,
  video downloader and reader view, and the YouTube and Twitch tools most people install as extensions.
</p>

<p align="center">
  <a href="https://github.com/abogzah559-wq/3zT-Browser/releases/latest"><b>Download for Windows</b></a>
  &nbsp;·&nbsp; Windows 10 / 11, 64-bit &nbsp;·&nbsp; Arabic and English interface &nbsp;·&nbsp; MIT License
</p>

<p align="center">
  <img src="assets/screen-new-tab.webp" width="49%" alt="The new tab page: clock, date and search box with its list of assistants">
  <img src="assets/screen-website.webp" width="49%" alt="A light website shown dark, with the address bar in its colour">
</p>

---

## Contents

- [Overview](#overview)
- [Installation](#installation)
- [Features](#features)
- [Architecture](#architecture)
- [Performance](#performance)
- [Privacy](#privacy)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [User data](#user-data)
- [Building from source](#building-from-source)
- [Testing](#testing)
- [Known limitations](#known-limitations)
- [FAQ](#faq)
- [Contributing](#contributing)
- [Credits and licenses](#credits-and-licenses)

## Overview

A typical Chrome setup ends up with half a dozen extensions: an ad blocker, SponsorBlock, a YouTube
cleaner, a Twitch ad blocker, a download manager and a video downloader. Each extension adds its own
process and background page.

3zT implements those features inside the browser instead:

- **No extension processes for common tasks.** Ad blocking, SponsorBlock, YouTube cleanup, Twitch ad
  blocking, cookie-popup handling and the downloaders are part of the browser.
- **No background services.** No account, sync, telemetry, component updater or Chromium background
  networking (`--disable-background-networking`); no media-router or optimization-hints services.
- **Load on demand.** Features such as the reader view and the video downloader load their code only
  when they are used, and the downloader's tools run only while a job is active. The engine for large files ends
  45 seconds after the last one.
- **Still when nobody looks.** The new tab page stops moving when the computer has not been touched for a minute, when
  its window is minimised or when another window covers it, gives back the memory of its video, and goes on from the
  same picture at the first touch. What 3zT adds to web pages rests while a tab is hidden.
- **Sleeping tabs.** Tabs left unused for a configurable time (5–60 minutes) release their memory. When
  selected they come back scrolled to the same place, with their back and forward pages. A tab is kept awake while it
  plays sound, uses the camera, microphone or screen, is starting a download, or holds text typed into the page and not
  yet sent. Pinned tabs wait twice as long. When the computer runs short of memory, the idle tab using the most sleeps
  first.

Two performance modes are available in Settings:

| Mode | Behaviour |
|---|---|
| **Normal** (default) | Lowest memory use: sleeping tabs, and background tabs are throttled as in Chrome. |
| **Very fast** | Background tabs keep full speed, GPU rasterization is forced on, more raster threads and zero-copy uploads. Uses somewhat more memory and power. |

## Installation

Windows 10 or 11, 64-bit.

1. Download `3zT-Browser-Setup.exe` from the [latest release](https://github.com/abogzah559-wq/3zT-Browser/releases/latest).
2. Run it. The installer needs no administrator rights and installs for the current user
   (`%LOCALAPPDATA%\Programs\3zT`).

The installer is not code-signed yet, so Windows SmartScreen may show a warning the first time;
choose **More info → Run anyway**.

**Default browser:** *Settings → Default browser → Make default*, then select 3zT in the Windows
dialog (Windows requires the user to confirm this choice).

**Updates** are automatic. The browser reads a small `latest.json` file attached to the latest release (a plain
download, without the GitHub API's rate limit; the API is the fallback), downloads a
newer installer and verifies both its SHA-256 digest and an Ed25519 signature produced by the release
workflow (the private key exists only in the repository's secrets; the public key is built into the
browser). The update is installed silently when the browser is closed, and a short note with the release
notes appears on the next start. *Settings → About → Check for updates* checks immediately. When only 3zT's own code
changed, the update is its app folder alone (about 4 MB); if that version does not manage to open a window twice in a
row, the version before it comes back by itself. If Windows was shut down with 3zT open, it goes in at the next start. Version 0.8.0 and copies moved by hand without the installer do not
update: [download the installer](https://github.com/abogzah559-wq/3zT-Browser/releases/latest) once.

**Uninstall** from *Windows Settings → Apps*. The profile in `%APPDATA%\3zT Browser` is kept unless you
delete it.

## Features

### Browsing

- Chromium engine (via Electron), so pages render and behave as in Chrome.
- Dark interface with no white flash while pages load. Optional *Dark mode for every site* uses a
  site's own dark theme when it has one and Chromium's automatic dark mode otherwise. 3zT finds out which sites are
  dark by themselves and remembers it, so they are left alone from their first picture on. *This site* in the menu
  shows one website the way it was made.
- Tabs above a floating toolbar that takes the colour of the current site. Pinned tabs, drag a tab out
  into a new window or onto another window, and edge snapping while dragging.
- The window buttons are on the left in the Arabic interface and on the right in the English one, in every window with
  a bar. Their side and their height can be set.
- **Tab hover cards:** hovering a tab shows a small preview image of its page (no text overlay).
- **Tab search** (`Ctrl+Shift+A` or the arrow next to the tabs): searches the open tabs of every window,
  labelled by window, and recently closed tabs. Selecting a result switches to the tab without
  reloading it. Incognito tabs are only listed from their own incognito window.
- **Reader view:** a book button appears in the address bar on article pages. It shows the article
  alone, with its images and captions in their original order, in a layout tuned for long Arabic and
  English text (per-paragraph text direction, adjustable size and width, reading progress, estimated
  reading time).
- **Picture in picture** (`Alt+P` or the video's context menu, on any site including embedded players):
  the video plays in 3zT's own always-on-top window with rounded corners and a thin frame, instead of
  Chromium's built-in one. It can be moved and resized from its edges, and it reopens at the last position
  and size regardless of the video's aspect ratio. Controls appear on hover: back to the tab, close,
  play/pause and a seek bar; on YouTube and YouTube Music also previous/next track. The tab stays in the
  strip and shows a "bring it back" note in its place.
- Address bar with history, previous searches and Google suggestions; preconnects to likely targets.
- The page of a link on the same website is loaded ahead once the mouse has rested on it (Chromium's prefetch, one at a
  time), and opened from memory when it is clicked. Not for links that do something (signing out, a cart, a vote, a
  file), not on battery in the normal mode, not with data saving on, and not on websites that open their links
  themselves. Electron keeps no pages for going back (bfcache) and does not open a page it rendered ahead (prerender).
- Page and frame loads carry the engine's User-Agent Client Hints (`Sec-CH-UA`…), which Electron otherwise sends
  only with subresources; their absence on navigations is what bot checks flag as automated traffic.
- In-page translation (Google Translate), find in page, per-site zoom, printing, full screen,
  developer tools, private windows.
- Links, forms and scripts that open new tabs keep the original request (POST data, Referer,
  `window.opener`), which download sites depend on.
- External protocols (`mailto:`, `discord://`, …) open through Windows after
  confirmation; a mail link you press opens at once.
- Subtle interface animations (about 150 ms, opacity and movement only), disabled when Windows
  requests reduced motion.

### New tab page

- Clock, date, search box, and shortcuts from the bookmarks bar. Sizes, opacity, position and fonts can be changed; the
  fonts can be from Google Fonts, installed on the computer or a file of your own. The clock and the date are centred by
  their visible shape with every font. Deleting a shortcut deletes its bookmark, and can be taken back for a moment.
- A moving background (a video, a picture of your own, or one of the drawn themes). It stops while the page is not on
  screen, and while nobody is at the computer.
- The search box sends to Google, and its AI button (or Ctrl+Enter) to an assistant: ChatGPT, Gemini, Google AI or Grok,
  chosen from the list beside it. Gemini takes no text from an address, so the text is copied and the page says to paste
  it. A picture pasted into the box is handled the same way. (Grok shows the question and asks before it is sent.)

### Ad blocking and privacy protection

- Network-level blocker using the public **EasyList** and **EasyPrivacy** lists, refreshed in the
  background. Its panel, under *Ad blocker* in the ⋮ menu, shows the number of blocked items on the page and
  turns the blocker off for one site or for all of them.
- YouTube and Twitch video ads are blocked. On YouTube this uses **AdGuard's YouTube rules** from AdGuard Base
  filter, run with AdGuard's scriptlet library. Both are downloaded at runtime, checked (the list's checksum and
  the presence of the rules YouTube's current checks need) and refreshed every 12 hours, so YouTube's frequent
  changes to its ad-blocker detection (late starts, "Experiencing interruptions?", ads in long videos) are followed
  by AdGuard's fixes without a 3zT update. The rules change the player's data before the player reads it rather
  than removing ads after they arrive. Until they are downloaded, a built-in fallback is used.
- **Link cleaning** (on by default, *Settings → Ads & privacy*): tracking fields such as `utm_source`, `fbclid`
  or `gclid` are removed from an address before the page opens, and tracking redirects (for example Google's
  `/url?q=`) go straight to the real address. "Copy link" copies the clean address. The rules are
  **ClearURLs'**, downloaded at runtime and verified against the project's published SHA-256; a short built-in
  list is used until then.
- **Fingerprinting protection** (on by default, light): what a page reads back from a canvas that is not on the
  page, or from sound rendered offline, is changed by a few imperceptible values: the same on the same site,
  different on every other site, so trackers cannot match one computer across sites. Canvases shown on the page
  and live audio are never touched. Off for sites excluded from the ad blocker.
- Sponsored posts in the TikTok and Instagram feeds are removed
  from the feed data before the page renders it, so no empty slots are left (follows the ad blocker and
  its per-site switch).
- **Pop-up ads:** a new tab or window that a page opens to another site is allowed only when it is the link or
  form that was clicked (or a sign-in window). Scripted pop-unders, including blank tabs that are redirected to an
  ad afterwards, are closed quietly and counted by the ad blocker. A link you click opens also when the lists name
  its website; only hosts they mark `$popup` are refused. "Off for this site" lets a site's pop-ups through as well.
- **Empty ad slots are folded away**: when an ad's picture or frame is blocked, the box the page made for it
  is hidden together with wrappers that held nothing else. This also covers slots built by ad scripts served
  from rotating domains (an empty frame written next to a third-party script, with no picture or video in it
  after a few seconds), and the boxes pages keep for Google's and Taboola's ads (`div-gpt-ad…`,
  `ins.adsbygoogle`, …), which stay empty once those scripts are stopped. Ad networks that move to a new domain
  every few days are also recognised by the fixed shape of their addresses.
- **Cookie popups:** consent dialogs are answered with "reject" / "necessary only" by DuckDuckGo's
  Autoconsent rules, the same way a person would click them, so pages are not left locked behind a
  hidden overlay. The rules are loaded only on pages that show signs of a consent manager. Sites excluded
  from the ad blocker are left untouched. Dialogs the shared rules do not cover yet are handled by the browser's
  own rules in [`src/consent-rules.json`](src/consent-rules.json) (same format).
- **Human-verification frames** (Cloudflare Turnstile, hCaptcha, reCAPTCHA) are never modified: no fingerprint
  protection, passkey handling or ad-slot folding runs inside them, since any change makes their check fail.
- **Passkeys are off by default** (*Settings → Ads & privacy*). Sites cannot open the Windows Security
  ("insert your security key") dialog on their own, including through embedded frames or blank frames
  created by the page. A security key used as a second sign-in step still works after a click. When
  enabled, only requests the user did not initiate are refused.

### Song recognition

- The **music button** in the bar names the song playing in a tab. One press: the result drops down with the title,
  the artist and a *Copy* button.
- The tab used is the current one when it plays sound, otherwise another tab that does (a private window only
  looks at its own tabs). Music sites that publish what is playing through the Media Session API (YouTube Music,
  SoundCloud and others) are read directly, with nothing sent anywhere.
- Elsewhere the browser listens to that tab only (not the whole computer) for up to 11 seconds while it keeps
  playing normally. At 4, 7.5 and 11 seconds what was heard so far is turned into an audio fingerprint on this
  computer, and only the fingerprint, never the recording, is sent to Shazam's recognition service. A found song
  ends the listening early; a fingerprint takes about half a second on a worker thread.
- The fingerprint code is [shazam-api](https://github.com/asivery/node-shazam-api) (GPL-2.0) with
  [fft.js](https://github.com/indutny/fft.js) (MIT). They are not part of 3zT or its setup: they are downloaded
  from npm through jsDelivr the first time the button is used, every file checked against a SHA-256 pinned in
  `src/songid.js`, kept in `songid\`, and checked again each time they are loaded. Nothing runs before the button
  is pressed.
- Shazam does not offer a public API; the requests are the ones its apps make. If Shazam changes them, the button
  reports that it could not check until the library is updated.

### YouTube and Twitch

- **SponsorBlock**: skips sponsor segments, self-promotion and similar categories.
- **Clean YouTube**: hide Shorts, comments, recommendations, notifications, likes, views and more.
- **Highest quality automatically**: every video starts at the best available quality instead of
  *Auto*; a quality selected manually is kept for that video.
- **"Video unavailable … Error code: 151"** (YouTube's Restricted Mode, served now and then on a network and an
  account that have none, until the browser was restarted): read from the player's own answer, then YouTube's
  until-closed cookies are cleared (sign-in stays), connections renewed and the page loaded again, at most once
  every 10 minutes and noted in `logs/3zt.log`.

### TikTok and Instagram

- **Video-first layout** (on by default, *Settings → General*): on TikTok the action buttons (like, comment, save,
  share), the caption and the eye button sit in the bottom-right corner just above the video bar, in the same
  place for every video, wide or tall; buttons and caption stay hidden until the eye button is pressed. The feed
  arrows are fixed at the left edge of the screen on both sites. TikTok's side menu is collapsed to its icons once,
  when it is wide. Instagram uses a black background in dark mode. On TikTok the parts are
  found by the names listed in [`src/social-layout.json`](src/social-layout.json), newest first, then by what they
  contain (TikTok's own test ids for the like / comment / share buttons, the author link, the arrow buttons), and
  the playing video by its position on screen. The styles apply only to the browser's own marks on those parts, and
  only while the video was found; when one of them would not land where it is put, or the page is smaller than
  900 × 430, TikTok's own layout stays. The parts are placed once, when the page has settled
  after a change of the window. A TikTok redesign can therefore only bring back TikTok's own layout, never a broken one. The same JSON file is
  downloaded from this repository's main branch every few hours and checked (selectors only, size and character
  limits) before use, so a TikTok rename is fixed for every installed copy by updating that file.
- **Highest quality playback** (on by default, *Settings → General*): both sites send several qualities of
  each video and let their player pick, usually a low one in a desktop window. The video data is adjusted
  before the player reads it so only the highest quality this computer can decode is offered (TikTok's
  stream list, Instagram's DASH manifest and file list). HEVC streams are only chosen when the system can
  decode them.
- **Dislike count** from the Return YouTube Dislike project.
- **Keeps playing:** YouTube's "Video paused. Continue watching?" is answered when YouTube paused a playing
  video by itself (never after your own click), so playlists and autoplay continue.
- Twitch ad blocking.

### Download manager

- Native "Save as" dialog starting in the last folder used (optional), pause, resume (also across
  restarts), cancel and retry.
- **Large files (5 MB and up) are downloaded by [aria2](https://github.com/aria2/aria2)** with up to 16
  connections per file and automatic retries. Chromium starts every download and is only stopped once aria2
  is receiving the same file (same size), so links aria2 cannot fetch — form posts, one-time links, servers
  that refuse a second request — simply continue in Chromium. aria2 runs hidden, only while it has work,
  listens on `127.0.0.1` behind a random secret, and closes with the browser after saving its progress.
  Smaller files are downloaded by Chromium.
  One of these that breaks off (the network was gone, the website ended it) goes on by itself from its place, and is tried
  again for two minutes as long as nothing more of it comes.
- Toolbar list for the current session and a downloads page (`3zt://downloads`, `Ctrl+J`) with history
  and search.
- Drag a finished file onto a website, the desktop or a folder.
- Non-Latin file names are preserved (`Content-Disposition`, `filename*=UTF-8''…`, `<a download>`).
- Tabs opened only to start a download close automatically. Incognito downloads are not listed in normal
  windows.

### Video, audio and photo downloader

A fox button appears in the address bar on pages with a video or a post (YouTube, TikTok, Instagram,
X, Facebook, Reddit, Vimeo, SoundCloud and other sites supported by yt-dlp, or any page playing a real
video). It opens the downloader window with the link filled in.

- A preview with title, channel, duration and site appears before anything is downloaded.
- Save **video** (best or a chosen resolution, MP4), **audio** (MP3) or the **photos** of a post, with a
  picker for which photos to keep.
- **Download only a part:** drag the two handles on the timeline under the preview; the preview plays
  only the selected range. Two cut modes:
  - *Fast cut*: no re-encoding; the cut starts at the nearest key frame, possibly a few seconds early.
  - *Exact cut*: the edges are re-encoded so the cut is frame-accurate.
- Every result is checked before it is reported as done (with FFmpeg): it must contain a video stream
  for video downloads, and a cut must match the selected range. If a site cannot deliver a range, the
  whole video is downloaded and cut locally. Cut files are named after the range, for example
  `Title [id] (1m57s-2m33s).mp4`.
- Videos that are only available in **HEVC** (common on TikTok, and not playable in Windows without a
  paid extension) are converted to H.264 so they play everywhere. YouTube's high-resolution VP9/AV1
  formats are kept as they are.
- On TikTok's *For You* feed, where the address does not change while scrolling, the button takes the
  video currently on screen.
- Content that requires signing in works with the site's own cookies, passed to the tools in a
  temporary file readable only by the current user and deleted after use. YouTube is asked without them first,
  and with them only when that fails (a private, members-only or age-restricted video, for one).
- The preview volume starts at 25 % and remembers the last level.
- Closing the window stops every process it started, deletes its temporary files and clears its list.

The tools — [yt-dlp](https://github.com/yt-dlp/yt-dlp), [gallery-dl](https://github.com/mikf/gallery-dl)
and [FFmpeg](https://ffmpeg.org) — are bundled with the installer, verified against the SHA-256 sums
their releases publish, and run as separate processes only while a job is active. Sites change often, YouTube
most of all, so while the downloader is used the newest yt-dlp and gallery-dl are looked for once a day and when a
download fails; the failed one is then tried again. *Update download tools* does it at once. A file without the
published checksum is never used.

<p align="center"><img src="assets/screen-downloader.webp" width="380" alt="The downloader: preview, part to cut out, format and quality"></p>

### Passwords, permissions and settings

- Saved passwords are encrypted with Windows DPAPI (Electron `safeStorage`). Sites are matched with the
  Public Suffix List and filled only after the account is picked from the list under the field. Import from a
  Chrome CSV export. Only the passwords page itself can list, show or delete passwords, and it can move to the
  recycle bin only the CSV file just imported. The browser's own pages carry a strict Content Security Policy
  (scripts from the app folder only).
- Sensitive permissions (camera, microphone, location, notifications, clipboard read, MIDI, USB / HID /
  serial, screen sharing) are requested through a small non-blocking bar and remembered per site. A permission
  not answered yet reads as "ask" to the page (`Notification.permission` is `default`, `permissions.query` gives
  `prompt`), as in Chrome, so sites ask instead of treating it as blocked.
- **Pages see what they would see in Chrome** where Electron differs: `window.chrome` has `app`, `csi()` and
  `loadTimes()`, and the Accept-Language header lists the same languages as `navigator.languages` (the browser's
  language, then Windows' preferred languages). Bot checks compare exactly these with Chrome;
  [`tests/fp-check.mjs`](tests/fp-check.mjs) shows what is still different (the brand list says Chromium, not
  Google Chrome).
- A single settings page (`3zt://settings`) with an Arabic (right-to-left) or English interface.
- Task manager (`Shift+Esc`) with memory and CPU per tab.

<p align="center">
  <img src="assets/screen-settings.webp" width="49%" alt="Settings">
  <img src="assets/screen-menu.webp" width="49%" alt="The main menu, with the switch for the site that is open">
</p>

### Extensions

Manifest V3 extensions can be installed from the Chrome Web Store (**Add to 3zT**), copied from an
existing Chrome profile on first start, or loaded from a folder. Electron implements a subset of the
Chrome extension APIs; 3zT adds what is missing where it can (`storage.sync`, `webNavigation`, `tabs.onUpdated`,
`runtime.onInstalled`, badge text). Other parts of Chrome that Electron does not have are there but do nothing, so that an
extension that also uses them still runs: `contextMenus`, `commands`, `notifications`, `cookies`, `downloads`, `bookmarks`,
`history`, `sidePanel` and a few more. Rules about requests (`declarativeNetRequest`, `webRequest`) have no effect: the
browser looks at every request itself, with its own ad blocker, and says so before such an extension is installed. The
extension finds its rules as it left them, but they are not loaded into memory ([`tests/extrules.mjs`](tests/extrules.mjs)).
`nativeMessaging` is not supported; "Import from Chrome" leaves out extensions that need it or `offscreen` documents.

## Architecture

3zT is an Electron application without npm dependencies; third-party code is vendored or fetched at
build time with integrity checks.

```
src/
  boot.js              the entry: hands a link to the copy already open, waits for an update being installed (installing.js),
                       goes back to the version before when an update cannot start, and loads main.js
  main.js              main process: windows, tabs, toolbar state, settings, permissions, IPC,
                       reader view, tab previews and search
  tabsleep.js          tabs that sleep and come back as they were
  tabdrag.js           a tab dragged out of the strip, to the edges of the screen or into another window
  presence.js          is anybody at the computer? (the new tab page rests when not)
  giveback.js          memory that closed tabs leave behind is given back when nobody is at the computer
  barback.js           the toolbar is loaded again when its process ends by itself
  uistate.js           what the toolbar is told as it changes
  requests.js          the look at each network request: the blocker, link cleaning, client hints, sign-in pages
  settings.js          the settings file; store.js reads and saves this and the other JSON files
  history.js           the history (history.ndjson: a line for each visit)
  kept.js              a list with a limit, for everything that is remembered while the browser runs
  startlog.js          how long each start took (logs/startup.jsonl)
  extensions.js        extensions from Chrome, the Web Store and folders (ext-import.js adapts them to Electron, with ext-shim.js and ext-nav.js)
  webstore.js          the Chrome Web Store: installs, updates (crx.js checks and opens a downloaded package)
  darkmode.js          which websites are dark by themselves (found out in preload-newtab.js)
  striptint.js         the current site's colour for the toolbar
  session.js           the windows and tabs of last time, and what was closed (address.js, bookmarks.js, icons.js: what their names say)
  commands.js          what the browser does for a key or a button, and which keys
  smallwindows.js      the small windows websites open, to sign in for example
  pageasks.js          what a page asks before it is left, and names and passwords for a server (leaving.js: what closing 3zT would lose)
  diskpages.js         pages opened from the disk: what they may read
  menus.js             the right-click menus and the browser's questions, drawn by the toolbar (ui/ask.js)
  failed.js            the page for a website that did not open (ui/failed.css)
  autoconsent.js       cookie popups: DuckDuckGo's Autoconsent and the rules a page needs
  default-browser.js   3zT as a browser of Windows
  pip.js               picture in picture: the tab's page moves into a small framed window showing only
                       the video (ui/pip.html draws the frame and controls, preload-pip.js its bridge)
  preload-newtab.js    preload for every tab: the internal pages' API, and in websites what every page uses, in a world of
                       its own (dark websites, link hints, text being typed)
  pageboot.js          what a page is answered when it opens, and the parts it asks for later
  page/                those parts: YouTube, TikTok/Instagram quality, passkeys, fingerprinting, passwords, translation,
                       reader view, cookie popups, empty ad slots, loading the next page ahead
  preload-ui.js        allow-listed bridge for the toolbar
  preload-ext.js       lets the small window of an extension close itself
  features.js          SponsorBlock, Return YouTube Dislike, Clean YouTube, Twitch
  adblock.js           EasyList / EasyPrivacy host matcher with resource types
  cleanlinks.js        link cleaning with ClearURLs' rules
  sociallayout.js      names of TikTok's page parts for the TikTok / Instagram layout (inject/social-view.*),
                       kept up to date from social-layout.json on GitHub
  songid.js            song recognition: the fingerprint library (downloaded, checksums pinned), the worker
                       thread that runs it, Shazam's answer (ui/songid.html is the hidden page that hears a tab)
  downloads.js         download manager (hands large files to aria2; dlnames.js: what a file is called)
  aria2.js             the aria2 helper process and its JSON-RPC connection
  downloaderwin.js     the downloader's window and what it asks for
  media/engine.js      video / audio / photo downloader: how a link is tried, cut and checked
  media/tools.js       yt-dlp, gallery-dl and FFmpeg: where they come from and how they stay current
  media/detect.js      which pages show the downloader button
  updater.js           signed silent updates
  permissions.js       site permissions
  passwords.js         encrypted password store
  consent-rules.json   the browser's own cookie-popup rules (Autoconsent format)
  legacy.js            names used before 0.22.0, read only to migrate existing installs
  ui/                  toolbar and tab strip; tokens.css has the colours, corners, shadows, sizes and times of every interface
  newtab/              internal pages (new tab, settings, history, downloads, passwords, task manager,
                       downloader window, reader view)
  inject/              scripts injected into Twitch (third-party) and TikTok / Instagram
  vendor/              Readability, tldts; Autoconsent (added at build time)
scripts/               build_win.py, fetch_tools.mjs, fetch_autoconsent.mjs, make_app_bundle.py, sign-update.mjs, latest-json.mjs, check-commits.mjs
tests/                 e2e.mjs, bar.mjs, newtab.mjs, asks.mjs, notes.mjs, windows.mjs, tabs.mjs, addresses.mjs, shortcuts.mjs, firsttiles.mjs, icons.mjs, drawn.mjs, songid.mjs, social.mjs, social-layout.mjs, history.mjs, stores.mjs, limits.mjs, extensions.mjs, webstore.mjs, extrules.mjs, known-extensions.mjs, real.mjs, sites-real.mjs, passwords.mjs, permissions.mjs, ending.mjs, controls.mjs, disk.mjs, pages.mjs, ytrules.mjs, updater.mjs, update-test.mjs, setup-cut.mjs, upgrade.mjs, contract.mjs, startup.mjs, adblock.mjs, crx.mjs, dark.mjs, looks.mjs,
                       style.mjs, faces.mjs, blocking.mjs, menus.mjs, frames.mjs, engine.mjs, downloads.mjs, savewindow.mjs,
                       kill.mjs, leaks.mjs, left.mjs, dragging.mjs, rest.mjs, soak.mjs, lightness.mjs, measure.mjs, media-tools.mjs, media-real.mjs, bench.mjs, speed.mjs, resources.mjs, dark-sites.mjs, site-check.mjs, site-report.mjs, fp-check.mjs; lib/ starts and stops browsers for them
installer/             Inno Setup script, wizard images, in-app release notes (Arabic)
```

**Process model.** Chromium's standard model: one browser process, one GPU process, one network service
and one renderer per site, plus a crashpad handler. This is what Windows Task Manager shows under 3zT.
Built-in features run in the browser process or inside the pages' own renderers, so they do not add
processes the way extensions do. The separation is what keeps a crashed or hung page from taking down
the browser and isolates sites from each other.

**Page features** run in the preload's isolated world, not in the page's JavaScript context. Where a
feature has to use the page's own objects (YouTube's player API, a consent manager's API, the
passkey policy), a minimal script is injected into the page and the replaced functions present their
original source to `Function.prototype.toString`.

**Reader view.** On page load the preload runs Mozilla's `isProbablyReaderable` heuristic. When the
button is pressed, the article is extracted from a clone of the document with Mozilla Readability and
handed to the browser process, which opens `reader.html` in the same tab. The reader page parses the
HTML with `DOMParser` (nothing executes) and rebuilds it from an allow-list of elements and attributes;
only `http(s)` links and images are kept. A strict Content-Security-Policy blocks scripts, frames, forms
and network access other than images.

**Downloader.** Each job tries, in order: the metadata already fetched for the preview
(`--load-info-json`) with only the selected range (`--download-sections`); a fresh extraction with the
range; the whole file followed by a local cut. Each result is probed with FFmpeg before the next step is
chosen. Site-specific preview headers (for example TikTok's Referer and cookies) are served to the
preview player through a session-scoped `ztpv://` protocol with random, window-bound tokens. There is no
local HTTP server and no listening port.

**Updates.** The release workflow signs `setup filename + version + SHA-256` with Ed25519. The browser
downloads the installer, checks the digest and signature, checks the digest again right before installing it on
exit, and installs it. If the computer goes off while the installer replaces files, Windows runs it once more at the
next sign-in. A weekly workflow ([`electron-watch.yml`](.github/workflows/electron-watch.yml)) looks for
new Electron patch releases (Chromium security fixes) and runs the full test suite on a branch with the update.

## Performance

Measured automatically for every release on GitHub-hosted Windows runners (no GPU), each browser with a
fresh profile. See each release's notes for its own figures.

**Memory** ([`tests/bench.mjs`](tests/bench.mjs)) — three sites in three tabs (Wikipedia, GitHub,
Stack Overflow), total private memory of all processes averaged 30 and 60 s after the last tab opened,
two rounds in opposite order:

| Run | 3zT | Brave | Google Chrome |
|---|---|---|---|
| 0.8.0, run 1 | **399 MB** (7 processes) | 440 MB (12) | 738 MB (34) |
| 0.8.0, run 2 | **396 MB** (7) | 436 MB (12) | 908 MB (35) |
| 0.9.0 | 407 MB (7) | **392 MB** (10) | 870 MB (34) |
| 0.13.0 | **390 MB** (7) | 454 MB (10) | 906 MB (34) |
| 0.14.0 | 388 MB (7) | 450 MB (10) | **360 MB** (10) |
| 0.23.0 | **397 MB** (7) | not measured | 654 MB (21) |

Results vary between runs; Chrome's process count in particular differs from run to run. In most runs
3zT used roughly half of Chrome's memory and slightly less than Brave. Without extensions installed in
the other browsers, these figures understate the difference for users who rely on the extensions listed
above.

**Start** ([`tests/measure.mjs`](tests/measure.mjs)) — from starting the program to its first window on the screen, medians
of 10 on one GitHub-hosted Windows runner, 22 December 2026. *Cold*: the program's files are no longer in memory;
*warm*: it was open a moment ago. *Used*: a profile with 30 tabs, a long history and two extensions.

| | 0.22.1 | 0.23.0 | Google Chrome |
|---|---|---|---|
| Cold, new profile | 1235 ms | **823 ms** | 1122 ms |
| Warm, new profile | 375 ms | **150 ms** | 295 ms |
| Cold, used profile | 1800 ms | **940 ms** | — |
| Warm, used profile | 662 ms | **160 ms** | — |

**Page load** ([`tests/speed.mjs`](tests/speed.mjs)) — six sites, empty and warm cache, medians of two
passes. All three browsers share the Chromium engine and load pages in about the same time; the ranking
changes with the runner's network. 3zT's advantage is lower memory use and not downloading ads and
trackers.

**Everyday resource use** ([`tests/resources.mjs`](tests/resources.mjs)) — memory and CPU with 1, 5 and
10 sites, a playing video, a second window, a download, and after opening and closing 40 tabs.

## Privacy

- No account, sync, telemetry or crash reporting.
- Network connections made by 3zT itself, apart from the sites you visit:
  - Google, for search suggestions and translation when used, and for the icon of a shortcut on the new tab page that
    has none saved yet (the shortcut's address);
  - `easylist.to`, for the filter lists;
  - `filters.adtidy.org`, for AdGuard Base filter's YouTube rules (checked every 12 hours, downloaded only when changed);
  - `cdn.jsdelivr.net`, for AdGuard's scriptlet library (one pinned release);
  - `rules2.clearurls.xyz`, for the link-cleaning rules (every few days);
  - `raw.githubusercontent.com`, for the names of TikTok's page parts used by the TikTok layout (every few hours,
    downloaded only when changed);
  - when the music button is pressed: `amp.shazam.com` (an audio fingerprint of a few seconds, the time zone and
    a random request ID; no recording, page address or account), and `cdn.jsdelivr.net` once for the fingerprint
    library;
  - `sponsor.ajay.app`, on YouTube with SponsorBlock enabled (a 4-character hash prefix of the video ID);
  - `returnyoutubedislikeapi.com`, on YouTube with the dislike count enabled (the video ID);
  - Google's extension servers, when installing or updating a Chrome Web Store extension;
  - `github.com` (and `api.github.com` as a fallback), every few hours, to check for updates (installed copies only);
  - for the video downloader, the site being downloaded from, and GitHub / Codeberg for newer tools (once a day while
    the downloader is used, and at most once an hour when a download fails);
  - `fonts.googleapis.com` and `fonts.gstatic.com`, only when you give the new tab page a font from its list
    (not the default one or one of your own) or open the list, which shows each font in its own letters.
- Cookie-popup rules and the reader view run locally; nothing is sent anywhere.
- Private windows keep no history, cookies or downloads list after they close, nor what was chosen for a site in
  them; what they ask for (suggestions, translation, YouTube's extras) goes without the cookies of the other windows.

## Keyboard shortcuts

| Keys | Action |
|---|---|
| `Ctrl+T` / `Ctrl+W` | New tab / close tab |
| `Ctrl+Shift+T` | Reopen closed tab |
| `Ctrl+Shift+A` | Search tabs |
| `Ctrl+N` / `Ctrl+Shift+N` | New window / new private window |
| `Ctrl+Tab`, `Ctrl+Shift+Tab`, `Ctrl+PgDn`, `Ctrl+PgUp`, `Ctrl+1…8`, `Ctrl+9` | Switch tabs |
| `Ctrl+Shift+PgDn` / `Ctrl+Shift+PgUp` | Move tab right / left |
| `Ctrl+Shift+W` | Close window |
| `Ctrl+L`, `F6`, `Alt+D` | Address bar |
| `Ctrl+F`, `F3` / `Shift+F3` | Find in page, next / previous |
| `Ctrl+R` / `F5` (`Ctrl+Shift+R` bypasses cache) | Reload |
| `Alt+←` / `Alt+→` | Back / forward |
| `Alt+P` | Picture in picture |
| `Ctrl+H` / `Ctrl+J` | History / downloads |
| `Ctrl+D` | Bookmark page |
| `Ctrl+P` | Print |
| `Ctrl` `+` / `-` / `0` | Zoom in / out / reset |
| `F11` | Full screen |
| `F12` / `Ctrl+Shift+I` / `Ctrl+Shift+J` | Developer tools |
| `Alt+Home` | New tab page in the current tab |
| `Ctrl+Shift+Delete` | Clear browsing data |
| `Ctrl+U` | View page source |
| `Shift+Esc` | Task manager |
| `Esc` (reader view) | Back to the page |

## User data

Everything is stored locally in `%APPDATA%\3zT Browser`:

| Path | Contents |
|---|---|
| `settings.json` | Settings |
| `bookmarks.json`, `history.ndjson`, `favicons.json` | Bookmarks, history, site icons (kept at 32 px) |
| `session.json` | Open windows and tabs |
| `shortcuts.json` | The icons of the new tab page's shortcuts, for its first picture |
| `downloads.json` | Downloads list |
| `dark-sites.json` | Which of the last 2,000 websites are dark by themselves (cleared with the history), and those you want as they were made |
| `passwords.json` | Saved passwords (encrypted) |
| `extensions\`, `webstore\` | Installed extensions |
| `adblock\` | Downloaded filter lists and a parsed cache |
| `songid\` | The song recognition library (downloaded on first use, checksums pinned) |
| `social-layout\` | The latest names of TikTok's page parts for the TikTok layout |
| `media\tools\` | The downloader's self-updating copies of yt-dlp and gallery-dl |
| `logs\3zt.log` | Error log (capped at 1 MB) and YouTube error 151 recoveries, useful for bug reports |
| `logs\startup.jsonl` | How long the last 30 starts took, step by step (the date, the version, the times, the number of tabs and whether a link opened it; no addresses) |
| `*.bad` | A settings, tabs or bookmarks file that was damaged and could not be read, kept beside the new one |
| other files | Chromium's cookies, cache and site storage |

Tab preview images are kept in memory only and are never written to disk.

## Building from source

Requirements: Node.js 20+ (development), Python 3 with Pillow (Windows app folder), Inno Setup 6.6+
(installer, Windows only).

Run from source:

```
npm install electron@45.8.2 --no-save
npx electron .
```

Build the Windows app and installer:

```
curl -LO https://github.com/electron/electron/releases/download/v45.8.2/electron-v45.8.2-win32-x64.zip
node scripts/fetch_tools.mjs tools-cache          # yt-dlp, gallery-dl, FFmpeg, aria2 (checksums verified)
node scripts/fetch_autoconsent.mjs                # cookie-popup rules (pinned, sha512 verified)
python -m pip install pillow
python scripts/build_win.py electron-v45.8.2-win32-x64.zip
ISCC installer\3zT.iss /DAppVersion=<version in package.json>
```

Without `fetch_tools.mjs` the downloader fetches its tools on first use; without `fetch_autoconsent.mjs`
the cookie-popup setting is simply unavailable. The GitHub Actions workflow
([`.github/workflows/build.yml`](.github/workflows/build.yml)) runs all of the above once, tests the result in
several jobs at the same time and, when all of them passed, publishes a release if the version in `package.json` changed.

## Testing

The tests never use your own browser. Each one that starts a browser needs `TZT_PROFILE`, the full path of a folder
inside a temporary folder, and stops if it is missing. 3zT then runs on that profile alone: it does not register itself
with Windows, does not update an installed copy and does not read Chrome's data. Only that folder is deleted, and only
the processes a test started are closed ([`isolation.yml`](.github/workflows/isolation.yml) checks this). The update
test replaces the installed copy, so it only runs on GitHub Actions.

```
set TZT_PROFILE=%TEMP%\3zt-test
node tests/e2e.mjs node_modules\electron\dist\electron.exe .
```

[`tests/adblock.mjs`](tests/adblock.mjs) checks the ad blocker's decisions on 200,000 addresses against a plain reading
of the same lists, and [`tests/crx.mjs`](tests/crx.mjs) opens extension packages, damaged and hostile ones too.
[`tests/extensions.mjs`](tests/extensions.mjs) and [`tests/webstore.mjs`](tests/webstore.mjs) install, update and remove extensions, with
stand-ins for the Chrome Web Store and Google's update server; [`tests/known-extensions.mjs`](tests/known-extensions.mjs) installs
five well-known ones from the store itself, and uses each on a page.
[`tests/downloads.mjs`](tests/downloads.mjs) starts downloads of the same name in every order.
[`tests/blocking.mjs`](tests/blocking.mjs) clicks links and pop-ups, with small lists of its own, also in a private window.
[`tests/style.mjs`](tests/style.mjs) finds any colour, corner, shadow, text size or time that does not come from
[`src/ui/tokens.css`](src/ui/tokens.css) (stylelint).

Every push to a release branch runs the browser from source on Windows
([`checks.yml`](.github/workflows/checks.yml)); `E2E_ONLY` picks parts of the test.

[`tests/e2e.mjs`](tests/e2e.mjs) drives the browser through the Chrome DevTools Protocol. The full Windows workflow runs it
on both Windows images, in Arabic and in English, with a new profile and with one that has years of use, and from a
folder with an Arabic name. It

1. builds the app and installer, installs silently and checks shortcuts and browser registration;
2. opens the toolbar and every internal page and checks for script errors;
3. tests site permissions (prompt bar, allow / block / ignore, persistence, site panel, screen picker);
4. installs Dark Reader and uBlock Origin Lite from the live Chrome Web Store, verifies them across a
   restart and removes them;
5. tests downloads started the way real sites start them (form POST in a new tab, `window.open`,
   signed redirects, `blob:` files, parallel downloads, interrupted connections with byte comparison,
   cancellation, non-Latin names, forged names);
6. tests the video downloader: bundled tools, range downloads (frame-exact length checked with
   ffprobe), a server without range support, HEVC to H.264 conversion, the window layout, the address-bar
   button, and process cleanup when the window closes;
7. tests the passkey policy, including blank frames and the `toString` check;
8. tests the reader view (content, images, captions, sanitizing), picture in picture (window, controls,
   restoring the page, remembered position and size), tab hover cards,
   tab search across windows and the cookie-popup handling;
9. tests the music button: the ad blocker's place in the menu, "nothing is playing", and a tab playing a test tone
   heard from another tab, fingerprinted and sent to Shazam, with the listener gone and the tab still playing
   afterwards ([`tests/songid.mjs`](tests/songid.mjs) checks the library's download, checksums and Shazam's answer
   on its own);
10. tests the TikTok layout on a local page built like TikTok's feed: parts placed on the video and hidden, the eye
    button, finding the parts again after TikTok's names change, nothing moved without a video, and the setting
    ([`tests/social.mjs`](tests/social.mjs) checks the names file, its limits and the copy on GitHub);
11. tests silent updating with a locally signed fake release ([`tests/update-test.mjs`](tests/update-test.mjs)): the full
    installer, the light update, an app folder that another program is using, a shutdown of Windows with an update waiting,
    and going back from a version that cannot start;
12. installs older releases, uses them and lets them update to this version
    ([`tests/upgrade.mjs`](tests/upgrade.mjs)): history, bookmarks, tabs, settings, an extension and a running download
    are compared before and after. The update check of every release so far is also run against this version's files
    ([`tests/contract.mjs`](tests/contract.mjs));
13. opens the browser with a link 20 times ([`tests/startup.mjs`](tests/startup.mjs)): only that link loads, the block
    lists and extensions are in place for it, and nothing is left running after closing;
14. opens websites that are dark, light, turn dark or get their styles late, in front, behind, with a link, minimised and
    while resizing, and pages easily taken for something else ([`tests/dark.mjs`](tests/dark.mjs)), and compares their
    pictures and the toolbar's colour;
15. measures the window buttons, the clock, the date and the AI list from pictures, with every font, three window sizes
    and three display scales ([`tests/looks.mjs`](tests/looks.mjs));
16. opens every interface in both languages, three window sizes and three scales, and looks for text cut off, parts
    outside the window or over each other, buttons too small to press and text that is hard to read
    ([`tests/faces.mjs`](tests/faces.mjs), contrast by axe-core); uses the menus and questions with the mouse and the
    keyboard ([`tests/menus.mjs`](tests/menus.mjs)); and times the toolbar's frames with 30 tabs on a processor made four
    times slower ([`tests/frames.mjs`](tests/frames.mjs));
17. puts the engine of the large downloads through what it has to do: going on after a pause, a crash and a restart,
    cookies, redirects, awkward servers, Arabic names, a full disk, a proxy ([`tests/engine.mjs`](tests/engine.mjs));
18. uninstalls and verifies removal, then runs the memory, speed and resource benchmarks;
19. after publishing, installs older releases from GitHub and checks that they get the new one
    ([`tests/after-release.mjs`](tests/after-release.mjs)).

[`tests/media-real.mjs`](tests/media-real.mjs) runs the downloader engine against real YouTube and
TikTok videos (manually or on `diag/**` branches). [`tests/sites-real.mjs`](tests/sites-real.mjs) runs
the browser itself there: TikTok's playback resolution with and without the quality setting, and picture in
picture on a real YouTube page. YouTube frequently refuses GitHub's datacenter addresses, so those results
are informational.

[`measure.yml`](.github/workflows/measure.yml) compares a version with an older one on the same machine, taking turns:
[`tests/measure.mjs`](tests/measure.mjs) times starting, opening links and loading pages,
[`tests/lightness.mjs`](tests/lightness.mjs) measures CPU time, memory and disk and fails when one got worse, and
[`tests/soak.mjs`](tests/soak.mjs) uses the browser for hours. 3zT has no measuring code of its own: the counters are
wrapped around it by [`tests/lib/probe`](tests/lib/probe).

[`tests/site-check.mjs`](tests/site-check.mjs) opens about 200 widely used websites (about half global, half Arabic, in
[`tests/site-list.mjs`](tests/site-list.mjs)) one after another in one 3zT session and in Google Chrome on the
same machine, and records per page the HTTP status, load time, script errors, failed and blocked requests, bot
checks, refusals, "browser not supported" pages, missing text, a page wider than the window, broken images and
ads still on screen. [`tests/site-report.mjs`](tests/site-report.mjs) lists what goes wrong only in 3zT
([`site-check.yml`](.github/workflows/site-check.yml), run manually, four parts per browser in parallel).
[`tests/fp-check.mjs`](tests/fp-check.mjs) prints what a page can read about the browser (navigator, client
hints, `window.chrome`, permissions, WebGL, headers) in 3zT and in Chrome ([`fp-check.yml`](.github/workflows/fp-check.yml)).
Bot checks depend heavily on the address a machine has, so these are compared on the same machine, never
across runs.

## Known limitations

- Windows only; the code runs on Linux and macOS but no installers are produced.
- DRM-protected streaming (Netflix, Disney+, Shahid, Spotify Web) does not play: Electron does not include
  Google's Widevine CDM.
- Google sign-in occasionally rejects Electron-based browsers ("Couldn't sign you in"). 3zT presents a
  Firefox user agent on Google's sign-in pages only, which Google normally accepts; retrying usually works.
- The ad blocker applies host rules (with resource types) from EasyList / EasyPrivacy, and their exceptions for
  one website or one address; other path rules and cosmetic rules are not applied.
- Cookie-popup handling covers the consent managers supported by Autoconsent and runs in the top frame;
  dialogs rendered in third-party iframes may remain.
- Passkey autofill in sign-in fields is not available.
- Sites change frequently, so a site can stop working in the downloader until its tools are fixed; the newest ones are
  fetched by themselves. YouTube sometimes asks a network to confirm that it is not a bot; 3zT shows that and does not
  get around it.
- The installer is not code-signed.

## FAQ

**Why does Task Manager show several 3zT processes?**
That is Chromium's multi-process design (browser, GPU, network service, one renderer per site, crash
handler), the same as in Chrome, Edge and Brave. It keeps sites isolated and a crashing page from
affecting the rest. The built-in features do not add processes of their own.

**Why does the Windows Security dialog still appear when I sign in?**
With passkeys off (the default) a site cannot open it on its own. It still appears for a security key
used as a second step after you choose it, or if you enabled passkeys and chose one.

**A download site sends me to another page and back.**
3zT preserves the site's request when it opens a new tab (since 0.13.0). If it still fails, the file may be
behind a captcha or timer on the site; please open an issue with the address.

## Contributing

Bug reports and suggestions are welcome as [issues](https://github.com/abogzah559-wq/3zT-Browser/issues).
Please include the version (*Settings → About*), the steps, and if possible `%APPDATA%\3zT Browser\logs\3zt.log`.
Pull requests should keep the browser light: no new background services, and features loaded only when
used. See [CHANGELOG.md](CHANGELOG.md) for the history of changes.

## Credits and licenses

3zT's own code is released under the [MIT License](LICENSE). Third-party components keep their licenses;
full texts are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

| Component | Author | License | Use |
|---|---|---|---|
| [Electron](https://github.com/electron/electron), [Chromium](https://www.chromium.org) | Electron / Chromium authors | MIT / BSD-style | Runtime |
| [TwitchAdSolutions](https://github.com/pixeltris/TwitchAdSolutions) `vaft` | pixeltris | MIT | Bundled |
| [Mozilla Readability](https://github.com/mozilla/readability) 0.6.0 | Mozilla | Apache-2.0 | Bundled, reader view |
| [Autoconsent](https://github.com/duckduckgo/autoconsent) 18.2.0 | DuckDuckGo | MPL-2.0 | Fetched at build time, cookie popups |
| [electron-chrome-web-store](https://github.com/samuelmaddock/electron-browser-shell) | Samuel Maddock | MIT | `webstore.js` is derived from it |
| [tldts](https://github.com/remusao/tldts) with the [Public Suffix List](https://publicsuffix.org) | Rémi Berson / Mozilla | MIT / MPL-2.0 | Bundled |
| [yt-dlp](https://github.com/yt-dlp/yt-dlp), [gallery-dl](https://github.com/mikf/gallery-dl), [FFmpeg](https://ffmpeg.org), [aria2](https://github.com/aria2/aria2) | their authors | Unlicense / GPL-2.0 / GPL / GPL-2.0 | Shipped unmodified, run as separate programs |
| [SponsorBlock](https://sponsor.ajay.app) data | SponsorBlock community | CC BY-NC-SA 4.0 | Public API |
| [Return YouTube Dislike](https://returnyoutubedislike.com) | RYD project | — | Public API |
| [EasyList / EasyPrivacy](https://easylist.to) | EasyList authors | GPL-3.0 / CC BY-SA 3.0 | Downloaded at runtime |
| [AdGuard Base filter](https://github.com/AdguardTeam/AdguardFilters) (YouTube rules) | AdGuard and filter contributors | GPL-3.0 | Downloaded at runtime |
| [AdGuard Scriptlets](https://github.com/AdguardTeam/Scriptlets) | AdGuard | GPL-3.0 | Downloaded at runtime |
| [ClearURLs](https://docs.clearurls.xyz) rules | ClearURLs contributors | LGPL-3.0 | Downloaded at runtime |
| [shazam-api](https://github.com/asivery/node-shazam-api) 0.3.0 | asivery | GPL-2.0 | Downloaded at runtime, song recognition |
| [fft.js](https://github.com/indutny/fft.js) 4.0.4 | Fedor Indutny | MIT | Downloaded at runtime, song recognition |
| Clean YouTube (Chrome Web Store) | its developer | — | Element list adapted |
| [Thmanyah](https://thmanyah.com) font | Thmanyah | Free to use | Not redistributed; used when installed |

YouTube is a trademark of Google LLC and Twitch is a trademark of Twitch Interactive, Inc. 3zT is not
affiliated with them or with the projects above. The new tab page's background video is a short anime clip
that belongs to its rights holders and will be removed on request.
