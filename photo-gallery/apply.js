// node apply.js <published-system folder>: add the photo gallery to the live files, or renew it there (made for v182 and v183). Writes nothing when any anchor is missing.
const fs = require('fs'), path = require('path');
const dir = process.argv[2], BUILD = '2026-12-28-gallery2', out = {};
const here = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8').replace(/\r\n/g, '\n'), read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const change = (f, edits) => {
  const raw = read(f), crlf = raw.includes('\r\n');
  const next = edits.reduce((s, [a, b]) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error(f + ': anchor found ' + n + ' times, expected 1: ' + a.slice(0, 90)); return s.split(a).join(b); }, raw.replace(/\r\n/g, '\n'));
  out[f] = crlf ? next.replace(/\n/g, '\r\n') : next;
};
const renew = fs.existsSync(path.join(dir, 'PhotoGallery.js')), first = (edits) => (renew ? [] : edits), mark = '<script id="ace-photo-gallery-js">';
if (read('AppUpdate.js').includes("'" + BUILD + "'")) throw new Error('already applied');
const old = read('AppUpdate.js').match(/APP_BUILD_ = '([^']+)'/)[1], deploy = +read('Index.html').match(/ACE_WEB_DEPLOY = (\d+)/)[1];
const dict = JSON.parse(read('I18nDict.html')), words = JSON.parse(here('i18n.json')), oldDict = read('I18n.js').match(/I18N_DICT_VERSION_ = '([^']+)'/)[1];
for (const k in words) if (!dict.th[k]) dict.th[k] = words[k];
const dictText = JSON.stringify(dict), newDict = require('crypto').createHash('md5').update(dictText).digest('hex').slice(0, 10);
out['I18nDict.html'] = dictText + (/\n$/.test(read('I18nDict.html')) ? '\n' : '');

change('I18n.js', [["I18N_DICT_VERSION_ = '" + oldDict + "'", "I18N_DICT_VERSION_ = '" + newDict + "'"]]);
if (!renew) change('ViewAs.js', [['getMultiMonthKpi: getMultiMonthKpi,', 'getMultiMonthKpi: getMultiMonthKpi,\n    getPhotoGallery: getPhotoGallery, getPhotoPart: getPhotoPart, getPhotoCards: getPhotoCards,']]);
if (!renew) change('Features.js', [
  ["    {id:'multiMonth',label:'เทียบ KPI หลายเดือน',roles:['ADMIN','OP']},\n", "    {id:'multiMonth',label:'เทียบ KPI หลายเดือน',roles:['ADMIN','OP']},\n    {id:'photoGallery',label:'คลังรูปภาพ',roles:['ADMIN','OP']},\n"],
  // The name of the link at ACE Connect: "photoAlbum" + 20 letters says nothing to a person.
  ["aceConnectShorten_(connectKey, opaqueUrl, 'ACE LIVE: ' + page,", "aceConnectShorten_(connectKey, opaqueUrl, 'ACE LIVE: ' + page.replace(/^photoAlbum[a-z]{20}$/, 'photo album'),"]
]);
const block = (html) => { const i = html.indexOf(mark), j = html.indexOf('</script>\n', i); return html.slice(i, j + 10); }; // the gallery already there
change('Index.html', [
  ["DICT_VERSION = '" + oldDict + "'", "DICT_VERSION = '" + newDict + "'"],
  ...first([
  ["getMultiMonthKpi: 'pageMultiMonth',", "getMultiMonthKpi: 'pageMultiMonth', getPhotoGallery: 'pagePhotoGallery',"],
  ["'pageMonthCompare', 'pageMultiMonth',", "'pageMonthCompare', 'pageMultiMonth', 'pagePhotoGallery',"],
  ["['mcSchedule', 'teamManagement',", "['mcSchedule', 'photoGallery', 'teamManagement',"],
  // Share links of one album: ?page=photoAlbum<20 letters>. Everything else about them is as for a page.
  ["    var page = (window.featState && featState.curPage) || 'summary';\n    var go = function (base) {", "    var page = (window.aceSharePageId && aceSharePageId()) || (window.featState && featState.curPage) || 'summary';\n    var go = function (base) {"],
  ["row('page',t().page,pageName((window.featState&&featState.curPage)||'summary'))", "row('page',t().page,pageName((window.featState&&featState.curPage)||'summary')+(window.aceSharePageId&&aceSharePageId()?': '+acePhotoGallery.state.cur.title:''))"],
  ["        share = { page: p.page, from: String(p.from || '').slice(0, 60) };", "        var album = p.page.match(/^photoAlbum([a-z]{20})$/);\n        share = { page: album ? 'photoGallery' : p.page, link: p.page, album: album ? album[1] : '', from: String(p.from || '').slice(0, 60) };"],
  ["var q = 'page=' + encodeURIComponent(share.page)", "var q = 'page=' + encodeURIComponent(share.link)"],
  ["open.href = 'acelive://open?page=' + encodeURIComponent(share.page)", "open.href = 'acelive://open?page=' + encodeURIComponent(share.link)"],
  ["      clearInterval(t);\n      if (featState.curPage !== share.page)", "      clearInterval(t);\n      if (share.album && window.acePhotoGallery) acePhotoGallery.open(share.album);\n      if (featState.curPage !== share.page)"],
  ["function pageName(id){var target=", "function pageName(id){id=String(id||'').replace(/^photoAlbum[a-z]{20}$/,'photoGallery');var target="]
  ]),
  // Counting a view changes nothing on other pages: the copies on the device stay good.
  ['saveMyShortcuts: 1, createSharePageShortLink: 1,', 'saveMyShortcuts: 1, recordPhotoUse: 1, createSharePageShortLink: 1,'],
  ["ACE_APP_BUILD = '" + old + "'", "ACE_APP_BUILD = '" + BUILD + "'"],
  ['ACE_WEB_DEPLOY = ' + deploy, 'ACE_WEB_DEPLOY = ' + (deploy + 1)],
  renew ? [block(read('Index.html').replace(/\r\n/g, '\n')), here('block.html')] : ['<script id="ace-merged-pages-js">', here('block.html') + '<script id="ace-merged-pages-js">']
]);
change('AppUpdate.js', [
  ["APP_BUILD_ = '" + old + "'", "APP_BUILD_ = '" + BUILD + "'"],
  ['var APP_CHANGELOG_ = [\n', "var APP_CHANGELOG_ = [\n  { build: '" + BUILD + "', date: '2026-12-28', items: ['คลังรูปภาพหน้าตาและการใช้งานเหมือน ACE Portal: หน้าหลักแยกตามหมวด ค้นหาตามปีและเดือน เลือกหลายรูปแล้วดาวน์โหลดพร้อมกัน ยอดดู ตั้งรูปปกเอง และลิงก์สาธารณะที่เปิดปิดได้'] },\n"]
]);
change('รหัส.js', [["  // Keep Index static to avoid template evaluation", "  if (e && e.parameter && e.parameter.album) return pgPublicPage_(e.parameter.album); // public link of a photo album\n  // Keep Index static to avoid template evaluation"]]);
out['PhotoGallery.js'] = here('PhotoGallery.js'); out['PhotoAlbum.html'] = here('PhotoAlbum.html');
for (const f in out) fs.writeFileSync(path.join(dir, f), out[f]);
console.log('old build ' + old + ', new deploy number ' + (deploy + 1) + '; changed: ' + Object.keys(out).join(', '));
