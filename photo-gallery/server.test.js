// SERVER=<dev-harness real-server/server.js reading the patched folder> node server.test.js : the real server files on in-memory sheets
const { setup } = require(require('path').resolve(process.env.SERVER)), assert = require('node:assert/strict'), s = setup(), c = s.c;
const F = (id) => 'https://drive.google.com/drive/folders/' + id + '?usp=sharing', P = 'https://photos.app.goo.gl/';
const data = { folders: { folderBig001: { title: '2569-12-24 New year', photos: 130 }, folderMain01: { title: 'ACE 2026', photos: 2, folders: [['folderSubA01', '2026-11-05 Live day'], ['folderSubB01', 'No date']] }, folderSubA01: { title: 'x', photos: 5 }, folderSubB01: { title: 'y', photos: 0 } },
  albums: { [P + 'big']: { id: 'ALB1', title: 'Company trip', photos: 635, video: true } } };
const calls = require('./fake-google')(c, data), plain = (x) => JSON.parse(JSON.stringify(x)), call = (n, ...a) => { c.pgFolders_ = {}; return plain(c[n](...a)); };
const boss = s.login('boss'), mint = s.login('mint'), opal = s.login('opal');
// Who may do what
for (const t of [mint, opal, 'x'.repeat(64), '']) for (const [n, a] of [['savePhotoAlbum', [{ urls: F('folderBig001') }]], ['deletePhotoAlbum', ['x']], ['refreshPhotoGallery', []], ['setPhotoCover', ['x', 0, '', '']], ['setPhotoPublicLink', ['x', true]]]) assert.equal(call(n, ...a, t).success, false, n + ' is for the super admin');
for (const [n, a] of [['getPhotoGallery', []], ['getPhotoPart', ['x', 0, '']], ['getPhotoCards', [['x']]], ['getPhotoFiles', ['x', [[0, 'x']], '']], ['recordPhotoUse', ['x', 0]], ['getPhotoPublicLink', ['x']]]) assert.equal(call(n, ...a, 'x'.repeat(64)).success, false, n + ' needs a login');
assert.equal(calls.length, 0, 'nothing is asked of Google for a refused call'); assert.ok(!s.sheets.Photo_Gallery);
assert.deepEqual(call('getPhotoGallery', mint).albums, []);
// Links
for (const u of ['', 'http://drive.google.com/drive/folders/folderBig001', 'https://evil.example/drive.google.com/drive/folders/folderBig001', 'https://drive.google.com.evil.example/drive/folders/folderBig001', 'https://photos.app.goo.gl.evil.example/x', 'javascript:alert(1)', 'https://docs.google.com/document/d/abc', F('folderPrivate')])
  assert.equal(call('savePhotoAlbum', { urls: u }, boss).success, false, u);
assert.ok(calls.every((u) => /^https:\/\/(drive|photos)\.google\.com\/|^https:\/\/photos\.app\.goo\.gl\//.test(u)), 'only Google is asked'); assert.ok(!s.sheets.Photo_Gallery);
// Three albums
const a = call('savePhotoAlbum', { urls: F('folderBig001') }, boss); assert.equal(a.success, true, a.message); assert.equal(a.title, 'New year');
const b = call('savePhotoAlbum', { urls: P + 'big\n' + F('folderSubA01'), title: '=IMAGE("x")', date: '2026-10-01', category: 'Trip' }, boss); assert.equal(b.success, true, b.message);
assert.match(s.sheets.Photo_Gallery.rows[2][1], /^'=/, 'no formula in the sheet');
const m = call('savePhotoAlbum', { urls: F('folderMain01'), split: true }, boss); assert.equal(m.success, true, m.message);
assert.equal(call('savePhotoAlbum', { urls: P + 'big', split: true }, boss).success, false);
let g = call('getPhotoGallery', mint);
assert.deepEqual(g.albums.map((x) => [x.title, x.date, x.category]), [['New year', '2026-12-24', ''], ['Live day', '2026-11-05', 'ACE 2026'], ['=IMAGE("x")', '2026-10-01', 'Trip'], ['ACE 2026', '', 'ACE 2026'], ['No date', '', 'ACE 2026']]);
assert.equal(g.canManage, false); assert.ok(!('sources' in g) && !/folders\/|goo\.gl/.test(JSON.stringify(g)), 'links stay on the server');
assert.ok(g.albums.every((x) => /^[a-z]{20}$/.test(x.key) && x.stale)); assert.equal(new Set(g.albums.map((x) => x.key)).size, 5);
assert.equal(call('getPhotoGallery', boss).sources.length, 3);
// Part by part, nothing twice, nothing missing, videos and other files left out
const read = (id) => { let n = 0, gen = '', all = [], r, sizes = []; do { r = call('getPhotoPart', id, n++, gen, mint); assert.equal(r.success, true, r.message); gen = r.gen; all = all.concat(r.photos); sizes.push(r.photos.length); } while (r.more); assert.equal(new Set(all.map((x) => x[1])).size, all.length, 'no picture twice'); assert.equal(r.count, all.length); return [all.length, sizes, r]; };
assert.deepEqual(read(a.id).slice(0, 2), [130, [60, 60, 10]]);
assert.equal(call('getPhotoPart', a.id, 0, '', mint).count, 130, 'the total is known after the first part');
const two = read(b.id); assert.equal(two[0], 632 + 5); assert.ok(two[1].every((n) => n <= 60));
const before = calls.length; read(a.id); read(b.id); assert.equal(calls.length, before, 'read again from the cache');
assert.equal(call('getPhotoPart', 'nope', 0, '', mint).success, false); assert.equal(call('getPhotoPart', a.id, -1, '', mint).success, false);
// Covers
const ids = g.albums.map((x) => x.id), cards = Object.assign(call('getPhotoCards', ids.slice(0, 4), mint).cards, call('getPhotoCards', ids.slice(4), mint).cards);
assert.deepEqual(ids.map((i) => cards[i].count), [130, 5, cards[ids[2]].count, 2, 0]); assert.equal(cards[ids[4]].cover, null);
g = call('getPhotoGallery', mint); assert.ok(g.albums.every((x) => !x.stale)); assert.equal(g.albums[0].cover[0], 'd'); assert.equal(g.albums[2].cover[0], 'p');
// The person's album is closed at Google: the others stay, this one says so
delete data.folders.folderBig001; assert.equal(call('refreshPhotoGallery', boss).success, true);
const gone = call('getPhotoPart', a.id, 0, '', mint); assert.equal(gone.success, false); assert.match(gone.message, /ปิดการแชร์/);
data.folders.folderBig001 = { title: 'New year', photos: 131 };
// Views and downloads: one view per person in 30 minutes
const card = (id, t) => call('getPhotoGallery', t || mint).albums.find((x) => x.id === id);
call('recordPhotoUse', b.id, 0, mint); call('recordPhotoUse', b.id, 0, mint); call('recordPhotoUse', b.id, 0, opal); call('recordPhotoUse', b.id, 7, mint); call('recordPhotoUse', b.id, 1e9, mint);
assert.deepEqual([card(b.id).views, card(b.id).downloads], [2, 507]);
// Cover: only a picture of the album, kept when the covers are read again
const p1 = call('getPhotoPart', b.id, 1, '', mint), pic = p1.photos[5];
assert.equal(call('setPhotoCover', b.id, 1, p1.gen, 'notInAlbum', boss).success, false);
assert.deepEqual(call('setPhotoCover', b.id, 1, p1.gen, pic[1], boss).cover, [pic[0], pic[1]]);
call('refreshPhotoGallery', boss); call('getPhotoCards', [b.id], mint); assert.deepEqual([card(b.id).cover, card(b.id).pinned, card(b.id).views], [[pic[0], pic[1]], true, 2]);
assert.equal(call('setPhotoCover', b.id, 0, '', '', boss).pinned, false); assert.notDeepEqual(card(b.id).cover, [pic[0], pic[1]]);
// Files: only pictures of the album, at most four, and one that Google refuses is left out
let part0 = call('getPhotoPart', b.id, 0, '', mint), want = part0.photos.slice(0, 6).map((x) => [0, x[1]]);
assert.equal(Object.keys(call('getPhotoFiles', b.id, want, part0.gen, mint).files).length, 4); data.noDownload = part0.photos[1][1] + '=d';
assert.equal(Object.keys(call('getPhotoFiles', b.id, want, part0.gen, mint).files).length, 3); delete data.noDownload;
const n0 = calls.length; assert.equal(call('getPhotoFiles', b.id, [[0, 'someoneElsesFile1']], part0.gen, mint).success, false); assert.equal(calls.length, n0);
// Public link: closed for everyone until the super admin opens it, one album only, dead for good once closed
c.ScriptApp = { getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/TEST/exec' }) };
assert.equal(call('getPhotoPublicLink', b.id, mint).url, ''); assert.equal(call('getPublicAlbum', '', 0, '').success, false);
const pub = call('setPhotoPublicLink', b.id, true, boss), tk = pub.url.split('album=')[1]; assert.match(tk, /^[a-f0-9]{32}$/); assert.equal(call('setPhotoPublicLink', b.id, true, boss).url, pub.url);
const open1 = call('getPublicAlbum', tk, 0, ''); assert.equal(open1.photos.length, 60); assert.deepEqual(Object.keys(open1).sort(), ['date', 'gen', 'more', 'photos', 'success', 'title']); assert.equal(call('getPublicAlbum', tk, 1, open1.gen).photos.length, 60);
assert.equal(call('getPhotoPublicLink', b.id, mint).url, pub.url); for (const x of [tk.slice(1), tk + '0', b.id, '%', null]) assert.equal(call('getPublicAlbum', x, 0, '').success, false);
assert.equal(call('setPhotoPublicLink', b.id, false, boss).url, ''); assert.equal(call('getPublicAlbum', tk, 0, '').success, false);
// An album only for the super admin
assert.equal(call('savePhotoAlbum', { id: b.id, urls: P + 'big', title: 'Secret', closed: true }, boss).success, true);
assert.equal(card(b.id), undefined); assert.equal(card(b.id, boss).title, 'Secret');
for (const [n, x] of [['getPhotoPart', [b.id, 0, '']], ['getPhotoFiles', [b.id, want, part0.gen]], ['getPhotoPublicLink', [b.id]], ['recordPhotoUse', [b.id, 1]]]) assert.equal(call(n, ...x, mint).success, false, n);
assert.deepEqual(call('getPhotoCards', [b.id], mint).cards, {});
assert.equal(call('savePhotoAlbum', { id: b.id, urls: P + 'big', title: 'Trip' }, boss).success, true); assert.ok(card(b.id));
assert.equal(call('savePhotoAlbum', { urls: F('folderSubA01'), split: true }, boss).success, false, 'one main folder');
// Sheets of the first version, one column shorter
s.sheets.Photo_Gallery.rows.forEach((x) => { x.length = Math.min(x.length, 8); }); s.sheets.Photo_Gallery_Cards.rows.forEach((x) => { x.length = Math.min(x.length, 5); });
assert.equal(call('getPhotoGallery', mint).albums.length, 5); call('recordPhotoUse', b.id, 1, mint); assert.equal(card(b.id).downloads, 1); assert.equal(s.sheets.Photo_Gallery_Cards.rows[0].length, 8);
// Change and delete
assert.equal(call('savePhotoAlbum', { id: a.id, urls: F('folderBig001'), title: 'Party', date: 'x' }, boss).success, true); assert.equal(call('savePhotoAlbum', { id: 'nope', urls: F('folderBig001') }, boss).success, false);
g = call('getPhotoGallery', boss); assert.equal(g.albums.find((x) => x.id === a.id).title, 'Party'); assert.equal(g.sources.length, 3);
assert.equal(call('deletePhotoAlbum', m.id, boss).success, true); assert.equal(call('getPhotoGallery', mint).albums.length, 2);
assert.ok(['PHOTO_ALBUM_ADD', 'PHOTO_ALBUM_UPDATE', 'PHOTO_ALBUM_DELETE', 'PHOTO_PUBLIC_ON', 'PHOTO_PUBLIC_OFF', 'PHOTO_COVER_SET'].every((x) => s.actions().includes(x)), 'audit log');
// Seen as another user: reading works, changing does not
const view = s.view(boss, 'mint'), vt = view.sessionToken || view.token || boss;
assert.equal(plain(c.viewAsCall('getPhotoGallery', [vt], vt)).canManage, false); assert.throws(() => { const r = plain(c.viewAsCall('deletePhotoAlbum', [a.id, vt], vt)); if (r.success === false) throw new Error(r.message); });
// Share link of an album: the existing rule for page names lets it through, and nothing else
assert.match('photoAlbum' + g.albums[0].key, /^[A-Za-z]{2,30}$/);
console.log('server tests passed');
