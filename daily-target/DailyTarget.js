/**
 * Daily targets: one minimum for everybody, an optional minimum per team, and activities (a name with its own daily amount).
 * Used only to color the daily figures. It never changes a saved figure, KPI, bonus or total.
 * Script Property FEAT_DAILY_TARGET: { min, teams: { team: number }, acts: [{ name, note, min }], by, at }
 */
var DTG_PROP_ = 'FEAT_DAILY_TARGET';
var DTG_DEFAULT_ = 5000;
var DTG_MAX_ACTS_ = 10;

function dtgRead_() {
  var v = null;
  try { v = JSON.parse(PropertiesService.getScriptProperties().getProperty(DTG_PROP_) || 'null'); } catch (e) {}
  if (!v || typeof v !== 'object') return { min: DTG_DEFAULT_, teams: {}, acts: [], by: '', at: '' };
  return { min: Number(v.min) || 0, teams: v.teams || {}, acts: v.acts || [], by: v.by || '', at: v.at || '' };
}

function dtgNumber_(value) {
  var n = Number(String(value == null ? '' : value).replace(/,/g, '').trim());
  if (!isFinite(n) || n < 0 || n > 1e9) throw new Error('เป้าต้องเป็นตัวเลข 0 ถึง 1,000,000,000');
  return Math.round(n);
}

/** Everyone who may read team figures gets the targets, plus what this account may edit. */
function getDailyTargets(sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'TEAM_READ'), v = dtgRead_(), isSuper = featIsSuper_(me), teams = [];
    if (isSuper || me.role === 'ADMIN') {
      var scope = mcAccessScope_(me), sheet = getTargetSheet_('');
      if (sheet) teams = getMonthlyTeamNameList_(sheet).filter(function (t) { return mcCanSeeTeam_(scope, t); });
    }
    return { success: true, min: v.min, teams: v.teams, acts: v.acts, by: v.by, at: v.at, canEditAll: isSuper, editTeams: teams };
  });
}

/**
 * payload = { min, teams: { team: number or '' }, acts: [{ name, note, min }] }. An empty team value removes that team's own target.
 * SUPER_ADMIN edits everything; an MC only the teams they may see.
 */
function saveDailyTargets(payload, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'ADMIN'), isSuper = featIsSuper_(me), scope = mcAccessScope_(me);
    payload = payload || {};
    if (!isSuper && (payload.min != null || payload.acts != null)) throw new Error('เป้ากลางและกิจกรรมตั้งได้เฉพาะ SUPER_ADMIN');
    var sheet = getTargetSheet_(''), known = {};
    if (sheet) getMonthlyTeamNameList_(sheet).forEach(function (t) { known[featKey_(t)] = t; });
    return featWithLock_(function () {
      var cur = dtgRead_(), before = JSON.stringify([cur.min, cur.teams, cur.acts]), notes = [];
      if (payload.min != null) {
        var min = dtgNumber_(payload.min);
        if (min !== cur.min) notes.push('เป้ากลาง ' + featFmt_(cur.min) + ' → ' + featFmt_(min));
        cur.min = min;
      }
      Object.keys(payload.teams || {}).slice(0, 300).forEach(function (name) {
        var team = known[featKey_(name)];
        if (!team) throw new Error('ไม่พบทีม ' + name);
        if (!mcCanSeeTeam_(scope, team)) throw new Error('ตั้งเป้าได้เฉพาะทีมของตัวเอง: ' + team);
        var key = featKey_(team), raw = payload.teams[name], own = Object.prototype.hasOwnProperty.call(cur.teams, key);
        if (raw === '' || raw == null) {
          if (own) { delete cur.teams[key]; notes.push(team + ' ใช้เป้ากลาง'); }
          return;
        }
        var n = dtgNumber_(raw);
        if (!own || cur.teams[key] !== n) notes.push(team + ' → ' + featFmt_(n));
        cur.teams[key] = n;
      });
      if (payload.acts != null) {
        if (!Array.isArray(payload.acts) || payload.acts.length > DTG_MAX_ACTS_) throw new Error('ใส่กิจกรรมได้ไม่เกิน ' + DTG_MAX_ACTS_ + ' รายการ');
        var acts = payload.acts.map(function (a) {
          var name = String((a && a.name) || '').trim().substring(0, 60);
          if (!name) throw new Error('กรุณาใส่ชื่อกิจกรรม');
          return { name: name, note: String(a.note || '').trim().substring(0, 200), min: a.min === '' || a.min == null ? 0 : dtgNumber_(a.min) };
        });
        if (JSON.stringify(acts) !== JSON.stringify(cur.acts)) notes.push('กิจกรรม ' + acts.length + ' รายการ');
        cur.acts = acts;
      }
      if (JSON.stringify([cur.min, cur.teams, cur.acts]) !== before) {
        cur.by = me.name || me.username;
        cur.at = featFormat_(new Date(), 'yyyy-MM-dd HH:mm');
        var json = JSON.stringify(cur);
        if (json.length > 8500) throw new Error('ข้อมูลเป้ายาวเกินไป กรุณาลดรายละเอียดกิจกรรม');
        PropertiesService.getScriptProperties().setProperty(DTG_PROP_, json);
        featAudit_('DAILY_TARGET_UPDATE', me, 'Daily target', notes.join(' · ').substring(0, 1800));
      }
      return { success: true, message: 'บันทึกเป้ารายวันแล้ว' };
    });
  });
}
