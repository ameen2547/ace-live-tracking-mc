// node apply.js <published-system folder>: an MC sees only their own work schedule. Made for live v166 or later. Writes nothing when any anchor is missing.
const fs = require('fs'), path = require('path');
const dir = process.argv[2], BUILD = '2026-12-26-mcown', out = {};
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const once = (s, a, b, f) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error(f + ': anchor found ' + n + ' times: ' + a.slice(0, 90)); return s.split(a).join(b); };
const change = (f, edits) => {
  const raw = read(f), crlf = raw.includes('\r\n');
  const next = edits.reduce((s, [a, b]) => once(s, a, b, f), raw.replace(/\r\n/g, '\n'));
  out[f] = crlf ? next.replace(/\n/g, '\r\n') : next;
};
const old = read('AppUpdate.js').match(/APP_BUILD_ = '([^']+)'/)[1], deploy = +read('Index.html').match(/ACE_WEB_DEPLOY = (\d+)/)[1];
if (old === BUILD || read('WorkGrid.js').includes('wgOwnOnly_')) throw new Error('already applied');

change('WorkGrid.js', [
  [' * Who sees what: leave of other people is shown to SUPER_ADMIN only (everyone else sees a day off).\n',
   ' * Who sees what: an MC sees only their own row, also on days when someone else covers their team (wgOwnOnly_).\n * Leave of other people is shown to SUPER_ADMIN only (OP sees a day off).\n'],
  ['/** The month table as this user may see it.', `/** MC accounts may see only their own schedule. SUPER_ADMIN and OP accounts plan the shifts and see everyone they could before. */
function wgOwnOnly_(user, scope) {
  return !featIsSuper_(user) && !scope.op;
}

function wgIsMyName_(user, name) {
  return wgIsMe_(user, wgKey_(name)) || mctIsMe_(user, name);
}

/** Sent in place of an MC cell that names someone else. Not empty, so the day does not count as "no MC". */
var WG_OTHER_MC_ = 'มี MC คนอื่น';

/** True when the MC cell names anyone but this user. */
function wgHasOthers_(user, value) {
  return featMcNames_(value).some(function (n) { return !wgIsMyName_(user, n); });
}

/** One team's MC cells {day: text} without the names of other people. */
function wgHideOthers_(user, days) {
  var out = {};
  Object.keys(days).forEach(function (d) { out[d] = wgHasOthers_(user, days[d]) ? WG_OTHER_MC_ : days[d]; });
  return out;
}

/** The month table as this user may see it.`],
  ['wgBuild_(sheet, parsed, wgRoster_()), all = featIsSuper_(user);', 'wgBuild_(sheet, parsed, wgRoster_()), all = featIsSuper_(user), own = wgOwnOnly_(user, scope);'],
  ['    return scope.all || wgIsMe_(user, r.key) || r.teams', '    if (own) return wgIsMyName_(user, r.name) || wgIsMe_(user, r.key);\n    return scope.all || wgIsMe_(user, r.key) || r.teams'],
  ['var mine = wgIsMe_(user, r.key);', 'var mine = own || wgIsMe_(user, r.key);'],
  ["people without an MC row get who is on duty each day. */", "SUPER_ADMIN and OP without an MC row get who is on duty each day. */"],
  ['        duty = {};\n        Object.keys(parsed.mcRows)', '        if (!wgOwnOnly_(user, scope)) duty = {};\n        if (duty) Object.keys(parsed.mcRows)']
]);
change('Features.js', [
  ["ดูตารางงาน MC');\n    var ss = openAppSpreadsheet_();", "ดูตารางงาน MC');\n    var own = wgOwnOnly_(user, scope); // WorkGrid.js: an MC gets only their own days, in any team\n    var ss = openAppSpreadsheet_();"],
  ['      if (!scope.all && !mcCanSeeTeam_(scope, team)) return;\n      var mcDays =', '      var seen = scope.all || mcCanSeeTeam_(scope, team);\n      if (!seen && !own) return;\n      var mcDays ='],
  ['if (!names.length && d <= counted) unassigned', 'if (seen && !names.length && d <= counted) unassigned'],
  ['        names.forEach(function (name) {\n          var key = featKey_(name);\n          var m = mcs', '        names.forEach(function (name) {\n          if (own && !wgIsMyName_(user, name)) return;\n          var key = featKey_(name);\n          var m = mcs'],
  ["ดูตารางงาน MC');\n    var sheet = featMonthSheetByName_(openAppSpreadsheet_(), monthName);", "ดูตารางงาน MC');\n    var own = wgOwnOnly_(user, scope);\n    var sheet = featMonthSheetByName_(openAppSpreadsheet_(), monthName);"],
  ['      teams[team] = (parsed.mcDays && parsed.mcDays[team]) || {};\n', '      teams[team] = (parsed.mcDays && parsed.mcDays[team]) || {};\n      if (own) teams[team] = wgHideOthers_(user, teams[team]);\n'],
  ['      ot = month ? mspReadOt_(month.y, month.m) : [];\n', '      ot = month ? mspReadOt_(month.y, month.m) : [];\n      if (own) ot = ot.filter(function (o) { return wgIsMyName_(user, o.name); });\n'],
  ['      gridError: gridError,\n', '      gridError: gridError,\n      ownOnly: own,\n      otherMc: own ? WG_OTHER_MC_ : \'\',\n'],
  [' * SUPER_ADMIN: any team. ADMIN (MC): only teams in their scope. Locked days are refused.\n', ' * SUPER_ADMIN: any team. ADMIN (MC): only teams in their scope, and only cells that name nobody else. Locked days are refused.\n'],
  ["ไม่มีสิทธิ์แก้ไขตารางงาน MC');\n    var scope = mcAccessScope_(user);\n", "ไม่มีสิทธิ์แก้ไขตารางงาน MC');\n    var scope = mcAccessScope_(user), own = wgOwnOnly_(user, scope);\n"],
  ["        var old = String(range.getDisplayValue() || '');\n        if (old === p.value", "        var old = String(range.getDisplayValue() || '');\n        if (own && wgHasOthers_(user, old)) throw new Error(p.team + ' วันที่ ' + p.day + ' มี MC คนอื่นลงไว้แล้ว ให้หัวหน้าเป็นคนแก้');\n        if (old === p.value"],
  ['    var scope = mcAccessScope_(user);\n    var ss = openAppSpreadsheet_();\n    var master =', '    var scope = mcAccessScope_(user), own = wgOwnOnly_(user, scope);\n    var ss = openAppSpreadsheet_();\n    var master ='],
  ["      if (!name || colD !== 'MC') continue;\n", "      if (!name || colD !== 'MC') continue;\n      if (own && !wgIsMyName_(user, name)) continue;\n"]
]);
change('Index.html', [
  ["indexedDB.open('ace_offline_v1', 1);\n      r.onupgradeneeded = function () { r.result.createObjectStore('answers'); };",
   "indexedDB.open('ace_offline_v1', 2); // 2: drops copies made while an MC could still see the schedule of others\n      r.onupgradeneeded = function () { if (r.result.objectStoreNames.contains('answers')) r.result.deleteObjectStore('answers'); r.result.createObjectStore('answers'); };"],
  ["' · แตะชื่อเพื่อดูว่าวันไหนอยู่ทีมไหน</p>' +", "' · แตะชื่อเพื่อดูว่าวันไหนอยู่ทีมไหน' + (M.x && M.x.ownOnly ? ' · แสดงเฉพาะตารางงานของคุณ' : '') + '</p>' +"],
  ["class=\"feat-empty\">ไม่พบชื่อ MC ในแถว MC ของเดือนนี้</td></tr>') + gapRow +", "class=\"feat-empty\">' + (M.x && M.x.ownOnly ? 'ไม่พบชื่อของคุณในแถว MC ของเดือนนี้' : 'ไม่พบชื่อ MC ในแถว MC ของเดือนนี้') + '</td></tr>') + gapRow +"],
  ["var quick = focusMc ? [focusMc] : [];\n", "var quick = focusMc ? [focusMc] : [];\n              // Someone else is on this team that day: the server sends no name and refuses a change.\n              if (M.x.otherMc && v === M.x.otherMc) return '<div class=\"msp-row\" data-i=\"' + i + '\"><label>' + esc(t) + '</label><input disabled value=\"' + esc(v) + '\" data-old=\"' + esc(v) + '\"></div>';\n"],
  ["ACE_APP_BUILD = '" + old + "'", "ACE_APP_BUILD = '" + BUILD + "'"],
  ['ACE_WEB_DEPLOY = ' + deploy, 'ACE_WEB_DEPLOY = ' + (deploy + 1)]
]);
change('AppUpdate.js', [
  ["APP_BUILD_ = '" + old + "'", "APP_BUILD_ = '" + BUILD + "'"],
  ['var APP_CHANGELOG_ = [\n', "var APP_CHANGELOG_ = [\n  { build: '" + BUILD + "', date: '2026-12-26', items: ['ตารางงาน MC: MC แต่ละคนเห็นเฉพาะตารางงานของตัวเอง'] },\n"]
]);
for (const f in out) fs.writeFileSync(path.join(dir, f), out[f]);
console.log('old build ' + old + ', new deploy number ' + (deploy + 1) + '; changed: ' + Object.keys(out).join(', '));
