// node security-update/apply.js <published-system folder> [--desktop 1.5.0] [--dry]
// html2pdf.js 0.10.1 -> 0.14.0 (CVE-2026-22787) and clean-up of old share links, on top of the live v162 text or newer.
// --desktop also points every download link at that desktop release; use it only once the release exists.
// Every anchor must match exactly; if one does not, nothing is written.
const fs = require('fs'), path = require('path');
const dir = process.argv[2], dry = process.argv.includes('--dry'), at = process.argv.indexOf('--desktop'), DESK = at > 0 ? process.argv[at + 1] : '', BUILD = '2026-12-26-secure';
if (DESK && !/^\d+\.\d+\.\d+$/.test(DESK)) throw new Error('bad desktop version');
const out = {}, read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const change = (f, fn) => { const raw = read(f), crlf = raw.includes('\r\n'), next = fn(raw.replace(/\r\n/g, '\n')); out[f] = crlf ? next.replace(/\n/g, '\r\n') : next; };
const times = (s, a, b, n, f) => { const k = s.split(a).length - 1; if (k !== n) throw new Error(f + ': expected ' + n + ', found ' + k + ': ' + a.slice(0, 90)); return s.split(a).join(b); };
const old = read('AppUpdate.js').match(/APP_BUILD_ = '([^']+)'/)[1];
if (old === BUILD) throw new Error('already applied');

const OLD_LIB = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
const LOADER = `<script id="aceHtml2pdfJs">
/* The one place that names the PDF maker (html2pdf.js). The hash makes the browser refuse a changed file. */
window.aceHtml2pdf = function (script) {
  script.crossOrigin = 'anonymous';
  script.integrity = 'sha384-EaWTV/aVUkLz3tfwg3+5ycX7Q/d9ET9ruOKUgUuFIRUCfzHO1eo2J62a844iWPmY';
  script.src = 'https://cdn.jsdelivr.net/npm/html2pdf.js@0.14.0/dist/html2pdf.bundle.min.js';
};
/* PDF pages are drawn from a copy of the page: row animations would be caught half way (faded or missing rows),
   and the app's img{display:block} makes the text measurement place every line too low. */
(function () {
  var s = document.createElement('sty' + 'le');
  s.textContent = 'html .html2pdf__overlay:not(#_p1):not(#_p2):not(#_p3):not(#_p4):not(#_p5):not(#_p6):not(#_p7):not(#_p8):not(#_p9) *{animation:none!important;transition:none!important}' +
    'html body img[src^="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP"]:not(#_p1):not(#_p2):not(#_p3){display:inline!important}';
  document.head.appendChild(s);
})();
</script>
`;

change('Index.html', (s) => {
  const f = 'Index.html';
  s = times(s, '<script id="aceFastCache">', LOADER + '<script id="aceFastCache">', 1, f);
  s = times(s, ',html2pdf:"' + OLD_LIB + '"}', '}', 1, f);
  s = times(s, 'script.src=urls[name],script.async=!0,', '"html2pdf"===name?window.aceHtml2pdf(script):script.src=urls[name],script.async=!0,', 1, f);
  s = times(s, 'script.src="' + OLD_LIB + '"', 'window.aceHtml2pdf(script)', 1, f);
  s = times(s, "sc.src = '" + OLD_LIB + "';", 'window.aceHtml2pdf(sc);', 2, f);
  s = times(s, '  var H2P="' + OLD_LIB + '";\n', '', 1, f);
  s = times(s, 's.src=H2P;', 'window.aceHtml2pdf(s);', 1, f);
  if (/html2pdf\.js\/0\.10|\bH2P\b/.test(s)) throw new Error('an old html2pdf link is left');
  if (DESK) {
    s = times(s, 'desktop-v1.4.1/ACE-LIVE-Tracking-Setup-1.4.1.exe', `desktop-v${DESK}/ACE-LIVE-Tracking-Setup-${DESK}.exe`, 1, f);
    s = times(s, 'desktop-v1.4.1/ACE-LIVE-Tracking-1.4.1.dmg', `desktop-v${DESK}/ACE-LIVE-Tracking-${DESK}.dmg`, 1, f);
    s = times(s, 'releases/tag/desktop-v1.4.1"', `releases/tag/desktop-v${DESK}"`, 1, f);
  }
  s = times(s, "ACE_APP_BUILD = '" + old + "'", "ACE_APP_BUILD = '" + BUILD + "'", 1, f);
  return s.replace(/ACE_WEB_DEPLOY = (\d+)/, (_, n) => 'ACE_WEB_DEPLOY = ' + (+n + 1));
});
change('Features.js', (s) => {
  const f = 'Features.js', head = 'function createSharePageShortLink(longUrl, sessionToken) {';
  if (s.split(head).length !== 3) throw new Error('expected two createSharePageShortLink');
  // The first copy never ran (the later one replaces it) but it held the clean-up.
  const from = s.indexOf('/* First-party short links for one selected page. */\n' + head), to = s.indexOf('/** Public: resolve a ?s=<token> share link before login.');
  if (from < 0 || to < from || to - from > 4000) throw new Error('first share-link copy not found');
  s = s.slice(0, from) + `var SHARE_LINK_PREFIX_ = 'ACE_SHARE_PAGE_', SHARE_LINK_MAX_ = 1000, SHARE_LINK_DAYS_ = 365;

/**
 * Store a share link and return its token. Expired and unreadable links are deleted, the same link is reused
 * instead of stored again, and at most SHARE_LINK_MAX_ are kept (the ones that expire first go).
 */
function shareLinkStore_(record) {
  var props = PropertiesService.getScriptProperties(), all = props.getProperties(), now = Date.now(), live = [], same = '';
  Object.keys(all).forEach(function (k) {
    if (k.indexOf(SHARE_LINK_PREFIX_) !== 0) return;
    var x = null;
    try { x = JSON.parse(all[k]); } catch (e) {}
    if (!x || !x.expires || x.expires <= now) return void props.deleteProperty(k);
    if (x.page === record.page && x.from === record.from && x.role === record.role && x.account === record.account) same = k;
    live.push({ key: k, expires: x.expires });
  });
  record.expires = now + SHARE_LINK_DAYS_ * 86400000;
  if (!same) {
    live.sort(function (a, b) { return a.expires - b.expires; });
    while (live.length >= SHARE_LINK_MAX_) props.deleteProperty(live.shift().key);
  }
  var key = same || SHARE_LINK_PREFIX_ + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  props.setProperty(key, JSON.stringify(record));
  return key.slice(SHARE_LINK_PREFIX_.length);
}
` + s.slice(to);
  s = times(s, "    var token = Utilities.getUuid().replace(/-/g, '').slice(0,16), key = 'ACE_SHARE_PAGE_' + token;\n", '', 1, f);
  s = times(s, ".slice(0,40), expires:Date.now()+365*86400000 };\n    props.setProperty(key, JSON.stringify(record));", '.slice(0,40) };\n    var token = shareLinkStore_(record);', 1, f);
  if (DESK) {
    s = times(s, "FEAT_DESKTOP_EXE_, 'desktop-v1.4.1'", `FEAT_DESKTOP_EXE_, 'desktop-v${DESK}'`, 1, f);
    s = times(s, "FEAT_DESKTOP_DMG_, 'desktop-v1.4.1'", `FEAT_DESKTOP_DMG_, 'desktop-v${DESK}'`, 1, f);
    s = times(s, 'desktop-v1.4.1/ACE-LIVE-Tracking-Setup-1.4.1.exe', `desktop-v${DESK}/ACE-LIVE-Tracking-Setup-${DESK}.exe`, 1, f);
    s = times(s, 'desktop-v1.4.1/ACE-LIVE-Tracking-1.4.1.dmg', `desktop-v${DESK}/ACE-LIVE-Tracking-${DESK}.dmg`, 1, f);
  }
  return s;
});
change('AppUpdate.js', (s) => times(times(s, "APP_BUILD_ = '" + old + "'", "APP_BUILD_ = '" + BUILD + "'", 1, 'AppUpdate.js'), 'var APP_CHANGELOG_ = [\n',
  "var APP_CHANGELOG_ = [\n  { build: '" + BUILD + "', date: '2026-12-26', items: ['ตัวสร้าง PDF เป็นเวอร์ชันใหม่ที่ปลอดภัยขึ้น', 'ลบลิงก์แชร์ที่หมดอายุให้อัตโนมัติ'" + (DESK ? ", 'แอปคอมเวอร์ชันใหม่ " + DESK + "'" : '') + "] },\n", 1, 'AppUpdate.js'));
if (!dry) for (const f in out) fs.writeFileSync(path.join(dir, f), out[f]);
console.log((dry ? 'dry run ok' : 'done') + '; old build ' + old + '; files: ' + Object.keys(out).join(', '));
