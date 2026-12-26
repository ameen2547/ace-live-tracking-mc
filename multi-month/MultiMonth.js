/* ===== Multi-month KPI comparison =====
 * getMultiMonthKpi returns, for every monthly sheet, what each VJ made in each team. Read only.
 * The page (block.html) picks the months and works out MoM %, team moves and new VJs from it.
 *
 * Names are matched the way the rest of the system does it, so "105 - ACE" and "105-ACE" are one team, and a team or
 * VJ that was renamed (TEAM_ALIASES / VJ_ALIASES, see team move) keeps its history under the new name.
 */
var MMK_PAST_SECONDS_ = 1800;

/** One sheet, before access rules: rows [team, vj, total, total of days 1..upTo, first day with data, last day with data]. */
function mmkMonthRows_(sheet, upTo) {
  var load = function () {
    var parsed = featParseMonth_(sheet);
    return {
      rows: parsed.vjs.map(function (v) {
        var total = 0, part = 0, first = 0, last = 0;
        for (var d = 1; d <= 31; d++) {
          var n = featNum_(v.days[d]);
          if (n == null) continue;
          total += n;
          if (d <= upTo) part += n;
          if (n > 0) { first = first || d; last = d; }
        }
        return [v.team, v.vj, total, part, first, last];
      })
    };
  };
  return featMonthCachedRead_('mmk', sheet.getName(), sheet.getName() + '|' + upTo, MMK_PAST_SECONDS_, load).rows;
}

/** Follows renames (old -> new, possibly several times) and returns the matching key. */
function mmkResolver_(property, keyOf) {
  var map = {};
  try {
    var saved = JSON.parse(featProps_().getProperty(property) || '{}');
    Object.keys(saved).forEach(function (k) { map[keyOf(k)] = keyOf(saved[k]); });
  } catch (e) {}
  return function (name) {
    var key = keyOf(name);
    for (var i = 0; i < 10 && map[key] && map[key] !== key; i++) key = map[key];
    return key;
  };
}

function getMultiMonthKpi(sessionToken) {
  return featRun_(sessionToken, function () {
    var scope = mcAccessScope_(requireRole_(sessionToken, 'OP_READ'));
    var sheets = getMonthlySheets_(openAppSpreadsheet_());
    var info = sheets.map(function (s) {
      var m = featSheetMonth_(s.getName());
      return { name: s.getName().trim(), y: m.y, m: m.m, days: featDaysInMonth_(m.y, m.m), closed: featClosedDaysInMonth_(m) };
    });
    // The month in progress: the others are also summed over the same days, for a like-for-like comparison.
    var open = info.filter(function (x) { return x.closed > 0 && x.closed < x.days; })[0];
    var upTo = open ? open.closed : 31;
    var teamKey = mmkResolver_('TEAM_ALIASES', teamTikTokLookupKey_), vjKey = mmkResolver_('VJ_ALIASES', kpiNameKey_);
    var teams = {}, vjs = {}, first = {};
    sheets.forEach(function (sheet, mi) {
      var targets = featKpiMap_(sheet.getName());
      mmkMonthRows_(sheet, upTo).forEach(function (r) {
        var tk = teamKey(r[0]), vk = vjKey(r[1]);
        // Counted before the access check: someone who came from a team this user cannot see is not a new VJ.
        if (first[vk] == null) first[vk] = mi;
        if (!featCanSee_(scope, r[0], r[1]) && !featCanSee_(scope, tk, r[1])) return;
        teams[tk] = r[0]; // the latest spelling wins
        var v = vjs[vk] || (vjs[vk] = { name: r[1], first: first[vk], months: {}, targets: {} });
        v.name = r[1];
        var target = featKpiFor_(targets, r[1]);
        if (target > 0) v.targets[mi] = target;
        var cells = v.months[mi] || (v.months[mi] = []);
        var same = cells.filter(function (c) { return c[0] === tk; })[0];
        if (same) {
          same[1] += r[2];
          same[2] += r[3];
          if (r[4]) same[3] = same[3] ? Math.min(same[3], r[4]) : r[4];
          same[4] = Math.max(same[4], r[5]);
        } else cells.push([tk, r[2], r[3], r[4], r[5]]);
      });
    });
    return {
      success: true,
      months: info,
      upTo: open ? upTo : 0,
      teams: teams,
      vjs: Object.keys(vjs).map(function (k) {
        // Today's status in "vj mc all", not the status in each month.
        if (featIsResignedVj_(vjs[k].name)) vjs[k].resigned = true;
        return vjs[k];
      })
    };
  });
}
