// node apply.js <published-system folder>: add the multi-month KPI comparison to the live files. Writes nothing when any anchor is missing.
const fs = require('fs'), path = require('path');
const dir = process.argv[2], BUILD = '2026-12-26-multimonth', out = {};
const here = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8').replace(/\r\n/g, '\n'), read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const once = (s, a, b, f) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error(f + ': anchor found ' + n + ' times: ' + a.slice(0, 90)); return s.split(a).join(b); };
const change = (f, edits) => {
  const raw = read(f), crlf = raw.includes('\r\n');
  const next = edits.reduce((s, [a, b]) => once(s, a, b, f), raw.replace(/\r\n/g, '\n'));
  out[f] = crlf ? next.replace(/\n/g, '\r\n') : next;
};
const old = read('AppUpdate.js').match(/APP_BUILD_ = '([^']+)'/)[1], deploy = +read('Index.html').match(/ACE_WEB_DEPLOY = (\d+)/)[1];
if (old === BUILD || fs.existsSync(path.join(dir, 'MultiMonth.js'))) throw new Error('already applied');
const dict = JSON.parse(read('I18nDict.html')), words = JSON.parse(here('i18n.json')), oldDict = read('I18n.js').match(/I18N_DICT_VERSION_ = '([^']+)'/)[1];
for (const k in words) if (!dict.th[k]) dict.th[k] = words[k];
const dictText = JSON.stringify(dict), newDict = require('crypto').createHash('md5').update(dictText).digest('hex').slice(0, 10);
out['I18nDict.html'] = dictText + (/\n$/.test(read('I18nDict.html')) ? '\n' : '');

change('I18n.js', [["I18N_DICT_VERSION_ = '" + oldDict + "'", "I18N_DICT_VERSION_ = '" + newDict + "'"]]);
change('ViewAs.js', [['getMonthComparison: getMonthComparison,', 'getMonthComparison: getMonthComparison, getMultiMonthKpi: getMultiMonthKpi,']]);
change('Features.js', [["    {id:'teamReport',label:'รายงานทีม',roles:['ADMIN']},\n", "    {id:'teamReport',label:'รายงานทีม',roles:['ADMIN']},\n    {id:'multiMonth',label:'เทียบ KPI หลายเดือน',roles:['ADMIN','OP']},\n"]]);
change('Index.html', [
  ["DICT_VERSION = '" + oldDict + "'", "DICT_VERSION = '" + newDict + "'"],
  ["getMonthComparison: 'pageMonthCompare',", "getMonthComparison: 'pageMonthCompare', getMultiMonthKpi: 'pageMultiMonth',"],
  ["'downloads', 'monthCompare', 'forecast']],", "'downloads', 'monthCompare', 'multiMonth', 'forecast']],"],
  ["['monthCompare', 'เทียบเดือนก่อน']] }", "['monthCompare', 'เทียบเดือนก่อน'], ['multiMonth', 'เทียบหลายเดือน']] }"],
  ["monthCompare: 'navBtnMonthCompare' };", "monthCompare: 'navBtnMonthCompare', multiMonth: 'navBtnMultiMonth' };"],
  ["'pageMyPerf', 'pageMonthCompare',", "'pageMyPerf', 'pageMonthCompare', 'pageMultiMonth',"],
  ["ACE_APP_BUILD = '" + old + "'", "ACE_APP_BUILD = '" + BUILD + "'"],
  ['ACE_WEB_DEPLOY = ' + deploy, 'ACE_WEB_DEPLOY = ' + (deploy + 1)],
  // Before the merged-menu script, so the button is there when the tabs are first drawn.
  ['<script id="ace-merged-pages-js">', here('block.html') + '<script id="ace-merged-pages-js">']
]);
change('AppUpdate.js', [
  ["APP_BUILD_ = '" + old + "'", "APP_BUILD_ = '" + BUILD + "'"],
  ['var APP_CHANGELOG_ = [\n', "var APP_CHANGELOG_ = [\n  { build: '" + BUILD + "', date: '2026-12-26', items: ['หน้าใหม่ \"เทียบหลายเดือน\" ในเมนูรายงาน: ยอดย้อนหลังรายทีมและรายคน % เทียบเดือนก่อน VJ ย้ายทีม VJ ใหม่ และ VJ ที่ลาออกแล้ว ส่งออก PDF แนวนอน Excel และพิมพ์ได้'] },\n"]
]);
out['MultiMonth.js'] = here('MultiMonth.js');
for (const f in out) fs.writeFileSync(path.join(dir, f), out[f]);
console.log('old build ' + old + ', new deploy number ' + (deploy + 1) + '; changed: ' + Object.keys(out).join(', '));
