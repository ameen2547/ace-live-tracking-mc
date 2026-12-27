// node retry.js <published-system folder>: after apply.js. A call to ACE Connect that gets no usable answer is made once more, and the message says why it failed.
// Writes nothing when any anchor is missing.
const fs = require('fs'), path = require('path');
const dir = process.argv[2], BUILD = '2026-12-27-connectretry', out = {};
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
// each [old, new] must be there exactly once
const change = (f, edits) => {
  const raw = read(f), crlf = raw.includes('\r\n');
  const next = edits.reduce((s, [a, b]) => {
    const n = s.split(a).length - 1;
    if (n !== 1) throw new Error(f + ': anchor found ' + n + ' times, expected 1: ' + a.slice(0, 90));
    return s.split(a).join(b);
  }, raw.replace(/\r\n/g, '\n'));
  out[f] = crlf ? next.replace(/\n/g, '\r\n') : next;
};
const old = read('AppUpdate.js').match(/APP_BUILD_ = '([^']+)'/)[1], deploy = +read('Index.html').match(/ACE_WEB_DEPLOY = (\d+)/)[1];
if (!read('รหัส.js').includes('function aceConnectShorten_(')) throw new Error('run apply.js first');

change('รหัส.js', [
  ["  var headers = { Authorization:'Bearer ' + key, Accept:'application/json' }, response, body = {};\n  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;\n",
   "  /* Always sent, so that the second try below cannot make a second link. */\n  var headers = { Authorization:'Bearer ' + key, Accept:'application/json', 'Idempotency-Key':idempotencyKey || Utilities.getUuid() };\n  var response, body, why = '';\n"],
  [`  try {
    response = UrlFetchApp.fetch('https://go.acecn.workers.dev/api/v1/links', {
      method:'post', contentType:'application/json', muteHttpExceptions:true, timeoutSeconds:10,
      headers:headers, payload:JSON.stringify({ url:longUrl, title:title })
    });
    body = JSON.parse(response.getContentText() || '{}') || {};
  } catch (err) {
    console.warn('ACE Connect: ' + (err.message || err));
    throw new Error('ติดต่อ ACE Connect ไม่ได้ กรุณาลองใหม่อีกครั้ง');
  }
`, `  for (var attempt = 1; attempt <= 2 && !body; attempt++) {
    response = null;
    try {
      response = UrlFetchApp.fetch('https://go.acecn.workers.dev/api/v1/links', {
        method:'post', contentType:'application/json', muteHttpExceptions:true, timeoutSeconds:attempt * 10,
        headers:headers, payload:JSON.stringify({ url:longUrl, title:title })
      });
      body = JSON.parse(response.getContentText());
    } catch (err) {
      /* No answer at all, or a page that is not from the API (for example a Cloudflare error page). */
      why = response
        ? 'HTTP ' + response.getResponseCode() + ' ' + String(response.getContentText() || '').replace(/<(style|script)[\\s\\S]*?<\\/\\1>|<[^>]*>/gi, ' ').replace(/\\s+/g, ' ').trim()
        : String(err.message || err);
      why = why.split(key).join('***').slice(0, 160);
      console.warn('ACE Connect, try ' + attempt + ': ' + why);
    }
  }
  if (!body) throw new Error('ติดต่อ ACE Connect ไม่ได้ กรุณาลองใหม่อีกครั้ง (' + why + ')');
`]
]);
change('Index.html', [
  ["ACE_APP_BUILD = '" + old + "'", "ACE_APP_BUILD = '" + BUILD + "'"],
  ['ACE_WEB_DEPLOY = ' + deploy, 'ACE_WEB_DEPLOY = ' + (deploy + 1)]
]);
change('AppUpdate.js', [
  ["APP_BUILD_ = '" + old + "'", "APP_BUILD_ = '" + BUILD + "'"],
  ['var APP_CHANGELOG_ = [\n', "var APP_CHANGELOG_ = [\n  { build: '" + BUILD + "', date: '2026-12-27', items: ['เชื่อมต่อ ACE Connect ซ้ำให้เองเมื่อครั้งแรกไม่ตอบ และบอกสาเหตุถ้ายังไม่ได้'] },\n"]
]);
for (const f in out) fs.writeFileSync(path.join(dir, f), out[f]);
console.log('old build ' + old + ', new deploy number ' + (deploy + 1) + '; changed: ' + Object.keys(out).join(', '));
