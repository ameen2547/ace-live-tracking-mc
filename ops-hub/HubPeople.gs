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
