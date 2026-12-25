// node apply.js <published-system folder> [--dry]
// Daily targets + sign-in renewal + shared page timer + one logo copy, on top of the live v158 text or newer.
// Every anchor must match exactly once; if one does not, nothing is written.
const fs = require('fs'), path = require('path');
const dir = process.argv[2], dry = process.argv.includes('--dry'), BUILD = '2026-12-25-target';
const out = {}, read = (f) => fs.readFileSync(path.join(dir, f), 'utf8'), own = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8').replace(/\r\n/g, '\n');
const change = (f, fn) => { const raw = read(f), crlf = raw.includes('\r\n'), next = fn(raw.replace(/\r\n/g, '\n')); out[f] = crlf ? next.replace(/\n/g, '\r\n') : next; };
const once = (s, a, b, f) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error(f + ': anchor found ' + n + ' times: ' + a.slice(0, 90)); return s.split(a).join(b); };
const old = read('AppUpdate.js').match(/APP_BUILD_ = '([^']+)'/)[1];
if (old === BUILD || fs.existsSync(path.join(dir, 'DailyTarget.js'))) throw new Error('already applied');

const TIMER = `<script id="aceEveryJs">
/* One shared timer for the page's small repeating refreshes. It does nothing while the page is hidden and catches up when it is shown.
   Use aceEvery(ms, fn) instead of a new setInterval for anything that only updates what is on screen. */
(function () {
  var jobs = [];
  function run() {
    if (document.hidden) return;
    var now = Date.now();
    jobs.forEach(function (j) { if (now - j.at < j.ms - 100) return; j.at = now; try { j.fn(); } catch (e) { if (window.console) console.warn('aceEvery', e); } });
  }
  window.aceEvery = function (ms, fn) { jobs.push({ ms: ms, fn: fn, at: Date.now() }); if (jobs.length === 1) setInterval(run, 500); };
  document.addEventListener('visibilitychange', run);
})();
</script>
`;
// [old text, new text]: the permanent timers, each with enough context to be unique
const TIMERS = [
  ['        mount();\n        setInterval(mount, 1500);', '        mount();\n        aceEvery(1500, mount);'],
  ['setTimeout(render, 3000); setInterval(render, 2000);', 'setTimeout(render, 3000); aceEvery(2000, render);'],
  ['setInterval(function () { chip(); fab(); if (!window.aceKeys) { saveKey(); navBadges(); } }, 1500);', 'aceEvery(1500, function () { chip(); fab(); if (!window.aceKeys) { saveKey(); navBadges(); } });'],
  ['return setTimeout(start,300);tick();setInterval(tick,1500);}', 'return setTimeout(start,300);tick();aceEvery(1500,tick);}'],
  ['setInterval(refreshInfo,2000);', 'aceEvery(2000,refreshInfo);'],
  ['setInterval(addMySwitch, 1500);', 'aceEvery(1500, addMySwitch);'],
  ['setInterval(refresh, 1000); // roles', 'aceEvery(1000, refresh); // roles'],
  ['tick(); setInterval(tick, 1500);', 'tick(); aceEvery(1500, tick);'],
  ["S.quick = q; box.innerHTML = q; } } }, 1000);", "S.quick = q; box.innerHTML = q; } } });"],
  ["setInterval(function () { var box = page.querySelector('.ah-quick');", "aceEvery(1000, function () { var box = page.querySelector('.ah-quick');"],
  ['setInterval(sync, 1500); // export', 'aceEvery(1500, sync); // export'],
];
const HELLO_OLD = `    serverRun({ status: false }).withSuccessHandler(function () {}).withFailureHandler(function () {}).accountHello({ device: featDeviceLabel(), zone: zone });`;
const HELLO_NEW = `    var sentFor = loggedUserInfo.sessionToken;
    featState.helloAt = Date.now();
    serverRun({ status: false }).withSuccessHandler(function (r) {
      // The server moved the sign-in expiry: keep the same time here, so a reload does not ask for the password.
      if (!r || !r.expiresAt || !loggedUserInfo || loggedUserInfo.sessionToken !== sentFor) return;
      loggedUserInfo.sessionExpiresAt = r.expiresAt;
      window.aceLocalStorage.setItem('ace_session_v1', JSON.stringify({ token: sentFor, expiresAt: r.expiresAt }));
    }).withFailureHandler(function () {}).accountHello({ device: featDeviceLabel(), zone: zone, active: Date.now() - (featState.usedAt || 0) < 30 * 60 * 1000 });`;
const TICK_OLD = `    featState.helloTimer = setInterval(function () { if (document.visibilityState === 'visible') featAccountHello(); }, 5 * 60 * 1000);`;
const TICK_NEW = TICK_OLD + `
    // Typing, tapping and scrolling count as using the app. Close to the expiry, ask at once instead of waiting for the timer.
    ['pointerdown', 'keydown', 'wheel', 'touchmove'].forEach(function (n) {
      document.addEventListener(n, function () {
        featState.usedAt = Date.now();
        var left = loggedUserInfo ? Number(loggedUserInfo.sessionExpiresAt) - featState.usedAt : 0;
        if (left > 0 && left < 60 * 60 * 1000 && featState.usedAt - featState.helloAt > 130 * 1000) featAccountHello();
      }, { passive: true, capture: true });
    });`;

change('Index.html', (s) => {
  const f = 'Index.html', logo = (s.match(/id="aceSplashLogo" alt="ACE" src="(data:image\/jpeg;base64,[A-Za-z0-9+/=]+)"/) || [])[1];
  if (!logo) throw new Error('splash logo not found');
  s = once(s, '<script id="aceFastCache">', TIMER + '<script id="aceFastCache">', f);
  for (const [a, b] of TIMERS) s = once(s, a, b, f);
  // The logo text stood in the page five times. The splash keeps it; the others read it from there.
  s = once(s, '<script id="aceSplashJs">\n', `<script id="aceSplashJs">
window.ACE_LOGO = document.getElementById('aceSplashLogo').src;
/* <img data-ace-logo> gets the logo from here as soon as it is in the page. */
(function () {
  function fill() { Array.prototype.forEach.call(document.querySelectorAll('img[data-ace-logo]'), function (i) { i.removeAttribute('data-ace-logo'); i.src = window.ACE_LOGO; }); }
  var mo = new MutationObserver(fill); mo.observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', function () { mo.disconnect(); fill(); });
})();
`, f);
  if (s.split(logo).length !== 6) throw new Error('expected 5 logo copies, found ' + (s.split(logo).length - 1));
  s = once(s, "var FEAT_LOGO_DATA = '" + logo + "';", 'var FEAT_LOGO_DATA = window.ACE_LOGO;', f);
  const img = new RegExp('src="' + logo.replace(/[+/.]/g, '\\$&') + '"\\n\\s+onerror="[^"]*"', 'g');
  if ((s.match(img) || []).length !== 3) throw new Error('logo images changed');
  s = s.replace(img, 'data-ace-logo=""');
  const dead = s.match(/\nfunction featShowLinkBox\(text\) \{\n[\s\S]*?\n\}/);
  if (dead && s.split('featShowLinkBox').length === 2) s = s.replace(dead[0], () => '');
  s = once(s, HELLO_OLD, HELLO_NEW, f);
  s = once(s, TICK_OLD, TICK_NEW, f);
  const i = s.lastIndexOf('</body>');
  s = s.slice(0, i) + own('block.html') + s.slice(i);
  s = once(s, "ACE_APP_BUILD = '" + old + "'", "ACE_APP_BUILD = '" + BUILD + "'", f);
  return s.replace(/ACE_WEB_DEPLOY = (\d+)/, (_, n) => 'ACE_WEB_DEPLOY = ' + (+n + 1));
});
change('Features.js', (s) => {
  const f = 'Features.js';
  s = once(s, '/** Called by the browser after sign-in and every few minutes while the app is open. */\n', `/** Longest time one sign-in can be kept alive by using the app. */
var FEAT_SESS_LONGEST_MS_ = 24 * 3600 * 1000;

/**
 * Give a session that is in use another 6 hours, up to 24 hours after sign-in. Returns the new expiry, or 0 when nothing changed.
 * Call inside the script lock: a session that was signed out meanwhile is gone from the cache and must stay gone.
 */
function featSessRenew_(key) {
  var cache = CacheService.getScriptCache(), raw = cache.get(key), now = Date.now();
  if (!raw) return 0;
  var u = JSON.parse(raw), exp = Number(u.sessionExpiresAt);
  if (u.viewAs || !exp || exp <= now || exp - now > 5 * 3600 * 1000) return 0;
  var signedIn = Number(u.signedInAt) || exp - 21600 * 1000;
  var next = Math.min(now + 21600 * 1000, signedIn + FEAT_SESS_LONGEST_MS_);
  if (next - exp < 60000 || featSessionRevoked_(u)) return 0;
  u.signedInAt = signedIn;
  u.featIssuedAt = Number(u.featIssuedAt) || signedIn; // a password change must still end this session
  u.sessionExpiresAt = next;
  cache.put(key, JSON.stringify(u), Math.min(21600, Math.floor((next - now) / 1000)));
  return next;
}

/** Called by the browser after sign-in and every few minutes while the app is open. info.active = used in the last 30 minutes. */
`, f);
  s = once(s, `    try {
      var list = featSessRead_(me.username), found = null;`, `    try {
      var until = info.active === true ? featSessRenew_(key) : 0;
      var list = featSessRead_(me.username), found = null;`, f);
  s = once(s, 'if (found && now - Number(found.l || 0) < 120000) return { success: true, id: id };', 'if (found && now - Number(found.l || 0) < 120000) return { success: true, id: id, expiresAt: until };', f);
  return once(s, `      featSessWrite_(me.username, list);
      return { success: true, id: id };`, `      featSessWrite_(me.username, list);
      return { success: true, id: id, expiresAt: until };`, f);
});
change('ViewAs.js', (s) => once(s, 'getInitialData: getInitialData, getDailyEntrySetup', 'getDailyTargets: getDailyTargets, getInitialData: getInitialData, getDailyEntrySetup', 'ViewAs.js'));
change('AppUpdate.js', (s) => once(once(s, "APP_BUILD_ = '" + old + "'", "APP_BUILD_ = '" + BUILD + "'", 'AppUpdate.js'), 'var APP_CHANGELOG_ = [\n',
  "var APP_CHANGELOG_ = [\n  { build: '" + BUILD + "', date: '2026-12-25', items: ['เป้ารายวัน: สีเขียวเมื่อถึงเป้า สีแดงเมื่อต่ำกว่าเป้า ทั้งหน้ากรอกยอดและแดชบอร์ด ตั้งเป้ากลาง เป้าเฉพาะทีม และกิจกรรมได้', 'ไม่ต้องล็อกอินใหม่ทุก 6 ชั่วโมงขณะใช้งานอยู่ (นานสุด 24 ชั่วโมงต่อการล็อกอินหนึ่งครั้ง)', 'หน้าเว็บทำงานเบื้องหลังน้อยลง'] },\n", 'AppUpdate.js'));
out['DailyTarget.js'] = own('DailyTarget.js');
if (!dry) for (const f in out) fs.writeFileSync(path.join(dir, f), out[f]);
console.log((dry ? 'dry run ok' : 'done') + '; old build ' + old + '; files: ' + Object.keys(out).join(', '));
