// node --test tests/hub/hub.test.cjs  — Smart KPI parity + flag/role tests (mocked Apps Script)
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), vm = require('vm'), path = require('path');
function load(props) {
  const ctx = { console, Logger: { log() {} }, Utilities: { formatDate: () => '2026-12-20 10:00' },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) } };
  vm.createContext(ctx);
  const root = path.join(__dirname, '..', '..');
  vm.runInContext(fs.readFileSync(root + '/published-system/Features.js', 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(root + '/ops-hub/HubKpi.gs', 'utf8'), ctx);
  vm.runInContext(`
    var __role='SUPER_ADMIN';
    requireRole_=function(t,r){ if(r==='SUPER_ADMIN'&&__role!=='SUPER_ADMIN') throw new Error('no'); return {role:__role,name:'x'}; };
    mcAccessScope_=function(){return {all:true};}; featCanSee_=function(){return true;};
    openAppSpreadsheet_=function(){return {};}; featMonthSheetByName_=function(){return {getName:function(){return 'DECEMBER 2026';}};};
    featClosedDaysInMonth_=function(){return 10;}; getMonthIndexFromSheetName_=function(){return 12;}; getMonthlySheets_=function(){return [];}; featAudit_=function(){}; withAppRequest_=undefined;
    getKPIDataMap_=function(){return {a:3100,b:1000};}; kpiNameKey_=function(v){return v;};
    featParseMonth_=function(){ var d1={},d2={}; for(var i=1;i<=10;i++){d1[i]=100; d2[i]= i<=8?10:'';} 
      return {vjs:[{team:'T1',vj:'a',days:d1},{team:'T1',vj:'b',days:d2}],dayCols:{},mcRows:{},mcDays:{}}; };
  `, ctx);
  return ctx;
}
test('flag off refuses', () => {
  const c = load({});
  const r = c.hubGetSmartKpi('DECEMBER 2026', 't'.repeat(64));
  assert.strictEqual(r.success, false); assert.match(r.message, /HUB_ENABLED/);
});
test('parity with legacy forecast + enrichments', () => {
  const c = load({ HUB_ENABLED: 'true' });
  const r = c.hubGetSmartKpi('DECEMBER 2026', 't');
  const legacy = c.featForecast_({ getName: () => 'DECEMBER 2026' }, { all: true });
  assert.strictEqual(r.success, true);
  assert.strictEqual(r.overall.mtd, legacy.overall.mtd); // 1000 + 80
  assert.strictEqual(r.overall.projected, legacy.overall.projected);
  assert.strictEqual(r.overall.mtd, 1080);
  const a = r.vjs.find(v => v.vj === 'a');
  assert.strictEqual(a.expectedToDate, 1000); // 3100*10/31
  assert.strictEqual(a.coverage, 100);
  const b = r.vjs.find(v => v.vj === 'b');
  assert.strictEqual(b.coverage, 80); assert.strictEqual(r.provisional, true);
  assert.strictEqual(r.teams[0].contribution, 100);
  assert.ok(b.risk >= 2);
});
test('VJ role refused, set flag needs SUPER_ADMIN', () => {
  const c = load({ HUB_ENABLED: 'true' });
  vm.runInContext("__role='VJ'", c);
  assert.strictEqual(c.hubGetSmartKpi('x', 't').success, false);
  vm.runInContext("__role='ADMIN'", c);
  assert.strictEqual(c.hubSetEnabled(true, 't').success, false);
});
