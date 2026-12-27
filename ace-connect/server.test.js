// ACE_SYS=<patched published-system> SRV=<dev-harness/real-server/server.js> node server.test.js : real server files, ACE Connect answered by a stand-in
const { setup } = require(require('path').resolve(process.env.SRV));
let bad = 0; const ok = (n, c, d) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : JSON.stringify(d)); };
const s = setup(), c = s.c, t = s.login('boss'), P = c.PropertiesService.getScriptProperties(), U = 'https://script.google.com/macros/s/X/exec', KEY = 'ace_live_good';
c.ScriptApp = { getService: () => ({ getUrl: () => U }) };
let calls = [], down = false, made = 0;
const answer = (code, body) => ({ getResponseCode: () => code, getContentText: () => typeof body === 'string' ? body : JSON.stringify(body) });
const err = (code, name) => answer(code, { success: false, error: { code: name, message: 'x' }, meta: { request_id: 'r' } });
c.UrlFetchApp = { fetch: (url, o) => {
  calls.push({ url, o });
  if (/tinyurl/.test(url)) return answer(200, { data: { tiny_url: 'https://tinyurl.com/abc' } });
  if (down === 'throw') throw new Error('timeout');
  if (down) return answer(503, '<html>');
  const key = o.headers.Authorization.slice(7), b = JSON.parse(o.payload);
  if (key === 'ace_noscope') return err(403, 'FORBIDDEN');
  if (key !== KEY) return err(401, 'INVALID_API_KEY');
  if (Object.keys(b).some((k) => !['url', 'title'].includes(k))) return err(422, 'VALIDATION_ERROR');
  return answer(201, { success: true, data: { short_url: 'https://go.acecn.workers.dev/L' + ++made }, meta: {} });
} };
const share = (q) => c.createSharePageShortLink(U + q, t), settings = (p) => c.saveChatNotificationSettingsImpl_(Object.assign({ enabled: true, useLine: true, lineRecipients: '' }, p), t);
let r = share('?page=summary&from=Meen'); ok('no key at all: the app\'s own link', r.success && r.shortUrl.startsWith(U + '?s=') && !calls.length, r);
P.setProperty('TINYURL_API_TOKEN', 'tiny'); r = share('?page=kpi'); ok('old TinyURL token works until a key is saved', r.shortUrl === 'https://tinyurl.com/abc' && c.chatSummaryShortUrl_() === 'https://tinyurl.com/abc', r);

r = settings({ shortUrlToken: 'tiny2' }); ok('a key of another service is refused', !r.success && /ace_/.test(r.message), r);
r = settings({ shortUrlToken: 'ace_wrong' }); ok('a wrong key is refused and not saved', !r.success && /ไม่ถูกต้อง/.test(r.message) && !P.getProperty('ACE_CONNECT_API_KEY'), r);
r = settings({ shortUrlToken: 'ace_noscope' }); ok('a key without links.create is named as such', !r.success && /links\.create/.test(r.message), r);
ok('the summary link is untouched by refused keys', c.chatSummaryShortUrl_() === 'https://tinyurl.com/abc');
r = settings({ shortUrlToken: KEY }); ok('a good key is saved', r.success && P.getProperty('ACE_CONNECT_API_KEY') === KEY, r);
r = c.getChatNotificationSettings(t); ok('settings say so without the key itself', r.summaryShortLinkConfigured === true && !JSON.stringify(r).includes(KEY), r);
calls = []; ok('LINE summary link is from ACE Connect, made once', c.chatSummaryShortUrl_() === 'https://go.acecn.workers.dev/L1' && !calls.length, calls);

r = share('?page=form&from=Meen&account=boss'); const first = r.shortUrl, sent = JSON.parse(calls[0].o.payload);
ok('shared page is shortened', r.success && first === 'https://go.acecn.workers.dev/L2', r);
ok('only the opaque link and the page name are sent', /\?s=[a-f0-9]{16}$/.test(sent.url) && sent.title === 'ACE LIVE: form' && !/Meen|boss/.test(calls[0].o.payload), sent);
ok('same page again: same link, no new call', share('?page=form&from=Meen&account=boss').shortUrl === first && calls.length === 1);
ok('the link still opens the page', c.getSharePageLinkMeta(sent.url.split('?s=')[1]).page === 'form');
for (const d of [true, 'throw']) { down = d; r = share('?page=form&from=' + d); ok('ACE Connect down (' + d + '): TinyURL is used', r.success && r.shortUrl === 'https://tinyurl.com/abc', r); }
P.deleteProperty('TINYURL_API_TOKEN'); r = share('?page=form&from=Z'); ok('and without TinyURL the app\'s own link', r.success && r.shortUrl.startsWith(U + '?s='), r);
down = false; r = share('?page=form&from=Z'); ok('shortened again once it is back', r.shortUrl.startsWith('https://go.acecn.workers.dev/'), r);
r = settings({ clearShortUrlToken: true, useLine: false }); ok('key can be removed', r.success && !P.getProperty('ACE_CONNECT_API_KEY'), r);
r = settings({}); ok('LINE asks for a key', !r.success && /ACE Connect/.test(r.message), r);
console.log(bad ? 'FAILED' : 'all passed'); process.exit(bad);
