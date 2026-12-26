'use strict';
/*
 * 3zT as a browser of Windows: registering it, whether it is the default one, and links given on the command line.
 */
const { shell } = require('electron');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { settings } = require('./settings');
const PROFILE = require('./profile');
const { ofWindows } = require('./files');

let changed = () => {};

// a link or file Windows hands us on the command line ("3zT.exe" "https://...")
function urlFromArgv(argv) {
  for (const a of argv.slice(1)) {
    if (!a || a.startsWith('-')) continue;
    if (/^(https?|ftp|file):/i.test(a)) return a;
    if (/\.(html?|xhtml|pdf|svg|webp|mht(ml)?)$/i.test(a) && fs.existsSync(a)) return pathToFileURL(a).href;
  }
  return '';
}
const PROGID = '3zTBrowserHTML', APPKEY = 'Software\\Clients\\StartMenuInternet\\3zT Browser';
function reg(args) {
  const { spawn } = require('child_process');
  return new Promise(res => { try { const p = spawn(ofWindows('reg.exe'), args, { windowsHide: true }); let out = ''; p.stdout.on('data', d => out += d); p.on('close', c => res(c === 0 ? out : null)); p.on('error', () => res(null)); } catch (e) { res(null); } });
}
// tell Windows we are a browser (current user only, no admin needed)
async function registerBrowser() {
  if (process.platform !== 'win32' || PROFILE.separate) return false;
  const exe = process.execPath, cmd = `"${exe}" "%1"`, ico = `"${exe}",0`;
  const K = 'HKCU\\' + APPKEY, C = 'HKCU\\Software\\Classes\\' + PROGID;
  const add = (key, name, val) => reg(['add', key, ...(name ? ['/v', name] : ['/ve']), '/t', 'REG_SZ', '/d', val, '/f']);
  const jobs = [
    add(C, '', '3zT HTML Document'), add(C + '\\DefaultIcon', '', ico), add(C + '\\shell\\open\\command', '', cmd),
    add(C + '\\Application', 'ApplicationName', '3zT'), add(C + '\\Application', 'ApplicationIcon', ico),
    add(K, '', '3zT'), add(K + '\\DefaultIcon', '', ico), add(K + '\\shell\\open\\command', '', `"${exe}"`),
    add(K + '\\Capabilities', 'ApplicationName', '3zT'), add(K + '\\Capabilities', 'ApplicationIcon', ico),
    add(K + '\\Capabilities', 'ApplicationDescription', 'A light browser built on Chromium'),
    add(K + '\\Capabilities\\StartMenu', 'StartMenuInternet', '3zT Browser'),
    add('HKCU\\Software\\RegisteredApplications', '3zT Browser', APPKEY + '\\Capabilities')
  ];
  for (const p of ['http', 'https', 'ftp']) jobs.push(add(K + '\\Capabilities\\URLAssociations', p, PROGID));
  for (const x of ['.htm', '.html', '.xhtml', '.pdf', '.svg', '.webp', '.shtml', '.mht', '.mhtml']) jobs.push(add(K + '\\Capabilities\\FileAssociations', x, PROGID));
  const ok = (await Promise.all(jobs)).every(Boolean);
  if (ok) { settings.data.registeredExe = exe; settings.save(); }
  return ok;
}
let isDefault = false;
async function checkDefault() {
  if (process.platform !== 'win32') return false;
  const q = k => reg(['query', 'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\' + k, '/v', 'ProgId']);
  const out = (await q('UserChoice')) || (await q('UserChoiceLatest'));
  const v = !!(out && out.includes(PROGID));
  if (v !== isDefault) { isDefault = v; changed(); }
  return v;
}
async function makeDefault() {
  if (PROFILE.separate) return;
  await registerBrowser();
  // Windows only lets the user pick the default browser: open the settings page for our app
  shell.openExternal('ms-settings:defaultapps?registeredAppUser=' + encodeURIComponent('3zT Browser'));
  let n = 0; const iv = setInterval(() => { checkDefault(); if (isDefault || ++n > 40) clearInterval(iv); }, 3000);   // notice when they switch
}

/* a little after the start. `onChange`: another browser became the default one, or this one did */
function watch(onChange) {
  changed = onChange;
  // keep the registration pointing at this copy if the folder was moved
  if (settings.data.registeredExe && settings.data.registeredExe !== process.execPath) registerBrowser();
  setTimeout(checkDefault, 4000);
}

module.exports = { urlFromArgv, makeDefault, watch, isDefault: () => isDefault };
