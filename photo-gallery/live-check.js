// node live-check.js <folder with PhotoGallery.js> <link>... : read shared links with the real code (needs internet; curl stands in for UrlFetchApp)
const fs = require('fs'), vm = require('vm'), { execFileSync } = require('child_process'), crypto = require('crypto');
const fetch1 = (url, o = {}) => {
  const a = ['-s', '-m', '30', '-D', '/dev/stderr', '-w', '\n%{http_code}|%{content_type}', url]; if (o.followRedirects !== false) a.unshift('-L');
  for (const k in o.payload || {}) a.unshift('--data-urlencode', k + '=' + o.payload[k]);
  const out = execFileSync('curl', a, { maxBuffer: 5e7, stdio: ['ignore', 'pipe', 'ignore'] }).toString(), i = out.lastIndexOf('\n'), [code, type] = out.slice(i + 1).split('|');
  return { getResponseCode: () => +code, getContentText: () => out.slice(0, i), getHeaders: () => ({ 'Content-Type': type }) };
};
const mem = new Map(), c = { console, UrlFetchApp: { fetch: fetch1, fetchAll: (l) => l.map((x) => fetch1(x.url, x)) },
  CacheService: { getScriptCache: () => ({ get: (k) => mem.get(k) ?? null, put: (k, v) => { if (v.length > 1e5) throw new Error('too big ' + v.length); mem.set(k, v); } }) },
  Utilities: { DigestAlgorithm: {}, computeDigest: (_, t) => [...crypto.createHash('sha256').update(t).digest()], base64EncodeWebSafe: (b) => Buffer.from(b).toString('base64url') } };
vm.createContext(c); vm.runInContext(fs.readFileSync(process.argv[2] + '/PhotoGallery.js', 'utf8'), c);
for (const url of process.argv.slice(3)) {
  const link = c.pgParseLink_(url), seen = new Set(), t0 = Date.now(); let n = 0, part, sizes = [], dup = 0;
  do { part = c.pgPart_({ links: [link] }, n++, part && part.gen); part.photos.forEach((p) => { if (seen.has(p[1])) dup++; seen.add(p[1]); }); sizes.push(part.photos.length); if (n === 1) console.log('first part', Date.now() - t0, 'ms', c.pgCount_(part)); } while (part.more && n < 12);
  const p = part && [...seen][0], src = p && 'https://lh3.googleusercontent.com/' + (link.kind === 'album' ? p : 'd/' + p) + '=w360-h360-rw', img = src && fetch1(src);
  console.log(url.slice(-24), 'parts', sizes.join(','), 'dup', dup, 'failed', part.failed, 'image', img && img.getResponseCode(), img && img.getHeaders()['Content-Type'], Date.now() - t0, 'ms');
}
