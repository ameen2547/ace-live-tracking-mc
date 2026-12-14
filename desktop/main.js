// ACE LIVE Tracking desktop wrapper: opens the deployed Apps Script web app in its own window.
const { app, BrowserWindow, shell, Menu, screen } = require('electron');
const path = require('path');
const os = require('os');
const updater = require('./updater');

const APP_URL = 'https://script.google.com/macros/s/AKfycbyQDAZb0AulFSiP5ooRXBO2bTYDkfiJxF7wUKSQ4AGNeWmcP02vaqFdrH-vHzp4idCMBg/exec';
// Pages allowed inside the app window (the web app itself and Google sign-in). Everything else opens in the browser.
const INSIDE = [/(^|\.)google\.com$/, /(^|\.)googleusercontent\.com$/, /(^|\.)gstatic\.com$/, /(^|\.)isma\.ac\.th$/];
const CHROME_UA = 'Mozilla/5.0 (' + (process.platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10_15_7' : 'Windows NT 10.0; Win64; x64') +
  ') AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + process.versions.chrome + ' Safari/537.36 ACELiveDesktop/' + app.getVersion();
// acelive:// links (from the website on a computer browser) open this app.
if (process.defaultApp) app.setAsDefaultProtocolClient('acelive', process.execPath, [path.resolve(process.argv[1] || '.')]);
else app.setAsDefaultProtocolClient('acelive');

// acelive://open?page=<id>&from=<name> -> the web app URL with the same page/from (only these two, validated).
function linkTarget(link) {
  try {
    const u = new URL(String(link || ''));
    if (u.protocol !== 'acelive:') return null;
    const page = u.searchParams.get('page') || '';
    if (!/^[A-Za-z]{2,30}$/.test(page)) return APP_URL;
    const from = (u.searchParams.get('from') || '').slice(0, 60);
    return APP_URL + '?page=' + encodeURIComponent(page) + (from ? '&from=' + encodeURIComponent(from) : '');
  } catch (e) { return null; }
}
function linkFromArgv(argv) { const a = (argv || []).find(x => /^acelive:/i.test(String(x))); return a ? linkTarget(a) : null; }
let pendingUrl = linkFromArgv(process.argv);
function openLink(target) {
  if (!target) return;
  if (!win || win.isDestroyed()) { pendingUrl = target; return; }
  if (target !== APP_URL || !win.webContents.getURL()) win.loadURL(target);
  if (win.isMinimized()) win.restore();
  if (win.isVisible()) win.focus();
}

function inside(url) {
  try { const h = new URL(url).hostname; return INSIDE.some(r => r.test(h)); } catch (e) { return false; }
}

if (!app.requestSingleInstanceLock()) app.quit();
let win, splash;

// Small loading window first (like ACE Content Portal), then the full app window once the web app is ready.
function createSplash() {
  splash = new BrowserWindow({
    width: 420, height: 280, frame: false, resizable: false, movable: true, center: true, show: false,
    skipTaskbar: false, alwaysOnTop: false, backgroundColor: '#1a0f3a', title: 'ACE LIVE Tracking',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  splash.loadFile(path.join(__dirname, 'splash.html'));
  splash.once('ready-to-show', () => splash && !splash.isDestroyed() && splash.show());
}
function revealMain() {
  if (!win || win.isDestroyed() || win.isVisible()) return;
  win.show(); win.focus();
  if (splash && !splash.isDestroyed()) splash.close();
  splash = null;
}
function waitForApp() {
  const started = Date.now();
  const tick = () => {
    if (!win || win.isDestroyed() || win.isVisible()) return;
    if (Date.now() - started > 25000) return revealMain();
    let frames = [];
    try { frames = win.webContents.mainFrame.framesInSubtree; } catch (e) {}
    Promise.all(frames.map(f => f.executeJavaScript('!!(document.getElementById("loginOverlay")||document.getElementById("aceDesktopGate")||(window.aceAppRuntime&&window.aceAppRuntime.modulesReady))').catch(() => false)))
      .then(r => { if (r.some(Boolean)) revealMain(); else setTimeout(tick, 250); });
  };
  tick();
}

function createWindow() {
  // Normal-size window (not maximized), centered, fitted to the screen's work area.
  const wa = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: Math.min(1366, Math.round(wa.width * 0.85)), height: Math.min(860, Math.round(wa.height * 0.85)), center: true, minWidth: 380, minHeight: 500,
    title: 'ACE LIVE Tracking', backgroundColor: '#07040f', autoHideMenuBar: true, show: false,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.setMenuBarVisibility(false); // hidden bar; shortcuts still work, Alt shows it on Windows
  win.webContents.setUserAgent(CHROME_UA);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (inside(url)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true } };
    shell.openExternal(url); return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!inside(url)) { e.preventDefault(); shell.openExternal(url); } });
  win.loadURL(pendingUrl || APP_URL);
  pendingUrl = null;
  win.webContents.on('did-fail-load', () => revealMain());
  win.on('closed', () => { if (splash && !splash.isDestroyed()) splash.close(); });
  waitForApp();
}

// Whole-machine resource usage, pushed every 2 s into every frame as window.__aceSys (read by the web app's device status card).
let lastCpu = null;
function cpuTimes() { return os.cpus().reduce((a, c) => { const t = c.times; a.idle += t.idle; a.total += t.user + t.nice + t.sys + t.idle + t.irq; return a; }, { idle: 0, total: 0 }); }
function sysStats() {
  const now = cpuTimes(); let cpu = null;
  if (lastCpu && now.total > lastCpu.total) cpu = Math.round((1 - (now.idle - lastCpu.idle) / (now.total - lastCpu.total)) * 100);
  lastCpu = now;
  const total = os.totalmem(), free = os.freemem();
  let appMem = 0, appCpu = 0;
  try { app.getAppMetrics().forEach(m => { appCpu += (m.cpu && m.cpu.percentCPUUsage) || 0; appMem += ((m.memory && m.memory.workingSetSize) || 0) * 1024; }); } catch (e) {}
  return { t: Date.now(), cpu, cores: os.cpus().length, cpuModel: (os.cpus()[0] || {}).model || '', memTotal: total, memUsed: total - free,
    appMem, appCpu: Math.round(appCpu / Math.max(1, os.cpus().length)), platform: process.platform, ver: app.getVersion() };
}
setInterval(() => {
  if (!win || win.isDestroyed()) return;
  const js = 'window.__aceSys=' + JSON.stringify(sysStats()) + ';';
  try { win.webContents.mainFrame.framesInSubtree.forEach(f => { try { f.executeJavaScript(js).catch(() => {}); } catch (e) {} }); } catch (e) {}
}, 2000);

app.on('open-url', (e, url) => { e.preventDefault(); const t = linkTarget(url); if (t) openLink(t); else if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('second-instance', (e, argv) => { const t = linkFromArgv(argv); if (t) openLink(t); else if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  const isMac = process.platform === 'darwin';
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(isMac ? [{ role: 'appMenu' }] : []),
    { label: 'แอป', submenu: [
      { label: 'หน้าแรก', accelerator: 'CmdOrCtrl+H', click: () => win && win.loadURL(APP_URL) },
      { role: 'reload', label: 'รีเฟรช' }, { role: 'forceReload', label: 'รีเฟรชแบบล้างแคช' },
      { type: 'separator' }, { role: 'zoomIn', label: 'ขยาย' }, { role: 'zoomOut', label: 'ย่อ' }, { role: 'resetZoom', label: 'ขนาดปกติ' },
      { type: 'separator' }, { role: 'togglefullscreen', label: 'เต็มจอ' },
      { type: 'separator' }, { label: 'ตรวจสอบอัปเดต…', click: () => updater.check(win, true) },
      { label: 'เวอร์ชัน ' + app.getVersion(), enabled: false },
      ...(isMac ? [] : [{ type: 'separator' }, { role: 'quit', label: 'ออก' }])
    ] },
    { role: 'editMenu' }
  ]));
  createSplash();
  createWindow();
  updater.start(() => win);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
