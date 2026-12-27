// node copy-links.js <published-system folder>: after apply.js. Every other link that can be copied is shortened too: the app link and sign-up links.
// The LINE webhook address stays as it is (LINE does not follow short links). Writes nothing when any anchor is missing.
const fs = require('fs'), path = require('path');
const dir = process.argv[2], BUILD = '2026-12-27-shortlinks', out = {};
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
// each [old, new] must be there exactly once
const change = (f, edits) => {
  const raw = read(f), crlf = raw.includes('\r\n');
  const next = edits.reduce((s, [a, b]) => {
    const n = s.split(a).length - 1;
    if (n !== 1) throw new Error(f + ': anchor found ' + n + ' times, expected 1: ' + a.slice(0, 90));
    return s.split(a).join(b);
  }, raw.replace(/\r\n/g, '\n'));
  out[f] = crlf ? next.replace(/\n/g, '\r\n') : next;
};
const old = read('AppUpdate.js').match(/APP_BUILD_ = '([^']+)'/)[1], deploy = +read('Index.html').match(/ACE_WEB_DEPLOY = (\d+)/)[1];
if (!read('รหัส.js').includes('function aceConnectShorten_(')) throw new Error('run apply.js first');
if (read('Features.js').includes('function createAppShortLink(')) throw new Error('already applied');

change('Features.js', [
  ['/** Short link (ACE Connect, or TinyURL until it has a key) for an opaque, login-protected page token. */', `/**
 * Short link of the app itself (joinCode empty) or of a sign-up invite (SUPER_ADMIN). Made once and kept;
 * without an ACE Connect key, or when it does not answer, the full link is returned.
 */
function createAppShortLink(joinCode, sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, joinCode ? 'SUPER_ADMIN' : 'SESSION');
    var props = PropertiesService.getScriptProperties(), key = String(props.getProperty('ACE_CONNECT_API_KEY') || '').trim();
    var inv = joinCode ? signupGet_(joinCode) : null, saved = null;
    if (joinCode && signupState_(inv) !== 'ACTIVE') return { success:false, message:signupStateText_(signupState_(inv)) };
    var longUrl = inv ? signupUrl_(inv.code) : String(ScriptApp.getService().getUrl() || '').split(/[?#]/)[0];
    if (!longUrl) return { success:false, message:'ยังหาลิงก์ของแอปไม่ได้' };
    if (inv) saved = inv.short;
    else try { saved = JSON.parse(props.getProperty('ACE_SHORT_APP_LINK') || 'null'); } catch (e) {}
    if (saved && saved.to === longUrl) return { success:true, shortUrl:saved.url };
    if (!key) return { success:true, shortUrl:longUrl };
    try {
      saved = { to:longUrl, url:aceConnectShorten_(key, longUrl, inv ? 'ACE LIVE: sign-up' : 'ACE LIVE', inv ? 'ace-live-join-' + inv.code : '') };
    } catch (e) {
      console.warn('App link: ' + (e.message || e));
      return { success:true, shortUrl:longUrl };
    }
    if (!inv) props.setProperty('ACE_SHORT_APP_LINK', JSON.stringify(saved));
    else featWithLock_(function () {
      /* Read again: someone may have signed up while the link was being made. */
      var now = signupGet_(inv.code);
      if (now) { now.short = saved; signupPut_(now); }
    });
    return { success:true, shortUrl:saved.url };
  });
}

/** Short link (ACE Connect, or TinyURL until it has a key) for an opaque, login-protected page token. */`]
]);

change('Index.html', [
  ['saveMyShortcuts: 1, createSharePageShortLink: 1 };', 'saveMyShortcuts: 1, createSharePageShortLink: 1, createAppShortLink: 1 };'],
  ["  featAppUrl(function (url) { if (url) featCopyText(url); else showToast('ยังหาลิงก์ของแอปไม่ได้', 'error'); });\n}",
   `  featAppUrl(function (url) { if (url) featCopyShort('', url); else showToast('ยังหาลิงก์ของแอปไม่ได้', 'error'); });
}
/* Copies the short link of the app (joinCode empty) or of a sign-up invite; the full link when shortening fails. */
function featCopyShort(joinCode, fullUrl) {
  featCall('createAppShortLink', [joinCode], function (r) { featCopyText(r.shortUrl || fullUrl); }, function () { featCopyText(fullUrl); });
}`],
  [`        var u = t.dataset.copy;
        (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { showToast('คัดลอกลิงก์แล้ว', 'success'); }, function () { window.prompt('คัดลอกลิงก์นี้', u); });
`, `        featCopyShort(t.dataset.copy.split('?join=')[1], t.dataset.copy);
`],
  // role and account belong to ?page= links only: they were also added to short links and the app link
  ["if(u.searchParams.has('page')&&/^https?:$/.test(u.protocol)&&role&&role!=='—')u.searchParams.set('role',role);", "if(!u.searchParams.has('page'))return original.call(this,text);if(/^https?:$/.test(u.protocol)&&role&&role!=='—')u.searchParams.set('role',role);"],
  ["ACE_APP_BUILD = '" + old + "'", "ACE_APP_BUILD = '" + BUILD + "'"],
  ['ACE_WEB_DEPLOY = ' + deploy, 'ACE_WEB_DEPLOY = ' + (deploy + 1)]
]);
change('AppUpdate.js', [
  ["APP_BUILD_ = '" + old + "'", "APP_BUILD_ = '" + BUILD + "'"],
  ['var APP_CHANGELOG_ = [\n', "var APP_CHANGELOG_ = [\n  { build: '" + BUILD + "', date: '2026-12-27', items: ['ทุกปุ่มคัดลอกลิงก์ให้ลิงก์สั้นอัตโนมัติ รวมลิงก์สมัครสมาชิกและลิงก์แอป'] },\n"]
]);
for (const f in out) fs.writeFileSync(path.join(dir, f), out[f]);
console.log('old build ' + old + ', new deploy number ' + (deploy + 1) + '; changed: ' + Object.keys(out).join(', '));
