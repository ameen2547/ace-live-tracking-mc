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
