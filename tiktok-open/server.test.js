// ACE_SYS=<patched published-system folder> TIKTOK_SRC=<tiktok-user-management folder> node --test tiktok-open/server.test.js
const test = require('node:test'), assert = require('node:assert/strict'), crypto = require('node:crypto'), fs = require('node:fs'), path = require('node:path');
const load = (file, dir, tail, swap = (s) => s) => new Function('require', '__dirname', swap(fs.readFileSync(file, 'utf8').split("\ntest('")[0]) + '\n' + tail)(require, dir);
// The in-memory setup() of the ACE WORK test, on the patched files.
const base = path.join(__dirname, '../tests/dev/work-sso.test.cjs');
const { setup, SECRET } = load(base, path.dirname(base), 'return { setup, SECRET };', (s) => s.replace(/^const system = .*$/m, 'const system = ' + JSON.stringify(path.resolve(process.env.ACE_SYS)) + ';'));
const read = (ticket) => {
  const [body, sig] = ticket.split('.');
  assert.equal(sig, crypto.createHmac('sha256', SECRET).update(body).digest('base64url'));
  return JSON.parse(Buffer.from(body, 'base64url'));
};

test('a signed one-time ticket for the signed-in person only', () => {
  const s = setup();
  s.sheets.Admin_Users.rows[1][2] = 'มิ้นท์';
  const mint = s.login('mint'), a = read(s.c.getTikTokTicket(mint).ticket), b = read(s.c.getTikTokTicket(mint).ticket), boss = read(s.c.getTikTokTicket(s.login('boss')).ticket);
  assert.deepEqual([a.v, a.iss, a.aud, a.sub, a.name, a.adm], [1, 'live', 'tiktok', 'L:mint', 'มิ้นท์', 0]);
  assert.ok(a.exp > Date.now() && a.exp <= Date.now() + 120000);
  assert.notEqual(a.jti, b.jti);
  assert.deepEqual([boss.sub, boss.adm], ['L:boss', 1]);
  assert.equal(s.open(s.c.getTikTokTicket(mint).ticket).success, false, 'not a ticket for this system');
});

test('no ticket without a session, the menu, or the shared code', () => {
  const s = setup();
  ['', null, 'x'.repeat(72)].forEach((t) => assert.equal(s.c.getTikTokTicket(t).success, false));
  s.sheets.Admin_Users.rows.push(['vee', 'p', 'Vee', 'VJ']);
  assert.equal(s.c.getTikTokTicket(s.login('vee')).success, false, 'VJ does not see the menu');
  const token = s.login('mint'), real = s.c.requireRole_;
  s.c.requireRole_ = (...a) => ({ ...real(...a), customRolePages: ['form'] });
  assert.equal(s.c.getTikTokTicket(token).success, false, 'custom role without the menu');
  s.c.requireRole_ = real;
  s.props.delete('ACE_SSO_SECRET');
  assert.equal(s.c.getTikTokTicket(token).success, false, 'shared code not set');
});

test('the TikTok system accepts it', { skip: !process.env.TIKTOK_SRC }, () => {
  const dir = path.resolve(process.env.TIKTOK_SRC, 'tests'), s = setup();
  const tiktok = load(path.join(dir, 'work-sso.test.js'), dir, 'return setup();');
  const open = (u) => tiktok.aceWorkSsoStart_(s.c.getTikTokTicket(s.login(u)).ticket);
  const first = open('mint');
  assert.deepEqual([first.status, first.from, first.workName], ['LINK', 'ACE LIVE', 'Mint']);
  assert.equal(tiktok.linkWorkAccount(first.linkToken, 'boss', 'pass-boss', {}).success, false, 'SUPER_ADMIN there needs a SUPER_ADMIN here');
  assert.equal(tiktok.linkWorkAccount(first.linkToken, 'amy', 'pass-amy', {}).success, true);
  assert.deepEqual([open('mint').status, open('mint').user.username], ['SIGNED_IN', 'amy']);
  assert.equal(tiktok.linkWorkAccount(open('boss').linkToken, 'boss', 'pass-boss', {}).success, true);
  assert.equal(open('boss').user.username, 'boss');
});
