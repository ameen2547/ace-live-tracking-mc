// Real server files of the folder ACE_SYS on in-memory sheets, for server.test.js
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const system = process.env.ACE_SYS;

// Every real server file on an in-memory Admin_Users / System_Logs.
function setup() {
  const cache = new Map(), props = new Map(), sheets = {};
  const makeSheet = (rows) => ({
    rows,
    getLastRow: () => rows.length,
    getLastColumn: () => Math.max(...rows.map((r) => r.length), 0),
    appendRow: (r) => rows.push(r.slice()),
    getRange(row, col, h = 1, w = 1) {
      const read = () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => (rows[row - 1 + i] || [])[col - 1 + j] ?? ''));
      const range = {
        setValues: () => range, setNumberFormat: () => range,        setFontWeight: () => range, setBackground: () => range, setFontColor: () => range, setValue: () => range,
        getValues: read, getDisplayValues: () => read().map((r) => r.map(String)), getValue: () => read()[0][0], getRow: () => row,
        createTextFinder(text) {
          const finder = { matchCase: () => finder, matchEntireCell: () => finder, findNext() { const i = read().findIndex((r) => String(r[0]).toLowerCase() === text.toLowerCase()); return i < 0 ? null : { getRow: () => row + i }; } };
          return finder;
        },
      };
      return range;
    },
  });
  const ss = { getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => (sheets[n] = makeSheet([])), getSheets: () => Object.values(sheets) };
  sheets.Admin_Users = makeSheet([
    ['Username', 'Password', 'Name', 'Role'], ['boss', 'p', 'Boss', 'SUPER_ADMIN'], ['mint', 'p', 'Mint', 'MC'], ['opal', 'p', 'Opal', 'OP'],
    ['off', 'p', 'Off', 'DISABLED:MC'], ['boss2', 'p', 'Boss 2', 'SUPER_ADMIN'],
  ]);
  const store = { getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, String(v)), deleteProperty: (k) => props.delete(k), getProperties: () => Object.fromEntries(props) };
  const c = {
    console: { log() {}, warn() {}, error() {} }, Logger: { log() {} },
    SpreadsheetApp: { openById: () => ss },
    Session: { getScriptTimeZone: () => 'Asia/Bangkok' },
    PropertiesService: { getScriptProperties: () => store },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, String(v)), remove: (k) => cache.delete(k), removeAll: (ks) => ks.forEach((k) => cache.delete(k)), getAll: (ks) => Object.fromEntries(ks.filter((k) => cache.has(k)).map((k) => [k, cache.get(k)])) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) },
    Utilities: {
      getUuid: () => crypto.randomUUID(), DigestAlgorithm: { SHA_256: 'sha256' }, formatDate: () => '2026-12-25 10:00:00',
      computeDigest: (_a, t) => Array.from(crypto.createHash('sha256').update(String(t)).digest()),
      base64EncodeWebSafe: (v) => Buffer.from(v).toString('base64url'),
    },
  };
  vm.createContext(c);
  fs.readdirSync(system).filter((f) => f.endsWith('.js') && f !== 'GuidePdf.js')
    .forEach((f) => vm.runInContext(fs.readFileSync(path.join(system, f), 'utf8'), c, { filename: f }));
  const login = (u) => c.loginUser(u, 'p', 'desktop').sessionToken;
  const forget = () => [...cache.keys()].filter((k) => /^ace_(role|viewok)_/.test(k)).forEach((k) => cache.delete(k)); // 60 s pass
  const view = (admin, u) => { c.setDevMode(true, admin); return c.startViewAs(u, admin); };
  return { c, sheets, login, forget, view, whoami: (t) => c.viewAsCall('validateSession', [t], t), actions: () => sheets.System_Logs.rows.map((r) => r[2]) };
}

module.exports={setup};
