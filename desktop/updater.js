// Self-update from GitHub Releases (works with unsigned builds: downloads the installer and runs/opens it).
const { app, dialog, shell, BrowserWindow, net } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const REPO = 'ameen2547/ace-live-tracking-mc';
const TAG_PREFIX = 'desktop-v';
const CHECK_EVERY_MS = 3 * 60 * 60 * 1000;
let busy = false, skipped = null;

function cmp(a, b) {
  const x = a.split('.').map(n => parseInt(n, 10) || 0), y = b.split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0) ? 1 : -1; }
  return 0;
}

async function latestRelease() {
  const res = await net.fetch('https://api.github.com/repos/' + REPO + '/releases?per_page=20', {
    headers: { 'Accept': 'application/vnd.github+json', 'User-Agent': 'ace-live-tracking-desktop' }
  });
  if (!res.ok) throw new Error('GitHub ' + res.status);
  const list = await res.json();
  return list.filter(r => !r.draft && !r.prerelease && String(r.tag_name).startsWith(TAG_PREFIX))
    .map(r => ({ ...r, version: r.tag_name.slice(TAG_PREFIX.length) }))
    .sort((a, b) => cmp(b.version, a.version))[0] || null;
}

function pickAsset(rel) {
  const ext = process.platform === 'win32' ? '.exe' : process.platform === 'darwin' ? '.dmg' : null;
  return ext ? (rel.assets || []).find(a => a.name.toLowerCase().endsWith(ext)) : null;
}

function cleanNotes(body) {
  const t = String(body || '').replace(/\r/g, '').replace(/^#+\s*/gm, '').replace(/\*\*/g, '').trim();
  return t.length > 1500 ? t.slice(0, 1500) + '…' : (t || '-');
}

async function download(url, dest, win) {
  const res = await net.fetch(url, { headers: { 'User-Agent': 'ace-live-tracking-desktop' } });
  if (!res.ok || !res.body) throw new Error('ดาวน์โหลดไม่สำเร็จ (' + res.status + ')');
  const total = Number(res.headers.get('content-length')) || 0;
  const out = fs.createWriteStream(dest);
  const reader = res.body.getReader();
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    got += value.length;
    if (!out.write(Buffer.from(value))) await new Promise(r => out.once('drain', r));
    if (win && !win.isDestroyed() && total) win.setProgressBar(got / total);
  }
  await new Promise((r, j) => { out.on('error', j); out.end(r); });
  if (win && !win.isDestroyed()) win.setProgressBar(-1);
  if (total && got !== total) throw new Error('ไฟล์ไม่ครบ');
}

async function install(rel, asset, win) {
  const dest = path.join(os.tmpdir(), asset.name);
  await download(asset.browser_download_url, dest, win);
  if (process.platform === 'win32') {
    // Run the NSIS installer; the app quits so its files can be replaced.
    const err = await shell.openPath(dest);
    if (err) throw new Error(err);
    setTimeout(() => app.quit(), 800);
  } else {
    // Unsigned Mac apps cannot replace themselves: open the .dmg so the user drags the new app to Applications.
    const err = await shell.openPath(dest);
    if (err) throw new Error(err);
    await dialog.showMessageBox(win, { type: 'info', title: 'ติดตั้งเวอร์ชันใหม่',
      message: 'เปิดไฟล์ติดตั้งแล้ว',
      detail: 'ลากไอคอน ACE LIVE Tracking ไปที่ Applications แล้วเลือก "แทนที่" (Replace)\nจากนั้นเปิดแอปใหม่อีกครั้ง\n\nแอปจะปิดตัวเองตอนนี้' });
    app.quit();
  }
}

async function check(win, manual) {
  if (busy) return;
  busy = true;
  try {
    const current = app.getVersion();
    const rel = await latestRelease();
    if (!rel || cmp(rel.version, current) <= 0) {
      if (manual) dialog.showMessageBox(win, { type: 'info', title: 'อัปเดต', message: 'คุณใช้เวอร์ชันล่าสุดแล้ว (' + current + ')' });
      return;
    }
    if (!manual && skipped === rel.version) return;
    const asset = pickAsset(rel);
    const { response } = await dialog.showMessageBox(win, {
      type: 'info', title: 'มีอัปเดตใหม่',
      message: 'มีเวอร์ชันใหม่ ' + rel.version + ' (ตอนนี้ ' + current + ')',
      detail: 'มีอะไรใหม่:\n' + cleanNotes(rel.body),
      buttons: asset ? ['อัปเดตเลย', 'ไว้ทีหลัง', 'ดูหน้าดาวน์โหลด'] : ['ไว้ทีหลัง', 'ดูหน้าดาวน์โหลด'],
      defaultId: 0, cancelId: asset ? 1 : 0, noLink: true
    });
    const choice = asset ? response : response + 1;
    if (choice === 2) shell.openExternal(rel.html_url);
    else if (choice === 1) skipped = rel.version;
    else await install(rel, asset, win);
  } catch (e) {
    if (manual) dialog.showMessageBox(win, { type: 'warning', title: 'อัปเดต', message: 'ตรวจสอบอัปเดตไม่สำเร็จ', detail: String(e && e.message || e) });
  } finally { busy = false; }
}

function start(getWin) {
  setTimeout(() => check(getWin(), false), 8000);
  setInterval(() => check(getWin(), false), CHECK_EVERY_MS);
}

module.exports = { start, check };
