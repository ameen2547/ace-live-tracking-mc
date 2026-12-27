// ACE_SYS=<published-system after apply.js and retry.js> SRV=test-server.js node retry.test.js
const { setup } = require(require('path').resolve(process.env.SRV));
let bad = 0; const ok = (n, c, d) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : JSON.stringify(d)); };
const c = setup().c; let plan = [], calls = [];
c.UrlFetchApp = { fetch: (u, o) => { calls.push(o); const p = plan.shift(); if (typeof p === 'string') throw new Error(p); return { getResponseCode: () => p[0], getContentText: () => p[1] }; } };
const good = [201, '{"success":true,"data":{"short_url":"https://go.acecn.workers.dev/a"}}'], html = [403, '<html><style>a{b}</style><b>error code: 1010</b></html>'];
const run = (...p) => { plan = p; calls = []; try { return c.aceConnectShorten_('ace_secret', 'https://x.test/', 't'); } catch (e) { return 'ERR ' + e.message; } };
let r = run('Timeout', good); ok('no answer, then fine', /\/a$/.test(r) && calls.length === 2, r);
ok('both tries carry the same Idempotency-Key', calls[0].headers['Idempotency-Key'].length >= 8 && calls[0].headers['Idempotency-Key'] === calls[1].headers['Idempotency-Key']);
r = run(html, html); ok('error page: code and text are shown', /HTTP 403 error code: 1010/.test(r) && calls.length === 2, r);
r = run('x ace_secret', 'x ace_secret'); ok('the key is never shown', /\*\*\*/.test(r) && !/ace_secret/.test(r), r);
r = run([401, '{"success":false,"error":{"code":"INVALID_API_KEY"}}']); ok('a wrong key is not tried again', /ไม่ถูกต้อง/.test(r) && calls.length === 1, r);
console.log(bad ? 'FAILED' : 'all passed'); process.exit(bad);
