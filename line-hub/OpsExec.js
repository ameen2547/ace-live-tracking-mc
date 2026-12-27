/**
 * ACE LIVE – OP work queue, figure review, executive dashboard, weekly summary with charts.
 *
 * Own file, pasted next to Code.gs / Features.gs / DayLock.gs. Uses helpers from Code.gs
 * (requireRole_, mcAccessScope_, mcCanSeeTeam_, openAppSpreadsheet_, sheetText_) and
 * Features.gs (featRun_, featParseMonth_, featSheetForDate_, featNum_, featPendingTeams_,
 * featTypicalAmount_, featAnomalyReason_, featGoalProgress_, featSummaryReport_, ...).
 *
 * 1. getOpsTodayWork: one page with everything OP must do today: teams that have not sent
 *    figures, figures to review (jumps, repeated figures, copied team columns) and closed
 *    days that are not yet approved/locked.
 * 2. reviewOpsItem: OP confirms a flagged figure as correct, or sends it back to the MC.
 *    Decisions are kept in the sheet Ops_Review. A sent-back item stays open until the
 *    MC saves a different figure.
 * 3. getExecDashboard: one-page phone view for executives: today, vs goal, month-end
 *    forecast (two methods) and teams to watch.
 * 4. opsWeeklySummary_: the Monday summary (Features.gs worker) with charts in the email
 *    and a text bar chart in LINE.
 */

var OPS_REVIEW_SHEET_ = 'Ops_Review';
var OPS_SCAN_DAYS_ = 4; // open day + 3 closed days
var OPS_DUP_MIN_ = 1000; // repeated figures below this are ignored (small amounts repeat naturally)

/* ------------------------------------------------------------------ */
/* Shared                                                              */
/* ------------------------------------------------------------------ */

function opsParsedFor_(ss, cache, date) {
  var sheet = featSheetForDate_(ss, date);
  if (!sheet) return null;
  var name = sheet.getName();
  if (!cache[name]) cache[name] = { sheet: sheet, name: name, parsed: featParseMonth_(sheet) };
  return cache[name];
}

function opsFilled_(raw) {
  return raw !== '' && raw !== null && raw !== undefined && String(raw).trim() !== '';
}

function opsItemKey_(month, day, team, vj, value) {
  return [month, Number(day), team, vj, value === null ? '' : value].join('|');
}

function opsReviewSheet_(ss) {
  var sheet = ss.getSheetByName(OPS_REVIEW_SHEET_);
  if (!sheet) {
    sheet = ss.insertSheet(OPS_REVIEW_SHEET_);
    sheet.appendRow(['Key', 'Month', 'Day', 'Team', 'VJ', 'Value', 'Reason', 'Status', 'By', 'At', 'Note']);
    sheet.getRange('A1:K1').setFontWeight('bold').setBackground('#3b0764').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/** Latest decision per key: { key: {status, by, at, note, month, day, team, vj, value, reason} }. */
function opsReadReviews_(ss) {
  var sheet = ss.getSheetByName(OPS_REVIEW_SHEET_);
  var out = {};
  if (!sheet || sheet.getLastRow() < 2) return out;
  var last = sheet.getLastRow();
  var start = Math.max(2, last - 3000 + 1);
  sheet.getRange(start, 1, last - start + 1, 11).getDisplayValues().forEach(function (r) {
    out[r[0]] = { key: r[0], month: r[1], day: Number(r[2]), team: r[3], vj: r[4], value: r[5], reason: r[6], status: r[7], by: r[8], at: r[9], note: r[10] };
  });
  return out;
}

/** Previous filled figure of a VJ before `day` in the same month, or null. */
function opsPrevValue_(days, day) {
  for (var d = Number(day) - 1; d >= 1; d--) {
    if (opsFilled_(days[d])) return featNum_(days[d]);
  }
  return null;
}

/**
 * Figures that need a second look on the given dates, limited to the scope.
 * kind: jump (far from the VJ's usual figure), repeat (same figure as the previous day),
 *       copy (most of a team's column equals the day before: likely pasted twice).
 */
function opsFindSuspects_(ss, scope, dates) {
  var cache = {};
  var items = [];
  dates.forEach(function (date) {
    var m = opsParsedFor_(ss, cache, date);
    if (!m) return;
    var d = featParts_(date).d;
    if (m.parsed.dayCols[d] === undefined) return;
    var teamStats = {};
    m.parsed.vjs.forEach(function (v) {
      if (!mcCanSeeTeam_(scope, v.team)) return;
      var raw = v.days[d];
      if (!opsFilled_(raw)) return;
      var n = featNum_(raw);
      if (n === null) return;
      var prev = opsPrevValue_(v.days, d);
      var ts = teamStats[v.team] || (teamStats[v.team] = { nonzero: 0, same: 0 });
      if (n > 0) {
        ts.nonzero++;
        if (prev !== null && prev === n) ts.same++;
      }
      var reason = featAnomalyReason_(n, featTypicalAmount_(v.days, null, d));
      if (reason) {
        items.push({ kind: 'jump', month: m.name, day: d, team: v.team, vj: v.vj, value: n, prev: prev, reason: reason });
      } else if (prev !== null && n >= OPS_DUP_MIN_ && n === prev) {
        items.push({ kind: 'repeat', month: m.name, day: d, team: v.team, vj: v.vj, value: n, prev: prev, reason: 'ยอดซ้ำกับวันก่อนหน้าเป๊ะ (' + featFmt_(n) + ')' });
      }
    });
    Object.keys(teamStats).forEach(function (team) {
      var ts = teamStats[team];
      if (ts.nonzero >= 3 && ts.same / ts.nonzero >= 0.8) {
        items.push({
          kind: 'copy', month: m.name, day: d, team: team, vj: '*', value: ts.same, prev: null,
          reason: 'ยอด ' + ts.same + '/' + ts.nonzero + ' คนเท่ากับวันก่อนทุกตัว อาจวางข้อมูลซ้ำ'
        });
      }
    });
  });
  // A copied team column explains its repeats: show the team item only.
  var copied = {};
  items.forEach(function (it) {
    if (it.kind === 'copy') copied[it.month + '|' + it.day + '|' + it.team] = true;
  });
  return items.filter(function (it) {
    return it.kind !== 'repeat' || !copied[it.month + '|' + it.day + '|' + it.team];
  });
}

function opsRecentDates_() {
  var open = featOpenDay_();
  var out = [];
  for (var i = 0; i < OPS_SCAN_DAYS_; i++) out.push(featAddDays_(open, -i));
  return out;
}

function opsScopePending_(day, scope) {
  var r = featPendingTeams_(day);
  var keep = function (list) {
    return list.filter(function (p) {
      return mcCanSeeTeam_(scope, p.team);
    });
  };
  return {
    sheetName: r.sheetName,
    day: r.day,
    date: featFormat_(day, 'yyyy-MM-dd'),
    pending: keep(r.pending),
    partial: keep(r.partial),
    submitted: r.submitted.filter(function (t) {
      return mcCanSeeTeam_(scope, t);
    }).length
  };
}

/* ------------------------------------------------------------------ */
/* 1 + 2. Today's work for OP, review decisions                         */
/* ------------------------------------------------------------------ */

function getOpsTodayWork(sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'OP_READ');
    var scope = mcAccessScope_(me);
    var ss = openAppSpreadsheet_();
    var closedDay = featLatestClosedDay_();
    var openDay = featOpenDay_();

    // a) submissions: the day past its 08:00 cutoff, and the day being filled now
    var overdue = opsScopePending_(closedDay, scope);
    var filling = opsScopePending_(openDay, scope);

    // b) figures to review
    var reviews = opsReadReviews_(ss);
    var suspects = opsFindSuspects_(ss, scope, opsRecentDates_());
    var toReview = [],
      returned = [];
    suspects.forEach(function (it) {
      it.key = opsItemKey_(it.month, it.day, it.team, it.vj, it.value);
      var rv = reviews[it.key];
      if (!rv) toReview.push(it);
      else if (rv.status === 'RETURNED') {
        it.by = rv.by;
        it.at = rv.at;
        it.note = rv.note;
        returned.push(it);
      }
    });
    // Sent back but the figure is no longer flagged with the same value = MC changed it.
    var stillOpen = {};
    returned.forEach(function (it) {
      stillOpen[it.key] = true;
    });
    var fixed = Object.keys(reviews)
      .map(function (k) {
        return reviews[k];
      })
      .filter(function (rv) {
        return rv.status === 'RETURNED' && !stillOpen[rv.key] && mcCanSeeTeam_(scope, rv.team);
      })
      .slice(-20);

    // c) closed days of this month not yet approved/locked (DayLock.gs)
    var unclosed = [];
    var closedSheet = featSheetForDate_(ss, closedDay);
    if (closedSheet && typeof dayLockRead_ === 'function') {
      var locks = dayLockRead_(closedSheet.getName());
      var upto = featParts_(closedDay).d;
      for (var d = 1; d <= upto; d++) if (!locks[String(d)]) unclosed.push(d);
    }

    var order = { jump: 0, copy: 1, repeat: 2 };
    toReview.sort(function (a, b) {
      return b.day - a.day || order[a.kind] - order[b.kind] || String(a.team).localeCompare(String(b.team));
    });
    return {
      success: true,
      now: featFormat_(new Date(), 'yyyy-MM-dd HH:mm'),
      role: me.role,
      canReview: ['OP', 'SUPER_ADMIN'].indexOf(me.role) >= 0,
      overdue: overdue,
      filling: filling,
      toReview: toReview.slice(0, 200),
      toReviewTotal: toReview.length,
      returned: returned,
      fixed: fixed,
      unclosed: { month: closedSheet ? closedSheet.getName() : '', days: unclosed },
      counts: {
        overdueTeams: overdue.pending.length + overdue.partial.length,
        review: toReview.length,
        returned: returned.length,
        unclosed: unclosed.length
      }
    };
  });
}

/** action = 'confirm' | 'return'. items = [{month, day, team, vj, value, reason}] (max 200). */
function reviewOpsItems(items, action, note, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'OP_READ');
    if (['OP', 'SUPER_ADMIN'].indexOf(me.role) < 0) throw new Error('ยืนยันหรือตีกลับได้เฉพาะ OP และผู้บริหาร');
    if (action !== 'confirm' && action !== 'return') throw new Error('คำสั่งไม่ถูกต้อง');
    var scope = mcAccessScope_(me);
    items = (items || []).slice(0, 200);
    if (!items.length) throw new Error('ยังไม่ได้เลือกรายการ');
    note = String(note || '').trim().substring(0, 300);
    if (action === 'return' && !note) throw new Error('กรุณาระบุเหตุผลที่ตีกลับ ให้ MC รู้ว่าต้องแก้อะไร');
    var ss = openAppSpreadsheet_();
    // Only figures that are still flagged right now can be decided (no forged keys).
    var live = {};
    opsFindSuspects_(ss, scope, opsRecentDates_()).forEach(function (it) {
      live[opsItemKey_(it.month, it.day, it.team, it.vj, it.value)] = it;
    });
    var who = me.name || me.username;
    var at = featFormat_(new Date(), 'yyyy-MM-dd HH:mm:ss');
    var status = action === 'confirm' ? 'CONFIRMED' : 'RETURNED';
    var rows = [],
      picked = [];
    items.forEach(function (x) {
      var key = opsItemKey_(x.month, x.day, x.team, x.vj, featNum_(x.value));
      var it = live[key];
      if (!it) return;
      picked.push(it);
      rows.push([
        sheetText_(key, 400), sheetText_(it.month, 50), it.day, sheetText_(it.team, 200), sheetText_(it.vj, 200),
        it.value, sheetText_(it.reason, 300), status, sheetText_(who, 200), at, sheetText_(note, 300)
      ]);
    });
    if (!rows.length) throw new Error('รายการเปลี่ยนไปแล้ว (อาจมีการแก้ยอด) กรุณาโหลดใหม่');
    featWithLock_(function () {
      var sheet = opsReviewSheet_(ss);
      sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, 11).setValues(rows);
    });
    featAudit_(action === 'confirm' ? 'OPS_REVIEW_CONFIRM' : 'OPS_REVIEW_RETURN', me, picked[0].month,
      picked.map(function (it) { return it.team + '/' + it.vj + ' d' + it.day + '=' + it.value; }).join(', ').substring(0, 1500));
    var lineResult = null;
    if (action === 'return') {
      var text = ['🔁 ACE LIVE — OP ตีกลับยอดให้ MC แก้', 'โดย ' + who + ' · เหตุผล: ' + note, ''];
      var mcOf = {};
      picked.forEach(function (it) {
        if (mcOf[it.team] === undefined) {
          try { mcOf[it.team] = getMCNameFromTeamData_(ss, it.team) || ''; } catch (e) { mcOf[it.team] = ''; }
        }
        text.push('• ' + it.team + (mcOf[it.team] ? ' (MC: ' + mcOf[it.team] + ')' : '') + ' วันที่ ' + it.day + ' ' +
          (it.vj === '*' ? 'ทั้งทีม' : it.vj + ' = ' + featFmt_(it.value)) + ' — ' + it.reason);
      });
      try { lineResult = featSendLine_(text.slice(0, 40).join('\n'), 'opsReturn'); } catch (e) { lineResult = { error: String(e) }; }
    }
    return {
      success: true,
      message: (action === 'confirm' ? 'ยืนยันแล้ว ' : 'ตีกลับแล้ว ') + rows.length + ' รายการ' +
        (lineResult && lineResult.sent ? ' · แจ้ง LINE แล้ว' : ''),
      line: lineResult
    };
  });
}

/* ------------------------------------------------------------------ */
/* 3. Executive dashboard (one page, phone first)                       */
/* ------------------------------------------------------------------ */

function getExecDashboard(sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'OP_READ');
    var scope = mcAccessScope_(me);
    var ss = openAppSpreadsheet_();
    var closedDay = featLatestClosedDay_();
    var openDay = featOpenDay_();
    var cache = {};

    // Daily totals for the last 14 closed days + the open day, per team.
    var series = [],
      teamDays = {};
    for (var i = 14; i >= 0; i--) {
      var date = featAddDays_(openDay, -i);
      var m = opsParsedFor_(ss, cache, date);
      var d = featParts_(date).d;
      var total = 0,
        filled = 0,
        rows = 0;
      if (m && m.parsed.dayCols[d] !== undefined) {
        m.parsed.vjs.forEach(function (v) {
          if (!mcCanSeeTeam_(scope, v.team)) return;
          rows++;
          var raw = v.days[d];
          if (opsFilled_(raw)) filled++;
          var n = featNum_(raw) || 0;
          total += n;
          var td = teamDays[v.team] || (teamDays[v.team] = []);
          td[14 - i] = (td[14 - i] || 0) + n;
        });
      }
      series.push({ date: featFormat_(date, 'yyyy-MM-dd'), label: featFormat_(date, 'd/M'), total: total, filled: filled, rows: rows, open: i === 0 });
    }
    var last = series[13]; // latest closed day
    var prev = series[12];
    var weekAgo = series[6];
    var avg7 = 0;
    for (var k = 7; k <= 13; k++) avg7 += series[k].total;
    avg7 = avg7 / 7;

    // Goal + forecast for the month of the latest closed day.
    var goal = null,
      pace = null;
    var sheet = featSheetForDate_(ss, closedDay);
    if (sheet) {
      var g = featGoalProgress_(sheet, scope);
      var remaining = Math.max(0, g.daysInMonth - g.closedDays);
      // Second method: recent pace (last 7 closed days) instead of the month average.
      var recentProjected = Math.round(g.overall.mtd + avg7 * remaining);
      pace = {
        monthAvgProjected: g.overall.projected,
        recentAvgPerDay: Math.round(avg7),
        recentProjected: recentProjected,
        recentPct: g.overall.target ? Math.round((recentProjected / g.overall.target) * 100) : null,
        remainingDays: remaining,
        requiredPerDay: g.overall.requiredPerDay
      };
      goal = {
        sheetName: g.sheetName,
        daysInMonth: g.daysInMonth,
        closedDays: g.closedDays,
        expectedPct: g.expectedPct,
        overall: g.overall,
        teams: g.teams
      };
    }

    // Teams to watch.
    var pend = opsScopePending_(closedDay, scope);
    var watch = {};
    var add = function (team, why, level) {
      var w = watch[team] || (watch[team] = { team: team, reasons: [], level: 0 });
      w.reasons.push(why);
      w.level = Math.max(w.level, level);
    };
    pend.pending.forEach(function (p) { add(p.team, 'ยังไม่ส่งยอดวันที่ ' + pend.day, 3); });
    pend.partial.forEach(function (p) { add(p.team, 'ส่งไม่ครบ ขาด ' + p.vjs.length + ' คน', 2); });
    Object.keys(teamDays).forEach(function (team) {
      var td = teamDays[team];
      var a = 0;
      for (var j = 6; j <= 12; j++) a += td[j] || 0;
      a = a / 7;
      var y = td[13] || 0;
      if (a >= 1000 && y < a * 0.6) add(team, 'ยอดเมื่อวานลดลง ' + Math.round((1 - y / a) * 100) + '% จากค่าเฉลี่ย 7 วัน', 2);
    });
    if (goal) {
      goal.teams.forEach(function (t) {
        if (t.status === 'behind') add(t.team, 'คาดว่าไม่ถึงเป้า (' + t.projectedPct + '%)', 2);
        else if (t.status === 'at_risk') add(t.team, 'เสี่ยงไม่ถึงเป้า (' + t.projectedPct + '%)', 1);
      });
    }
    var watchList = Object.keys(watch)
      .map(function (t) { return watch[t]; })
      .sort(function (a, b) { return b.level - a.level || b.reasons.length - a.reasons.length; });

    var teamToday = Object.keys(teamDays)
      .map(function (t) { return { team: t, total: teamDays[t][13] || 0, prev: teamDays[t][12] || 0 }; })
      .sort(function (a, b) { return b.total - a.total; });

    return {
      success: true,
      now: featFormat_(new Date(), 'yyyy-MM-dd HH:mm'),
      latest: { date: last.date, label: last.label, total: last.total, prev: prev.total, weekAgo: weekAgo.total, avg7: Math.round(avg7) },
      live: { date: series[14].date, label: series[14].label, total: series[14].total, filled: series[14].filled, rows: series[14].rows },
      submission: { day: pend.day, pending: pend.pending.length, partial: pend.partial.length, submitted: pend.submitted },
      series: series,
      goal: goal,
      pace: pace,
      watch: watchList.slice(0, 15),
      teamToday: teamToday
    };
  });
}

/* ------------------------------------------------------------------ */
/* 4. Weekly summary with charts (Monday, via featSendWeeklySummary_)   */
/* ------------------------------------------------------------------ */

function opsChartPng_(type, title, labels, series) {
  try {
    var dt = Charts.newDataTable().addColumn(Charts.ColumnType.STRING, '');
    series.forEach(function (s) { dt.addColumn(Charts.ColumnType.NUMBER, s.name); });
    labels.forEach(function (l, i) {
      dt.addRow([String(l)].concat(series.map(function (s) { return Number(s.values[i]) || 0; })));
    });
    var b = (type === 'bar' ? Charts.newBarChart() : Charts.newColumnChart())
      .setDataTable(dt.build())
      .setTitle(title)
      .setColors(['#7545bd', '#d8c5e8'])
      .setDimensions(640, type === 'bar' ? Math.max(260, labels.length * 28 + 60) : 320);
    if (series.length < 2) b.setLegendPosition(Charts.Position.NONE);
    return b.build().getAs('image/png');
  } catch (e) {
    Logger.log('chart error: ' + e);
    return null;
  }
}

function opsTextBars_(rows, width) {
  var max = Math.max.apply(null, rows.map(function (r) { return r.v; }).concat([1]));
  return rows.map(function (r) {
    var n = Math.round((r.v / max) * (width || 10));
    return r.k + ' ' + '█'.repeat(n) + '░'.repeat((width || 10) - n) + ' ' + featFmt_(r.v);
  });
}

function opsWeeklySummary_() {
  var end = featLatestClosedDay_();
  var start = featAddDays_(end, -6);
  var r = featSummaryReport_(start, end, 'สรุปยอดรายสัปดาห์');
  var cur = featCollectRange_(start, end);
  var prev = featCollectRange_(featAddDays_(start, -7), featAddDays_(start, -1));
  var dayKeys = Object.keys(cur.byDay).sort();
  var prevKeys = Object.keys(prev.byDay).sort();
  var dow = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
  var labels = dayKeys.map(function (k) {
    var p = k.split('-');
    return dow[new Date(Date.UTC(+p[0], +p[1] - 1, +p[2], 5)).getUTCDay()] + ' ' + (+p[2]) + '/' + (+p[1]);
  });
  var teams = Object.keys(cur.byTeam)
    .map(function (t) { return { team: t, total: cur.byTeam[t], prev: prev.byTeam[t] || 0 }; })
    .sort(function (a, b) { return b.total - a.total; })
    .slice(0, 15);

  // LINE: text bars.
  r.text += '\n\n📈 ยอดรายวันสัปดาห์นี้\n' + opsTextBars_(dayKeys.map(function (k, i) { return { k: labels[i], v: cur.byDay[k] }; })).join('\n');
  var exec = null;
  try {
    var sheet = featSheetForDate_(openAppSpreadsheet_(), end);
    if (sheet) exec = featGoalProgress_(sheet, { all: true, teams: {} });
  } catch (e) {}
  if (exec && exec.overall.target) {
    var avg7 = cur.total / 7;
    var remaining = Math.max(0, exec.daysInMonth - exec.closedDays);
    var recent = Math.round(exec.overall.mtd + avg7 * remaining);
    r.text += '\n\n🔮 คาดการณ์ด้วยความเร็ว 7 วันล่าสุด: ' + featFmt_(recent) + ' (' + Math.round((recent / exec.overall.target) * 100) + '% ของเป้า)';
  }

  // Email: two charts (daily this week vs last week, teams) + HTML fallback bars.
  var images = {};
  var daily = opsChartPng_('column', 'ยอดรายวัน: สัปดาห์นี้ เทียบ สัปดาห์ก่อน', labels, [
    { name: 'สัปดาห์นี้', values: dayKeys.map(function (k) { return cur.byDay[k]; }) },
    { name: 'สัปดาห์ก่อน', values: prevKeys.map(function (k) { return prev.byDay[k]; }) }
  ]);
  var byTeam = opsChartPng_('bar', 'ยอดรายทีม (15 อันดับแรก)', teams.map(function (t) { return t.team; }), [
    { name: 'สัปดาห์นี้', values: teams.map(function (t) { return t.total; }) },
    { name: 'สัปดาห์ก่อน', values: teams.map(function (t) { return t.prev; }) }
  ]);
  var chartsHtml = '';
  if (daily) { images.daily = daily.setName('daily.png'); chartsHtml += '<h3>📈 ยอดรายวัน</h3><img src="cid:daily" width="640" style="max-width:100%">'; }
  if (byTeam) { images.teams = byTeam.setName('teams.png'); chartsHtml += '<h3>🏆 ยอดรายทีม</h3><img src="cid:teams" width="640" style="max-width:100%">'; }
  if (!chartsHtml) {
    var max = Math.max.apply(null, dayKeys.map(function (k) { return cur.byDay[k]; }).concat([1]));
    chartsHtml = '<h3>📈 ยอดรายวัน</h3><table style="width:100%">' + dayKeys.map(function (k, i) {
      return '<tr><td style="white-space:nowrap;padding:2px 8px">' + featEsc_(labels[i]) + '</td><td style="width:70%"><div style="background:#7545bd;height:12px;border-radius:4px;width:' +
        Math.round((cur.byDay[k] / max) * 100) + '%"></div></td><td style="text-align:right;padding:2px 8px">' + featFmt_(cur.byDay[k]) + '</td></tr>';
    }).join('') + '</table>';
  }
  var html = r.html.replace(/<\/div>$/, chartsHtml + '</div>');
  var s = featGetSettings_();
  var subject = '[ACE LIVE] สรุปยอดรายสัปดาห์ ' + r.period;
  var result = {};
  if (s.summaryEmail) {
    var list = featEmailList_(s.reportEmails);
    if (!list.length) result.email = { sent: 0, skipped: 'ยังไม่ได้ใส่อีเมลผู้รับ' };
    else {
      try {
        MailApp.sendEmail({ to: list.join(','), subject: subject, body: r.text, htmlBody: html, inlineImages: images, name: 'ACE LIVE Tracking' });
        result.email = { sent: list.length, charts: Object.keys(images).length };
      } catch (e) {
        result.email = { sent: 0, error: String(e && e.message ? e.message : e) };
      }
    }
  }
  if (s.summaryLine) result.line = featSendLine_(r.text, 'opsWeekly');
  return result;
}
