// Usage: node nav-fix-patch.js <live Index.html> <output>
// Fixes "page jumps back" on the live Index.html text. Every target must match exactly once,
// otherwise nothing is written. Does not touch the build strings / ACE_WEB_DEPLOY.
const fs = require('fs');
const [, , src, out] = process.argv;
let s = fs.readFileSync(src, 'utf8');
function rep(name, from, to) {
  const n = s.split(from).length - 1;
  if (n !== 1) { console.error('NOT APPLIED: "' + name + '" matched ' + n + ' times'); process.exit(1); }
  s = s.replace(from, () => to);
}
function between(name, start, end, fn) {
  const a = s.indexOf(start), b = s.indexOf(end, a);
  if (a < 0 || b < 0 || s.indexOf(start, a + 1) >= 0) { console.error('NOT APPLIED: "' + name + '"'); process.exit(1); }
  s = s.slice(0, a) + fn(s.slice(a, b)) + s.slice(b);
}

// 1. Startup data (7-9 s) no longer pulls the user back to the first page.
between('startup landing', 'function loadStartupData(role) {', 'function applyRoleAccess(role){', body => {
  const count = body.split('switchNavPage(').length - 1;
  if (count !== 7) { console.error('NOT APPLIED: startup has ' + count + ' switchNavPage calls, expected 7'); process.exit(1); }
  body = body.replace(/switchNavPage\(/g, 'landOn(');
  const anchor = '  function canOpenMCPage(page) {';
  if (body.split(anchor).length !== 2) { console.error('NOT APPLIED: startup anchor'); process.exit(1); }
  return body.replace(anchor, () => `  // The page startup itself opened. Any other current page was chosen by the user or a shared link.
  featState.curPage = '';
  featState.autoPage = '';
  const monthsWereReady = aceMonthsReady_();
  function landOn(page) {
    const chosen = featState.curPage;
    if (chosen && chosen !== featState.autoPage && acePageVisible_(chosen) && canOpenMCPage(chosen === 'reports' ? 'summary' : chosen)) {
      if (!monthsWereReady) aceReloadWhenMonthsReady_(chosen);
      return;
    }
    featState.autoPage = page;
    switchNavPage(page);
  }
` + anchor);
});
rep('startup helpers', 'function loadStartupData(role) {', `
function acePageEl_(page) {
  var own = FEAT_PAGES[page];
  var special = { kpi: 'pageKPI', op: 'pageOP', audit: 'pageDailyAudit', opAccess: 'pageOPAccess' };
  return document.getElementById(own ? own.page : special[page] || 'page' + String(page || '').charAt(0).toUpperCase() + String(page || '').slice(1));
}
function acePageVisible_(page) { var el = acePageEl_(page); return !!el && !el.classList.contains('hidden'); }
function aceMonthsReady_() {
  var sel = document.getElementById('headerSheetSelect');
  return !!sel && Array.prototype.some.call(sel.options, function (o) { return !!o.value; });
}
/** These pages copy the header month list when they open, so one opened before the list arrived is loaded again. */
function aceReloadWhenMonthsReady_(page) {
  if (['downloads', 'bonus', 'op', 'teamReport', 'monthCompare', 'editHistory', 'dayLock', 'forecast', 'teamMove', 'hubKpi'].indexOf(page) < 0) return;
  var tries = 0;
  (function wait() {
    if (featState.curPage !== page || ++tries > 80) return;
    if (!aceMonthsReady_()) return void setTimeout(wait, 250);
    switchNavPage(page);
  })();
}
function loadStartupData(role) {`);

// 2. MC access may only hide pages; it used to un-hide every allowed page at once.
rep('mc access', 'if(el)el.classList.toggle("hidden",!allowed.includes(id))',
  'if(!el)return;if(!allowed.includes(id))el.classList.add("hidden");else if(domId.indexOf("navBtn")===0)el.classList.remove("hidden")');

// 3. Changing the month keeps OP / VJ on the page they are reading.
rep('month OP', 'return switchNavPage("op"),void loadOPPageData();',
  'return void(acePageVisible_("op")?loadOPPageData():featState.curPage&&switchNavPage(featState.curPage));');
rep('month VJ', 'return switchNavPage("revenue"),void RevenueModule.load(document.getElementById("headerSheetSelect").value);',
  'return void(acePageVisible_("revenue")?RevenueModule.load(document.getElementById("headerSheetSelect").value):featState.curPage&&switchNavPage(featState.curPage));');

// 4. Current page = the page really shown; unknown pages no longer blank the screen; the 15 s redirect loop is gone
//    (script#ace-share-link-js opens shared links).
between('page tracking', '  var sw = switchNavPage;\n  switchNavPage = function (page) { featState.curPage = page;', 'function featCopyText(text) {', () => `  var sw = switchNavPage;
  switchNavPage = function (page) {
    if (!acePageEl_(page)) return;
    var previous = featState.curPage;
    featState.curPage = page;
    var out = sw.apply(this, arguments);
    if (!acePageVisible_(page)) featState.curPage = previous;
    return out;
  };
})();
`);

// 5. A shared link opens its page once.
between('shared link', '    var userActed = false, loginAt = 0', '  try {\n    google.script.url.getLocation(function (loc) {\n      var p = loc && loc.parameter || {};\n      if (!p.page ||', () => `    var loginAt = 0;
    var t = setInterval(function () {
      var ov = document.getElementById('loginOverlay');
      var loggedIn = aslUser() && aslUser().sessionToken && (!ov || ov.classList.contains('hidden') || ov.style.display === 'none');
      if (!loggedIn) { loginAt = 0; if (!window.ACE_DESKTOP_GATED) showOnLogin(); return; }
      if (!loginAt) { loginAt = Date.now(); var c = document.getElementById('aceShareCard'); if (c && !window.ACE_DESKTOP_GATED) c.remove(); }
      if (Date.now() - loginAt > 40000) { clearInterval(t); return; }
      if (Date.now() - loginAt < 600 || typeof switchNavPage !== 'function' || typeof acePageEl_ !== 'function') return;
      if (featState.curPage && featState.curPage !== featState.autoPage && featState.curPage !== share.page) { clearInterval(t); return; }
      if (!acePageEl_(share.page)) return; // a feature page that has not registered yet
      clearInterval(t);
      if (featState.curPage !== share.page) { try { switchNavPage(share.page); } catch (e) {} }
      if (featState.curPage === share.page) toastOpened();
    }, 300);
  }
`);
fs.writeFileSync(out, s);
console.log('OK: all changes applied');
