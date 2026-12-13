// ACE LIVE Tracking desktop wrapper: opens the deployed Apps Script web app in its own window.
const { app, BrowserWindow, shell, Menu } = require('electron');
const path = require('path');
const updater = require('./updater');

const APP_URL = 'https://script.google.com/macros/s/AKfycbyQDAZb0AulFSiP5ooRXBO2bTYDkfiJxF7wUKSQ4AGNeWmcP02vaqFdrH-vHzp4idCMBg/exec';
// Pages allowed inside the app window (the web app itself and Google sign-in). Everything else opens in the browser.
const INSIDE = [/(^|\.)google\.com$/, /(^|\.)googleusercontent\.com$/, /(^|\.)gstatic\.com$/, /(^|\.)isma\.ac\.th$/];
const CHROME_UA = 'Mozilla/5.0 (' + (process.platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10_15_7' : 'Windows NT 10.0; Win64; x64') +
  ') AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + process.versions.chrome + ' Safari/537.36 ACELiveDesktop/' + app.getVersion();
// acelive:// links (from the website on a computer browser) open this app.
if (process.defaultApp) app.setAsDefaultProtocolClient('acelive', process.execPath, [path.resolve(process.argv[1] || '.')]);
else app.setAsDefaultProtocolClient('acelive');

function inside(url) {
  try { const h = new URL(url).hostname; return INSIDE.some(r => r.test(h)); } catch (e) { return false; }
}

if (!app.requestSingleInstanceLock()) app.quit();
let win;

function createWindow() {
  win = new BrowserWindow({
    width: 1366, height: 860, minWidth: 380, minHeight: 500,
    title: 'ACE LIVE Tracking', backgroundColor: '#1b1033',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.webContents.setUserAgent(CHROME_UA);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (inside(url)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true } };
    shell.openExternal(url); return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!inside(url)) { e.preventDefault(); shell.openExternal(url); } });
  win.loadURL(APP_URL);
}

app.on('open-url', (e) => { e.preventDefault(); if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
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
  createWindow();
  updater.start(() => win);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
