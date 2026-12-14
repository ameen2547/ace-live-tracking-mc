/**
 * ACE LIVE – performance monitor (server + local browser + desktop/Android app).
 *
 * Every signed-in client measures its own server calls (round-trip ms per function,
 * failures), page load, page-switch time, long tasks, memory, network and, in the
 * desktop app, whole-machine CPU/RAM (window.__aceSys). It sends a small batch every
 * ~2 min with getPerfBeacon (name starts with "get" so the fast-cache block does not
 * clear its cache). The server folds batches into one aggregate per day in
 * Script Properties (PERF_D_yyyyMMdd, kept 8 days) and live per-client snapshots in
 * CacheService. getPerfMonitor (SUPER_ADMIN) adds live server probes + quotas.
 */
var PERF_PREFIX_ = 'PERF_D_';
var PERF_KEEP_DAYS_ = 8;
var PERF_MAX_FNS_ = 45;
var PERF_SLOW_MS_ = 5000;

function perfTz_() { return Session.getScriptTimeZone() || 'Asia/Bangkok'; }
function perfDay_(d) { return Utilities.formatDate(d || new Date(), perfTz_(), 'yyyyMMdd'); }
function perfNum_(v, max) { v = Number(v); return isFinite(v) && v >= 0 ? Math.min(v, max || 1e9) : 0; }
function perfStr_(v, n) { return String(v == null ? '' : v).replace(/[^\w .:\/\-()]/g, '').slice(0, n || 40); }

function perfEmptyDay_() {
  return { fns: {}, pages: {}, plat: {}, load: { n: 0, ms: 0, max: 0 }, lt: 0, errs: 0, beacons: 0, hours: {} };
}

/** Client beacon. Any signed-in role. Never throws to the client. */
function getPerfBeacon(batch, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'SESSION');
    if (!batch || typeof batch !== 'object') return { success: true };
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(1500)) return { success: true, skipped: true };
    try {
      var props = PropertiesService.getScriptProperties();
      var key = PERF_PREFIX_ + perfDay_();
      var day; try { day = JSON.parse(props.getProperty(key) || 'null'); } catch (e) { day = null; }
      day = day || perfEmptyDay_();
      day.beacons++;
      var hour = Utilities.formatDate(new Date(), perfTz_(), 'HH');
      var hb = day.hours[hour] = day.hours[hour] || { n: 0, ms: 0, err: 0 };
      (batch.calls || []).slice(0, 300).forEach(function (c) {
        var fn = perfStr_(c.fn, 40); if (!fn) return;
        var ms = perfNum_(c.ms, 360000);
        var f = day.fns[fn] = day.fns[fn] || { n: 0, ms: 0, max: 0, err: 0, slow: 0, cache: 0 };
        if (c.cache) { f.cache++; return; }
        f.n++; f.ms += ms; if (ms > f.max) f.max = ms;
        if (ms >= PERF_SLOW_MS_) f.slow++;
        if (!c.ok) { f.err++; day.errs++; hb.err++; }
        hb.n++; hb.ms += ms;
      });
      (batch.pages || []).slice(0, 60).forEach(function (p) {
        var k = perfStr_(p.page, 30); if (!k) return;
        var g = day.pages[k] = day.pages[k] || { n: 0, ms: 0, max: 0 };
        var ms = perfNum_(p.ms, 120000); g.n++; g.ms += ms; if (ms > g.max) g.max = ms;
      });
      if (batch.load && batch.load.ms) {
        var ms2 = perfNum_(batch.load.ms, 300000);
        day.load.n++; day.load.ms += ms2; if (ms2 > day.load.max) day.load.max = ms2;
      }
      day.lt += perfNum_(batch.longTaskMs, 600000);
      var a = batch.app || {};
      var kind = /^(desktop|android|mobile|web)$/.test(a.kind) ? a.kind : 'web';
      var pl = day.plat[kind] = day.plat[kind] || { beacons: 0, users: {}, vers: {}, cpu: 0, cpuN: 0, ram: 0, ramN: 0, rtt: 0, rttN: 0, boot: 0, bootN: 0 };
      pl.beacons++;
      pl.users[perfStr_(user && (user.username || user.name), 30) || '?'] = 1;
      if (a.ver) pl.vers[perfStr_(a.ver, 16)] = (pl.vers[perfStr_(a.ver, 16)] || 0) + 1;
      if (a.cpu != null) { pl.cpu += perfNum_(a.cpu, 100); pl.cpuN++; }
      if (a.ram != null) { pl.ram += perfNum_(a.ram, 100); pl.ramN++; }
      if (batch.net && batch.net.rtt != null) { pl.rtt += perfNum_(batch.net.rtt, 60000); pl.rttN++; }
      if (batch.load && batch.load.ms) { pl.boot += perfNum_(batch.load.ms, 300000); pl.bootN++; }
      // keep the property under the 9 KB limit: drop the least-used functions
      var names = Object.keys(day.fns);
      if (names.length > PERF_MAX_FNS_) {
        names.sort(function (x, y) { return (day.fns[y].n + day.fns[y].cache) - (day.fns[x].n + day.fns[x].cache); });
        names.slice(PERF_MAX_FNS_).forEach(function (n) { delete day.fns[n]; });
      }
      var json = JSON.stringify(day);
      if (json.length > 8800) { day.pages = {}; json = JSON.stringify(day); }
      props.setProperty(key, json);
      perfPrune_(props);
    } finally { lock.releaseLock(); }
    try {
      var snap = { u: perfStr_(user && (user.username || user.name), 30), t: Date.now(), app: batch.app || {}, net: batch.net || {}, mem: batch.mem || null, load: batch.load || null, ua: perfStr_(batch.ua, 120) };
      var cache = CacheService.getScriptCache();
      var live; try { live = JSON.parse(cache.get('PERF_LIVE') || '{}'); } catch (e) { live = {}; }
      live[snap.u + '|' + perfStr_(batch.cid, 12)] = snap;
      var cut = Date.now() - 15 * 60000;
      Object.keys(live).forEach(function (k) { if (live[k].t < cut) delete live[k]; });
      cache.put('PERF_LIVE', JSON.stringify(live).slice(0, 95000), 1800);
    } catch (e) {}
    return { success: true };
  });
}

function perfPrune_(props) {
  if (Math.random() > 0.05) return;
  var cut = perfDay_(new Date(Date.now() - PERF_KEEP_DAYS_ * 86400000));
  Object.keys(props.getProperties()).forEach(function (k) {
    if (k.indexOf(PERF_PREFIX_) === 0 && k.slice(PERF_PREFIX_.length) < cut) props.deleteProperty(k);
  });
}

function perfTime_(fn) {
  var t = Date.now();
  try { fn(); return { ms: Date.now() - t, ok: true }; } catch (e) { return { ms: Date.now() - t, ok: false, err: String(e && e.message || e).slice(0, 120) }; }
}

/** Live server probes: how long the basic building blocks take right now. */
function perfProbe_() {
  var probes = [];
  var ss = null;
  probes.push(['เปิดไฟล์ชีตหลัก', perfTime_(function () { ss = openAppSpreadsheet_(); ss.getSheets().length; })]);
  probes.push(['อ่านชีตเดือนล่าสุด (100 แถว)', perfTime_(function () {
    var sh = ss.getSheets().filter(function (s) { return /\d{4}|มกรา|กุมภา|มีนา|เมษา|พฤษภา|มิถุนา|กรกฎา|สิงหา|กันยา|ตุลา|พฤศจิกา|ธันวา/.test(s.getName()); })[0] || ss.getSheets()[0];
    sh.getRange(1, 1, Math.min(100, Math.max(1, sh.getLastRow())), Math.max(1, Math.min(30, sh.getLastColumn()))).getValues();
  })]);
  probes.push(['CacheService อ่าน/เขียน', perfTime_(function () { var c = CacheService.getScriptCache(); c.put('PERF_PING', '1', 60); c.get('PERF_PING'); })]);
  probes.push(['Script Properties อ่าน', perfTime_(function () { PropertiesService.getScriptProperties().getProperty('PERF_PING'); })]);
  probes.push(['LockService', perfTime_(function () { var l = LockService.getScriptLock(); if (l.tryLock(3000)) l.releaseLock(); })]);
  return probes.map(function (p) { return { name: p[0], ms: p[1].ms, ok: p[1].ok, err: p[1].err || '' }; });
}

function perfQuota_() {
  var q = {};
  try { q.mailLeft = MailApp.getRemainingDailyQuota(); } catch (e) { q.mailLeft = null; }
  try { q.triggers = ScriptApp.getProjectTriggers().length; } catch (e) { q.triggers = null; }
  try {
    var all = PropertiesService.getScriptProperties().getProperties(), bytes = 0;
    Object.keys(all).forEach(function (k) { bytes += k.length + String(all[k]).length; });
    q.propsKB = Math.round(bytes / 1024); q.propsLimitKB = 500; q.propsCount = Object.keys(all).length;
  } catch (e) {}
  return q;
}

/** Dashboard data. SUPER_ADMIN only. */
function getPerfMonitor(days, sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    days = Math.max(1, Math.min(PERF_KEEP_DAYS_, Number(days) || 1));
    var t0 = Date.now();
    var props = PropertiesService.getScriptProperties();
    var list = [];
    for (var i = 0; i < days; i++) {
      var d = perfDay_(new Date(Date.now() - i * 86400000));
      var raw = props.getProperty(PERF_PREFIX_ + d);
      if (raw) { try { list.push({ day: d, data: JSON.parse(raw) }); } catch (e) {} }
    }
    var trend = [];
    for (var j = 0; j < PERF_KEEP_DAYS_; j++) {
      var dd = perfDay_(new Date(Date.now() - j * 86400000)), r = props.getProperty(PERF_PREFIX_ + dd), n = 0, ms = 0, err = 0;
      if (r) { try { var o = JSON.parse(r); Object.keys(o.fns).forEach(function (k) { n += o.fns[k].n; ms += o.fns[k].ms; err += o.fns[k].err; }); } catch (e) {} }
      trend.unshift({ day: dd, calls: n, avg: n ? Math.round(ms / n) : 0, err: err });
    }
    var live = {};
    try { live = JSON.parse(CacheService.getScriptCache().get('PERF_LIVE') || '{}'); } catch (e) {}
    var pulse = null;
    try { if (typeof qtHealthPulse_ === 'function') pulse = qtHealthPulse_(false); } catch (e) {}
    return {
      success: true,
      at: Utilities.formatDate(new Date(), perfTz_(), 'yyyy-MM-dd HH:mm:ss'),
      days: list, trend: trend,
      probes: perfProbe_(), quota: perfQuota_(), pulse: pulse,
      live: Object.keys(live).map(function (k) { return live[k]; }),
      slowMs: PERF_SLOW_MS_, serverMs: Date.now() - t0
    };
  });
}

/** SUPER_ADMIN: clear collected stats. */
function resetPerfMonitor(sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var props = PropertiesService.getScriptProperties();
    Object.keys(props.getProperties()).forEach(function (k) { if (k.indexOf(PERF_PREFIX_) === 0) props.deleteProperty(k); });
    CacheService.getScriptCache().remove('PERF_LIVE');
    return { success: true };
  });
}
