/**
 * McTools.gs — tools for MCs entering VJ live-group scores.
 *
 *  1. Entry hints: each VJ's usual score so the form can warn while the MC types.
 *  2. Anomaly thresholds: % above/below usual, on/off per team (SUPER_ADMIN).
 *     checkDailyAnomalies (Features.gs) uses the same rules through mcAnomalyCheck_.
 *  3. MC LINE reminder: at chosen hours, LINE the MC of each team whose scores for the open
 *     night are still missing (personal LINE ID if set, otherwise the LINE group).
 *  4. Shift swaps: an MC asks to give a shift to / swap a shift with another MC; SUPER_ADMIN
 *     approves, and the MC row cells of the monthly sheet are rewritten.
 *
 * Settings live in Script Properties (MCT_*). Swap requests live in the sheet MC_Swaps.
 * Depends on helpers in Code.gs / Features.gs (featParseMonth_, featSendLine_, ...).
 */

var MCT_TZ_ = 'Asia/Bangkok';
var MCT_SWAP_SHEET_ = 'MC_Swaps';
var MCT_SWAP_HEADERS_ = [
  'ID', 'สร้างเมื่อ', 'ผู้ขอ (username)', 'ผู้ขอ', 'ชีตเดือน', 'วันที่', 'ทีม', 'MC ที่รับกะ',
  'ประเภท', 'วันที่ของอีกฝ่าย', 'ทีมของอีกฝ่าย', 'เหตุผล', 'สถานะ', 'ผู้อนุมัติ', 'เวลาอนุมัติ', 'หมายเหตุ'
];
var MCT_ANOMALY_DEFAULTS_ = { enabled: true, highPct: 400, lowPct: 80, minHistory: 3, minTypical: 100, teams: {} };
var MCT_REMIND_DEFAULTS_ = { enabled: false, hours: [23, 3, 6], useGroup: true, lineIds: {} };

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

function mctJson_(key, fallback) {
  try {
    var v = JSON.parse(PropertiesService.getScriptProperties().getProperty(key) || 'null');
    return v && typeof v === 'object' ? v : fallback;
  } catch (e) {
    return fallback;
  }
}

function mctPct_(v, def, max) {
  var n = Number(v);
  return isFinite(n) && n > 0 && n <= max ? Math.round(n) : def;
}

function mctText_(v, max) {
  var s = String(v == null ? '' : v).trim().substring(0, max || 200);
  return /^[=+\-@]/.test(s) ? "'" + s : s; // never let a cell value become a formula
}

function mctSameName_(a, b) {
  return !!a && !!b && featKey_(a) === featKey_(b);
}

function mctIsMe_(user, name) {
  return mctSameName_(name, user.name) || mctSameName_(name, user.username);
}

/* ------------------------------------------------------------------ */
/* 1 + 2. Anomaly thresholds and entry hints                            */
/* ------------------------------------------------------------------ */

function mctAnomalySettings_() {
  var s = mctJson_('MCT_ANOMALY', {});
  var d = MCT_ANOMALY_DEFAULTS_;
  var teams = {};
  Object.keys(s.teams || {}).forEach(function (t) {
    var x = s.teams[t] || {};
    teams[t] = {
      enabled: x.enabled !== false,
      highPct: x.highPct ? mctPct_(x.highPct, d.highPct, 5000) : null,
      lowPct: x.lowPct ? mctPct_(x.lowPct, d.lowPct, 99) : null
    };
  });
  return {
    enabled: s.enabled !== false,
    highPct: mctPct_(s.highPct, d.highPct, 5000),
    lowPct: mctPct_(s.lowPct, d.lowPct, 99),
    minHistory: Math.max(1, Math.min(20, parseInt(s.minHistory, 10) || d.minHistory)),
    minTypical: Math.max(0, Number(s.minTypical) >= 0 && s.minTypical !== '' && s.minTypical != null ? Number(s.minTypical) : d.minTypical),
    teams: teams
  };
}

/** The rule that applies to one team: { enabled, highPct, lowPct, minHistory, minTypical }. */
function mctRuleFor_(settings, team) {
  var t = null;
  Object.keys(settings.teams).forEach(function (k) {
    if (mctSameName_(k, team)) t = settings.teams[k];
  });
  return {
    enabled: settings.enabled && (!t || t.enabled),
    highPct: (t && t.highPct) || settings.highPct,
    lowPct: (t && t.lowPct) || settings.lowPct,
    minHistory: settings.minHistory,
    minTypical: settings.minTypical
  };
}

/**
 * Usual score of a VJ before `day`: median of the last 14 positive days, taken from this month
 * and, early in the month, the end of the previous month.
 */
function mctTypical_(days, prevDays, day, minHistory) {
  var nums = [];
  var take = function (map, before) {
    Object.keys(map || {})
      .map(Number)
      .filter(function (d) {
        return before == null || d < before;
      })
      .sort(function (a, b) {
        return b - a;
      })
      .forEach(function (d) {
        if (nums.length >= 14) return;
        var n = featNum_(map[d]);
        if (n !== null && n > 0) nums.push(n);
      });
  };
  take(days, Number(day));
  if (nums.length < 14) take(prevDays, null);
  if (nums.length < (minHistory || 3)) return null;
  nums.sort(function (a, b) {
    return a - b;
  });
  var mid = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

/** Thai warning or '' (same wording style as featAnomalyReason_). */
function mctReason_(amount, typical, rule) {
  if (!rule.enabled || amount === null || typical === null || typical < rule.minTypical) return '';
  if (amount > typical * (1 + rule.highPct / 100)) {
    var ratio = amount / typical;
    var zeros = ratio >= 8 && ratio <= 12 ? ' (อาจพิมพ์ 0 เกินมา 1 ตัว)' : '';
    return 'สูงกว่าปกติ ' + ratio.toFixed(1) + ' เท่า (ปกติประมาณ ' + featFmt_(typical) + ')' + zeros;
  }
  if (amount > 0 && amount < typical * (1 - rule.lowPct / 100)) {
    return 'ต่ำกว่าปกติ ' + Math.round((1 - amount / typical) * 100) + '% (ปกติประมาณ ' + featFmt_(typical) + ')';
  }
  return '';
}

function mctPrevMonthVjs_(ss, sheet) {
  try {
    var m = featSheetMonth_(sheet.getName());
    if (!m) return {};
    var prev = featSheetForDate_(ss, featDateOnly_(m.m === 0 ? m.y - 1 : m.y, m.m === 0 ? 11 : m.m - 1, 15));
    if (!prev) return {};
    var out = {};
    featParseMonth_(prev).vjs.forEach(function (v) {
      out[featKey_(v.vj)] = v.days;
    });
    return out;
  } catch (e) {
    return {};
  }
}

/**
 * Called by checkDailyAnomalies (Features.gs) so the save-time check uses the same thresholds
 * as the live warning on the form.
 */
function mcAnomalyCheck_(payload, parsed) {
  var settings = mctAnomalySettings_();
  var sheet = getTargetSheet_(payload.targetSheetName || payload.sheetName);
  var prev = sheet ? mctPrevMonthVjs_(openAppSpreadsheet_(), sheet) : {};
  var byRow = {};
  parsed.vjs.forEach(function (v) {
    byRow[v.row] = v;
  });
  var anomalies = [];
  (payload.vjs || []).slice(0, 1000).forEach(function (item) {
    var v = byRow[Number(item && item.row)];
    if (!v) return;
    var rule = mctRuleFor_(settings, v.team);
    var amount = featNum_(item.value);
    var reason = mctReason_(amount, mctTypical_(v.days, prev[featKey_(v.vj)], payload.date, rule.minHistory), rule);
    if (reason) anomalies.push({ vjName: v.vj, row: v.row, value: amount, reason: reason });
  });
  return { success: true, anomalies: anomalies };
}

/** For the entry form: each VJ row's usual score and the rule for this team. */
function getEntryHints(sheetName, team, day, sessionToken) {
  return featRun_(sessionToken, function () {
    requireDailyEntryAdmin_(sessionToken);
    var ss = openAppSpreadsheet_();
    var sheet = getTargetSheet_(sheetName);
    if (!sheet) return { success: true, rule: { enabled: false }, typical: {} };
    var parsed = featParseMonth_(sheet);
    var settings = mctAnomalySettings_();
    var rule = mctRuleFor_(settings, team);
    var prev = mctPrevMonthVjs_(ss, sheet);
    var typical = {};
    parsed.vjs.forEach(function (v) {
      if (!mctSameName_(v.team, team)) return;
      var t = mctTypical_(v.days, prev[featKey_(v.vj)], day, rule.minHistory);
      if (t !== null) typical[v.row] = Math.round(t);
    });
    return { success: true, rule: rule, typical: typical };
  });
}

/* ------------------------------------------------------------------ */
/* Settings page (SUPER_ADMIN)                                          */
/* ------------------------------------------------------------------ */

function mctRemindSettings_() {
  var s = mctJson_('MCT_REMIND', {});
  var hours = (Array.isArray(s.hours) ? s.hours : MCT_REMIND_DEFAULTS_.hours)
    .map(Number)
    .filter(function (h) {
      return isFinite(h) && h >= 0 && h <= 23;
    });
  return {
    enabled: s.enabled === true,
    hours: hours.length ? hours : MCT_REMIND_DEFAULTS_.hours.slice(),
    useGroup: s.useGroup !== false,
    lineIds: s.lineIds && typeof s.lineIds === 'object' ? s.lineIds : {}
  };
}

function mctTriggerInstalled_() {
  try {
    return ScriptApp.getProjectTriggers().some(function (t) {
      return t.getHandlerFunction() === 'mcToolsHourly_';
    });
  } catch (e) {
    return false;
  }
}

function getMcToolsSettings(sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var ss = openAppSpreadsheet_();
    var sheet = featSheetForDate_(ss, featOpenDay_()) || getTargetSheet_();
    var parsed = sheet ? featParseMonth_(sheet) : { teams: [], mcDays: {} };
    var mcs = {};
    Object.keys(parsed.mcDays || {}).forEach(function (t) {
      Object.keys(parsed.mcDays[t]).forEach(function (d) {
        featMcNames_(parsed.mcDays[t][d]).forEach(function (n) {
          mcs[featKey_(n)] = mcs[featKey_(n)] || n;
        });
      });
    });
    var props = PropertiesService.getScriptProperties();
    return {
      success: true,
      anomaly: mctAnomalySettings_(),
      remind: mctRemindSettings_(),
      teams: parsed.teams || [],
      mcNames: Object.keys(mcs)
        .map(function (k) {
          return mcs[k];
        })
        .sort(),
      lineConfigured: !!(props.getProperty('LINE_CHANNEL_ACCESS_TOKEN') && props.getProperty('LINE_TO')),
      lineTokenSet: !!props.getProperty('LINE_CHANNEL_ACCESS_TOKEN'),
      triggerInstalled: mctTriggerInstalled_(),
      lastRun: mctJson_('MCT_REMIND_LAST', null)
    };
  });
}

function saveMcToolsSettings(input, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    input = input || {};
    var a = input.anomaly || {},
      r = input.remind || {};
    var teams = {};
    Object.keys(a.teams || {})
      .slice(0, 200)
      .forEach(function (t) {
        var x = a.teams[t] || {};
        var name = String(t).trim().substring(0, 100);
        if (!name) return;
        var row = { enabled: x.enabled !== false };
        if (x.highPct) row.highPct = mctPct_(x.highPct, 400, 5000);
        if (x.lowPct) row.lowPct = mctPct_(x.lowPct, 80, 99);
        if (!row.enabled || row.highPct || row.lowPct) teams[name] = row;
      });
    var anomaly = {
      enabled: a.enabled !== false,
      highPct: mctPct_(a.highPct, 400, 5000),
      lowPct: mctPct_(a.lowPct, 80, 99),
      minHistory: Math.max(1, Math.min(20, parseInt(a.minHistory, 10) || 3)),
      minTypical: Math.max(0, Number(a.minTypical) || 0),
      teams: teams
    };
    var lineIds = {};
    Object.keys(r.lineIds || {})
      .slice(0, 200)
      .forEach(function (name) {
        var id = String(r.lineIds[name] || '').trim();
        if (!id) return;
        if (!/^[UCR][0-9a-f]{32}$/.test(id)) throw new Error('LINE ID ของ ' + name + ' ไม่ถูกต้อง (ต้องขึ้นต้นด้วย U และยาว 33 ตัว)');
        lineIds[String(name).trim().substring(0, 100)] = id;
      });
    var hours = String(r.hours == null ? '' : r.hours)
      .split(/[\s,;]+/)
      .filter(Boolean)
      .map(Number)
      .filter(function (h, i, arr) {
        return isFinite(h) && h >= 0 && h <= 23 && Math.floor(h) === h && arr.indexOf(h) === i;
      })
      .slice(0, 12);
    if (r.enabled && !hours.length) throw new Error('กรุณาใส่เวลาเตือนอย่างน้อย 1 เวลา เช่น 23, 3, 6');
    var remind = { enabled: !!r.enabled, hours: hours.length ? hours : MCT_REMIND_DEFAULTS_.hours, useGroup: r.useGroup !== false, lineIds: lineIds };
    var props = PropertiesService.getScriptProperties();
    props.setProperty('MCT_ANOMALY', JSON.stringify(anomaly));
    props.setProperty('MCT_REMIND', JSON.stringify(remind));
    var trigger = mctTriggerInstalled_();
    if (remind.enabled && !trigger) {
      try {
        ScriptApp.newTrigger('mcToolsHourly_').timeBased().everyHours(1).create();
        trigger = true;
      } catch (e) {
        trigger = false;
      }
    }
    featAudit_('MC_TOOLS_SETTINGS', me, 'mc-tools', 'เกณฑ์เตือน ' + anomaly.highPct + '%/' + anomaly.lowPct + '% · เตือน MC ' + (remind.enabled ? remind.hours.join(',') : 'ปิด'));
    return {
      success: true,
      message: 'บันทึกการตั้งค่าแล้ว' + (remind.enabled && !trigger ? ' (ติดตั้งตัวตั้งเวลาไม่สำเร็จ ให้เจ้าของสคริปต์รัน authorizeFeatures ก่อน)' : ''),
      triggerInstalled: trigger
    };
  });
}

/* ------------------------------------------------------------------ */
/* 3. LINE reminder to MCs who haven't entered tonight's scores         */
/* ------------------------------------------------------------------ */

/** Teams of the open night that still have empty VJ cells, with that night's MC. */
function mctMissingTonight_() {
  var ss = openAppSpreadsheet_();
  var day = featOpenDay_();
  var r = featPendingTeams_(day);
  var sheet = featSheetForDate_(ss, day);
  var parsed = sheet ? featParseMonth_(sheet) : { mcDays: {} };
  var d = featParts_(day).d;
  var list = [];
  r.pending.concat(r.partial).forEach(function (t) {
    var cell = parsed.mcDays && parsed.mcDays[t.team] ? parsed.mcDays[t.team][d] : '';
    if (cell && isNoMCSchedule_(cell)) return; // team has no MC that night
    var names = featMcNames_(cell);
    if (!names.length && t.mc) names = [t.mc];
    list.push({ team: t.team, mcs: names, missing: t.vjs.length, vjs: t.vjs, none: r.pending.indexOf(t) >= 0 });
  });
  return { day: day, dateLabel: featFormat_(day, 'd/M/yyyy'), teams: list };
}

function mctLinePush_(to, text) {
  var token = String(PropertiesService.getScriptProperties().getProperty('LINE_CHANNEL_ACCESS_TOKEN') || '').trim();
  if (!token) return false;
  try {
    var res = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + token },
      payload: JSON.stringify({ to: to, messages: [{ type: 'text', text: String(text).substring(0, 4900) }] }),
      muteHttpExceptions: true
    });
    return res.getResponseCode() < 300;
  } catch (e) {
    return false;
  }
}

function mctSendMcReminder_() {
  var s = mctRemindSettings_();
  if (PropertiesService.getScriptProperties().getProperty('LINE_ENABLED') === 'false') return { sent: 0, skipped: 'LINE ปิดอยู่' };
  var info = mctMissingTonight_();
  if (!info.teams.length) return { sent: 0, skipped: 'ทุกทีมกรอกครบแล้ว' };
  var ids = {};
  Object.keys(s.lineIds).forEach(function (n) {
    ids[featKey_(n)] = s.lineIds[n];
  });
  var personal = 0,
    group = [];
  var byMc = {};
  info.teams.forEach(function (t) {
    var mapped = t.mcs.filter(function (n) {
      return ids[featKey_(n)];
    });
    mapped.forEach(function (n) {
      (byMc[featKey_(n)] = byMc[featKey_(n)] || { name: n, teams: [] }).teams.push(t);
    });
    if (!mapped.length) group.push(t);
  });
  var line = function (t) {
    return '• ' + t.team + (t.none ? ' (ยังไม่กรอกเลย)' : ' (ขาด ' + t.missing + ' คน: ' + featNameList_(t.vjs, 6) + ')');
  };
  Object.keys(byMc).forEach(function (k) {
    var m = byMc[k];
    var text = ['⏰ สวัสดีค่ะ คุณ ' + m.name, 'ยังไม่ได้กรอกคะแนน VJ ของคืนวันที่ ' + info.dateLabel]
      .concat(m.teams.map(line))
      .concat(['กรุณากรอกในระบบก่อนตัดรอบ 08:00 น.'])
      .join('\n');
    if (mctLinePush_(ids[k], text)) personal++;
    else group = group.concat(m.teams);
  });
  var groupSent = 0;
  if (group.length && s.useGroup) {
    var text = ['⏰ เตือน MC กรอกคะแนน VJ คืนวันที่ ' + info.dateLabel]
      .concat(
        group.map(function (t) {
          return line(t) + ' — MC: ' + (t.mcs.join(', ') || 'ยังไม่ระบุ');
        })
      )
      .concat(['กรุณากรอกในระบบก่อนตัดรอบ 08:00 น.'])
      .join('\n');
    var r = featSendLine_(text, 'mcReminder');
    groupSent = r.sent || 0;
  }
  return { sent: personal + groupSent, personal: personal, group: groupSent, teams: info.teams.length };
}

/** Hourly trigger (installed when the MC reminder is switched on). */
function mcToolsHourly_() {
  var s = mctRemindSettings_();
  if (!s.enabled) return;
  var p = featParts_(new Date());
  if (s.hours.indexOf(p.h) < 0) return;
  var props = PropertiesService.getScriptProperties();
  var mark = featFormat_(new Date(), 'yyyy-MM-dd') + '|' + p.h;
  if (props.getProperty('MCT_REMIND_MARK') === mark) return;
  props.setProperty('MCT_REMIND_MARK', mark);
  var result;
  try {
    result = withAppRequest_('mct-worker', mctSendMcReminder_);
  } catch (e) {
    result = { sent: 0, error: String((e && e.message) || e) };
  }
  props.setProperty('MCT_REMIND_LAST', JSON.stringify({ at: featFormat_(new Date(), 'yyyy-MM-dd HH:mm'), result: result }));
}

/** SUPER_ADMIN: see who would be reminded now, and optionally send it. */
function runMcReminderNow(send, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    if (!send) return { success: true, preview: mctMissingTonight_() };
    var r = mctSendMcReminder_();
    PropertiesService.getScriptProperties().setProperty('MCT_REMIND_LAST', JSON.stringify({ at: featFormat_(new Date(), 'yyyy-MM-dd HH:mm'), result: r, by: me.username }));
    return { success: true, result: r, message: r.skipped ? r.skipped : 'ส่งเตือนแล้ว ' + (r.sent || 0) + ' ข้อความ' + (r.error ? ' · ' + r.error : '') };
  });
}

/* ------------------------------------------------------------------ */
/* 4. Shift swap requests                                              */
/* ------------------------------------------------------------------ */

function mctSwapSheet_(create) {
  var ss = openAppSpreadsheet_();
  var sh = ss.getSheetByName(MCT_SWAP_SHEET_);
  if (!sh && create) {
    sh = ss.insertSheet(MCT_SWAP_SHEET_);
    sh.getRange(1, 1, 1, MCT_SWAP_HEADERS_.length).setValues([MCT_SWAP_HEADERS_]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function mctReadSwaps_() {
  var sh = mctSwapSheet_(false);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh
    .getRange(2, 1, sh.getLastRow() - 1, MCT_SWAP_HEADERS_.length)
    .getValues()
    .map(function (r, i) {
      return {
        rowNum: i + 2,
        id: String(r[0]),
        createdAt: r[1] instanceof Date ? featFormat_(r[1], 'yyyy-MM-dd HH:mm') : String(r[1]),
        requester: String(r[2]),
        requesterName: String(r[3]),
        sheetName: String(r[4]),
        day: Number(r[5]),
        team: String(r[6]),
        partner: String(r[7]),
        type: String(r[8]) === 'SWAP' ? 'SWAP' : 'GIVE',
        partnerDay: Number(r[9]) || null,
        partnerTeam: String(r[10] || ''),
        reason: String(r[11] || ''),
        status: String(r[12] || 'PENDING'),
        decidedBy: String(r[13] || ''),
        decidedAt: r[14] instanceof Date ? featFormat_(r[14], 'yyyy-MM-dd HH:mm') : String(r[14] || ''),
        note: String(r[15] || '')
      };
    })
    .filter(function (x) {
      return x.id;
    });
}

/** First day of the month a shift may still be changed (today's open night or later). */
function mctFirstOpenDay_(sheetName) {
  var m = featSheetMonth_(sheetName);
  if (!m) return 1;
  var o = featParts_(featOpenDay_());
  if (o.y > m.y || (o.y === m.y && o.m > m.m)) return 99; // past month
  if (o.y < m.y || (o.y === m.y && o.m < m.m)) return 1;
  return o.d;
}

/** Shifts of the month: [{day, team, mcs:[names]}] from the MC rows. */
function mctShifts_(sheet) {
  var parsed = featParseMonth_(sheet);
  var out = [];
  Object.keys(parsed.mcDays || {}).forEach(function (team) {
    Object.keys(parsed.mcDays[team]).forEach(function (d) {
      var names = featMcNames_(parsed.mcDays[team][d]);
      if (names.length) out.push({ day: Number(d), team: team, mcs: names });
    });
  });
  out.sort(function (a, b) {
    return a.day - b.day || String(a.team).localeCompare(String(b.team));
  });
  return out;
}

function getShiftSwapData(monthName, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'ADMIN');
    var ss = openAppSpreadsheet_();
    var openSheet = featSheetForDate_(ss, featOpenDay_());
    var sheet = featMonthSheetByName_(ss, monthName || (openSheet ? openSheet.getName() : ''));
    var boss = user.role === 'SUPER_ADMIN';
    var first = mctFirstOpenDay_(sheet.getName());
    var shifts = mctShifts_(sheet).filter(function (s) {
      return s.day >= first;
    });
    var names = {};
    shifts.forEach(function (s) {
      s.mcs.forEach(function (n) {
        names[featKey_(n)] = names[featKey_(n)] || n;
      });
    });
    var swaps = mctReadSwaps_().filter(function (x) {
      return boss || mctSameName_(x.requester, user.username) || mctIsMe_(user, x.partner);
    });
    swaps.reverse();
    return {
      success: true,
      boss: boss,
      me: user.name || user.username,
      sheetName: sheet.getName(),
      allSheets: getMonthlySheets_(ss).map(function (s) {
        return s.getName();
      }),
      firstOpenDay: first,
      myShifts: shifts.filter(function (s) {
        return s.mcs.some(function (n) {
          return mctIsMe_(user, n);
        });
      }),
      shifts: shifts,
      mcNames: Object.keys(names)
        .map(function (k) {
          return names[k];
        })
        .filter(function (n) {
          return !mctIsMe_(user, n);
        })
        .sort(),
      swaps: swaps.slice(0, 200)
    };
  });
}

function requestShiftSwap(req, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'ADMIN');
    req = req || {};
    var ss = openAppSpreadsheet_();
    var sheet = featMonthSheetByName_(ss, req.sheetName);
    var first = mctFirstOpenDay_(sheet.getName());
    var shifts = mctShifts_(sheet);
    var find = function (day, team) {
      return shifts.filter(function (s) {
        return s.day === Number(day) && mctSameName_(s.team, team);
      })[0];
    };
    var mine = find(req.day, req.team);
    if (!mine || Number(req.day) < first) throw new Error('ไม่พบกะนี้ หรือกะผ่านไปแล้ว');
    var myName = mine.mcs.filter(function (n) {
      return mctIsMe_(user, n);
    })[0];
    if (!myName && user.role !== 'SUPER_ADMIN') throw new Error('กะนี้ไม่ใช่กะของคุณ');
    myName = myName || mine.mcs[0];
    var partner = String(req.partner || '').trim();
    if (!partner) throw new Error('กรุณาเลือก MC ที่จะรับกะ');
    if (mctSameName_(partner, myName)) throw new Error('เลือก MC คนอื่น');
    var type = req.type === 'SWAP' ? 'SWAP' : 'GIVE';
    var theirs = null;
    if (type === 'SWAP') {
      theirs = find(req.partnerDay, req.partnerTeam);
      if (!theirs || theirs.day < first) throw new Error('ไม่พบกะของอีกฝ่าย หรือกะผ่านไปแล้ว');
      if (!theirs.mcs.some(function (n) { return mctSameName_(n, partner); })) throw new Error('กะที่เลือกไม่ใช่กะของ ' + partner);
    }
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) throw new Error('ระบบกำลังทำงาน กรุณาลองใหม่');
    try {
      var dup = mctReadSwaps_().some(function (x) {
        return x.status === 'PENDING' && x.sheetName === sheet.getName() && x.day === mine.day && mctSameName_(x.team, mine.team);
      });
      if (dup) throw new Error('กะนี้มีคำขอที่รออนุมัติอยู่แล้ว');
      var sh = mctSwapSheet_(true);
      var id = 'SW' + featFormat_(new Date(), 'yyMMddHHmmss') + Math.floor(Math.random() * 90 + 10);
      sh.appendRow([
        id, new Date(), mctText_(user.username, 100), mctText_(myName, 100), sheet.getName(), mine.day, mctText_(mine.team, 100), mctText_(partner, 100),
        type, theirs ? theirs.day : '', theirs ? mctText_(theirs.team, 100) : '', mctText_(req.reason, 300), 'PENDING', '', '', ''
      ]);
    } finally {
      lock.releaseLock();
    }
    featAudit_('SHIFT_SWAP_REQUEST', user, sheet.getName() + ' วันที่ ' + mine.day, myName + ' → ' + partner + (theirs ? ' แลกวันที่ ' + theirs.day : ''));
    try {
      featSendLine_('🔁 คำขอแลกกะ MC รออนุมัติ\n' + myName + (type === 'SWAP' ? ' แลกกับ ' : ' ให้ ') + partner +
        '\nกะ: วันที่ ' + mine.day + ' ทีม ' + mine.team + (theirs ? '\nแลกกับ: วันที่ ' + theirs.day + ' ทีม ' + theirs.team : ' (ให้รับแทน)') +
        (req.reason ? '\nเหตุผล: ' + String(req.reason).substring(0, 200) : ''), 'swapRequest');
    } catch (e) {}
    return { success: true, message: 'ส่งคำขอแล้ว รอหัวหน้าอนุมัติ' };
  });
}

/** Replace `from` with `to` in an MC row cell, keeping any co-MC. */
function mctRewriteCell_(sheet, row, col, from, to) {
  var range = sheet.getRange(row, col);
  var names = featMcNames_(range.getValue());
  var i = -1;
  names.forEach(function (n, k) {
    if (i < 0 && mctSameName_(n, from)) i = k;
  });
  if (i < 0) throw new Error('ตารางกะเปลี่ยนไปแล้ว (ไม่พบ ' + from + ' ในกะนี้) กรุณาให้ส่งคำขอใหม่');
  names[i] = to;
  range.setValue(mctText_(names.join(' / '), 200));
}

function decideShiftSwap(id, approve, note, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'ADMIN');
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) throw new Error('ระบบกำลังทำงาน กรุณาลองใหม่');
    var x;
    try {
      x = mctReadSwaps_().filter(function (s) {
        return s.id === String(id);
      })[0];
      if (!x) throw new Error('ไม่พบคำขอ');
      if (x.status !== 'PENDING') throw new Error('คำขอนี้ดำเนินการไปแล้ว');
      var own = mctSameName_(x.requester, me.username);
      var status;
      if (approve === 'CANCEL') {
        if (!own && me.role !== 'SUPER_ADMIN') throw new Error('ยกเลิกได้เฉพาะคำขอของตัวเอง');
        status = 'CANCELLED';
      } else {
        if (me.role !== 'SUPER_ADMIN') throw new Error('เฉพาะหัวหน้า (SUPER_ADMIN) อนุมัติได้');
        status = approve ? 'APPROVED' : 'REJECTED';
      }
      if (status === 'APPROVED') {
        var sheet = getTargetSheet_(x.sheetName);
        if (!sheet) throw new Error('ไม่พบชีต ' + x.sheetName);
        var first = mctFirstOpenDay_(x.sheetName);
        if (x.day < first || (x.type === 'SWAP' && x.partnerDay < first)) throw new Error('กะผ่านไปแล้ว อนุมัติไม่ได้');
        if (typeof dayLockAssertOpen_ === 'function') {
          dayLockAssertOpen_(x.sheetName, x.day);
          if (x.type === 'SWAP') dayLockAssertOpen_(x.sheetName, x.partnerDay);
        }
        var parsed = featParseMonth_(sheet);
        var rowOf = function (team) {
          var r = 0;
          Object.keys(parsed.mcRows).forEach(function (t) {
            if (mctSameName_(t, team)) r = parsed.mcRows[t];
          });
          if (!r) throw new Error('ไม่พบแถว MC ของทีม ' + team);
          return r;
        };
        var colOf = function (d) {
          var c = parsed.dayCols[d];
          if (c == null) throw new Error('ไม่พบคอลัมน์วันที่ ' + d);
          return c + 1;
        };
        mctRewriteCell_(sheet, rowOf(x.team), colOf(x.day), x.requesterName, x.partner);
        if (x.type === 'SWAP') {
          try {
            mctRewriteCell_(sheet, rowOf(x.partnerTeam), colOf(x.partnerDay), x.partner, x.requesterName);
          } catch (e) {
            mctRewriteCell_(sheet, rowOf(x.team), colOf(x.day), x.partner, x.requesterName); // undo first half
            throw e;
          }
        }
        SpreadsheetApp.flush();
        invalidateRevenueCache_();
        if (typeof featBumpMonthRev_ === 'function') featBumpMonthRev_(x.sheetName);
      }
      var sh = mctSwapSheet_(false);
      sh.getRange(x.rowNum, 13, 1, 4).setValues([[status, mctText_(me.username, 100), new Date(), mctText_(note, 300)]]);
    } finally {
      lock.releaseLock();
    }
    var label = { APPROVED: 'อนุมัติ', REJECTED: 'ไม่อนุมัติ', CANCELLED: 'ยกเลิก' }[status];
    featAudit_('SHIFT_SWAP_' + status, me, x.sheetName + ' วันที่ ' + x.day, x.requesterName + ' → ' + x.partner + (note ? ' · ' + note : ''));
    if (status !== 'CANCELLED') {
      try {
        featSendLine_((status === 'APPROVED' ? '✅' : '❌') + ' แลกกะ MC: ' + label + '\n' + x.requesterName + (x.type === 'SWAP' ? ' ⇄ ' : ' → ') + x.partner +
          '\nวันที่ ' + x.day + ' ทีม ' + x.team + (x.type === 'SWAP' ? '\nและวันที่ ' + x.partnerDay + ' ทีม ' + x.partnerTeam : '') + (note ? '\nหมายเหตุ: ' + String(note).substring(0, 200) : ''), 'swapResult');
      } catch (e) {}
    }
    return { success: true, message: label + 'คำขอแล้ว' + (status === 'APPROVED' ? ' และอัปเดตตารางกะในชีตแล้ว' : '') };
  });
}
