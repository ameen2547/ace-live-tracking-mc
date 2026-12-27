// node apply.js <published-system folder>: MC names and the daily round as admin settings, on top of live v169 or later (made for v172).
// Writes nothing when any anchor is missing.
const fs = require('fs'), path = require('path');
const dir = process.argv[2], BUILD = '2026-12-27-mcround', out = {};
const here = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8').replace(/\r\n/g, '\n'), read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const count = (s, a) => s.split(a).length - 1;
// [old, new] must be there once; [old, new, n] exactly n times.
const change = (f, edits) => {
  const raw = read(f), crlf = raw.includes('\r\n');
  const next = edits.reduce((s, [a, b, n = 1]) => {
    if (count(s, a) !== n) throw new Error(f + ': anchor found ' + count(s, a) + ' times, expected ' + n + ': ' + a.slice(0, 90));
    return s.split(a).join(b);
  }, raw.replace(/\r\n/g, '\n'));
  out[f] = crlf ? next.replace(/\n/g, '\r\n') : next;
};
const old = read('AppUpdate.js').match(/APP_BUILD_ = '([^']+)'/)[1], deploy = +read('Index.html').match(/ACE_WEB_DEPLOY = (\d+)/)[1];
if (old === BUILD || fs.existsSync(path.join(dir, 'EntrySettings.js'))) throw new Error('already applied');
const dict = JSON.parse(read('I18nDict.html')), words = JSON.parse(here('i18n.json')), oldDict = read('I18n.js').match(/I18N_DICT_VERSION_ = '([^']+)'/)[1];
for (const k in words) if (!dict.th[k]) dict.th[k] = words[k];
const dictText = JSON.stringify(dict), newDict = require('crypto').createHash('md5').update(dictText).digest('hex').slice(0, 10);
out['I18nDict.html'] = dictText + (/\n$/.test(read('I18nDict.html')) ? '\n' : '');

change('I18n.js', [["I18N_DICT_VERSION_ = '" + oldDict + "'", "I18N_DICT_VERSION_ = '" + newDict + "'"]]);
change('ViewAs.js', [['getMcToolsSettings: getMcToolsSettings,', 'getMcToolsSettings: getMcToolsSettings, getEntrySettings: getEntrySettings,']]);
change('รหัส.js', [
  // the round travels with the public system info, outside its 25-minute cache
  ["  return appCachedRead_('public_cfg', 'all', 1500, function () {\n    return getPublicSystemInfoRaw_();\n  });",
   "  return Object.assign({}, appCachedRead_('public_cfg', 'all', 1500, function () {\n    return getPublicSystemInfoRaw_();\n  }), { updateTime: submissionAlertTime_() });"],
  ["function submissionAlertTime_() {\n  var v = '';\n  try { v = PropertiesService.getScriptProperties().getProperty(SUBMIT_ALERT_TIME_KEY_) || ''; } catch (e) {}\n  return /^([01]\\d|2[0-3]):[0-5]\\d$/.test(v) ? v : '08:00';\n}",
   "var submissionAlertMemo_ = null; // read once per run\n\nfunction submissionAlertTime_() {\n  if (submissionAlertMemo_) return submissionAlertMemo_;\n  var v = '';\n  try { v = PropertiesService.getScriptProperties().getProperty(SUBMIT_ALERT_TIME_KEY_) || ''; } catch (e) {}\n  return (submissionAlertMemo_ = /^([01]\\d|2[0-3]):[0-5]\\d$/.test(v) ? v : '08:00');\n}"],
  ["    time = String(time || '').trim();\n    if (!/^([01]\\d|2[0-3]):[0-5]\\d$/.test(time)) throw new Error('รูปแบบเวลาไม่ถูกต้อง (HH:MM)');\n    PropertiesService.getScriptProperties().setProperty(SUBMIT_ALERT_TIME_KEY_, time);\n    return { success: true, time: time };",
   "    entrySetRound_(time); // EntrySettings.js\n    return { success: true, time: submissionAlertTime_() };"],
  ["    result.dailyEntryTeams = getActiveMonthlyTeamNames_(sheet, ss);\n", "    result.dailyEntryTeams = getActiveMonthlyTeamNames_(sheet, ss);\n    result.entryRules = entryRulesFor_(requireRole_(sessionToken, 'ADMIN')); // EntrySettings.js\n"],
  ["    var mcName = sessionUser.role === 'SUPER_ADMIN' ? payload.mcName || 'MC' : sessionUser.name;\n",
   "    // Only a name that someone chose on the page may replace the scheduled MC (EntrySettings.js).\n    var pickedMC = payload.mcPicked === true ? String(payload.mcName || '').trim() : '';\n    var mcName = sessionUser.role === 'SUPER_ADMIN' ? payload.mcName || 'MC' : sessionUser.name;\n"],
  ["      mcName = assignedMC || sessionUser.name;\n      payload = Object.assign({}, payload, { mcName: mcName });\n    }\n",
   "      mcName = assignedMC || sessionUser.name;\n      payload = Object.assign({}, payload, { mcName: mcName });\n    }\n    var plannedMC = mcName;\n    mcName = entryPickMc_(sessionUser, pickedMC, plannedMC);\n    payload = Object.assign({}, payload, { mcName: mcName });\n"],
  ["        totalDiamondInSubmission.toLocaleString() +\n        ' 💎',\n      'SUCCESS'", "        totalDiamondInSubmission.toLocaleString() +\n        ' 💎' +\n        (mcName === plannedMC ? '' : ' · เปลี่ยน MC: ' + plannedMC + ' → ' + mcName),\n      'SUCCESS'"]
]);
change('Features.js', [
  ['/** The latest day whose figures are final (the daily cutoff is 08:00 the next morning). */', '/** The latest day whose figures are final (a day closes at the daily round, featCutoffMinutes_, of the next day). */'],
  ['/** The day teams are currently filling in (before 08:00 this is still yesterday). */', '/** The day teams are currently filling in (before the daily round this is still yesterday). */'],
  ['  var p = featParts_(now || new Date());\n  var back = p.h >= 8 ? 1 : 2;\n', '  now = now || new Date();\n  var p = featParts_(now);\n  var back = featBeforeCutoff_(now) ? 2 : 1;\n'],
  ['  var p = featParts_(now || new Date());\n  return featAddDays_(featDateOnly_(p.y, p.m, p.d), p.h >= 8 ? 0 : -1);', '  now = now || new Date();\n  var p = featParts_(now);\n  return featAddDays_(featDateOnly_(p.y, p.m, p.d), featBeforeCutoff_(now) ? -1 : 0);'],
  [' * The 08:00 reminder only runs before the cutoff', ' * The reminder only runs before the daily round'],
  ["    if (due('reminder', s.reminderEnabled, s.reminderHour, 8)) jobs.push('reminder');", "    var lastHour = featLastReminderHour_();\n    if (due('reminder', s.reminderEnabled && lastHour >= 0, Math.min(s.reminderHour, lastHour), lastHour + 1)) jobs.push('reminder');"],
  ['hour(p.FEAT_REMINDER_HOUR, d.reminderHour, 7)', 'hour(p.FEAT_REMINDER_HOUR, d.reminderHour, 22)'],
  ['h(settings.reminderHour, 7, 7)', 'h(settings.reminderHour, 7, 22)'],
  ["เตือนส่งยอดก่อนตัดรอบ 08:00',", "เตือนส่งยอดก่อนตัดรอบ ' + submissionAlertTime_(),"],
  ['เตือนส่งยอดก่อนตัดรอบ 08:00</h3>', "เตือนส่งยอดก่อนตัดรอบ ' + submissionAlertTime_() + '</h3>"]
]);
change('script.js', [["['กรุณากรอกในระบบก่อนตัดรอบ 08:00 น.']", "['กรุณากรอกในระบบก่อนตัดรอบ ' + submissionAlertTime_() + ' น.']", 2]]);
change('DayLock.js', [["(ปิดได้หลัง 08:00 ของวันถัดไป)'", "(ปิดได้หลัง ' + submissionAlertTime_() + ' ของวันถัดไป)'"]]);
change('Index.html', [
  ["DICT_VERSION = '" + oldDict + "'", "DICT_VERSION = '" + newDict + "'"],
  // the field: a list in place of the locked text box
  ['              <input\n                type="text"\n                id="mcInput"\n                required\n                aria-required="true"\n                maxlength="100"\n                oninput="updateReportText()"\n                placeholder="ระบุชื่อ MC..."\n                class="w-full bg-slate-900 border border-slate-700 text-white text-sm rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-purple-500"\n              />',
   '              <select\n                id="mcInput"\n                required\n                aria-required="true"\n                aria-label="ชื่อ MC ผู้ปฏิบัติหน้าที่"\n                onchange="updateReportText()"\n                class="w-full bg-slate-900 border border-slate-700 text-white text-sm rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-purple-500"\n              ></select>'],
  ['document.getElementById("mcInput").readOnly=!0,document.getElementById("mcInput").title=res.mcScheduleExplicit?"ล็อคตามตาราง MC ของวันนี้ (แก้ได้ที่หน้าตาราง MC)":"ยังไม่มีชื่อในตาราง MC วันนี้ ใช้ MC ประจำทีม",document.getElementById("mcInput").value=res.mcScheduleDeleted?"":res.mcName||loggedUserInfo&&(loggedUserInfo.name||loggedUserInfo.username)||"";', 'window.aceMcField.load(res);'],
  ['liveAccountOptions=res.liveAccountOptions||[],renderLiveAccountSuggestions(', 'window.aceMcField.rules(res.entryRules),liveAccountOptions=res.liveAccountOptions||[],renderLiveAccountSuggestions('],
  ['teamName:team,date,mcName,breakCount,', 'teamName:team,date,mcName,mcPicked:window.aceMcField.picked(),breakCount,'],
  ['showToast(res.message,"success");const downloadSavedMonths', 'showToast(res.message,"success"),window.aceMcField.saved();const downloadSavedMonths'],
  // the round
  ['    <script type="text/plain" id="app-main-script-source">', here('round.html') + '    <script type="text/plain" id="app-main-script-source">'],
  ['applyConfiguredVersion(res.systemVersion);const values={', 'applyConfiguredVersion(res.systemVersion),window.aceRound.set(res.updateTime);const values={'],
  ['{todaySubmissionNotification=res;', '{window.aceRound.set(res.updateTime),todaySubmissionNotification=res;'],
  ['target.setHours(8,0,0,0)', 'target.setHours(aceRound.h,aceRound.m,0,0)'],
  ['8===now.getHours()&&0===now.getMinutes()&&', 'aceRound.h===now.getHours()&&aceRound.m===now.getMinutes()&&'],
  ['showToast("ระบบปรับเข้าสู่รอบวันใหม่ (08.00 น.) เรียบร้อยแล้ว","success")', 'showToast(aceRound.text("ระบบปรับเข้าสู่รอบวันใหม่ (08.00 น.) เรียบร้อยแล้ว"),"success")'],
  ['now.getHours()<8&&now.setDate(', 'aceRound.before(now)&&now.setDate(', 2],
  ['(setTextIfPresent("alertRoundTime",res.time),', '(setTextIfPresent("alertRoundTime",res.time),aceRound.set(res.time),'],
  ['(new Date().getHours() < 8 ? 1 : 0)', '(aceRound.before(new Date()) ? 1 : 0)'],
  ['(รอบ 08.00 น.)\\n', '(รอบ ${aceRound.text("08.00")} น.)\\n'],
  ['日 (08:00更新)\\n', '日 (${aceRound.time}更新)\\n'],
  ["'ยอดสุดท้ายหลัง 08:00 ของวันถัดไป'", "aceRound.text('ยอดสุดท้ายหลัง 08:00 ของวันถัดไป')"],
  ["' (ตัดรอบ 08:00 แล้ว)</h3>'", "' (ตัดรอบ ' + aceRound.time + ' แล้ว)</h3>'"],
  ['if (n.getHours() < 8) n.setDate(', 'if (aceRound.before(n)) n.setDate('],
  ['เช่น 23, 3, 6 · ตัดรอบ 08:00</span>', "เช่น 23, 3, 6 · ตัดรอบ ' + aceRound.time + '</span>"],
  ["    featHourOptions('featAutoRemHour', 7, s.reminderHour);", "    var lastHour = Math.max(0, aceRound.h - 1);\n    featHourOptions('featAutoRemHour', lastHour, Math.min(lastHour, s.reminderHour));"],
  ["<small>' + t('cut') + '</small>", "<small>' + aceRound.text(t('cut')) + '</small>"],
  ['content:"08:00 ";color:#9a5b00', 'content:attr(data-ace-round) " ";color:#9a5b00'],
  ["title.textContent = t[off.kind", "t = Object.assign({}, t, { help: aceRound.text(t.help) });\n    title.textContent = t[off.kind"],
  // translations are written for 08:00: look up that text and put the time back
  ["          var d = dictionaries[lang];\n          if (!d) return value;\n",
   "          var d = dictionaries[lang];\n          if (!d) return value;\n          var rt = window.aceRound ? window.aceRound.time : '08:00', rd = rt.replace(':', '.');\n          if (rt !== '08:00' && !/08[:.]00/.test(s) && (s.indexOf(rt) >= 0 || s.indexOf(rd) >= 0))\n            return window.aceRound.text(translateValue(s.split(rt).join('08:00').split(rd).join('08.00'), lang));\n"],
  // settings page
  ["load: function () { mctSetLoad(); }", "load: function () { mctSetLoad(); window.aceEntryRules.load(); }"],
  ["ACE_APP_BUILD = '" + old + "'", "ACE_APP_BUILD = '" + BUILD + "'"],
  ['ACE_WEB_DEPLOY = ' + deploy, 'ACE_WEB_DEPLOY = ' + (deploy + 1)]
]);
{ // the block goes last in the page
  const s = out['Index.html'], nl = s.includes('\r\n') ? '\r\n' : '\n', i = s.lastIndexOf('</body>');
  out['Index.html'] = s.slice(0, i) + here('block.html').replace(/\n/g, nl) + s.slice(i);
}
change('AppUpdate.js', [
  ["APP_BUILD_ = '" + old + "'", "APP_BUILD_ = '" + BUILD + "'"],
  ['var APP_CHANGELOG_ = [\n', "var APP_CHANGELOG_ = [\n  { build: '" + BUILD + "', date: '2026-12-27', items: ['หน้าบันทึกยอด: เลือกชื่อ MC ผู้ปฏิบัติหน้าที่ได้จากรายชื่อที่แอดมินตั้งไว้', 'แอดมินตั้งรายชื่อ MC และเวลารอบอัปเดตประจำวันได้ที่เมนู \"ตั้งค่าการกรอกยอด\"'] },\n"]
]);
out['EntrySettings.js'] = here('EntrySettings.js');
for (const f in out) fs.writeFileSync(path.join(dir, f), out[f]);
console.log('old build ' + old + ', new deploy number ' + (deploy + 1) + '; changed: ' + Object.keys(out).join(', '));
