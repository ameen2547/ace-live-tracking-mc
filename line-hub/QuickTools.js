/**
 * QuickTools.gs — quick search index (Ctrl+K) + system health pulse.
 * Self-contained: only reads helpers from Features.gs / Code.gs, edits no other file.
 */

var QT_CELL_WARN_ = 300000; // appReadGrid_ refuses reads above 500,000 cells
var QT_CELL_BAD_ = 450000;
var QT_BOOK_LIMIT_ = 10000000; // Google Sheets limit per spreadsheet
var QT_BEAT_KEY_ = 'QT_HOURLY_BEAT';

/* ---------- Heartbeat: wrap the hourly trigger handler so we know it is still running ---------- */
// Function declarations from every file are hoisted before top-level code runs, so this
// wrapper is in place whatever the file order. The trigger calls the global by name.
if (typeof featuresHourlyWorker_ === 'function' && !featuresHourlyWorker_._qt) {
  (function () {
    var orig = featuresHourlyWorker_;
    featuresHourlyWorker_ = function () {
      try { PropertiesService.getScriptProperties().setProperty(QT_BEAT_KEY_, String(Date.now())); } catch (e) {}
      var out = orig.apply(this, arguments);
      try { qtHealthAlert_(qtHealthPulse_(true)); } catch (e) {}
      return out;
    };
    featuresHourlyWorker_._qt = true;
  })();
}

/** Names of VJs and teams the user may see, for the Ctrl+K search box. */
function getQuickSearchIndex(sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'SESSION');
    var scope = typeof mcAccessScope_ === 'function' ? mcAccessScope_(user) : null;
    var vjs = [];
    featVjRoster_(scope).forEach(function (v) {
      if (v && v.name) vjs.push({ n: String(v.name), t: String(v.team || ''), id: String(v.tiktokId || '').replace(/^@/, '') });
    });
    return { success: true, vjs: vjs };
  });
}

/** Light health check: sheet sizes + automatic triggers. Cached 15 minutes. */
function qtHealthPulse_(fresh) {
  var cache = CacheService.getScriptCache();
  if (!fresh) {
    try { var hit = JSON.parse(cache.get('QT_PULSE') || 'null'); if (hit) return hit; } catch (e) {}
  }
  var issues = [];
  var ss = openAppSpreadsheet_();
  var total = 0, biggest = null;
  ss.getSheets().forEach(function (sh) {
    var used = sh.getLastRow() * sh.getLastColumn();
    total += sh.getMaxRows() * sh.getMaxColumns();
    if (!biggest || used > biggest.cells) biggest = { name: sh.getName(), cells: used };
    if (used > QT_CELL_WARN_) {
      issues.push({
        key: 'sheet:' + sh.getName(), level: used > QT_CELL_BAD_ ? 'bad' : 'warn',
        text: 'ชีต "' + sh.getName() + '" ใช้ ' + Math.round((used / 500000) * 100) + '% ของขีดที่ระบบอ่านได้ (' + used.toLocaleString() + ' / 500,000 เซลล์) ควรย้ายข้อมูลเก่าไปเก็บ'
      });
    }
  });
  var bookPct = Math.round((total / QT_BOOK_LIMIT_) * 100);
  if (bookPct >= 70) issues.push({ key: 'book', level: bookPct >= 90 ? 'bad' : 'warn', text: 'ไฟล์ชีตใช้ไปแล้ว ' + bookPct + '% ของขีดจำกัด 10 ล้านเซลล์ ควรลบแถว/คอลัมน์ว่าง หรือย้ายเดือนเก่าไปไฟล์อื่น' });

  var handlers = [];
  try { handlers = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); }); } catch (e) { handlers = null; }
  var props = PropertiesService.getScriptProperties();
  var beat = Number(props.getProperty(QT_BEAT_KEY_) || 0);
  var beatAgeMin = beat ? Math.round((Date.now() - beat) / 60000) : null;
  if (handlers && handlers.indexOf('featuresHourlyWorker_') < 0) {
    issues.push({ key: 'trigger:missing', level: 'bad', text: 'ทริกเกอร์งานอัตโนมัติ (สำรองข้อมูล เตือน สรุปรายวัน) หายไป เจ้าของสคริปต์ต้องรัน authorizeFeatures ใน Apps Script editor' });
  } else if (beat && beatAgeMin > 150) {
    issues.push({ key: 'trigger:stalled', level: 'bad', text: 'ทริกเกอร์งานอัตโนมัติหยุดทำงาน ทำงานครั้งล่าสุดเมื่อ ' + qtAgo_(beatAgeMin) + ' ที่แล้ว (ปกติทุกชั่วโมง) ให้เจ้าของสคริปต์รัน authorizeFeatures ใหม่' });
  }
  try {
    var jobs = featJobStatus_();
    Object.keys(jobs).forEach(function (k) {
      if (jobs[k] && jobs[k].ok === false) issues.push({ key: 'job:' + k, level: 'warn', text: 'งาน "' + (FEAT_JOBS_[k] || k) + '" ล่าสุดไม่สำเร็จ (' + jobs[k].at + '): ' + String(jobs[k].text || '').substring(0, 120) });
    });
  } catch (e) {}

  var out = {
    success: true,
    checkedAt: Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Bangkok', 'yyyy-MM-dd HH:mm'),
    level: issues.some(function (i) { return i.level === 'bad'; }) ? 'bad' : issues.length ? 'warn' : 'ok',
    issues: issues,
    bookPct: bookPct,
    biggest: biggest,
    triggers: handlers ? handlers.length : null,
    lastBeatMin: beatAgeMin
  };
  try { cache.put('QT_PULSE', JSON.stringify(out), 900); } catch (e) {}
  return out;
}

function qtAgo_(min) {
  if (min < 60) return min + ' นาที';
  if (min < 2880) return Math.round(min / 60) + ' ชั่วโมง';
  return Math.round(min / 1440) + ' วัน';
}

/** Send each problem to LINE at most once a day. */
function qtHealthAlert_(pulse) {
  if (!pulse || !pulse.issues || !pulse.issues.length || typeof featSendLine_ !== 'function') return;
  var props = PropertiesService.getScriptProperties();
  var day = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Bangkok', 'yyyy-MM-dd');
  var sent = {};
  try { sent = JSON.parse(props.getProperty('QT_ALERTED') || '{}'); } catch (e) {}
  if (sent.day !== day) sent = { day: day, keys: [] };
  var fresh = pulse.issues.filter(function (i) { return sent.keys.indexOf(i.key) < 0; });
  if (!fresh.length) return;
  var text = '⚠️ ACE LIVE ตรวจสุขภาพระบบ\n' + fresh.map(function (i) { return (i.level === 'bad' ? '🔴 ' : '🟠 ') + i.text; }).join('\n');
  featSendLine_(text, 'health');
  fresh.forEach(function (i) { sent.keys.push(i.key); });
  props.setProperty('QT_ALERTED', JSON.stringify(sent));
}

/** SUPER_ADMIN banner: called once after login. Also alerts LINE if the hourly trigger itself died. */
function getHealthPulse(force, sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var p = qtHealthPulse_(!!force);
    if (p.issues.some(function (i) { return i.key.indexOf('trigger:') === 0; })) {
      try { qtHealthAlert_(p); } catch (e) {}
    }
    return p;
  });
}
