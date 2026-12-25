/**
 * WorkGrid: the monthly MC work table and the start page ("หน้าแรก").
 *
 * Marks: W worked, O off, L leave, H holiday, '' not counted yet. The rules and the numbers follow the
 * MC table of ACE WORK ATTENDANCE (Code.gs: computeSheetWorkGrid_ + finishWorkGrid_), so both systems agree:
 *  - W comes from the MC rows of the monthly sheet (same rows as getMcSchedule)
 *  - holidays, approved leave, OT and day corrections are read from the attendance workbook
 *    (mspOtWorkbookId_), which is only ever read here. They are changed in ACE WORK.
 *  - "off" includes leave; a day worked on a holiday counts as an OT day.
 * Who sees what: leave of other people is shown to SUPER_ADMIN only (everyone else sees a day off).
 * Leave types, reasons and correction notes never leave the server.
 */

/** Same person across spellings: "MC_naphat" = "Naphat", "Jya" = "JyA". */
function wgKey_(name) {
  return String(name == null ? '' : name).trim().toLowerCase().replace(/^mc[\s_.\-]+/, '').replace(/[\s_.\-]+/g, '');
}

/** One day cell of a VJ row: H holiday, or any other text ('' = empty). */
function wgIsHoliday_(value) {
  return /HOLIDAY|HOLIDY|วันหยุด|นักขัต/i.test(String(value == null ? '' : value));
}

/** MC names in one MC-row cell, without marks such as HOLIDAY, LEAVE or OFF. */
function wgNames_(value) {
  return featMcNames_(value).filter(function (n) {
    return !/HOLIDAY|HOLIDY|LEAVE|หยุด|ลา(?:ป่วย|กิจ|พัก|งาน|$)/i.test(n);
  });
}

function wgIso_(value) {
  var p = mspDateParts_(value);
  return p ? p.y + '-' + ('0' + (p.m + 1)).slice(-2) + '-' + ('0' + p.d).slice(-2) : '';
}

function wgTime_(value) {
  if (value instanceof Date) return featFormat_(value, 'HH:mm');
  var m = String(value == null ? '' : value).trim().match(/^(\d{1,2}):(\d{2})/);
  return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : '';
}

/** Rows of a sheet as {HEADER: value}; [] when the sheet does not exist. */
function wgRows_(book, name) {
  var sheet = book.getSheetByName(name);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var data = sheet.getDataRange().getValues();
  var head = data[0].map(function (h) { return String(h == null ? '' : h).trim().toUpperCase(); });
  return data.slice(1).map(function (r) {
    var o = {};
    head.forEach(function (h, i) { if (h && !(h in o)) o[h] = r[i]; });
    return o;
  });
}

/** Holidays, approved leave, OT, corrections and shift times of one month. Cached 5 minutes. */
function wgAttendance_(year, month) {
  var cache = CacheService.getScriptCache(), key = 'wg_att1_' + year + '_' + month;
  try { var hit = cache.get(key); if (hit) return JSON.parse(hit); } catch (e) {}
  var book = SpreadsheetApp.openById(mspOtWorkbookId_());
  var ym = year + '-' + ('0' + (month + 1)).slice(-2), first = ym + '-01', last = ym + '-31';
  var text = function (v) { return String(v == null ? '' : v).trim(); };
  var out = { holidays: [], leaves: [], ot: {}, edits: {}, shifts: {} };
  wgRows_(book, 'Holidays').forEach(function (r) {
    var date = wgIso_(r.DATE);
    if (date.slice(0, 7) === ym) out.holidays.push({ day: +date.slice(8), name: text(r.NAME).substring(0, 150), team: text(r.TEAM) || 'ALL' });
  });
  wgRows_(book, 'Leave_Requests').forEach(function (r) {
    var from = wgIso_(r.STARTDATE), to = wgIso_(r.ENDDATE);
    if (text(r.STATUS) !== 'Approved' || !from || !to || from > last || to < first) return;
    out.leaves.push({ id: text(r.EMPLOYEEID).toUpperCase(), name: wgKey_(r.STAGENAME), team: text(r.TEAM).toLowerCase(),
      from: from < first ? 1 : +from.slice(8), to: to > last ? 31 : +to.slice(8) });
  });
  wgRows_(book, 'Overtime_Logs').forEach(function (r) {
    var date = wgIso_(r.DATE), status = text(r.STATUS) || 'Pending';
    if (date.slice(0, 7) !== ym || /reject|cancel|ยกเลิก|ไม่อนุมัติ/i.test(status)) return;
    var k = wgKey_(r.NAME) + '|' + (+date.slice(8)), o = out.ot[k] || (out.ot[k] = [0, 0]);
    o[/^approved$/i.test(status) ? 0 : 1] += parseFloat(r.HOURS) || 0;
  });
  wgRows_(book, 'Workgrid_Edits').forEach(function (r) {
    var period = r.PERIOD instanceof Date ? featFormat_(r.PERIOD, 'yyyy-MM') : text(r.PERIOD).replace(/^'/, '').slice(0, 7);
    if (period !== ym || text(r.ROLE).toUpperCase() !== 'MC' || !Number(r.DAY)) return;
    out.edits[text(r.NAME_KEY) + '|' + Number(r.DAY)] = { s: text(r.STATUS).toUpperCase(), ot: Number(r.OT_HOURS) || 0 };
  });
  wgRows_(book, 'Shift_Settings').forEach(function (r) {
    if (text(r.TEAM)) out.shifts[text(r.TEAM).toUpperCase()] = { start: wgTime_(r.WORK_START), end: wgTime_(r.WORK_END), late: wgTime_(r.LATE_THRESHOLD) };
  });
  try { cache.put(key, JSON.stringify(out), 300); } catch (e) {}
  return out;
}

/** People of "vj mc all" by name key. An MC wins over a VJ with the same name. */
function wgRoster_() {
  var map = {}, sheet = openAppSpreadsheet_().getSheetByName('vj mc all');
  if (!sheet || sheet.getLastRow() < 2) return map;
  sheet.getRange(2, 2, sheet.getLastRow() - 1, 13).getDisplayValues().forEach(function (r) {
    var key = wgKey_(r[0]), team = String(r[1] || '').trim();
    if (!key) return;
    var mc = String(r[2] || '').trim().toUpperCase() === 'MC' || team.toUpperCase() === 'MC';
    if (map[key] && (map[key].mc || !mc)) return;
    map[key] = { name: String(r[0]).trim(), team: team, mc: mc, tiktok: String(r[6] || '').trim().replace(/^@/, ''), code: String(r[12] || '').trim(),
      resigned: /ลาออก|ออกงาน|สิ้นสุด|ไม่ทำงาน|inactive|resign|terminated|retired|offboard|^(false|no|n|0)$/i.test(String(r[11] || '').trim()) };
  });
  return map;
}

/** The whole month, every MC, before any per-user filter. */
function wgBuild_(sheet, parsed, roster) {
  var month = featSheetMonth_(sheet.getName());
  if (!month) throw new Error('ชื่อชีตไม่มีเดือนและปี จึงสร้างตารางงานไม่ได้');
  var dim = featDaysInMonth_(month.y, month.m), groups = {}, until = 0, error = '', att, d;
  try { att = wgAttendance_(month.y, month.m); } catch (e) {
    att = { holidays: [], leaves: [], ot: {}, edits: {}, shifts: {} };
    error = 'อ่านวันหยุด วันลา และ OT จาก ACE WORK ไม่ได้: ' + String((e && e.message) || e);
  }
  Object.keys(parsed.mcRows).forEach(function (team) {
    var days = (parsed.mcDays && parsed.mcDays[team]) || {};
    for (var d = 1; d <= dim; d++) wgNames_(days[d]).forEach(function (name) {
      var key = wgKey_(name); if (!key) return;
      var g = groups[key] || (groups[key] = { name: (roster[key] && roster[key].mc && roster[key].name) || name, on: {}, count: {} });
      var on = g.on[d] || (g.on[d] = []);
      if (on.indexOf(team) >= 0) return;
      on.push(team); g.count[team] = (g.count[team] || 0) + 1;
      if (d > until) until = d;
    });
  });
  Object.keys(roster).forEach(function (key) {
    if (roster[key].mc && !roster[key].resigned && !groups[key]) groups[key] = { name: roster[key].name, on: {}, count: {} };
  });
  // A day that most VJs of the sheet have as HOLIDAY is a holiday for everyone.
  var holidays = att.holidays.slice();
  for (d = 1; d <= dim; d++) {
    var marked = 0, hol = 0;
    (parsed.vjs || []).forEach(function (v) {
      var t = String(v.days[d] == null ? '' : v.days[d]).trim();
      if (t) { marked++; if (wgIsHoliday_(t)) hol++; }
    });
    if (hol >= 3 && hol * 2 >= marked && !holidays.some(function (h) { return h.day === d && h.team.toUpperCase() === 'ALL'; }))
      holidays.push({ day: d, name: 'HOLIDAY (ชีตรายเดือน)', team: 'ALL' });
  }
  holidays.sort(function (a, b) { return a.day - b.day; });
  var rows = Object.keys(groups).map(function (key) {
    var g = groups[key], person = roster[key] && roster[key].mc ? roster[key] : null;
    var teams = Object.keys(g.count).sort(function (a, b) { return g.count[b] - g.count[a] || a.localeCompare(b); });
    var leaves = !person ? [] : att.leaves.filter(function (l) {
      return l.id && person.code ? l.id === person.code.toUpperCase() : l.name === key && l.team === person.team.toLowerCase();
    });
    var row = { key: key, name: g.name, teams: teams, marks: [], dayTeams: g.on, ot: {}, pending: {}, edited: [], holidayWork: [], onRoster: !!person };
    for (var d = 1; d <= dim; d++) {
      var isHol = holidays.some(function (h) {
        return h.day === d && (h.team.toUpperCase() === 'ALL' || teams.some(function (t) { return t.toLowerCase() === h.team.toLowerCase(); }));
      });
      var m = g.on[d] ? 'W' : d > until ? '' : leaves.some(function (l) { return l.from <= d && d <= l.to; }) ? 'L' : isHol ? 'H' : 'O';
      var edit = att.edits[key + '|' + d], log = att.ot[key + '|' + d];
      if (edit) { if (/^[WOLH]$/.test(edit.s)) m = edit.s; row.edited.push(d); }
      var hours = Math.round(((edit ? edit.ot : 0) + (log ? log[0] : 0)) * 100) / 100;
      if (hours > 0) row.ot[d] = hours;
      if (log && log[1] > 0) row.pending[d] = Math.round(log[1] * 100) / 100;
      if (m === 'W' && isHol) row.holidayWork.push(d);
      row.marks.push(m);
    }
    return wgCount_(row);
  });
  rows.sort(function (a, b) { return b.worked - a.worked || a.off - b.off || a.name.localeCompare(b.name); });
  return { sheetName: sheet.getName(), year: month.y, month: month.m, daysInMonth: dim, until: until, holidays: holidays, rows: rows,
    shifts: att.shifts, error: error, readAt: featFormat_(new Date(), 'yyyy-MM-dd HH:mm') };
}

function wgCount_(row) {
  var n = { W: 0, O: 0, L: 0, H: 0 }, otDays = 0, otHours = 0;
  row.marks.forEach(function (m, i) {
    var d = i + 1, h = row.ot[d] || 0;
    if (m) n[m]++;
    if (h > 0 || row.holidayWork.indexOf(d) >= 0) otDays++;
    otHours += h;
  });
  row.worked = n.W; row.off = n.O + n.L; row.leave = n.L; row.holiday = n.H; row.otDays = otDays; row.otHours = Math.round(otHours * 100) / 100;
  return row;
}

function wgIsMe_(user, key) {
  return !!key && (wgKey_(user.name) === key || wgKey_(user.username) === key);
}

/** The month table as this user may see it. Called by getMcScheduleExtra, which has checked the session. */
function wgForUser_(user, scope, sheet, parsed) {
  var grid = wgBuild_(sheet, parsed, wgRoster_()), all = featIsSuper_(user);
  grid.rows = grid.rows.filter(function (r) {
    return scope.all || wgIsMe_(user, r.key) || r.teams.some(function (t) { return mcCanSeeTeam_(scope, t); });
  }).map(function (r) {
    var mine = wgIsMe_(user, r.key);
    if (!all && !mine) {
      r.marks = r.marks.map(function (m, i) {
        return m !== 'L' ? m : grid.holidays.some(function (h) { return h.day === i + 1 && h.team.toUpperCase() === 'ALL'; }) ? 'H' : 'O';
      });
      r.edited = [];
      wgCount_(r);
    }
    if (!scope.all && !mine) {
      var seen = function (t) { return mcCanSeeTeam_(scope, t); };
      r.teams = r.teams.filter(seen);
      Object.keys(r.dayTeams).forEach(function (d) { r.dayTeams[d] = r.dayTeams[d].filter(seen); });
    }
    delete r.key;
    return r;
  });
  delete grid.shifts;
  grid.leaveVisible = all;
  return grid;
}

/** Start page: the signed-in person's card and own month; people without an MC row get who is on duty each day. */
function getMyHome(monthName, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'SESSION');
    if (user.role === 'VJ') throw new Error('role นี้ไม่มีหน้าแรก');
    var ss = openAppSpreadsheet_(), sheet = featMonthSheetByName_(ss, monthName);
    if (!sheet) throw new Error('ไม่พบชีตรายเดือน');
    var parsed = mspParseAll_(sheet), roster = wgRoster_(), grid = wgBuild_(sheet, parsed, roster);
    var row = null;
    [wgKey_(user.name), wgKey_(user.username)].some(function (k) {
      row = grid.rows.filter(function (r) { return k && r.key === k; })[0] || null;
      return !!row;
    });
    var person = roster[wgKey_(user.name)] || roster[wgKey_(user.username)] || null;
    var tiktok = '';
    try { tiktok = signupUserTikTokMap_()[String(user.name || '').trim()] || ''; } catch (e) {}
    // Same fallback times as ACE WORK when a team has no line of its own in Shift_Settings.
    var shift = person && !grid.error ? grid.shifts[person.team.toUpperCase()] || { start: '08:30', end: '17:30', late: '08:45' } : null;
    var duty = null, pages = user.customRolePages;
    if (!row && (!pages || pages.indexOf('mcSchedule') >= 0)) {
      try {
        var scope = mcAccessScope_(user);
        duty = {};
        Object.keys(parsed.mcRows).forEach(function (team) {
          if (!scope.all && !mcCanSeeTeam_(scope, team)) return;
          var days = (parsed.mcDays && parsed.mcDays[team]) || {};
          for (var d = 1; d <= grid.daysInMonth; d++) {
            var names = wgNames_(days[d]).map(function (n) { var who = roster[wgKey_(n)]; return who && who.mc ? who.name : n; });
            if (names.length) (duty[d] || (duty[d] = [])).push([team, names.join(', ')]);
          }
        });
      } catch (e) { duty = null; }
    }
    if (row) delete row.key;
    var today = featParts_(new Date());
    return {
      success: true,
      profile: { name: user.name || user.username || '', team: person ? person.team : '', code: person ? person.code : '', tiktok: tiktok || (person ? person.tiktok : ''), shift: shift },
      sheetName: grid.sheetName, year: grid.year, month: grid.month, daysInMonth: grid.daysInMonth, until: grid.until,
      today: today.y === grid.year && today.m === grid.month ? today.d : 0,
      months: getMonthlySheets_(ss).map(function (s) { var m = featSheetMonth_(s.getName()); return m && { name: s.getName(), at: m.y * 12 + m.m }; })
        .filter(Boolean).sort(function (a, b) { return a.at - b.at; }),
      holidays: grid.holidays.filter(function (h) {
        return h.team.toUpperCase() === 'ALL' || (row && row.teams.some(function (t) { return t.toLowerCase() === h.team.toLowerCase(); }));
      }),
      row: row, duty: duty, error: grid.error
    };
  });
}
