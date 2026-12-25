// node apply.js <published-system folder>: link team days off from the attendance workbook, on top of live v163 (ttfull) or newer. Writes nothing when any anchor is missing.
const fs = require('fs'), path = require('path');
const dir = process.argv[2], BUILD = '2026-12-26-teamoff', out = {};
const here = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8'), read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const once = (s, a, b, f) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error(f + ': anchor found ' + n + ' times: ' + a.slice(0, 90)); return s.split(a).join(b); };
const change = (f, edits) => {
  const raw = read(f), crlf = raw.includes('\r\n');
  const next = edits.reduce((s, [a, b]) => once(s, a, b, f), raw.replace(/\r\n/g, '\n'));
  out[f] = crlf ? next.replace(/\n/g, '\r\n') : next;
};
const old = read('AppUpdate.js').match(/APP_BUILD_ = '([^']+)'/)[1], deploy = +read('Index.html').match(/ACE_WEB_DEPLOY = (\d+)/)[1];
if (old === BUILD || fs.existsSync(path.join(dir, 'TeamHoliday.js'))) throw new Error('already applied');

change('รหัส.js', [
  ['      vjs: result,\n      hiddenResignedCount: hiddenResignedCount,\n',
   "      vjs: result,\n      teamHoliday: dailyEntry ? thForSheetDay_(sheet.getName(), selectedDay, teamName) : null,\n      hiddenResignedCount: hiddenResignedCount,\n"],
  ['      if (teamSubmittedMap[team]) {\n        submittedTeams.push(team);\n      } else {\n',
   "      if (teamSubmittedMap[team]) {\n        submittedTeams.push(team);\n      } else if (thForDay_(team, now)) {\n        submittedTeams.push(team + ' (วันหยุดทีม)');\n      } else {\n"]
]);
change('Features.js', [
  ['    missingVjs = 0;\n  order.forEach(function (t) {\n    var x = teams[t];\n    missingVjs += x.missing.length;\n',
   "    holiday = [],\n    missingVjs = 0;\n  order.forEach(function (t) {\n    var x = teams[t];\n    // TeamHoliday.js: nobody sent anything because the team is off.\n    if (!x.sent && thForDay_(t, day)) {\n      holiday.push(t);\n      submitted.push(t);\n      return;\n    }\n    missingVjs += x.missing.length;\n"],
  ['partial: partial, submitted: submitted, missingVjs: missingVjs };\n}', 'partial: partial, submitted: submitted, holiday: holiday, missingVjs: missingVjs };\n}'],
  ["  text = text.join('\\n');\n  var result = {};\n  if (s.reminderLine)",
   "  if (r.holiday && r.holiday.length) text.push('', '🏖 วันหยุดประจำทีม: ' + r.holiday.join(', '));\n  text = text.join('\\n');\n  var result = {};\n  if (s.reminderLine)"],
  ["  jobs.forEach(function (kind) {\n    var r = withAppRequest_('feat-worker'",
   "  // Before the daily summary, so that it already counts the teams that were off.\n  try { withAppRequest_('feat-worker', thAutoFill_); } catch (e) { console.warn('Team holidays: ' + e); }\n  jobs.forEach(function (kind) {\n    var r = withAppRequest_('feat-worker'"]
]);
change('Index.html', [
  ['loadOPNameSuggestions(team,!0,exportMeta.op||""),renderVJList(),', 'loadOPNameSuggestions(team,!0,exportMeta.op||""),renderVJList(),window.aceTeamHoliday&&window.aceTeamHoliday(res.teamHoliday,currentVJs),'],
  ['if(!team)return toggleVJState("empty");toggleVJState("loading"),', 'if(window.aceTeamHoliday&&window.aceTeamHoliday(null),!team)return toggleVJState("empty");toggleVJState("loading"),'],
  ["ACE_APP_BUILD = '" + old + "'", "ACE_APP_BUILD = '" + BUILD + "'"],
  ['ACE_WEB_DEPLOY = ' + deploy, 'ACE_WEB_DEPLOY = ' + (deploy + 1)],
  ['  check(); paint();\n})();\n</script>\n</body>', '  check(); paint();\n})();\n</script>\n' + here('block.html') + '</body>']
]);
change('AppUpdate.js', [
  ["APP_BUILD_ = '" + old + "'", "APP_BUILD_ = '" + BUILD + "'"],
  ['var APP_CHANGELOG_ = [\n', "var APP_CHANGELOG_ = [\n  { build: '" + BUILD + "', date: '2026-12-26', items: ['ลิงก์วันหยุดประจำทีมจากชีต ACE WORK อัตโนมัติ', 'ทีมที่หยุดไม่ถูกเตือนว่ายังไม่ส่งยอด และระบบลง HOLIDAY ให้เองหลังตัดรอบ 08:00'] },\n"]
]);
out['TeamHoliday.js'] = here('TeamHoliday.js');
for (const f in out) fs.writeFileSync(path.join(dir, f), out[f]);
console.log('old build ' + old + ', new deploy number ' + (deploy + 1) + '; changed: ' + Object.keys(out).join(', '));
