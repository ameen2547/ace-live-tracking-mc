/**
 * ACE OPERATIONS HUB V2.1 — Phase 1 (slice 1): Smart KPI + MC roster
 * New file. Reads legacy data READ-ONLY and never changes existing formulas:
 * the month-end projection reuses featProject_/featForecast_ (Features.gs) as
 * calculation version "legacy-v1"; everything added here is labelled "hub-kpi-1".
 * Feature flag: Script Property HUB_ENABLED = 'true' (default off -> RPCs refuse).
 */

var HUB_CALC_VERSION_ = 'hub-kpi-1';
var HUB_LEGACY_CALC_ = 'legacy-v1 (featProject_)';

function hubEnabled_() {
  return String(PropertiesService.getScriptProperties().getProperty('HUB_ENABLED') || '').toLowerCase() === 'true';
}

function hubRequire_(sessionToken, requirement) {
  if (!hubEnabled_()) throw new Error('Operations Hub ยังปิดอยู่ (HUB_ENABLED)');
  var user = requireRole_(sessionToken, requirement || 'TEAM_READ');
  if (String(user.role || '').toUpperCase() === 'VJ') throw new Error('role นี้ไม่มีสิทธิ์ใช้ Operations Hub');
  return user;
}

/** SUPER_ADMIN: turn the hub on/off. */
function hubSetEnabled(enabled, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'SUPER_ADMIN');
    PropertiesService.getScriptProperties().setProperty('HUB_ENABLED', enabled ? 'true' : 'false');
    featAudit_('HUB_FLAG', user, 'HUB_ENABLED', enabled ? 'true' : 'false');
    return { success: true, enabled: !!enabled };
  });
}

function hubStatus(sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'TEAM_READ');
    return { success: true, enabled: hubEnabled_(), role: user.role, calcVersion: HUB_CALC_VERSION_ };
  });
}

/** Sum of numeric cells for days in [from, to]; counts days that have a value. */
function hubSumDays_(days, from, to) {
  var sum = 0, filled = 0;
  for (var d = from; d <= to; d++) {
    var n = featNum_(days[d]);
    if (n !== null) { sum += n; filled++; }
  }
  return { sum: sum, filled: filled };
}

/** Risk level 0 (ok) .. 3 (critical) from the legacy status + pace vs expected-to-date. */
function hubRisk_(status, paceRatio) {
  if (status === 'achieved' || status === 'on_track') return paceRatio !== null && paceRatio < 0.95 ? 1 : 0;
  if (status === 'at_risk') return 2;
  if (status === 'behind') return 3;
  return 0;
}

function hubEnrich_(row, closed, dim, trend, filled) {
  var expected = row.target ? Math.round((row.target * closed) / dim) : null;
  var pace = expected ? row.mtd / expected : null;
  row.expectedToDate = expected;
  row.gapToDate = expected === null ? null : row.mtd - expected;
  row.targetGap = row.target ? Math.max(0, row.target - row.mtd) : null;
  row.paceRatio = pace === null ? null : Math.round(pace * 100) / 100;
  row.risk = hubRisk_(row.status, pace);
  row.trend = trend;
  if (filled !== undefined) row.coverage = closed ? Math.round((filled / closed) * 100) : 100;
  return row;
}

/**
 * Smart KPI for one month sheet (read-only).
 * Returns overall/team/VJ rows with: mtd, target, expectedToDate, gapToDate, targetGap,
 * projected (legacy), requiredPerDay (legacy), risk 0-3, trend %, contribution %, coverage %.
 */
function hubGetSmartKpi(monthName, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = hubRequire_(sessionToken, 'TEAM_READ');
    var scope = mcAccessScope_(user);
    var ss = openAppSpreadsheet_();
    var sheet = featMonthSheetByName_(ss, monthName);
    var legacy = featForecast_(sheet, scope); // unchanged legacy calculation
    var parsed = featParseMonth_(sheet);
    var closed = legacy.closedDays, dim = legacy.daysInMonth;
    var w = Math.min(7, Math.floor(closed / 2));
    var vjMeta = {}, teamTrend = {}, overallTrend = { a: 0, b: 0 };
    parsed.vjs.forEach(function (v) {
      if (!featCanSee_(scope, v.team, v.vj)) return;
      var all = hubSumDays_(v.days, 1, closed);
      var last = w ? hubSumDays_(v.days, closed - w + 1, closed).sum : 0;
      var prev = w ? hubSumDays_(v.days, closed - 2 * w + 1, closed - w).sum : 0;
      vjMeta[v.team + '|' + v.vj] = { filled: all.filled, last: last, prev: prev };
      var t = teamTrend[v.team] || (teamTrend[v.team] = { a: 0, b: 0 });
      t.a += last; t.b += prev; overallTrend.a += last; overallTrend.b += prev;
    });
    var pct = function (a, b) { return b ? Math.round(((a - b) / b) * 100) : null; };
    var total = legacy.overall.mtd || 0;
    var teams = legacy.teams.map(function (t) {
      var tr = teamTrend[t.team] || { a: 0, b: 0 };
      hubEnrich_(t, closed, dim, pct(tr.a, tr.b));
      t.contribution = total ? Math.round((t.mtd / total) * 1000) / 10 : 0;
      return t;
    });
    var vjs = legacy.vjs.map(function (v) {
      var m = vjMeta[v.team + '|' + v.vj] || { filled: 0, last: 0, prev: 0 };
      hubEnrich_(v, closed, dim, pct(m.last, m.prev), m.filled);
      var teamRow = legacy.teams.filter(function (t) { return t.team === v.team; })[0];
      v.contribution = teamRow && teamRow.mtd ? Math.round((v.mtd / teamRow.mtd) * 1000) / 10 : 0;
      v.productivity = closed ? Math.round(v.mtd / Math.max(1, m.filled)) : 0; // per working (filled) day
      return v;
    });
    var overall = hubEnrich_(legacy.overall, closed, dim, pct(overallTrend.a, overallTrend.b));
    var missing = vjs.filter(function (v) { return v.coverage < 100; }).length;
    return {
      success: true,
      sheetName: legacy.sheetName,
      allSheets: getMonthlySheets_(ss).map(function (x) { return x.getName(); }),
      unit: 'DIAMOND',
      calcVersion: HUB_CALC_VERSION_,
      legacyCalc: HUB_LEGACY_CALC_,
      provisional: missing > 0,
      daysInMonth: dim,
      closedDays: closed,
      trendWindowDays: w,
      overall: overall,
      teams: teams,
      vjs: vjs,
      missingCoverageVJs: missing,
      generatedAt: featFormat_(new Date(), 'yyyy-MM-dd HH:mm'),
      trace: [
        'mtd/target/projected/requiredPerDay/status = ' + HUB_LEGACY_CALC_ + ' (ไม่แก้สูตรเดิม)',
        'expectedToDate = round(target × closedDays / daysInMonth)',
        'risk: 0 ok · 1 pace<95% · 2 at_risk · 3 behind',
        'trend = (ยอด ' + w + ' วันล่าสุด − ' + w + ' วันก่อนหน้า) ÷ ' + w + ' วันก่อนหน้า',
        'contribution ทีม = ยอดทีม ÷ ยอดรวม; VJ = ยอด VJ ÷ ยอดทีม',
        'coverage = วันที่มีตัวเลข ÷ วันที่ปิดแล้ว; ไม่ครบ 100% = provisional'
      ]
    };
  });
}

/**
 * MC roster from both sources (owner decision 2026-12-20):
 *  - vj mc all column D = who is an MC (trim + case-insensitive "MC"), team = column C, name = column B
 *  - month sheet MC rows = daily queue (getMcSchedule logic, unchanged)
 */
function hubGetMcRoster(monthName, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = hubRequire_(sessionToken, 'TEAM_READ');
    var scope = mcAccessScope_(user);
    var ss = openAppSpreadsheet_();
    var master = ss.getSheetByName('vj mc all');
    if (!master || master.getLastRow() < 2) throw new Error('ไม่พบชีต vj mc all');
    var values = master.getRange(1, 1, master.getLastRow(), Math.max(13, Math.min(master.getLastColumn(), 13))).getDisplayValues();
    var header = { name: values[0][1], team: values[0][2], status: values[0][3], active: values[0][12] };
    var roster = {};
    for (var i = 1; i < values.length; i++) {
      var name = String(values[i][1] || '').trim();
      var team = String(values[i][2] || '').trim();
      var colD = String(values[i][3] || '').trim().toUpperCase();
      if (!name || colD !== 'MC') continue;
      if (!scope.all && team && !mcCanSeeTeam_(scope, team)) continue;
      roster[featKey_(name)] = { name: name, homeTeam: team, active: String(values[i][12] || '').trim(), workedDays: 0, queueTeams: {}, inMaster: true };
    }
    var sched = getMcSchedule(monthName, sessionToken);
    if (!sched || sched.success === false) throw new Error((sched && sched.message) || 'อ่านตาราง MC ไม่ได้');
    var notInMaster = [];
    sched.mcs.forEach(function (m) {
      var r = roster[featKey_(m.name)];
      if (!r) { notInMaster.push(m.name); r = roster[featKey_(m.name)] = { name: m.name, homeTeam: '', active: '', workedDays: 0, queueTeams: {}, inMaster: false }; }
      r.workedDays = m.worked;
      r.plannedDays = m.planned;
      m.teams.forEach(function (t) { r.queueTeams[t] = true; });
    });
    var list = Object.keys(roster).map(function (k) {
      var r = roster[k];
      r.queueTeams = Object.keys(r.queueTeams);
      r.outsideHomeTeam = r.homeTeam ? r.queueTeams.filter(function (t) { return t !== r.homeTeam; }) : [];
      return r;
    }).sort(function (a, b) { return b.workedDays - a.workedDays || String(a.name).localeCompare(String(b.name)); });
    return {
      success: true,
      sheetName: sched.sheetName,
      allSheets: sched.allSheets,
      countedDays: sched.countedDays,
      header: header,
      mcs: list,
      notInMaster: notInMaster,
      daysWithoutMc: sched.unassigned
    };
  });
}
/**
 * ACE OPERATIONS HUB V2.1 — Phase 1: People registry with a stable Unique ID.
 * Sheet HUB_People (created only by hubPeopleSync, never duplicated). Sources are read-only:
 *   vj mc all  : B name, C team, D kind ("MC" = MC, else VJ), H TikTok ID, M status, N employee code
 *   Admin_Users: username + display name + role (OP / ADMIN=MC). Passwords are never read.
 * Rows are matched by employee code, then name. ID = employee code when present, else P-000001…; IDs are never reused or deleted.
 * Requires HUB_ENABLED (see HubKpi). Writes only by SUPER_ADMIN, under LockService.
 */

var HUB_PEOPLE_SHEET_ = 'HUB_People';
var HUB_PEOPLE_HEADERS_ = ['Person_ID', 'Employee_Code', 'Display_Name', 'Kind', 'Team', 'TikTok_ID', 'Username', 'Status', 'Aliases', 'Source', 'Created_At', 'Updated_At'];

function hubPeopleKey_(name) {
  return String(name || '').trim().replace(/^'/, '').toLowerCase().replace(/\s+/g, ' ');
}

function hubPeopleTxt_(v) {
  return typeof sheetText_ === 'function' ? sheetText_(v, 200) : String(v == null ? '' : v).replace(/^[=+\-@]/, "'$&").substring(0, 200);
}

/** Desired state from the legacy sources (read-only). */
function hubPeopleSources_(ss) {
  var out = {}, dups = [];
  var master = ss.getSheetByName('vj mc all');
  if (master && master.getLastRow() > 1) {
    var rows = master.getRange(2, 1, master.getLastRow() - 1, 14).getDisplayValues();
    rows.forEach(function (r) {
      var name = hubPeopleTxt_(String(r[1] || '').trim());
      if (!name) return;
      var key = hubPeopleKey_(name);
      if (out[key]) { dups.push(name); return; }
      out[key] = {
        name: name,
        kind: String(r[3] || '').trim().toUpperCase() === 'MC' ? 'MC' : 'VJ',
        team: String(r[2] || '').trim(),
        tiktok: String(r[7] || '').trim().replace(/^@/, ''),
        status: String(r[12] || '').trim() || 'active',
        username: '',
        code: String(r[13] || '').trim(),
        source: 'vj mc all'
      };
    });
  }
  var users = ss.getSheetByName('Admin_Users');
  if (users && users.getLastRow() > 1) {
    var cols = typeof adminUsersColumns_ === 'function' ? adminUsersColumns_(users) : { username: 1, name: 3, role: 4 };
    var data = users.getRange(2, 1, users.getLastRow() - 1, users.getLastColumn()).getDisplayValues();
    data.forEach(function (r) {
      var username = String(r[cols.username - 1] || '').trim();
      var name = hubPeopleTxt_(String(r[cols.name - 1] || '').trim() || username);
      var role = String(r[cols.role - 1] || '').trim().toUpperCase();
      if (!username || role === 'VJ') return;
      var key = hubPeopleKey_(name);
      var p = out[key];
      if (p) { p.username = username; if (p.source.indexOf('Admin_Users') < 0) p.source += ' + Admin_Users'; return; }
      out[key] = { name: name, kind: role === 'OP' ? 'OP' : role === 'SUPER_ADMIN' ? 'STAFF' : 'MC', team: '', tiktok: '', status: 'active', username: username, code: '', source: 'Admin_Users' };
    });
  }
  return { people: out, duplicates: dups };
}

function hubPeopleRead_(sheet) {
  var map = {}, maxId = 0, rows = [];
  if (!sheet || sheet.getLastRow() < 2) return { map: map, maxId: 0, rows: rows };
  rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, HUB_PEOPLE_HEADERS_.length).getDisplayValues();
  rows.forEach(function (r, i) {
    var n = /^P-\d+$/.test(String(r[0])) ? Number(String(r[0]).slice(2)) : 0;
    if (n > maxId) maxId = n;
    if (r[1]) map['code:' + hubPeopleKey_(r[1])] = { row: i + 2, values: r };
    [r[2]].concat(String(r[8] || '').split('|')).forEach(function (a) {
      var k = hubPeopleKey_(a);
      if (k && !map[k]) map[k] = { row: i + 2, values: r };
    });
  });
  return { map: map, maxId: maxId, rows: rows };
}

function hubPeoplePlan_(ss) {
  var src = hubPeopleSources_(ss);
  var sheet = ss.getSheetByName(HUB_PEOPLE_SHEET_);
  var cur = hubPeopleRead_(sheet);
  var adds = [], updates = [];
  Object.keys(src.people).forEach(function (k) {
    var p = src.people[k], hit = (p.code && cur.map['code:' + hubPeopleKey_(p.code)]) || cur.map[k];
    if (!hit) { adds.push(p); return; }
    var v = hit.values, changes = {};
    if (p.code && p.code !== v[1]) changes.Employee_Code = p.code;
    if (hubPeopleKey_(p.name) !== hubPeopleKey_(v[2]) || (p.name !== v[2] && p.name.charAt(0) !== "'")) changes.Display_Name = p.name;
    if (p.kind !== v[3] && !(v[3] === 'MC' && p.kind === 'STAFF')) changes.Kind = p.kind;
    if (p.team && p.team !== v[4]) changes.Team = p.team;
    if (p.tiktok && p.tiktok !== v[5]) changes.TikTok_ID = p.tiktok;
    if (p.username && p.username !== v[6]) changes.Username = p.username;
    if (p.status && p.status !== v[7]) changes.Status = p.status;
    if (changes.Display_Name && v[2]) changes.Aliases = (v[8] ? v[8] + '|' : '') + v[2];
    if (Object.keys(changes).length) updates.push({ row: hit.row, id: v[0], name: v[2], changes: changes });
  });
  return { sheetExists: !!sheet, existing: cur.rows.length, maxId: cur.maxId, adds: adds, updates: updates, duplicates: src.duplicates };
}

/** SUPER_ADMIN: show what a sync would do. Writes nothing. */
function hubPeopleDryRun(sessionToken) {
  return featRun_(sessionToken, function () {
    hubRequire_(sessionToken, 'SUPER_ADMIN');
    var plan = hubPeoplePlan_(openAppSpreadsheet_());
    return {
      success: true, dryRun: true, sheet: HUB_PEOPLE_SHEET_, sheetExists: plan.sheetExists, existing: plan.existing,
      toAdd: plan.adds.length, toUpdate: plan.updates.length, duplicates: plan.duplicates,
      sampleAdds: plan.adds.slice(0, 20).map(function (p) { return { name: p.name, code: p.code, kind: p.kind, team: p.team }; }),
      sampleUpdates: plan.updates.slice(0, 20)
    };
  });
}

/** SUPER_ADMIN: create HUB_People if missing, add new people, update changed fields. Never deletes. */
function hubPeopleSync(sessionToken) {
  return featRun_(sessionToken, function () {
    var user = hubRequire_(sessionToken, 'SUPER_ADMIN');
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(20000)) throw new Error('มีคนกำลังซิงก์อยู่ ลองใหม่อีกครั้ง');
    try {
      var ss = openAppSpreadsheet_();
      var sheet = ss.getSheetByName(HUB_PEOPLE_SHEET_);
      if (!sheet) {
        sheet = ss.insertSheet(HUB_PEOPLE_SHEET_);
        sheet.getRange(1, 1, 1, HUB_PEOPLE_HEADERS_.length).setValues([HUB_PEOPLE_HEADERS_]).setFontWeight('bold');
        sheet.setFrozenRows(1);
      }
      var plan = hubPeoplePlan_(ss);
      var now = featFormat_(new Date(), 'yyyy-MM-dd HH:mm');
      var col = {};
      HUB_PEOPLE_HEADERS_.forEach(function (h, i) { col[h] = i + 1; });
      plan.updates.forEach(function (u) {
        Object.keys(u.changes).forEach(function (h) { sheet.getRange(u.row, col[h]).setValue(hubPeopleTxt_(u.changes[h])); });
        sheet.getRange(u.row, col.Updated_At).setValue(now);
      });
      var next = plan.maxId, used = {};
      hubPeopleRead_(sheet).rows.forEach(function (r) { used[hubPeopleKey_(r[0])] = true; });
      var rows = plan.adds.map(function (p) {
        // Owner rule 2026-12-20: use the existing employee code as the ID; generate P-xxxxxx only when missing or taken.
        var id = p.code && !used[hubPeopleKey_(p.code)] ? p.code : '';
        if (!id) { next++; id = 'P-' + ('000000' + next).slice(-6); }
        used[hubPeopleKey_(id)] = true;
        return [id, p.code, p.name, p.kind, p.team, p.tiktok, p.username, p.status, '', p.source, now, now].map(hubPeopleTxt_);
      });
      if (rows.length) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, HUB_PEOPLE_HEADERS_.length).setValues(rows);
      featAudit_('HUB_PEOPLE_SYNC', user, HUB_PEOPLE_SHEET_, 'added ' + rows.length + ', updated ' + plan.updates.length);
      return { success: true, added: rows.length, updated: plan.updates.length, duplicates: plan.duplicates, total: sheet.getLastRow() - 1 };
    } finally {
      lock.releaseLock();
    }
  });
}

/** People list for the user's scope (team scope for MC/OP). No passwords, no private fields. */
function hubListPeople(filter, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = hubRequire_(sessionToken, 'TEAM_READ');
    var scope = mcAccessScope_(user);
    var sheet = openAppSpreadsheet_().getSheetByName(HUB_PEOPLE_SHEET_);
    if (!sheet) return { success: true, ready: false, people: [], counts: {}, isSuperAdmin: String(user.role || '').toUpperCase() === 'SUPER_ADMIN' };
    var q = hubPeopleKey_(filter && filter.q), kind = String((filter && filter.kind) || '').toUpperCase();
    var people = hubPeopleRead_(sheet).rows.filter(function (r) {
      if (r[4] && !scope.all && !mcCanSeeTeam_(scope, r[4])) return false;
      if (kind && r[3] !== kind) return false;
      if (q && (r[0] + ' ' + r[1] + ' ' + r[2] + ' ' + r[4] + ' ' + r[5] + ' ' + r[8]).toLowerCase().indexOf(q) < 0) return false;
      return true;
    }).map(function (r) {
      return { id: r[0], code: r[1], name: r[2], kind: r[3], team: r[4], tiktok: r[5], hasLogin: !!r[6], status: r[7], updatedAt: r[11] };
    });
    var counts = {};
    people.forEach(function (p) { counts[p.kind] = (counts[p.kind] || 0) + 1; });
    return { success: true, ready: true, people: people, counts: counts, isSuperAdmin: String(user.role || '').toUpperCase() === 'SUPER_ADMIN' };
  });
}
