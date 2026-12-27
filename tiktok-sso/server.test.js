// ACE_SYS=<patched published-system folder> node --test tiktok-sso/server.test.js
// TIKTOK_SRC=<tiktok-user-management folder> also signs in with tickets made by that system's own code.
const test = require('node:test'), assert = require('node:assert/strict'), crypto = require('node:crypto'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const base = path.join(__dirname, '../tests/dev/work-sso.test.cjs');
// The in-memory setup() and ticket() of the ACE WORK test, on the patched files.
const src = fs.readFileSync(base, 'utf8').split("\ntest('")[0].replace(/^const system = .*$/m, 'const system = ' + JSON.stringify(path.resolve(process.env.ACE_SYS)) + ';');
const { setup, ticket, SECRET } = new Function('require', '__dirname', src + '\nreturn { setup, ticket, SECRET };')(require, path.dirname(base));
const tk = (over) => ticket({ iss: 'tiktok', sub: 'T:amy', name: 'Amy', adm: 0, ...over });

test('from the TikTok system: link once, then straight in; the ACE WORK link stays separate', () => {
  const s = setup(), first = s.open(tk());
  assert.deepEqual([first.needLink, first.from, first.workName], [true, 'ACE Content TikTok', 'Amy']);
  const done = s.c.linkWorkAccount(first.linkToken, s.login('mint'));
  assert.match(done.message, /ACE Content TikTok/);
  const next = s.open(tk());
  assert.deepEqual([next.success, next.user.username, next.user.role], [true, 'mint', 'ADMIN']);
  assert.equal(s.open(ticket()).from, 'ACE WORK');
  s.sheets.Admin_Users.rows[1][3] = 'DISABLED:MC';
  assert.equal(s.open(tk()).success, false, 'closed account');
});

test('each system vouches only for its own people', () => {
  const s = setup();
  [tk({ sub: 'A:somchai' }), tk({ sub: 'E:EMP1' }), ticket({ sub: 'T:amy' }), tk({ iss: 'live' }), tk({ aud: 'tiktok' }), tk({ sub: 'T:' }), tk({ exp: Date.now() - 1 })]
    .forEach((t, i) => assert.equal(s.open(t).success, false, 'bad ticket ' + i));
});

test('SUPER_ADMIN only from a SUPER_ADMIN there, checked again on every sign-in', () => {
  const s = setup();
  assert.equal(s.c.linkWorkAccount(s.open(tk()).linkToken, s.login('boss')).success, false);
  assert.equal(s.c.linkWorkAccount(s.open(tk({ adm: 1 })).linkToken, s.login('boss')).success, true);
  assert.equal(s.open(tk({ adm: 1 })).user.role, 'SUPER_ADMIN');
  assert.equal(s.open(tk({ adm: 0 })).success, false);
  assert.equal(s.open(tk({ adm: '1' })).success, false);
});

test('two-step verification is still asked', () => {
  const s = setup();
  s.c.linkWorkAccount(s.open(tk()).linkToken, s.login('mint'));
  s.props.set(s.c.feat2faProp_('mint'), JSON.stringify({ on: true, s: 'JBSWY3DPEHPK3PXP' }));
  const res = s.open(tk());
  assert.deepEqual([res.otpRequired, res.sessionToken], [true, undefined]);
});

test('hand-over to the desktop app: a short code works once and never outlives the ticket', () => {
  const s = setup();
  s.c.linkWorkAccount(s.open(tk()).linkToken, s.login('mint'));
  const t = tk(), a = s.c.holdWorkTicket(t), b = s.c.holdWorkTicket(t);
  assert.match(a.code, /^[a-f0-9]{32}$/);
  assert.equal(s.open(a.code).user.username, 'mint');
  assert.equal(s.open(a.code).success, false, 'code reused');
  assert.equal(s.open(b.code).success, false, 'same ticket through a second code');
  assert.equal(s.open(t).success, false, 'ticket after its code');
  const late = s.c.holdWorkTicket(tk({ exp: Date.now() - 1 }));
  assert.equal(s.open(late.code).success, false, 'ended ticket');
  assert.equal(s.open('0'.repeat(32)).success, false, 'made-up code');
  [ticket({}, 'x'.repeat(40)), '', null, 'a.b'].forEach((x) => assert.equal(s.c.holdWorkTicket(x).success, false));
  assert.equal(s.c.holdWorkTicket(ticket()).success, true, 'ACE WORK tickets too');
});

test('tickets made by the TikTok system itself', { skip: !process.env.TIKTOK_SRC }, () => {
  const dir = path.resolve(process.env.TIKTOK_SRC), appTest = fs.readFileSync(path.join(dir, 'tests/app.test.js'), 'utf8');
  const tiktok = new Function('require', '__dirname', 'process', appTest.split("\ntest('")[0] + '\nreturn setup();')(require, path.join(dir, 'tests'), { env: {} });
  tiktok.props.ACE_SSO_SECRET = SECRET;
  const link = (token) => new URL(tiktok.ctx.api(token, 'openAceLive', [null, {}]).url).searchParams.get('sso');
  const s = setup(), thai = tiktok.ctx.checkLogin('สมชาย', 'pass-2', {}).user.token;
  const first = s.open(link(thai));
  assert.deepEqual([first.needLink, first.workName], [true, 'สมชาย']);
  assert.equal(s.c.linkWorkAccount(first.linkToken, s.login('mint')).success, true);
  assert.equal(s.open(link(thai)).user.username, 'mint');
  assert.equal(s.c.linkWorkAccount(s.open(link(tiktok.token)).linkToken, s.login('boss')).success, true);
  assert.equal(s.open(link(tiktok.token)).user.role, 'SUPER_ADMIN');
});
