// ACE_SYS=<published-system> SRV=<dev-harness/real-server/server.js> node server.test.js : real server files on in-memory sheets
const { setup } = require(require('path').resolve(process.env.SRV)), vm = require('vm');
let bad = 0; const ok = (n, c, d) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : JSON.stringify(d)); };
const H = 3600e3;
function world() {
  const s = setup(), t0 = Date.now(); s.go = (ms) => { vm.runInContext('Date.now=function(){return ' + (t0 + ms) + '}', s.c); s.forget(); };
  s.c.getTargetSheet_ = () => ({}); s.c.getMonthlyTeamNameList_ = () => ['ACE A', 'ACE B'];
  s.c.mcAccessScope_ = (u) => ({ all: u.role === 'SUPER_ADMIN', teams: { [s.c.teamTikTokLookupKey_('ACE A')]: true } });
  s.alive = (t) => { try { s.c.requireRole_(t, 'SESSION'); return true; } catch (e) { return false; } };
  s.go(0); return s;
}
const s = world(), boss = s.login('boss'), mc = s.login('mint'), op = s.login('opal'), get = (t) => s.c.getDailyTargets(t), save = (p, t) => { try { return s.c.saveDailyTargets(p, t); } catch (e) { return { success: false, message: e.message }; } };
let r = get(mc); ok('default 5000, MC edits own team only', r.success && r.min === 5000 && !r.canEditAll && r.editTeams.join() === 'ACE A', r);
r = get(op); ok('OP reads, edits nothing', r.success && !r.canEditAll && !r.editTeams.length, r);
ok('no session refused', !(() => { try { return get('x'.repeat(50)).success; } catch (e) { return false; } })());
r = save({ min: '6,000', acts: [{ name: 'จับสลาก', note: 'n', min: '20,000' }], teams: { 'ACE B': '7000' } }, boss); ok('super saves', r.success, r);
r = get(boss); ok('saved values', r.min === 6000 && r.acts[0].min === 20000 && r.teams['ace b'] === 7000 && r.by === 'Boss', r);
ok('MC saves own team', save({ teams: { 'ACE A': '4000' } }, mc).success); ok('MC refused other team', !save({ teams: { 'ACE B': '1' } }, mc).success);
ok('MC refused overall', !save({ min: 1 }, mc).success); ok('MC refused activities', !save({ acts: [] }, mc).success); ok('OP refused', !save({ teams: { 'ACE A': 1 } }, op).success);
ok('bad number refused', !save({ min: 'abc' }, boss).success && !save({ min: '-5' }, boss).success); ok('unknown team refused', !save({ teams: { __proto__x: 1 } }, boss).success);
r = get(boss); ok('refused saves changed nothing', r.min === 6000 && r.teams['ace a'] === 4000 && r.teams['ace b'] === 7000 && r.acts.length === 1, r);
save({ teams: { 'ACE B': '' } }, boss); ok('empty removes team target', !('ace b' in get(boss).teams)); ok('audit log', s.actions().filter((x) => x === 'DAILY_TARGET_UPDATE').length === 3, s.actions());
const v = s.view(boss, 'mint'); ok('view-as may read targets', v.success && s.c.viewAsCall('getDailyTargets', [v.sessionToken], v.sessionToken).success, v);

const hi = (w, t, active) => w.c.accountHello({ device: 'd', zone: 'z', active }, t);
let w = world(), a = w.login('mint'), idle = w.login('opal');
ok('fresh session not renewed', !hi(w, a, true).expiresAt); hi(w, idle, false);
for (let h = 1; h <= 23; h++) { w.go(h * H); if (w.alive(a)) hi(w, a, true); if (h < 6) hi(w, idle, false); if (h === 7) ok('used session lives past 6 h', w.alive(a)), ok('idle session ends at 6 h', !w.alive(idle)); }
ok('alive at 23 h', w.alive(a)); w.go(24 * H + 1000); ok('ends 24 h after sign-in', !w.alive(a));
w = world(); a = w.login('mint'); let b = w.login('mint'); hi(w, a, true); w.go(3 * H); ok('renewed at 3 h', hi(w, a, true).expiresAt > 0);
w.go(3.5 * H); w.c.featRevokeSessions_('mint', b); w.go(3.6 * H); ok('password change still ends a renewed session', !w.alive(a)); ok('the device that changed it stays', w.alive(b));
w.go(5 * H); hi(w, b, true); w.go(8 * H); ok('and can be renewed', w.alive(b));
w = world(); a = w.login('mint'); w.go(2 * H); w.c.logoutSession(a); try { hi(w, a, true); } catch (e) {} ok('signed-out session is not revived', !w.alive(a));
w = world(); a = w.login('boss'); const vw = w.view(a, 'mint'); ok('view session never renewed', !w.c.featSessRenew_(w.c.featSessionKey_(vw.sessionToken)));
console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
