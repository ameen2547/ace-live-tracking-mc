// ACE_SYS=<published-system> SRV=<dev-harness/real-server/server.js> node share.test.js
const { setup } = require(require('path').resolve(process.env.SRV)); let bad = 0; const ok = (n, c, d) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : JSON.stringify(d)); };
const s = setup(), t = s.login('boss'), P = s.c.PropertiesService.getScriptProperties(), U = 'https://script.google.com/macros/s/X/exec';
s.c.ScriptApp = { getService: () => ({ getUrl: () => U }) };
const n = () => Object.keys(P.getProperties()).filter((k) => k.startsWith('ACE_SHARE_PAGE_')).length, put = (k, e) => P.setProperty('ACE_SHARE_PAGE_' + k, JSON.stringify({ page: 'form', from: k, role: '', account: '', expires: e }));
put('0'.repeat(16), Date.now() - 1); P.setProperty('ACE_SHARE_PAGE_bad', '{'); P.setProperty('OTHER', 'x'); put('1'.repeat(16), Date.now() + 1e9);
const a = s.c.createSharePageShortLink(U + '?page=summary&from=Meen', t), tok = a.shortUrl.split('?s=')[1];
ok('link made', a.success && /^[a-f0-9]{16}$/.test(tok), a); ok('expired and broken removed, valid and other settings kept', n() === 2 && P.getProperty('OTHER') === 'x', n());
ok('link opens', s.c.getSharePageLinkMeta(tok).page === 'summary' && s.c.getSharePageLinkMeta(tok).from === 'Meen');
ok('same link reused', s.c.createSharePageShortLink(U + '?page=summary&from=Meen', t).shortUrl === a.shortUrl && n() === 2); s.c.createSharePageShortLink(U + '?page=kpi&from=Meen', t); ok('other page is a new link', n() === 3);
for (let i = 0; i < 1100; i++) put(String(i).padStart(16, 'a'), Date.now() + 1e8 + i); s.c.createSharePageShortLink(U + '?page=form&from=Z', t); ok('capped at 1000, newest kept', n() === 1000 && s.c.getSharePageLinkMeta(tok), n());
ok('foreign link refused', !s.c.createSharePageShortLink('https://evil.test/?page=form', t).success); console.log(bad ? 'FAILED' : 'all passed'); process.exit(bad);
