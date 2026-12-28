// Google's pages as PhotoGallery.js reads them, for the tests. DATA: folders { id: { title, photos: n, folders: [[id, name]] } }, albums { url: { id, title, photos: n } }.
module.exports = (c, data) => {
  const crypto = require('crypto'), calls = [];
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const res = (code, body, type) => ({ getResponseCode: () => code, getContentText: () => body, getHeaders: () => ({ 'Content-Type': type || 'text/html' }) });
  const items = (a, from) => Array.from({ length: Math.min(300, a.photos - from) }, (_, i) => ['m' + (from + i), ['https://lh3.googleusercontent.com/pw/' + a.id + '-' + (from + i), 1600, 1200], 0, i === 3 && a.video ? { 76647426: [1] } : {}]);
  const answer = (url, o) => {
    calls.push(url);
    let m = url.match(/embeddedfolderview\?id=([\w-]+)/);
    if (m) {
      const f = data.folders[m[1]]; if (!f) return res(302, '');
      const entry = (id, name, href, icon) => '<div class="flip-entry" id="entry-' + id + '"><a href="' + href + '"><img src="https://drive-thirdparty.googleusercontent.com/16/type/' + icon + '"><div class="flip-entry-title">' + esc(name) + '</div></a></div>';
      return res(200, '<title>' + esc(f.title) + '</title><div class="flip-entries">' + (f.folders || []).map((x) => entry(x[0], x[1], 'https://drive.google.com/drive/folders/' + x[0], 'application/vnd.google-apps.folder')).join('') +
        Array.from({ length: f.photos || 0 }, (_, i) => entry(m[1] + '_' + String(i).padStart(4, '0'), 'IMG_' + i + '.jpg', 'https://drive.google.com/file/d/x/view', 'image/jpeg')).join('') + entry('notapicture1', 'list.pdf', 'https://drive.google.com/file/d/y/view', 'application/pdf') + '</div>');
    }
    if (url.includes('batchexecute')) {
      const q = JSON.parse(JSON.parse(o.payload['f.req'])[0][0][1]), a = Object.values(data.albums).find((x) => x.id === q[0]), from = +q[1].slice(1);
      return res(200, ")]}'\n\n" + JSON.stringify([['wrb.fr', 'snAcKc', JSON.stringify([null, items(a, from), from + 300 < a.photos ? 't' + (from + 300) : ''])]]));
    }
    if (data.albums[url]) {
      const a = data.albums[url];
      return res(200, "<script>AF_initDataCallback({key: 'ds:0', data:[1], sideChannel: {}});</script><script>AF_initDataCallback({key: 'ds:1', data:" + JSON.stringify([null, items(a, 0), a.photos > 300 ? 't300' : '', [a.id, a.title]]) + ', sideChannel: {}});</script><a href="https://photos.google.com/share/' + a.id + '?key=KEY1">');
    }
    if (/^https:\/\/(drive\.usercontent\.google\.com\/download|lh3\.googleusercontent\.com\/.+=d$)/.test(url)) {
      const bad = data.noDownload && url.includes(data.noDownload), type = bad ? 'text/html' : 'image/jpeg';
      return Object.assign(res(200, ''), { getBlob: () => ({ getContentType: () => type, getName: () => 'photo.jpg', getBytes: () => Array.from(Buffer.from('JPEG ' + url)) }) });
    }
    return res(404, '');
  };
  c.UrlFetchApp = { fetch: (u, o) => answer(u, o || {}), fetchAll: (l) => l.map((q) => answer(q.url, q)) };
  c.Utilities.formatDate = (d, _z, f) => (f === 'yyyy-MM-dd' ? new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10) : new Date(d.getTime() + 7 * 3600e3).toISOString().replace('T', ' ').slice(0, 19));
  c.Utilities.computeDigest = (_a, t) => Array.from(new Int8Array(crypto.createHash('sha256').update(String(t)).digest())); // Apps Script gives signed bytes
  c.Utilities.base64Encode = (v) => Buffer.from(v).toString('base64');
  c.Utilities.base64EncodeWebSafe = (v) => Buffer.from(v).toString('base64url');
  // The in-memory sheets of the harness only read; the gallery also writes.
  const ss = c.SpreadsheetApp.openById(), fix = (sh, name) => {
    if (sh.fixed) return sh; sh.fixed = true; sh.getName = () => name; const get = sh.getRange;
    sh.getRange = (r, k, h = 1, w = 1) => { const g = get(r, k, h, w); g.setNumberFormat = () => g; g.setValues = (v) => { v.forEach((row, i) => { while (sh.rows.length < r + i) sh.rows.push([]); row.forEach((x, j) => { sh.rows[r - 1 + i][k - 1 + j] = x; }); }); return g; }; return g; };
    sh.deleteRow = (r) => sh.rows.splice(r - 1, 1); return sh;
  };
  const old = ss.insertSheet, find = ss.getSheetByName; ss.insertSheet = (n) => fix(old(n), n); ss.getSheetByName = (n) => { const sh = find(n); return sh && /^Photo_/.test(n) ? fix(sh, n) : sh; };
  return calls;
};
