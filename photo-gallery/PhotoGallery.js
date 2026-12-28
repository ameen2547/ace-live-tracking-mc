/* ===== Photo gallery (page: block.html) =====
 * Albums are links to Google Drive folders / pictures or shared Google Photos albums. The pictures stay where they are; the
 * sheet Photo_Gallery holds the links and Photo_Gallery_Cards the cover and number of pictures, so the first screen needs no Google page.
 *
 * Everything is read WITHOUT signing in (UrlFetchApp only, never DriveApp): a link that is not shared with "anyone with the link"
 * cannot be added, and the gallery can never show a private folder of the account this script runs as.
 * Google has no official API for either page. If one of them changes, pgFolderRead_ (Drive) or pgAlbum* (Google Photos) needs an update.
 *
 * Pictures are read in parts of about PG_PART_. A part remembers where the next one starts (script cache).
 */
var PG_SHEET_ = 'Photo_Gallery';
var PG_HEAD_ = ['ID', 'Title', 'Date', 'Category', 'Links', 'Subfolders', 'Updated By', 'Updated At', 'Seen By'];
var PG_CARD_SHEET_ = 'Photo_Gallery_Cards';
var PG_CARD_HEAD_ = ['Album', 'Cover', 'Photos', 'More', 'Checked At', 'Views', 'Downloads', 'Pinned Cover'];
var PG_PUBLIC_SHEET_ = 'Photo_Gallery_Public';
var PG_PUBLIC_HEAD_ = ['Token', 'Album', 'Short Link', 'Opened By', 'Opened At'];
var PG_MAX_FILE_ = 25 * 1024 * 1024; // an answer of Apps Script holds about 50 MB, and base64 adds a third
var PG_PART_ = 60;
var PG_FRESH_S_ = 1800; // the first part and the list of subfolders are read again after 30 minutes
var PG_KEEP_S_ = 21600;
var PG_MAX_PART_ = 400;
var PG_BUDGET_MS_ = 20000;
var PG_VIDEO_KEY_ = '76647426';

function pgText_(v) { return String(v == null ? '' : v).trim(); }
/** Text saved with sheetText_: without the apostrophe that keeps a sheet from reading it as a formula. */
function pgSaved_(v) { return pgText_(v).replace(/^'(?=[=+\-@])/, ''); }
function pgHash_(text) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text)).replace(/[^A-Za-z0-9]/g, '').slice(0, 32);
}

/** { kind: 'folder' | 'file' | 'album', id | url, key } or null when the link is of another kind. */
function pgParseLink_(value) {
  var url = pgText_(value), m;
  if (url.length > 1000) return null;
  if (/^https:\/\/photos\.app\.goo\.gl\/[\w-]+\/?(\?[^\s#]*)?$/.test(url) || /^https:\/\/photos\.google\.com\/(u\/\d+\/)?share\/[\w-]+\/?\?[^\s#]*key=[\w-]+[^\s#]*$/.test(url)) return { kind: 'album', url: url };
  if (!/^https:\/\/drive\.google\.com\//.test(url)) return null;
  // Links of older folders carry a resourcekey; without it Drive refuses them.
  var key = (url.match(/[?&]resourcekey=([\w-]+)/) || [])[1] || '';
  if ((m = url.match(/\/folders\/([\w-]{10,})/))) return { kind: 'folder', id: m[1], key: key };
  if ((m = url.match(/\/file\/d\/([\w-]{10,})/) || url.match(/\/(?:open|uc)\?(?:[^#]*&)?id=([\w-]{10,})/))) return { kind: 'file', id: m[1], key: key };
  return null;
}

/* ---- Google Drive ---- */
function pgFolderRequest_(link) {
  return { url: 'https://drive.google.com/embeddedfolderview?id=' + link.id + (link.key ? '&resourcekey=' + link.key : ''), followRedirects: false, muteHttpExceptions: true, timeoutSeconds: 20 };
}
/** What a shared folder holds: { title, photos: [[id, name]], folders: [[id, name, link]] }, or null when it cannot be opened. */
function pgFolderRead_(response) {
  if (!response || response.getResponseCode() !== 200) return null;
  var html = response.getContentText();
  if (html.indexOf('flip-entries') < 0) return null;
  var text = function (v) { return pgText_(String(v || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0*39;/g, "'").replace(/&amp;/g, '&')); };
  var out = { title: text((html.match(/<title>([^<]*)<\/title>/) || [])[1]), photos: [], folders: [] };
  html.split('<div class="flip-entry" id="entry-').slice(1).forEach(function (part) {
    var id = (part.match(/^([\w-]{10,})"/) || [])[1], name = text((part.match(/class="flip-entry-title">([^<]*)</) || [])[1]), href = text((part.match(/href="([^"]*)"/) || [])[1]);
    if (!id) return;
    if (/\/drive\/folders\//.test(href)) { var sub = pgParseLink_(href); if (sub) out.folders.push([sub.id, name, sub]); }
    else if (/\/type\/image\//.test(part)) out.photos.push([id, name]);
  });
  return out;
}
/** Folders already read in this call, by id. Several are asked for at the same time. */
var pgFolders_ = {};
function pgFolderMany_(links) {
  var ask = links.filter(function (l, i) { return !(l.id in pgFolders_) && links.map(function (x) { return x.id; }).indexOf(l.id) === i; }).slice(0, 20);
  if (!ask.length) return;
  UrlFetchApp.fetchAll(ask.map(pgFolderRequest_)).forEach(function (r, i) { pgFolders_[ask[i].id] = pgFolderRead_(r); });
}
function pgFolder_(link) {
  if (!(link.id in pgFolders_)) { var q = pgFolderRequest_(link); pgFolders_[link.id] = pgFolderRead_(UrlFetchApp.fetch(q.url, q)); }
  return pgFolders_[link.id];
}
function pgIsPicture_(link) {
  var r = UrlFetchApp.fetch('https://drive.google.com/thumbnail?id=' + link.id + '&sz=w64' + (link.key ? '&resourcekey=' + link.key : ''), { muteHttpExceptions: true, timeoutSeconds: 15 });
  return r.getResponseCode() === 200 && /^image\//i.test(String(r.getHeaders()['Content-Type'] || ''));
}

/* ---- Google Photos ---- */
function pgAlbumItems_(data) {
  var out = [];
  (data && Array.isArray(data[1]) ? data[1] : []).forEach(function (item) {
    var url = Array.isArray(item) && Array.isArray(item[1]) ? String(item[1][0] || '') : '', m = url.match(/^https:\/\/lh3\.googleusercontent\.com\/([\w\/-]+)$/);
    var extra = Array.isArray(item) ? item[item.length - 1] : null;
    if (m && !(extra && typeof extra === 'object' && Object.prototype.hasOwnProperty.call(extra, PG_VIDEO_KEY_))) out.push(['p', m[1], '']);
  });
  return out;
}
/** Start of a shared album: { title, id, key, items, token }, or null when it cannot be opened. */
function pgAlbumFirst_(url) {
  var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, timeoutSeconds: 25 });
  if (r.getResponseCode() !== 200) return null;
  var html = r.getContentText(), data = null, at = 0;
  while (!data && (at = html.indexOf('AF_initDataCallback(', at)) >= 0) {
    var end = html.indexOf('</script>', at), block = html.slice(at, end < 0 ? html.length : end), from = block.indexOf('data:'), to = block.lastIndexOf(', sideChannel');
    at += 20;
    if (from < 0 || to < from) continue;
    try {
      var x = JSON.parse(block.slice(from + 5, to));
      if (Array.isArray(x) && Array.isArray(x[3]) && typeof x[3][0] === 'string' && (Array.isArray(x[1]) || x[1] === null)) data = x;
    } catch (e) {}
  }
  if (!data) return null;
  var link = html.match(/https:\/\/photos\.google\.com\/share\/([\w-]+)\?key=([\w-]+)/) || [];
  return { title: pgText_(data[3][1]), id: link[1] || '', key: link[2] || '', items: pgAlbumItems_(data), token: pgText_(data[2]) };
}
function pgAlbumNext_(id, key, token) {
  var r = UrlFetchApp.fetch('https://photos.google.com/_/PhotosUi/data/batchexecute', { method: 'post', muteHttpExceptions: true, timeoutSeconds: 25,
    payload: { 'f.req': JSON.stringify([[['snAcKc', JSON.stringify([id, token, null, key]), null, 'generic']]]) } });
  if (r.getResponseCode() !== 200) throw new Error('Google Photos HTTP ' + r.getResponseCode());
  var row = JSON.parse(r.getContentText().replace(/^\)\]\}'\s*/, '')).filter(function (x) { return x && x[1] === 'snAcKc'; })[0];
  if (!row || !row[2]) throw new Error('Google Photos: no album data');
  var data = JSON.parse(row[2]);
  return { items: pgAlbumItems_(data), token: pgText_(data[2]) };
}

/* ---- reading an album part by part ---- */
/**
 * queue: links still to read, changed in place. Items keep their own position (skip, token) and, once known, what is left (left).
 * Returns { photos: [[kind, id, name]], failed }. One broken link does not hide the pictures of the others.
 */
function pgScan_(queue) {
  var photos = [], failed = 0, started = Date.now();
  while (queue.length && photos.length < PG_PART_ && Date.now() - started < PG_BUDGET_MS_) {
    var item = queue[0];
    try {
      if (item.kind === 'file') { photos.push(['d', item.id, '']); queue.shift(); }
      else if (item.kind === 'folder') {
        if (queue.length > 1) pgFolderMany_(queue.filter(function (q) { return q.kind === 'folder'; }).slice(0, 6));
        var f = pgFolder_(item);
        if (!f) throw new Error('Drive folder not readable');
        var at = item.skip || 0, end = at + PG_PART_ - photos.length;
        f.photos.slice(at, end).forEach(function (p) { photos.push(['d', p[0], p[1]]); });
        if (!at && !item.flat) Array.prototype.splice.apply(queue, [1, 0].concat(f.folders.map(function (s) { return s[2]; })));
        if (end < f.photos.length) { item.skip = end; item.left = f.photos.length - end; } else queue.shift();
      } else {
        // Google sends about 300 pictures at a time: the ones that do not fit wait in the item.
        if (!item.wait || !item.wait.length) {
          var part = item.token ? pgAlbumNext_(item.id, item.key, item.token) : pgAlbumFirst_(item.url);
          if (!part) throw new Error('Google Photos album not readable');
          if (!item.token) { item.id = part.id; item.key = part.key; }
          if (part.token && (part.token === item.token || !item.id || !item.key)) { failed++; part.token = ''; }
          item.token = part.token; item.wait = part.items.map(function (p) { return p[1]; });
        }
        item.wait.splice(0, PG_PART_ - photos.length).forEach(function (id) { photos.push(['p', id, '']); });
        item.left = item.wait.length;
        if (!item.left && !item.token) queue.shift();
      }
    } catch (e) { console.warn('Photo gallery: ' + (e.message || e)); failed++; queue.shift(); }
  }
  return { photos: photos, failed: failed };
}

function pgCacheGet_(key) { try { return JSON.parse(CacheService.getScriptCache().get(key) || 'null'); } catch (e) { return null; } }
function pgCachePut_(key, value, seconds) { try { CacheService.getScriptCache().put(key, JSON.stringify(value), seconds); } catch (e) {} } // over 100 KB: read again next time

/**
 * Part n of an album: { gen, photos, failed, next, total, more }. gen names one reading of the album; asking for the next part with it
 * goes on where that reading stopped, also when a newer reading has started since.
 */
function pgPart_(album, n, gen) {
  var base = 'pg1_' + pgHash_(JSON.stringify(album.links)) + '_';
  gen = /^\d{10,16}$/.test(String(gen || '')) ? String(gen) : '';
  if (!gen) { gen = String(pgCacheGet_(base + 'now') || ''); }
  if (!gen) gen = String(Date.now());
  var from = n, got = null;
  while (from >= 0 && !(got = pgCacheGet_(base + gen + '_' + from))) from--;
  for (var i = from + 1; i <= n; i++) {
    var queue = got ? got.next : JSON.parse(JSON.stringify(album.links)), before = got ? got.total : 0;
    if (got && !queue.length) return { gen: gen, photos: [], failed: 0, next: [], total: before, more: false };
    var scan = pgScan_(queue);
    got = { gen: gen, photos: scan.photos, failed: scan.failed, next: queue, total: before + scan.photos.length, more: queue.length > 0 };
    pgCachePut_(base + gen + '_' + i, got, scan.failed ? 60 : PG_KEEP_S_);
    if (!i && !scan.failed) pgCachePut_(base + 'now', gen, PG_FRESH_S_);
  }
  return got;
}
/** Pictures in the whole album as far as known, and whether there may be more than that. */
function pgCount_(part) {
  var left = 0, open = false;
  part.next.forEach(function (q) { if (q.kind === 'file') left++; else { left += q.left || 0; if (!q.left || q.token) open = true; } });
  return { count: part.total + left, more: open };
}

/* ---- the sheets ---- */
function pgDate_(v) {
  var t = v && typeof v.getTime === 'function' ? Utilities.formatDate(v, 'Asia/Bangkok', 'yyyy-MM-dd') : pgText_(v);
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : '';
}
/** Folder name "2026-12-24 New year party" (or with a Buddhist year) -> date and title. */
function pgNameDate_(name) {
  var m = pgText_(name).match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[\s_\-]+(.*))?$/);
  if (!m) return { title: pgText_(name), date: '' };
  var y = Number(m[1]) > 2400 ? m[1] - 543 : Number(m[1]), d = new Date(Date.UTC(y, m[2] - 1, m[3]));
  if (d.getUTCMonth() !== m[2] - 1 || d.getUTCDate() !== Number(m[3])) return { title: pgText_(name), date: '' };
  return { title: pgText_(m[4]) || pgText_(name), date: d.toISOString().slice(0, 10) };
}
function pgSheetRows_(name, width) {
  var sheet = openAppSpreadsheet_().getSheetByName(name), last = sheet ? sheet.getLastRow() : 0;
  return last > 1 ? sheet.getRange(2, 1, last - 1, width).getValues() : [];
}
function pgSheet_(name, head) {
  var ss = openAppSpreadsheet_(), sheet = ss.getSheetByName(name);
  if (!sheet) { sheet = ss.insertSheet(name); }
  if (sheet.getLastRow() < 1 || !pgText_(sheet.getRange(1, head.length).getValue())) sheet.getRange(1, 1, 1, head.length).setValues([head]); // also sheets made before a column was added
  return sheet;
}
function pgRowOf_(rows, id) { for (var i = 0; i < rows.length; i++) if (pgText_(rows[i][0]) === id) return i + 2; return 0; }
function pgSources_() {
  return pgSheetRows_(PG_SHEET_, PG_HEAD_.length).filter(function (r) { return pgText_(r[0]); }).map(function (r) {
    return { id: pgText_(r[0]), title: pgSaved_(r[1]), date: pgDate_(r[2]), category: pgSaved_(r[3]), urls: pgText_(r[4]).split(/\s+/).filter(Boolean), split: pgText_(r[5]).toUpperCase() === 'TRUE', closed: pgText_(r[8]) === 'SUPER_ADMIN' };
  });
}
/** Subfolders of the main folders, each one an album: { sourceId: [[id, name, link]] }. */
function pgSubfolders_(sources) {
  var out = {}, ask = [];
  sources.filter(function (s) { return s.split; }).forEach(function (s) {
    var hit = pgCacheGet_('pg1_sub_' + pgHash_(s.urls.join(' ')));
    if (hit) out[s.id] = hit; else ask.push(s);
  });
  var links = function (s) { return s.urls.map(pgParseLink_).filter(function (l) { return l && l.kind === 'folder'; }); };
  if (ask.length) try { pgFolderMany_([].concat.apply([], ask.map(links))); } catch (e) { console.warn('Photo gallery: ' + e); }
  ask.forEach(function (s) {
    var list = [], ok = true;
    links(s).forEach(function (l) {
      var f = null; try { f = pgFolder_(l); } catch (e) {}
      if (!f) { ok = false; return; }
      list = list.concat(f.folders);
      if (f.photos.length) list.push([l.id, f.title, { kind: 'folder', id: l.id, key: l.key, flat: true }]); // pictures beside the subfolders
    });
    out[s.id] = list;
    pgCachePut_('pg1_sub_' + pgHash_(s.urls.join(' ')), list, ok ? PG_FRESH_S_ : 60);
  });
  return out;
}
/** The letters-only name of an album in share links. Letters, because the desktop and Android apps pass on nothing but a page name. */
function pgShareKey_(id) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'album|' + id).slice(0, 20).map(function (b) { return String.fromCharCode(97 + (b & 255) % 26); }).join('');
}
/** Every album this user may see, newest first; undated ones last. links stay on the server. */
function pgAlbums_(user) {
  var all = featIsSuper_(user), sources = pgSources_().filter(function (s) { return all || !s.closed; }), subs = pgSubfolders_(sources), out = [];
  sources.forEach(function (s) {
    if (!s.split) return void out.push({ id: s.id, title: s.title, date: s.date, category: s.category, links: s.urls.map(pgParseLink_).filter(Boolean) });
    subs[s.id].forEach(function (f) {
      var n = pgNameDate_(f[1]);
      out.push({ id: s.id + ':' + f[0], title: n.title, date: n.date, category: s.category || s.title, links: [f[2]] });
    });
  });
  return out.map(function (a, i) { return [a, i]; }).sort(function (a, b) { return b[0].date.localeCompare(a[0].date) || b[1] - a[1]; }).map(function (x) { return x[0]; });
}
function pgFind_(id, user) {
  id = pgText_(id);
  var a = pgAlbums_(user).filter(function (x) { return x.id === id; })[0];
  if (!a) throw new Error('ไม่พบอัลบั้มนี้ อาจถูกลบไปแล้ว');
  return a;
}
/** Remember covers and numbers. They are only decoration: when another save is running they are simply written next time. */
function pgSaveCards_(cards) {
  var ids = Object.keys(cards); if (!ids.length) return;
  var lock = LockService.getScriptLock(); if (!lock.tryLock(3000)) return;
  try {
    var sheet = pgSheet_(PG_CARD_SHEET_, PG_CARD_HEAD_), rows = pgSheetRows_(PG_CARD_SHEET_, PG_CARD_HEAD_.length);
    ids.forEach(function (id) {
      var c = cards[id], at = pgRowOf_(rows, id), row = [id, c.cover ? c.cover[0] + ':' + c.cover[1] : '', c.count, c.more ? 1 : 0, Date.now()];
      if (!at) { rows.push(row); at = rows.length + 1; }
      sheet.getRange(at, 1, 1, row.length).setValues([row]);
    });
  } catch (e) { console.warn('Photo gallery cards: ' + e); } finally { lock.releaseLock(); }
}
/** Change one value of a card row: column 6 views, 7 downloads, 8 chosen cover. */
function pgEditCard_(id, column, change) {
  var sheet = pgSheet_(PG_CARD_SHEET_, PG_CARD_HEAD_), rows = pgSheetRows_(PG_CARD_SHEET_, PG_CARD_HEAD_.length), at = pgRowOf_(rows, id);
  if (!at) { at = rows.length + 2; sheet.getRange(at, 1, 1, 5).setValues([[id, '', 0, 0, 0]]); }
  sheet.getRange(at, column, 1, 1).setValues([[change(rows[at - 2] ? rows[at - 2][column - 1] : '')]]);
}
function pgCoverOf_(value) { var m = pgText_(value).match(/^([dp]):(.+)$/); return m ? [m[1], m[2]] : null; }
function pgCardOf_(part) { var n = pgCount_(part); return { cover: part.photos[0] ? part.photos[0].slice(0, 2) : null, count: n.count, more: n.more }; }

/* ---- called by the page ---- */
/** The albums with what is known of their covers. stale: ask getPhotoCards for a new cover when the card comes into view. */
function getPhotoGallery(sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'SESSION'), cards = {}, manage = featIsSuper_(user);
    pgSheetRows_(PG_CARD_SHEET_, PG_CARD_HEAD_.length).forEach(function (r) { cards[pgText_(r[0])] = r; });
    var out = { success: true, canManage: manage, albums: pgAlbums_(user).map(function (a) {
      var r = cards[a.id], pinned = r && pgCoverOf_(r[7]), known = !!r && (Number(r[4]) > 0 || !!pgText_(r[1]));
      return { id: a.id, key: pgShareKey_(a.id), title: a.title, date: a.date, category: a.category, cover: pinned || (r ? pgCoverOf_(r[1]) : null), pinned: !!pinned,
        views: r ? Number(r[5]) || 0 : 0, downloads: r ? Number(r[6]) || 0 : 0, count: known ? Number(r[2]) || 0 : null, more: !!r && Number(r[3]) === 1, stale: !r || Date.now() - Number(r[4]) > PG_FRESH_S_ * 1000 };
    }) };
    if (manage) out.sources = pgSources_();
    return out;
  });
}

/** One part of an album's pictures: [kind, id, name], kind d = Drive, p = Google Photos. */
function getPhotoPart(albumId, n, gen, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'SESSION');
    n = Math.floor(Number(n) || 0);
    if (n < 0 || n > PG_MAX_PART_) throw new Error('ไม่พบรูปชุดนี้');
    var album = pgFind_(albumId, user), part = pgPart_(album, n, gen), card = pgCardOf_(part);
    if (!part.photos.length && part.failed && !n) throw new Error('เปิดรูปในอัลบั้มนี้ไม่ได้ ลิงก์อาจถูกปิดการแชร์');
    return { success: true, gen: part.gen, photos: part.photos, failed: part.failed, more: part.more, count: card.count, countMore: card.more };
  });
}

/** Covers and numbers of up to 4 albums. */
function getPhotoCards(albumIds, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'SESSION');
    var ids = (Array.isArray(albumIds) ? albumIds : []).slice(0, 4).map(pgText_), cards = {}, save = {}, all = pgAlbums_(user).filter(function (a) { return ids.indexOf(a.id) >= 0; });
    try { pgFolderMany_([].concat.apply([], all.map(function (a) { return a.links.filter(function (l) { return l.kind === 'folder'; }); }))); } catch (e) {}
    all.forEach(function (a) {
      var part = pgPart_(a, 0, '');
      cards[a.id] = pgCardOf_(part);
      if (!part.failed) save[a.id] = cards[a.id]; // a link that fails right now keeps its old cover
    });
    pgSaveCards_(save);
    return { success: true, cards: cards };
  });
}

/** Add or change an album. input: { id, urls: text, title, date, category, split, closed } closed = only the super admin sees it */
function savePhotoAlbum(input, sessionToken) {
  return featRun_(sessionToken, function () {
    var actor = requireRole_(sessionToken, 'SUPER_ADMIN');
    input = input || {};
    var urls = pgText_(input.urls).split(/\s+/).filter(Boolean).filter(function (u, i, all) { return all.indexOf(u) === i; }), split = input.split === true;
    if (!urls.length) throw new Error('วางลิงก์ Google Drive หรือ Google Photos ก่อน');
    if (urls.length > 20) throw new Error('ใส่ได้ไม่เกิน 20 ลิงก์ต่ออัลบั้ม');
    var links = urls.map(function (u) {
      var l = pgParseLink_(u);
      if (!l) throw new Error('ใช้ลิงก์นี้ไม่ได้ ต้องเป็นลิงก์แชร์ของ Google Drive หรือ Google Photos: ' + u.slice(0, 120));
      if (split && l.kind !== 'folder') throw new Error('แยกตามโฟลเดอร์ย่อยได้เฉพาะลิงก์โฟลเดอร์ Google Drive');
      return l;
    });
    var found = '';
    pgFolderMany_(links.filter(function (l) { return l.kind === 'folder'; }));
    links.forEach(function (l, i) {
      var x = l.kind === 'folder' ? pgFolder_(l) : l.kind === 'album' ? pgAlbumFirst_(l.url) : pgIsPicture_(l) ? { title: '' } : null;
      if (!x) throw new Error('เปิดลิงก์นี้ไม่ได้ ตั้งการแชร์เป็น "ทุกคนที่มีลิงก์" ก่อน: ' + urls[i].slice(0, 120));
      found = found || x.title;
    });
    var named = pgNameDate_(found), title = pgText_(input.title).slice(0, 120) || (split ? found : named.title) || 'รูปภาพ', date = pgDate_(input.date) || (split ? '' : named.date);
    return featWithLock_(function () {
      var sheet = pgSheet_(PG_SHEET_, PG_HEAD_), rows = pgSheetRows_(PG_SHEET_, PG_HEAD_.length), id = pgText_(input.id), at = id ? pgRowOf_(rows, id) : 0;
      if (id && !at) throw new Error('ไม่พบอัลบั้มนี้ อาจถูกลบไปแล้ว');
      if (!at && rows.length >= 500) throw new Error('เพิ่มได้สูงสุด 500 รายการ');
      if (split && pgSources_().some(function (s) { return s.split && s.id !== id; })) throw new Error('ตั้งโฟลเดอร์หลักไว้แล้ว ให้แก้ที่โฟลเดอร์หลักเดิม');
      if (!id) id = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
      if (/^\d+$/.test(id) || /^\d+e\d+$/i.test(id)) id = 'a' + id.slice(1); // a sheet would turn it into a number
      var range = sheet.getRange(at || sheet.getLastRow() + 1, 1, 1, PG_HEAD_.length);
      range.setNumberFormat('@');
      range.setValues([[id, sheetText_(title), date, sheetText_(pgText_(input.category).slice(0, 40)), urls.join('\n'), split ? 'TRUE' : '', sheetText_(actor.username || actor.name || ''), new Date().toISOString(), input.closed === true ? 'SUPER_ADMIN' : '']]);
      pgForget_([id]);
      featAudit_(at ? 'PHOTO_ALBUM_UPDATE' : 'PHOTO_ALBUM_ADD', actor, PG_SHEET_, title);
      return { success: true, id: id, title: title };
    });
  });
}
/** Removes the album from the gallery. The pictures in Drive / Google Photos are not touched. */
function deletePhotoAlbum(id, sessionToken) {
  return featRun_(sessionToken, function () {
    var actor = requireRole_(sessionToken, 'SUPER_ADMIN'); id = pgText_(id);
    return featWithLock_(function () {
      var rows = pgSheetRows_(PG_SHEET_, PG_HEAD_.length), at = pgRowOf_(rows, id);
      if (!at) throw new Error('ไม่พบอัลบั้มนี้ อาจถูกลบไปแล้ว');
      openAppSpreadsheet_().getSheetByName(PG_SHEET_).deleteRow(at);
      pgForget_([id]);
      featAudit_('PHOTO_ALBUM_DELETE', actor, PG_SHEET_, pgText_(rows[at - 2][1]));
      return { success: true };
    });
  });
}
/** Counts one view per person, album and 30 minutes, or n downloaded pictures. Only decoration: skipped when another save is running. */
function recordPhotoUse(albumId, downloads, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'SESSION'), a = pgFind_(albumId, user), n = Math.min(Math.max(Math.floor(Number(downloads) || 0), 0), 500);
    if (!n) {
      var cache = CacheService.getScriptCache(), key = 'pg1_view_' + pgHash_((user.username || user.name) + '|' + a.id);
      if (cache.get(key)) return { success: true };
      cache.put(key, '1', 1800);
    }
    var lock = LockService.getScriptLock(); if (!lock.tryLock(3000)) return { success: true };
    try { pgEditCard_(a.id, n ? 7 : 6, function (v) { return (Number(v) || 0) + (n || 1); }); } finally { lock.releaseLock(); }
    return { success: true };
  });
}

/** The picture of this album that has this id, or null: nobody can ask for a file that is not in the album. */
function pgPhotoIn_(album, n, gen, photoId) {
  n = Math.floor(Number(n) || 0); if (n < 0 || n > PG_MAX_PART_) return null;
  return pgPart_(album, n, gen).photos.filter(function (p) { return p[1] === String(photoId); })[0] || null;
}
/** Use a picture as the cover; an empty photoId goes back to the first picture. */
function setPhotoCover(albumId, n, gen, photoId, sessionToken) {
  return featRun_(sessionToken, function () {
    var actor = requireRole_(sessionToken, 'SUPER_ADMIN'), a = pgFind_(albumId, actor), p = photoId ? pgPhotoIn_(a, n, gen, photoId) : null;
    if (photoId && !p) throw new Error('ไม่พบรูปนี้ อาจถูกลบไปแล้ว');
    return featWithLock_(function () {
      pgEditCard_(a.id, 8, function () { return p ? p[0] + ':' + p[1] : ''; });
      featAudit_(p ? 'PHOTO_COVER_SET' : 'PHOTO_COVER_AUTO', actor, PG_CARD_SHEET_, a.title);
      var rows = pgSheetRows_(PG_CARD_SHEET_, PG_CARD_HEAD_.length), at = pgRowOf_(rows, a.id);
      return { success: true, pinned: !!p, cover: p ? p.slice(0, 2) : at ? pgCoverOf_(rows[at - 2][1]) : null };
    });
  });
}
/** The original files of up to 4 pictures. items: [[part, photoId]]. Those that cannot be read are left out. */
function getPhotoFiles(albumId, items, gen, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'SESSION'), a = pgFind_(albumId, user), files = {}, total = 0;
    var photos = (Array.isArray(items) ? items : []).filter(Array.isArray).slice(0, 4).map(function (x) { return pgPhotoIn_(a, x[0], gen, x[1]); }).filter(Boolean);
    if (!photos.length) throw new Error('ไม่พบรูปนี้ อาจถูกลบไปแล้ว');
    UrlFetchApp.fetchAll(photos.map(function (p) {
      return { url: p[0] === 'd' ? 'https://drive.usercontent.google.com/download?export=download&confirm=t&id=' + p[1] : 'https://lh3.googleusercontent.com/' + p[1] + '=d', muteHttpExceptions: true, timeoutSeconds: 40 };
    })).forEach(function (r, i) {
      if (r.getResponseCode() !== 200) return;
      var blob = r.getBlob(), type = pgText_(blob.getContentType()).split(';')[0], bytes = blob.getBytes();
      if (!/^image\//.test(type) || /svg/.test(type) || !bytes.length || total + bytes.length > PG_MAX_FILE_) return;
      total += bytes.length;
      files[photos[i][1]] = { name: photos[i][2] || pgText_(blob.getName()), type: type, data: Utilities.base64Encode(bytes) };
    });
    return { success: true, files: files };
  });
}

/* ---- public link: one album without signing in. Off until the super admin turns it on; turning it off kills the link for good. ---- */
function pgPublicRows_() { return pgSheetRows_(PG_PUBLIC_SHEET_, PG_PUBLIC_HEAD_.length); }
/** What the share panel of an album shows. The address is empty while the public link is off. */
function getPhotoPublicLink(albumId, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'SESSION'), a = pgFind_(albumId, user), row = pgPublicRows_().filter(function (r) { return pgText_(r[1]) === a.id; })[0];
    return { success: true, url: row ? pgText_(row[2]) : '' };
  });
}
function setPhotoPublicLink(albumId, on, sessionToken) {
  return featRun_(sessionToken, function () {
    var actor = requireRole_(sessionToken, 'SUPER_ADMIN'), a = pgFind_(albumId, actor), token = Utilities.getUuid().replace(/-/g, '');
    var url = String(ScriptApp.getService().getUrl() || '').split('?')[0] + '?album=' + token, key = String(featProps_().getProperty('ACE_CONNECT_API_KEY') || '').trim();
    if (on === true && key && !pgPublicRows_().some(function (r) { return pgText_(r[1]) === a.id; })) {
      try { url = aceConnectShorten_(key, url, 'ACE LIVE: ' + a.title, 'ace-live-album-' + token); } catch (e) { console.warn('Photo gallery: ' + (e.message || e)); } // the full address works too
    }
    return featWithLock_(function () {
      var rows = pgPublicRows_(), old = rows.filter(function (r) { return pgText_(r[1]) === a.id; })[0];
      if (on === true && old) return { success: true, url: pgText_(old[2]) };
      if (on === true) pgSheet_(PG_PUBLIC_SHEET_, PG_PUBLIC_HEAD_).getRange(rows.length + 2, 1, 1, PG_PUBLIC_HEAD_.length).setNumberFormat('@').setValues([[token, a.id, url, sheetText_(actor.username || actor.name || ''), new Date().toISOString()]]);
      else for (var i = rows.length - 1; i >= 0; i--) if (pgText_(rows[i][1]) === a.id) openAppSpreadsheet_().getSheetByName(PG_PUBLIC_SHEET_).deleteRow(i + 2);
      featAudit_(on === true ? 'PHOTO_PUBLIC_ON' : 'PHOTO_PUBLIC_OFF', actor, PG_PUBLIC_SHEET_, a.title);
      return { success: true, url: on === true ? url : '' };
    });
  });
}
/** No sign-in: the pictures of an album whose public link is on, and nothing else. */
function getPublicAlbum(token, n, gen) {
  return withAppRequest_('album', function () {
    try {
      token = String(token || ''); n = Math.floor(Number(n) || 0);
      var row = /^[a-f0-9]{32}$/.test(token) && n >= 0 && n <= PG_MAX_PART_ ? pgPublicRows_().filter(function (r) { return pgText_(r[0]) === token; })[0] : null;
      var a = row ? pgFind_(row[1], { role: 'SUPER_ADMIN' }) : null; if (!a) return { success: false };
      var part = pgPart_(a, n, gen);
      return { success: true, title: a.title, date: a.date, gen: part.gen, photos: part.photos.map(function (p) { return [p[0], p[1]]; }), more: part.more };
    } catch (e) { console.warn('Photo gallery: ' + (e.message || e)); return { success: false }; }
  });
}
/** The page behind a public link (?album=...), see doGet. */
function pgPublicPage_(token) {
  var data = getPublicAlbum(token, 0, ''), page = HtmlService.createTemplateFromFile('PhotoAlbum');
  page.data = JSON.stringify(data.success ? { token: String(token), title: data.title, date: data.date, gen: data.gen, photos: data.photos, more: data.more } : { closed: true }).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '');
  return page.evaluate().setTitle((data.success ? data.title + ' · ' : '') + 'ACE LIVE').addMetaTag('viewport', 'width=device-width, initial-scale=1.0');
}

/** Read everything again from Google, for pictures that were added a moment ago. */
function refreshPhotoGallery(sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var keys = [];
    pgSources_().forEach(function (s) { keys.push('pg1_sub_' + pgHash_(s.urls.join(' '))); });
    pgAlbums_({ role: 'SUPER_ADMIN' }).forEach(function (a) { keys.push('pg1_' + pgHash_(JSON.stringify(a.links)) + '_now'); });
    CacheService.getScriptCache().removeAll(keys);
    featWithLock_(function () { pgForget_(null); });
    return { success: true };
  });
}
/** Marks stored covers as old: those of these sources, or all of them (null). Runs inside the lock. */
function pgForget_(ids) {
  var sheet = openAppSpreadsheet_().getSheetByName(PG_CARD_SHEET_), rows = pgSheetRows_(PG_CARD_SHEET_, PG_CARD_HEAD_.length); if (!rows.length) return;
  sheet.getRange(2, 5, rows.length, 1).setValues(rows.map(function (r) { return [!ids || ids.indexOf(pgText_(r[0]).split(':')[0]) >= 0 ? 0 : r[4]]; }));
}
