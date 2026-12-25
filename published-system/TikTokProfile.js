/**
 * TikTokProfile: the picture and name of a TikTok ID for the employee card, and "edit my card".
 *
 * The picture is fetched here once and kept in the sheet TikTok_Profiles. Before this every browser asked
 * unavatar.io itself, which allows only 25 pictures a day per internet connection, so a whole office ran out quickly.
 * Sources: TikTok's own profile page; the two addresses TikTok makes for other sites (embed page, oembed), which still give
 * the name when the profile page is refused; and unavatar.io, picture only (Script Property UNAVATAR_API_KEY raises its
 * limit). The page asks them at the same time, one call each, and shows the first answer. Every request has a short time limit, because
 * UrlFetchApp waits up to 6 minutes by default and TikTok sometimes leaves a request hanging.
 * Only public data is kept: name, bio, counts, picture and the titles and views of up to 10 videos.
 */
var TTP_SHEET_ = 'TikTok_Profiles';
var TTP_HEAD_ = ['TikTok ID', 'Name', 'Bio', 'Followers', 'Fetched At', 'Source', 'Image 1', 'Image 2', 'Image 3', 'Image 4', 'Following', 'Likes', 'More'];
var TTP_CELL_ = 45000; // a sheet cell holds 50,000 characters
var TTP_FRESH_MS_ = 7 * 24 * 60 * 60 * 1000;
var TTP_WAIT_S_ = 6;
var TTP_AGENT_ = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** Image answer as a data URL that fits the sheet, or ''. */
function ttpImage_(response) {
  if (response.getResponseCode() !== 200) return '';
  var bytes = response.getBlob().getBytes(), a = bytes[0] & 255, b = bytes[1] & 255;
  var type = a === 0xff && b === 0xd8 ? 'jpeg' : a === 0x89 && b === 0x50 ? 'png' : a === 0x52 && b === 0x49 && (bytes[8] & 255) === 0x57 ? 'webp' : '';
  if (!type) return '';
  var url = 'data:image/' + type + ';base64,' + Utilities.base64Encode(bytes);
  return url.length <= TTP_CELL_ * 4 ? url : '';
}

/** Reads the profile out of TikTok's page. null = page without profile data (blocked); {missing: true} = no such account. */
function ttpParsePage_(html) {
  var m = String(html).match(/<script[^>]*id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/), detail;
  if (!m) return null;
  try { detail = JSON.parse(m[1]).__DEFAULT_SCOPE__['webapp.user-detail']; } catch (e) { return null; }
  if (!detail) return null;
  var user = detail.userInfo && detail.userInfo.user;
  if (!user || !user.uniqueId) return detail.statusCode === 10202 || detail.statusCode === 10221 ? { missing: true } : null;
  var stats = detail.userInfo.stats || {};
  // Largest first; the 100 px one always fits when the others are too big for the sheet.
  return ttpFound_(user, stats, [user.avatarMedium, user.avatarThumb]);
}

function ttpFound_(user, stats, pictures, videos) {
  return { id: String(user.uniqueId), name: String(user.nickname || ''), bio: String(user.signature || ''),
    followers: Number(stats.followerCount) || 0, following: Number(stats.followingCount) || 0, likes: Number(stats.heartCount) || 0, more: ttpMore_(user, stats, videos),
    pictures: pictures.filter(function (u) { return /^https:\/\/[a-z0-9.-]+\.(tiktokcdn|tiktokcdn-us|tiktokcdn-eu|ibyteimg)\.com\//i.test(String(u || '')); }) };
}

/** Reads TikTok's embed page (made for showing a profile on other sites). null = no profile in it. */
function ttpParseEmbed_(html) {
  var m = String(html).match(/<script[^>]*id="__FRONTITY_CONNECT_STATE__"[^>]*>([\s\S]*?)<\/script>/), data;
  if (!m) return null;
  try { data = JSON.parse(m[1]).source.data; } catch (e) { return null; }
  for (var k in data) { var u = data[k] && data[k].userInfo; if (u && u.uniqueId) return ttpFound_(u, u, [u.avatarThumbUrl], data[k].videoList); }
  return null;
}

/** Name only, from TikTok's oembed address. */
function ttpParseOembed_(text) {
  try { var o = JSON.parse(text); } catch (e) { return null; }
  var at = String((o && o.author_url) || '').match(/^https:\/\/www\.tiktok\.com\/@([A-Za-z0-9_.]+)$/);
  return at && o.author_name ? ttpFound_({ uniqueId: at[1], nickname: o.author_name }, {}, []) : null;
}

/** Everything else TikTok shows on a profile, as {key: value} without the empty ones. Pictures of videos are left out: their addresses expire in two days. */
function ttpMore_(user, stats, videos) {
  var more = {}, put = function (k, v) { if (v) more[k] = v; };
  put('videos', Number(stats.videoCount) || 0); put('friends', Number(stats.friendCount) || 0);
  put('joined', Number(user.createTime) || 0); put('verified', user.verified === true); put('priv', user.privateAccount === true);
  put('lang', /^[a-z]{2}(-[A-Za-z]{2,4})?$/.test(user.language || '') ? user.language : '');
  var link = String((user.bioLink && user.bioLink.link) || ''), sort = String((user.commerceUserInfo && user.commerceUserInfo.category) || '');
  put('link', /^https?:\/\/[^\s"'<>]{3,300}$/i.test(link) ? link : /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/[^\s"'<>]*)?$/i.test(link) ? 'https://' + link : '');
  put('category', sort.substring(0, 60));
  var list = (Array.isArray(videos) ? videos : []).filter(function (v) { return v && /^\d{15,22}$/.test(String(v.id)) && !v.privateItem; }).slice(0, 10).map(function (v) {
    return { id: String(v.id), title: String(v.desc || '').substring(0, 120), plays: Number(v.playCount) || 0, at: Math.floor(Number(v.id) / 4294967296) }; // a video ID starts with its time in seconds
  }).sort(function (a, b) { return b.at - a.at; });
  if (list.length) more.list = list;
  return more;
}

/** Why a source gave nothing, shown to the person who asked: {tiktok: 'HTTP 403'}. Kept for this request only. */
var ttpWhy_ = {};

function ttpGet_(url, headers) {
  return UrlFetchApp.fetch(url, { muteHttpExceptions: true, timeoutSeconds: TTP_WAIT_S_, headers: headers || {} });
}

/** Asks one source ('tiktok', 'embed' or 'unavatar') for a TikTok ID already checked by featCleanTikTokId_. null = no answer. */
function ttpFetch_(id, source) {
  var out = { id: id, name: '', bio: '', followers: 0, following: 0, likes: 0, more: {}, image: '', source: source };
  try {
    if (source === 'unavatar') {
      var key = featProps_().getProperty('UNAVATAR_API_KEY');
      out.image = ttpImage_(ttpGet_('https://unavatar.io/tiktok/' + encodeURIComponent(id) + '?fallback=false', key ? { 'x-api-key': key } : {}));
    } else {
      var ask = function (path, parse) {
        try {
          var page = ttpGet_('https://www.tiktok.com/' + path, { 'User-Agent': TTP_AGENT_, 'Accept-Language': 'en-US,en;q=0.9' });
          var got = page.getResponseCode() === 200 ? parse(page.getContentText()) : null;
          if (!got) { ttpWhy_[path.split(/[@?/]/)[0] || 'tiktok'] = 'HTTP ' + page.getResponseCode(); console.warn('TikTok ' + path.split('@')[0] + ': HTTP ' + page.getResponseCode() + ' without a profile'); }
          return got;
        } catch (e) { ttpWhy_[path.split(/[@?/]/)[0] || 'tiktok'] = String((e && e.message) || e).substring(0, 80); console.warn('TikTok ' + path.split('@')[0] + ': ' + e); return null; }
      };
      var at = '@' + encodeURIComponent(id);
      var found = source === 'embed' ? ask('embed/' + at, ttpParseEmbed_) || ask('oembed?url=https://www.tiktok.com/' + at, ttpParseOembed_) : ask(at, ttpParsePage_);
      if (found && found.missing) return { missing: true };
      if (!found || found.id.toLowerCase() !== id.toLowerCase()) return null;
      out.name = found.name; out.bio = found.bio; out.followers = found.followers; out.following = found.following; out.likes = found.likes; out.more = found.more;
      try { for (var i = 0; i < found.pictures.length && !out.image; i++) out.image = ttpImage_(ttpGet_(found.pictures[i])); } catch (e) { console.warn('TikTok picture: ' + e); }
    }
  } catch (e) { console.warn(source + ': ' + e); }
  return out.image || out.name ? out : null;
}

function ttpRow_(sheet, id) {
  if (!sheet || sheet.getLastRow() < 2) return 0;
  var ids = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getDisplayValues();
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]).trim().toLowerCase() === id.toLowerCase()) return i + 2;
  return 0;
}

function ttpStored_(id) {
  var sheet = openAppSpreadsheet_().getSheetByName(TTP_SHEET_), row = ttpRow_(sheet, id);
  if (!row) return null;
  var r = sheet.getRange(row, 1, 1, TTP_HEAD_.length).getValues()[0], more = null;
  try { more = JSON.parse(r[12]); } catch (e) {}
  return { id: id, name: String(r[1]), bio: String(r[2]), followers: Number(r[3]) || 0, at: Number(new Date(r[4])) || 0, image: r.slice(6, 10).join(''), following: Number(r[10]) || 0, likes: Number(r[11]) || 0, more: more || {}, full: !!more };
}

/** Stores what one source found; fields it does not have keep the stored value. Returns the stored result. */
function ttpSave_(p) {
  return featWithLock_(function () {
    var ss = openAppSpreadsheet_(), sheet = ss.getSheetByName(TTP_SHEET_);
    if (!sheet) { sheet = ss.insertSheet(TTP_SHEET_); sheet.getRange(1, 1, 1, TTP_HEAD_.length).setValues([TTP_HEAD_]); }
    else if (sheet.getLastColumn() < TTP_HEAD_.length) sheet.getRange(1, 1, 1, TTP_HEAD_.length).setValues([TTP_HEAD_]);
    var row = ttpRow_(sheet, p.id), old = row ? ttpStored_(p.id) : null;
    if (old) {
      if (!p.image || (p.source === 'embed' && old.image)) p.image = old.image; // the embed page only has a 100 px picture
      if (!p.name) p.name = old.name;
      if (!p.bio) p.bio = old.bio;
      ['followers', 'following', 'likes'].forEach(function (k) { if (!p[k]) p[k] = old[k]; });
      for (var k in old.more) if (p.more[k] === undefined && !(p.source === 'tiktok' && k !== 'list')) p.more[k] = old.more[k];
    }
    var cells = [/^\d+$/.test(p.id) ? "'" + p.id : sheetText_(p.id), sheetText_(p.name.substring(0, 100)), sheetText_(p.bio.substring(0, 300)), p.followers, new Date(), p.source];
    for (var i = 0; i < 4; i++) cells.push(p.image.substr(i * TTP_CELL_, TTP_CELL_));
    cells.push(p.following, p.likes, p.source === 'unavatar' && !(old && old.full) ? '' : JSON.stringify(p.more));
    sheet.getRange(row || sheet.getLastRow() + 1, 1, 1, cells.length).setValues([cells]);
    return p;
  });
}

/** Asks the sources in turn and stores what they give. null = no answer, {missing: true} = no such account. */
function ttpAskAll_(id) {
  var best = ttpFetch_(id, 'tiktok'), next;
  if (best && best.missing) return best;
  if (best) best = ttpSave_(best);
  next = ttpFetch_(id, 'embed'); // the only one with the videos
  if (next && !next.missing) best = ttpSave_(next);
  if (!best || !best.image) { next = ttpFetch_(id, 'unavatar'); if (next) best = ttpSave_(next); }
  return best;
}

/** TikTok IDs of all active accounts, as their cards show them (Admin_Users first, then "vj mc all" by name). */
function ttpCardIds_() {
  var sheet = featUsersSheet_(), users = featReadUsers_(sheet), col = signupTikTokCol_(sheet, false), roster = wgRoster_(), seen = {};
  var own = col && users.length ? sheet.getRange(2, col, sheet.getLastRow() - 1, 1).getDisplayValues() : [];
  var ok = function (v) { v = String(v || '').trim().replace(/^@/, ''); return /^[A-Za-z0-9_.]{2,24}$/.test(v) ? v : ''; };
  return users.filter(function (u) { return u.username && !u.disabled && u.role !== 'VJ'; }).map(function (u) {
    var person = roster[wgKey_(u.name)] || roster[wgKey_(u.username)] || {};
    return ok((own[u.row - 2] || [])[0]) || ok(person.tiktok);
  }).filter(function (id) { var k = id.toLowerCase(); return id && !seen[k] && (seen[k] = true); });
}

/**
 * Runs with the hourly trigger: fetches the cards before anyone opens them. Takes IDs without a stored picture and name
 * first, then copies older than a day. At most 20 IDs and 90 seconds a run; an ID is tried again after 6 hours at the earliest.
 */
function ttpPrefetch_() {
  var start = Date.now(), cache = CacheService.getScriptCache(), sheet = openAppSpreadsheet_().getSheetByName(TTP_SHEET_), kept = {}, done = 0;
  if (sheet && sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, TTP_HEAD_.length).getValues().forEach(function (r) {
    kept[String(r[0]).trim().toLowerCase()] = r[1] && r[6] && r[12] ? Number(new Date(r[4])) || 0 : 0;
  });
  var at = function (id) { return kept[id.toLowerCase()] || 0; };
  ttpCardIds_().filter(function (id) { return start - at(id) > 24 * 3600000; }).sort(function (a, b) { return at(a) - at(b); }).some(function (id) {
    if (done >= 20 || Date.now() - start > 90000) return true;
    var key = 'ttp_pre_' + id.toLowerCase();
    if (cache.get(key)) return false;
    cache.put(key, '1', 21600);
    done++;
    try { ttpAskAll_(id); } catch (e) { console.warn('TikTok ' + id + ': ' + e); }
    return false;
  });
  return done;
}

/**
 * Picture, name and followers of a TikTok ID.
 * from: 'stored' = only the copy in the sheet; 'tiktok' / 'embed' / 'unavatar' = ask that source now;
 * anything else = the stored copy while it is fresh (7 days; 1 hour while the name is missing), otherwise ask them in turn.
 * When nobody answers, an older copy is returned with stale = true.
 */
function getTikTokProfile(tiktokId, from, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'SESSION'), id = featCleanTikTokId_(tiktokId);
    if (!id) throw new Error('กรุณาใส่ TikTok ID');
    var asked = from === 'tiktok' || from === 'embed' || from === 'unavatar';
    var cache = CacheService.getScriptCache(), missKey = 'ttp_miss_' + id.toLowerCase(), miss = '';
    var answer = function (p, stale) { return { success: true, id: id, found: true, stale: !!stale, name: p.name, bio: p.bio, followers: p.followers, following: p.following, likes: p.likes, more: p.more, image: p.image, why: ttpWhy_ }; };
    var old = asked ? null : ttpStored_(id);
    if (from === 'stored') return old ? answer(old) : { success: true, id: id, found: false };
    if (old && old.image && Date.now() - old.at < (old.name && old.full ? TTP_FRESH_MS_ : 3600000)) return answer(old);
    if (!asked) miss = cache.get(missKey) || '';
    if (!miss) {
      var rateKey = 'ttp_rate_' + String(user.username).toLowerCase(), used = Number(cache.get(rateKey) || 0);
      if (used >= 60) { if (old) return answer(old, true); throw new Error('ดึงข้อมูลจาก TikTok บ่อยเกินไป กรุณารอ 1 ชั่วโมง'); }
      cache.put(rateKey, String(used + 1), 3600);
      var fresh = asked ? ttpFetch_(id, from) : ttpAskAll_(id);
      if (fresh && !fresh.missing) return answer(asked ? ttpSave_(fresh) : fresh);
      miss = fresh ? 'missing' : 'blocked';
      if (!asked) cache.put(missKey, miss, 1800);
    }
    if (asked) old = ttpStored_(id);
    if (old) return answer(old, true);
    return { success: true, id: id, found: false, missing: miss === 'missing', why: ttpWhy_ };
  });
}

/**
 * Public profile page behind the QR on the card: <app url>?card=<code>, no sign-in. The code cannot be guessed (made from
 * the username with a secret only this script has), and stops working when the account is disabled or removed. Deleting the
 * Script Property CARD_QR_SECRET ends all codes at once.
 */
function ttpCardCode_(username) {
  var props = featProps_(), key = props.getProperty('CARD_QR_SECRET');
  if (!key) featWithLock_(function () {
    key = props.getProperty('CARD_QR_SECRET');
    if (!key) props.setProperty('CARD_QR_SECRET', key = Utilities.getUuid() + Utilities.getUuid());
  });
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(featKey_(username), key)).substring(0, 16);
}

function ttpCardUrl_(user) {
  try {
    var url = String(ScriptApp.getService().getUrl() || '').split(/[?#]/)[0];
    return url && user.role !== 'VJ' ? url + '?card=' + ttpCardCode_(user.username) : '';
  } catch (e) { console.warn('card QR: ' + e); return ''; }
}

/** What the page shows for a code, null when it belongs to nobody. Only what is on the card; no username, schedule or scores. */
function ttpPublicCard_(code) {
  if (!/^[A-Za-z0-9_-]{16}$/.test(code)) return null;
  var user = featReadUsers_(featUsersSheet_()).filter(function (u) { return u.username && !u.disabled && u.role !== 'VJ' && ttpCardCode_(u.username) === code; })[0];
  if (!user) return null;
  var card = ttpAccountCard_(user), person = wgRoster_()[wgKey_(user.name)] || {}, tt = card.tiktok ? ttpStored_(card.tiktok) : null;
  return { name: card.displayName || (card.name === user.username ? '' : card.name) || 'ACE', role: user.roleLabel === 'ADMIN / MC' ? 'MC' : String(user.roleLabel || '').replace(/_/g, ' '), team: person.team || '', code: card.code, contact: card.contact,
    tiktok: card.tiktok, tt: tt || {} };
}

function ttpCardPage_(code) {
  var c = null, failed = false;
  try { c = withAppRequest_('card', function () { return ttpPublicCard_(String(code)); }); } catch (e) { failed = true; console.error('card page: ' + e); }
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (x) { return '&#' + x.charCodeAt(0) + ';'; }); };
  var num = function (n) { return String(n).replace(/\B(?=(\d{3})+$)/g, ','); };
  var body;
  if (!c) body = '<main><header>ACE Content Entertainment</header><div class="no"><h1>' + (failed ? 'เปิดโปรไฟล์ไม่ได้ชั่วคราว' : 'ไม่พบโปรไฟล์นี้') + '</h1><p>' + (failed ? 'กรุณาสแกนใหม่อีกครั้ง' : 'QR นี้อาจถูกยกเลิกแล้ว ขอ QR ใหม่จากเจ้าของบัตร') + '</p></div></main>';
  else {
    var img = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=]+$/.test(c.tt.image || '') ? c.tt.image : '';
    var more = c.tt.more || {}, day = function (s) { return Utilities.formatDate(new Date(s * 1000), 'Asia/Bangkok', 'dd/MM/yyyy'); };
    var rows = [['รหัสพนักงาน', c.code], ['ทีม', c.team], ['ช่องทางติดต่อ', c.contact], ['TikTok ID', c.tiktok ? '@' + c.tiktok : ''], ['ชื่อ TikTok', c.tt.name ? c.tt.name + (more.verified ? ' ✓' : '') : ''], ['เปิดบัญชีเมื่อ', more.joined ? day(more.joined) : ''], ['ประเภท', more.category]].filter(function (r) { return r[1]; });
    var stats = [['ผู้ติดตาม', c.tt.followers], ['กำลังติดตาม', c.tt.following], ['ถูกใจ', c.tt.likes], ['วิดีโอ', more.videos], ['เพื่อน', more.friends]].filter(function (r) { return r[1]; });
    body = '<main><header>ACE Content Entertainment</header><div class="ph">' + esc(Array.from(c.name)[0]) + (img ? '<img src="' + img + '" alt="">' : '') + '</div><h1>' + esc(c.name) + '</h1><p class="ro">' + esc(c.role) + '</p>' +
      (stats.length ? '<ul>' + stats.map(function (r) { return '<li><b>' + num(r[1]) + '</b>' + r[0] + '</li>'; }).join('') + '</ul>' : '') +
      '<dl>' + rows.map(function (r) { return '<div><dt>' + r[0] + '</dt><dd>' + esc(r[1]) + '</dd></div>'; }).join('') + '</dl>' +
      (c.tt.bio ? '<h2>แนะนำตัวบน TikTok</h2><p class="bio">' + esc(c.tt.bio) + '</p>' : '') +
      (more.link ? '<p class="bio"><a class="ln" href="' + esc(more.link) + '" target="_blank" rel="noopener noreferrer">' + esc(more.link.replace(/^https?:\/\/(www\.)?/i, '')) + '</a></p>' : '') +
      (more.list ? '<h2>วิดีโอล่าสุด</h2><ol>' + more.list.map(function (v) { return '<li><a class="ln" href="https://www.tiktok.com/@' + encodeURIComponent(c.tiktok) + '/video/' + v.id + '" target="_blank" rel="noopener noreferrer">' + (esc(v.title) || 'วิดีโอ') + '</a><span>' + num(v.plays) + ' วิว · ' + day(v.at) + '</span></li>'; }).join('') + '</ol>' : '') +
      (c.tiktok ? '<a href="https://www.tiktok.com/@' + encodeURIComponent(c.tiktok) + '" target="_blank" rel="noopener noreferrer">เปิดโปรไฟล์ TikTok</a>' : '') + '</main>';
  }
  return HtmlService.createHtmlOutput('<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;600;700&display=swap"><style>' +
    '*{box-sizing:border-box}body{margin:0;min-height:100vh;padding:20px 16px;background:#efe8fa;color:#2e1065;font:16px/1.5 "IBM Plex Sans Thai",sans-serif}main{max-width:420px;margin:0 auto;padding-bottom:22px;overflow:hidden;border-radius:20px;background:#fff;box-shadow:0 18px 40px -24px rgba(46,16,101,.7);text-align:center}' +
    'header{padding:18px 20px 74px;background:#4c1d95;color:#fff;font-weight:600}.ph{position:relative;display:grid;place-items:center;width:128px;height:128px;margin:-60px auto 12px;overflow:hidden;border:4px solid #fff;border-radius:50%;background:#ece2fb;color:#6d28d9;font-size:52px;font-weight:700}.ph img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}' +
    'h1{margin:0;padding:0 20px;font-size:26px;line-height:1.3;overflow-wrap:anywhere}.ro{margin:2px 0 0;color:#6d28d9;font-weight:600}h2{margin:22px 20px 6px;font-size:16px;text-align:left}.bio{margin:0 20px;text-align:left;white-space:pre-line;overflow-wrap:anywhere}ol{margin:0 20px;padding:0;list-style:none;text-align:left}ol li{padding:10px 0;border-top:1px solid #e9dff7}ol span{display:block;font-size:14px;color:#5b4a70}ul{display:flex;flex-wrap:wrap;justify-content:center;gap:12px 24px;margin:18px 0 0;padding:0;list-style:none;font-size:14px;color:#5b4a70}li b{display:block;font-size:20px;line-height:1.3;color:#2e1065}' +
    'dl{margin:18px 20px 0;text-align:left}dl div{display:flex;justify-content:space-between;gap:16px;padding:11px 0;border-top:1px solid #e9dff7}dt{flex:none;color:#5b4a70}dd{margin:0;font-weight:600;text-align:right;overflow-wrap:anywhere}a{display:block;margin:16px 20px 0;padding:13px;border-radius:12px;background:#5b21b6;color:#fff;font-weight:600;text-decoration:none}a.ln{display:inline;margin:0;padding:0;background:none;color:#5b21b6;text-decoration:underline;overflow-wrap:anywhere}.no{margin-top:-44px;padding:36px 20px 14px;border-radius:20px 20px 0 0;background:#fff}.no p{margin:8px 0 0;color:#5b4a70}' +
    '</style></head><body>' + body + '</body></html>').setTitle(c ? c.name + ' - ACE' : 'ACE').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** What the signed-in person may change on the card: {displayName, contact}. */
function ttpCard_(user) {
  var p = featProfiles_()['USER|' + featKey_(user.username)] || {}, name = String(p.displayName || '').trim();
  return { displayName: featKey_(name) === featKey_(user.username) ? '' : name, contact: p.contact || '' };
}

/** The TikTok ID column of Admin_Users for this account ('' = none). By username, since two people can share a name. */
function ttpUserTikTok_(user) {
  var sheet = featUsersSheet_(), col = signupTikTokCol_(sheet, false), me = col && featFindUser_(featReadUsers_(sheet), user.username);
  var id = me ? String(sheet.getRange(me.row, col).getDisplayValue() || '').trim().replace(/^@/, '') : '';
  return /^[A-Za-z0-9_.]{2,24}$/.test(id) ? id : '';
}

/** Card of one account for the account page: {name, tiktok, code, displayName, contact}. */
function ttpAccountCard_(account) {
  var roster = wgRoster_(), person = roster[wgKey_(account.name)] || roster[wgKey_(account.username)] || {}, card = ttpCard_(account);
  return { name: account.name || account.username, tiktok: ttpUserTikTok_(account) || (/^[A-Za-z0-9_.]{2,24}$/.test(person.tiktok || '') ? person.tiktok : ''), code: person.code || '',
    displayName: card.displayName, contact: card.contact };
}

/**
 * Saves a card: form = {tiktokId, displayName, contact, username?}. People save their own; SUPER_ADMIN may name another account.
 * The system name and the employee code stay as they are: the schedule, leave and OT are matched by them.
 */
function saveMyCard(form, sessionToken) {
  return featRun_(sessionToken, function () {
    var by = requireRole_(sessionToken, 'SESSION'), user = by;
    if (by.role === 'VJ') throw new Error('role นี้ไม่มีบัตรพนักงาน');
    form = form || {};
    if (form.username && featKey_(form.username) !== featKey_(by.username)) {
      if (!featIsSuper_(by)) throw new Error('แก้บัตรของคนอื่นได้เฉพาะ SUPER_ADMIN');
      user = featFindUser_(featReadUsers_(featUsersSheet_()), form.username);
      if (!user) throw new Error('ไม่พบบัญชีนี้');
    }
    var id = featCleanTikTokId_(form.tiktokId), before = ttpUserTikTok_(user);
    var name = String(form.displayName || '').trim(), contact = String(form.contact || '').trim();
    if (name.length > 60) throw new Error('ชื่อบนบัตรยาวได้ไม่เกิน 60 ตัว');
    if (contact.length > 200) throw new Error('ช่องทางติดต่อยาวได้ไม่เกิน 200 ตัว');
    if (id !== before) {
      featWithLock_(function () {
        var sheet = featUsersSheet_(), users = featReadUsers_(sheet), me = featFindUser_(users, user.username);
        if (!me) throw new Error('ไม่พบบัญชีนี้');
        var col = signupTikTokCol_(sheet, true);
        if (id) users.forEach(function (u) {
          if (u.row !== me.row && !u.disabled && String(sheet.getRange(u.row, col).getDisplayValue()).trim().replace(/^@/, '').toLowerCase() === id.toLowerCase())
            throw new Error('TikTok ID @' + id + ' มีบัญชีอื่นใช้อยู่แล้ว');
        });
        sheet.getRange(me.row, col).setValue(/^\d+$/.test(id) ? "'" + id : sheetText_(id));
      });
      featAudit_('CARD_TIKTOK', by, 'Admin_Users', user.username + ' TikTok ID: ' + (before || '-') + ' → ' + (id || '-'));
    }
    var old = featProfiles_()['USER|' + featKey_(user.username)] || {}, card = ttpCard_(user);
    if (name !== card.displayName || contact !== card.contact) {
      var saved = saveProfile({ type: 'USER', key: user.username, displayName: name || user.username, contact: contact, nickname: old.nickname || '', note: old.note || '' }, sessionToken);
      if (!saved.success) throw new Error(saved.message);
    }
    return { success: true, message: 'บันทึกข้อมูลบนบัตรแล้ว' };
  });
}
