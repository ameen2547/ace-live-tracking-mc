/**
 * ACE LIVE Tracking - each VJ's daily diamonds to ACE Connect (page "ข้อมูลรายคน" there).
 *
 * Off until a SUPER_ADMIN turns it on. Uses the Script Property ACE_CONNECT_API_KEY; the key must belong to ACE Live
 * Tracking on the page "ระบบ ACE" of ACE Connect. Sends team, VJ name and diamonds per day, nothing else.
 * Old days can be corrected, so each run looks at the last 31 days and sends only the days that changed. A request always
 * holds the whole day: a VJ whose figure was removed disappears there too.
 * Depends on helpers of Features.js.
 */
var ACD_PROP_ = 'ACE_CONNECT_DATA'; // { on, at, ok, text, target, sent: { 'yyyy-MM-dd': fingerprint } }
var ACD_BASE_ = 'https://go.acecn.workers.dev/api/v1/systems/';
var ACD_DAYS_ = 31;
var ACD_MAX_ = 1000;
var ACD_ERRORS_ = {
  INVALID_API_KEY: 'API key ของ ACE Connect ไม่ถูกต้อง หมดอายุ หรือถูกยกเลิก',
  UNAUTHORIZED: 'API key ของ ACE Connect ไม่ถูกต้อง หมดอายุ หรือถูกยกเลิก',
  IP_NOT_ALLOWED: 'API key นี้จำกัด IP ไว้ ให้ลบรายการ IP ออก',
  FORBIDDEN: 'API key นี้ยังไม่ผูกกับ ACE Live Tracking ในหน้า ระบบ ACE ของ ACE Connect',
  NOT_FOUND: 'ต้องอัปเดต ACE Connect ก่อน รุ่นที่ใช้อยู่ยังรับข้อมูลรายคนไม่ได้',
  RATE_LIMITED: 'ส่งถี่เกินไป ระบบจะส่งต่อในรอบถัดไป',
  QUOTA_PROTECTED: 'ACE Connect ใช้โควตาฟรีของวันนี้ครบแล้ว ระบบจะส่งต่อในรอบถัดไป'
};

function acdKey_() { return String(featProps_().getProperty('ACE_CONNECT_API_KEY') || '').trim(); }

function acdRead_() {
  try { return JSON.parse(featProps_().getProperty(ACD_PROP_) || '{}') || {}; } catch (e) { return {}; }
}

function acdHash_(text) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)).slice(0, 16);
}

/** Returns '' when ACE Connect took it, otherwise why not. */
function acdPut_(path, body) {
  var status = 0, reply = null;
  try {
    var response = UrlFetchApp.fetch(ACD_BASE_ + path, {
      method: 'put', contentType: 'application/json', muteHttpExceptions: true, followRedirects: false,
      headers: { Authorization: 'Bearer ' + acdKey_() }, payload: JSON.stringify(body)
    });
    status = response.getResponseCode();
    reply = JSON.parse(response.getContentText() || '{}');
  } catch (e) { console.warn('ACE Connect data: HTTP ' + status + ' ' + (e.message || e)); }
  if (status === 200 && reply && reply.success === true) return '';
  var code = String((reply && reply.error && reply.error.code) || '');
  return ACD_ERRORS_[code] || (code ? 'ACE Connect ไม่รับข้อมูล (' + code + ')' : 'ติดต่อ ACE Connect ไม่ได้');
}

/** { 'yyyy-MM-dd': [record] } of the VJs that have a figure on that day. */
function acdDays_(start, end) {
  var byVj = featCollectRange_(start, end).byVj, days = {}, seen = {};
  Object.keys(byVj).sort().forEach(function (k) {
    var v = byVj[k], team = String(v.team).trim().slice(0, 80), name = String(v.vj).trim().slice(0, 120);
    // The monthly sheets hold no employee number: a VJ is known by team and name.
    var id = (team + '|' + name).toLowerCase().slice(0, 120);
    Object.keys(v.days).forEach(function (date) {
      if (seen[date + id]) return;
      seen[date + id] = true;
      (days[date] = days[date] || []).push({ person_id: id, person_name: name, team: team, values: { diamond: v.days[date] } });
    });
  });
  return days;
}

/** Sends what changed, notes the outcome in state, and stops at the first refusal. The next run goes on from there. */
function acdSend_(state) {
  var key = acdKey_(), count = 0, failure = '';
  if (!key) failure = 'ยังไม่ได้ใส่ API key ของ ACE Connect';
  else try {
    var target = acdHash_(key);
    // Another key can be another system, which has none of these days yet.
    if (state.target !== target) state.sent = {};
    state.target = target;
    var sent = state.sent || {}, keep = {}, end = featOpenDay_(), days = acdDays_(featAddDays_(end, 1 - ACD_DAYS_), end), latest = null;
    for (var i = 0; i < ACD_DAYS_; i++) {
      var date = featFormat_(featAddDays_(end, -i), 'yyyy-MM-dd'), records = days[date] || [], mark = acdHash_(JSON.stringify(records));
      if (!latest && records.length) latest = records;
      if (sent[date]) keep[date] = sent[date];
      if (failure || sent[date] === mark || (!records.length && !sent[date])) continue;
      failure = records.length > ACD_MAX_ ? 'วันที่ ' + date + ' มีเกิน ' + ACD_MAX_ + ' คน จึงส่งไม่ได้'
        : acdPut_('records', { dataset: 'diamond_day', label: 'ยอดรายวัน', period: 'day', date: date, columns: [{ key: 'diamond', label: 'Diamond' }], records: records });
      if (!failure) { keep[date] = mark; count++; }
    }
    state.sent = keep;
    if (!failure && latest) failure = acdPut_('metrics', { metrics: [
      { key: 'diamond_latest', label: 'Diamond วันล่าสุด', value: latest.reduce(function (sum, r) { return sum + r.values.diamond; }, 0) },
      { key: 'vj_latest', label: 'VJ ที่มียอดวันล่าสุด', value: latest.length, unit: 'คน' }
    ] });
  } catch (e) {
    console.error('ACE Connect data: ' + e);
    failure = 'อ่านยอดรายวันไม่สำเร็จ';
  }
  state.at = featFormat_(new Date(), 'yyyy-MM-dd HH:mm');
  state.ok = !failure;
  state.text = failure || (count ? 'ส่งข้อมูลแล้ว ' + count + ' วัน' : 'ข้อมูลตรงกันแล้ว');
  return state.ok;
}

function acdStatus_(state) {
  return { success: true, on: !!state.on, ready: !!acdKey_(), at: state.at || '', ok: state.ok !== false, text: state.text || '' };
}

/** Hourly trigger. The name ends with _ so a page cannot call it. */
function aceConnectDataWorker_() {
  if (!acdRead_().on) return;
  withAppRequest_('ace-connect-data', function () {
    var state = acdRead_();
    acdSend_(state);
    // Turned off while this was sending: keep it off.
    state.on = !!acdRead_().on;
    featProps_().setProperty(ACD_PROP_, JSON.stringify(state));
  });
}

function getAceConnectData(sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    return acdStatus_(acdRead_());
  });
}

/** action: 'on' (send now, then every hour), 'send' (now) or 'off' (what ACE Connect already has stays there). */
function setAceConnectData(action, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN'), state = acdRead_();
    if (['on', 'send', 'off'].indexOf(action) < 0) throw new Error('คำสั่งไม่ถูกต้อง');
    if (action === 'send' && !state.on) throw new Error('ยังไม่ได้เปิดการส่งข้อมูล');
    var done = action === 'off' || acdSend_(state);
    if (action === 'off' || (action === 'on' && done)) {
      ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'aceConnectDataWorker_') ScriptApp.deleteTrigger(t); });
      if (action === 'on') ScriptApp.newTrigger('aceConnectDataWorker_').timeBased().everyHours(1).create();
      state.on = action === 'on';
    }
    featProps_().setProperty(ACD_PROP_, JSON.stringify(state));
    featAudit_('ACE_CONNECT_DATA', me, 'ACE Connect', action + (action === 'off' ? '' : ' · ' + state.text));
    return acdStatus_(state);
  });
}
