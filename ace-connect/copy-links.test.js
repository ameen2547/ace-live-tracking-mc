// ACE_SYS=<published-system after apply.js and copy-links.js> SRV=test-server.js [LIB=<dev-harness/real-server/lib.js>] node copy-links.test.js : with LIB also clicks the copy buttons in a browser
const { setup } = require(require('path').resolve(process.env.SRV));
let bad = 0; const ok = (n, c, d) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : JSON.stringify(d)); };
const s = setup(), c = s.c, t = s.login('boss'), mc = s.login('mint'), P = c.PropertiesService.getScriptProperties(), U = 'https://script.google.com/macros/s/X/exec', L = 'https://go.acecn.workers.dev/L';
let calls = [], down = false;
c.ScriptApp = { getService: () => ({ getUrl: () => U }) };
c.UrlFetchApp = { fetch: (url, o) => { calls.push(JSON.parse(o.payload)); return { getResponseCode: () => down ? 503 : 201, getContentText: () => down ? '<html>' : JSON.stringify({ success: true, data: { short_url: L + calls.length } }) }; } };
const invite = () => c.createSignupInvite({ role: 'ADMIN', hours: 1 }, t).invite, code = invite().code;
let r = c.createAppShortLink('', mc); ok('no key: full app link', r.shortUrl === U && !calls.length, r);
P.setProperty('ACE_CONNECT_API_KEY', 'ace_x'); down = true;
r = c.createAppShortLink(code, t); ok('ACE Connect down: full sign-up link', r.success && r.shortUrl === U + '?join=' + code, r);
down = false; calls = [];
r = c.createAppShortLink('', mc); ok('app link shortened', r.shortUrl === L + '1' && calls[0].url === U, [r, calls]);
ok('app link made once', c.createAppShortLink('', t).shortUrl === L + '1' && calls.length === 1);
r = c.createAppShortLink(code, t); ok('sign-up link shortened', r.shortUrl === L + '2' && calls[1].url === U + '?join=' + code, [r, calls]);
ok('sign-up link made once', c.createAppShortLink(code, t).shortUrl === L + '2' && calls.length === 2);
ok('invite still works', c.getSignupInvite(code).success && c.listSignupInvites(t).invites.length === 1);
r = c.createAppShortLink(code, mc); ok('sign-up link closed to others', !r.success, r);
ok('no session, no link', !c.createAppShortLink('', 'x').success);
c.revokeSignupInvite(code, t); r = c.createAppShortLink(code, t); ok('cancelled invite is not shared', !r.success, r);
ok('unknown code refused', !c.createAppShortLink('zzz', t).success);
(async () => {
  if (process.env.LIB) {
    const { open, chromium } = require(require('path').resolve(process.env.LIB)), b = await chromium.launch(), url = invite().url;
    const gas = async (n, a) => { try { return JSON.stringify({ v: c[n](...JSON.parse(a)) }); } catch (e) { return JSON.stringify({ e: e.message }); } };
    const p = await open(b, { desktop: true, w: 1300, h: 900, gas, names: Object.keys(c).filter((n) => typeof c[n] === 'function' && !n.endsWith('_')), token: t });
    await p.evaluate(() => { window.__copied = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (x) => { __copied.push(x); return Promise.resolve(); } } }); });
    const copied = async (f, a) => { const n = await p.evaluate(() => __copied.length); await p.evaluate(f, a); await p.waitForFunction((k) => __copied.length > k, n, { timeout: 8000 }).catch(() => {}); return p.evaluate(() => __copied.slice(-1)[0]); };
    r = await copied(() => featCopyAppLink()); ok('page: app link button copies the bare short link', r === L + '1', r);
    r = await copied((u) => { const h = document.getElementById('pageSignupQr') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'pageSignupQr' })); const x = document.createElement('button'); x.dataset.copy = u; h.appendChild(x); x.click(); }, url);
    ok('page: sign-up button copies the short link', /^https:\/\/go\.acecn\.workers\.dev\/L\d+$/.test(r) && r !== L + '1', r);
    r = await copied(() => featCopyPageLink()); ok('page: page link button copies the bare short link', /^https:\/\/go\.acecn\.workers\.dev\/L\d+$/.test(r), r);
    down = true; r = await copied(() => { featState.curPage = 'kpi'; featCopyPageLink(); }); ok('page: full link when ACE Connect is down', /\?s=[a-f0-9]{16}$/.test(r), r);
    ok('page: no script errors', !p.errs.length, p.errs); await b.close();
  }
  console.log(bad ? 'FAILED' : 'all passed'); process.exit(bad);
})();
