/**
 * EntrySettings: what an admin decides about the daily-entry page (menu "ตั้งค่าการกรอกยอด").
 *  - which MC names can be chosen in "ชื่อ MC ผู้ปฏิบัติหน้าที่", and who may choose another name than the scheduled one
 *  - the daily round (Script Property SUBMIT_ALERT_TIME, "HH:MM"): figures of a day can be entered until this time on the next day
 * Without a list of its own the page offers the MCs of "vj mc all" who still work here and the names in this month's MC rows.
 */
var ENTRY_MC_KEY_ = 'ENTRY_MC_OPTIONS'; // {names: [..] or null, pick: 'all' | 'admin'}

function entryMcConfig_() {
  return appMemo_('entry_mc_config', function () {
    var c = null;
    try { c = JSON.parse(featProps_().getProperty(ENTRY_MC_KEY_) || 'null'); } catch (e) {}
    return { names: c && Array.isArray(c.names) && c.names.length ? c.names : null, pick: c && c.pick === 'admin' ? 'admin' : 'all' };
  });
}

function entrySortNames_(names) {
  return names.sort(function (a, b) { return String(a).localeCompare(String(b), 'th'); });
}

/** Names found in the sheets. The spelling of the month sheet wins, since that is what a save writes there. Cached 10 minutes. */
function entryMcAuto_() {
  var cache = CacheService.getScriptCache(), key = 'entry_mc_auto1', hit = null;
  try { hit = cache.get(key); } catch (e) {}
  if (hit) return JSON.parse(hit);
  var roster = wgRoster_(), found = {};
  var sheet = getTargetSheet_(), days = (sheet && featParseMonth_(sheet).mcDays) || {};
  Object.keys(days).forEach(function (team) {
    Object.keys(days[team]).forEach(function (d) {
      if (isNoMCSchedule_(days[team][d])) return;
      featMcNames_(days[team][d]).forEach(function (n) {
        var k = wgKey_(n);
        if (k && !found[k] && !(roster[k] && roster[k].mc && roster[k].resigned)) found[k] = n;
      });
    });
  });
  Object.keys(roster).forEach(function (k) {
    if (roster[k].mc && !roster[k].resigned && !found[k]) found[k] = roster[k].name;
  });
  var names = entrySortNames_(Object.keys(found).map(function (k) { return found[k]; }));
  try { cache.put(key, JSON.stringify(names), 600); } catch (e) {}
  return names;
}

function entryMcOptions_() {
  return entryMcConfig_().names || entryMcAuto_();
}

/** Sent with the daily-entry setup. A problem here must not stop anyone from entering figures. */
function entryRulesFor_(user) {
  try {
    return { mcOptions: entryMcOptions_(), canPickMc: featIsSuper_(user) || entryMcConfig_().pick === 'all' };
  } catch (e) {
    console.warn('MC options: ' + e);
    return null;
  }
}

/** The MC to save: the scheduled one, unless this user chose another name from the list on the page. */
function entryPickMc_(user, picked, scheduled) {
  if (!picked || wgKey_(picked) === wgKey_(scheduled)) return scheduled;
  if (!featIsSuper_(user) && entryMcConfig_().pick !== 'all')
    throw new Error('ตอนนี้ให้เฉพาะแอดมินเปลี่ยนชื่อ MC ได้ กรุณาโหลดหน้าใหม่แล้วบันทึกอีกครั้ง');
  var name = entryMcOptions_().filter(function (n) { return wgKey_(n) === wgKey_(picked); })[0];
  if (!name) throw new Error('ชื่อ MC "' + String(picked).substring(0, 100) + '" ไม่อยู่ในรายชื่อที่แอดมินตั้งไว้ กรุณาโหลดหน้าใหม่แล้วเลือกอีกครั้ง');
  return name;
}

/** Minutes after midnight of the daily round. */
function featCutoffMinutes_() {
  var p = submissionAlertTime_().split(':');
  return Number(p[0]) * 60 + Number(p[1]);
}

/** True while the figures of the day before can still be entered (Bangkok time). */
function featBeforeCutoff_(date) {
  var p = featFormat_(date, 'H-m').split('-');
  return Number(p[0]) * 60 + Number(p[1]) < featCutoffMinutes_();
}

/** Last full hour at which the hourly job can still remind teams before the round; -1 = none. */
function featLastReminderHour_() {
  return Math.floor(featCutoffMinutes_() / 60) - 1;
}

/** Store the round. A daily summary that was sent after the old round is moved, so it never reports before the day is closed. */
function entrySetRound_(time) {
  time = String(time || '').trim();
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('รูปแบบเวลาไม่ถูกต้อง (HH:MM)');
  var props = featProps_(), firstHour = function () { return Math.min(23, Math.ceil(featCutoffMinutes_() / 60)); };
  var before = firstHour(), hour = featGetSettings_().dailySummaryHour;
  props.setProperty(SUBMIT_ALERT_TIME_KEY_, time);
  submissionAlertMemo_ = null;
  var after = firstHour();
  if (hour < before || hour >= after) return null;
  props.setProperty('FEAT_DAILY_SUMMARY_HOUR', String(after));
  return after;
}

function getEntrySettings(sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var c = entryMcConfig_(), auto = [], autoError = '';
    try { auto = entryMcAuto_(); } catch (e) { autoError = 'อ่านรายชื่อ MC จากชีตไม่ได้: ' + String((e && e.message) || e); }
    return { success: true, time: submissionAlertTime_(), names: c.names, auto: auto, autoError: autoError, pick: c.pick };
  });
}

function saveEntrySettings(input, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    input = input || {};
    var names = null, seen = {};
    if (Array.isArray(input.names)) {
      names = [];
      input.names.forEach(function (n) {
        n = String(n == null ? '' : n).trim();
        var k = wgKey_(n);
        if (!k || seen[k]) return;
        if (n.length > 100 || /^[=+@\-]/.test(n) || /[\r\n\t<>]/.test(n) || isNoMCSchedule_(n) || !featMcNames_(n).length)
          throw new Error('ชื่อ MC ไม่ถูกต้อง: ' + n.substring(0, 100));
        seen[k] = true;
        names.push(n);
      });
      if (!names.length) throw new Error('ต้องมีชื่อ MC อย่างน้อย 1 ชื่อ');
      entrySortNames_(names);
    }
    var text = JSON.stringify({ names: names, pick: input.pick === 'admin' ? 'admin' : 'all' });
    if (unescape(encodeURIComponent(text)).length > 8500) throw new Error('รายชื่อ MC ยาวเกินไป กรุณาลบชื่อที่ไม่ใช้แล้ว');
    var old = submissionAlertTime_(), moved = null;
    if (String(input.time || '').trim() !== old) moved = entrySetRound_(input.time);
    featProps_().setProperty(ENTRY_MC_KEY_, text);
    if (appRequest_ && appRequest_.memo) delete appRequest_.memo.entry_mc_config;
    var time = submissionAlertTime_();
    featAudit_('ENTRY_SETTINGS', me, 'daily entry', 'รายชื่อ MC: ' + (names ? names.length + ' ชื่อ (กำหนดเอง)' : 'อัตโนมัติจากชีต') +
      ' · เปลี่ยนชื่อ MC ได้: ' + (input.pick === 'admin' ? 'เฉพาะแอดมิน' : 'ทุกคนที่บันทึกยอดได้') + ' · รอบอัปเดต: ' + (old === time ? time : old + ' → ' + time));
    return { success: true, time: time, message: 'บันทึกการตั้งค่าแล้ว' +
      (moved == null ? '' : ' และเลื่อนเวลาสรุปรายวันเป็น ' + ('0' + moved).slice(-2) + ':00 ให้อยู่หลังรอบใหม่') };
  });
}
