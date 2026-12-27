const {chromium,devices}=require(process.env.ACE_NM?process.env.ACE_NM+'playwright':'playwright');const fs=require('fs'),path=require('path');
const SRC=process.env.ACE_SRC||'/home/user/ace-live-tracking-github/published-system/Index.html';
const NM=process.env.ACE_NM;
let fcss='';for(const w of [300,400,500,600,700])for(const [s,r] of [['latin','U+0000-00FF,U+2000-206F'],['thai','U+0E01-0E5B,U+200C-200D,U+25CC']])fcss+=`@font-face{font-family:'IBM Plex Sans Thai';font-weight:${w};src:url(https://fonts.gstatic.com/${s}-${w}) format('woff2');unicode-range:${r}}`;
function mock(){
 const teams=['ACE A','ACE B','ACE C','ACE STAR','ACE NOVA','ACE LUNA'];const names=['มีนา','ฟ้าใส','น้ำหวาน','พลอยใส','จินนี่','ลูกปัด','เมย์','ข้าวหอม'];
 const avatar=n=>'https://ui-avatars.com/api/?name='+encodeURIComponent(n);
 const now=new Date();
 const vjs=(t)=>names.map((n,i)=>({vjName:n,tiktokId:'ace_vj'+(i+1),profilePic:avatar(n),value:i==0?'12500':i==1?'8300':i==2?'OFF':''}));
 const setup={success:true,sheetName:'December 2026',allSheets:['December 2026','November 2026','October 2026'],teams,dailyEntryTeams:teams,teamAccounts:{'ACE A':['ace.live.a']},dailyEntryTeamAccounts:{'ACE A':['ace.live.a']},liveAccountOptions:['ace.live.a','ace.live.b'],teamLogos:{}};
 const all=[];const dt={};for(let d=1;d<=31;d++)dt[d]=0;
 teams.forEach((t,ti)=>names.slice(0,5).forEach((n,i)=>{let tot=0;const b=[];for(let d=1;d<=31;d++){const v=d<=24?((ti*7+i*13+d*17)%23)*700:0;tot+=v;dt[d]+=v;b.push({day:d,value:v?String(v):'',diamonds:v,status:v?'DIAMOND':'MISSING'})}all.push({vjName:n+(ti+1),teamName:t,total:tot,activeDays:20,dailyBreakdown:b,tiktokId:'ace'+ti+i,profilePic:avatar(n),targetDiamond:200000,kpiProgress:Math.min(100,Math.round(tot/2000))})}));
 all.sort((a,b)=>b.total-a.total);const ts=teams.map(t=>{const v=all.filter(x=>x.teamName==t);return{teamName:t,totalDiamonds:v.reduce((a,x)=>a+x.total,0),targetDiamond:1e6,vjCount:v.length,vjs:v}}).sort((a,b)=>b.totalDiamonds-a.totalDiamonds);
 const summary={success:true,sheetName:setup.sheetName,allSheets:setup.allSheets,grandTotal:all.reduce((a,x)=>a+x.total,0),grandTarget:6e6,teamsSummary:ts,teamLogos:{},dailyTotals:dt,topVJs:all.slice(0,10),allVJsDetailed:all};
 window.__srv=window.__srv||{};const R={getMyShortcuts:()=>({success:true,keys:JSON.parse(sessionStorage.srvKeys||'{}')}),saveMyShortcuts:k=>{if(window.__failSave)return{success:false,message:'x'};sessionStorage.srvKeys=JSON.stringify(k);return{success:true}},getAppStartupData:()=>({success:true,data:{system:{success:true,systemVersion:'8.13.2'},role:window.__role,entrySetup:setup,mcPageAccess:{active:true,configured:false,pages:['form','summary','downloads','kpi','bonus','op','revenue','notificationCenter']}}}),
 getDailyEntrySetup:()=>setup,getDailyEntryVJs:(t)=>({success:true,vjs:vjs(t),mcName:'มีน'}),getSummaryData:()=>summary,getGoalProgress:()=>({success:true,sheetName:setup.sheetName,daysInMonth:31,closedDays:23,expectedPct:74,overall:{target:7500000,requiredPerDay:243362,mtd:5553100,mtdPct:74,projected:7480000,projectedPct:99,status:'on_track'},teams:[],vjsWithoutKpi:0,behind:[],top:[],canEdit:true,canEditOverall:true}),
 getAppNotifications:()=>({success:true,announcements:[{id:'a',type:'update',status:'update',title:'อัปเดตระบบ',message:'เพิ่มหน้าตามือถือใหม่'}]}),
 getTodaySubmissionAlert:()=>({success:true,sheetName:setup.sheetName,day:24,pendingTeams:['ACE B','ACE C'],submittedTeams:['ACE A','ACE STAR','ACE NOVA'],updateTime:'08:00'}),
 getTabTodoCounts:()=>({success:true,counts:{}}),getI18nDictionary:()=>({version:'x',dict:{}}),getAvatarIndex:()=>({success:true,index:{}}),saveDailyData:()=>({success:true,message:'บันทึกสำเร็จ'}),getAppBuildInfo:()=>({build:window.ACE_APP_BUILD,version:window.ACE_APP_BUILD})};
 window.__R=R;window.__calls=[];
 const mk=(s,f)=>{const o={};o.withSuccessHandler=h=>mk(h,f);o.withFailureHandler=h=>mk(s,h);o.withUserObject=()=>mk(s,f);
  (window.__names||[]).forEach(p=>{o[p]=(...a)=>{window.__calls.push([p,a]);window.__gas(p,JSON.stringify(a)).then(r=>{r=JSON.parse(r);if(r.e){f&&f(new Error(r.e))}else s&&s(r.v)})}});return o};
 window.google={script:{run:mk(),url:{getLocation:cb=>cb({hash:'',parameter:{},parameters:{}})},history:{push(){},replace(){},setChangeHandler(){}},host:{close(){}}}};
}
async function open(browser,o={}){
 const {w=390,h=844,dpr=1,role='SUPER_ADMIN',desktop=false,extra=null,html=null}=o;
 const ctx=await browser.newContext(desktop?{viewport:{width:w,height:h},deviceScaleFactor:dpr,userAgent:'Mozilla/5.0 (Windows NT 10.0) Chrome/120 ACELiveDesktop/1.4.1'}:{viewport:{width:w,height:h},deviceScaleFactor:dpr,isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36',locale:'th-TH',timezoneId:'Asia/Bangkok'});
 const page=await ctx.newPage();await page.exposeFunction('__gas',o.gas);page.setDefaultTimeout(4000);page.errs=[];page.on('pageerror',e=>page.errs.push(e.message));
 await page.route('**/*',r=>{const u=r.request().url();
  if(u==='https://app.test/'){let s=html||fs.readFileSync(SRC,'utf8');if(extra){const i=s.lastIndexOf('</body>');s=s.slice(0,i)+fs.readFileSync(extra,'utf8')+s.slice(i)}return r.fulfill({contentType:'text/html; charset=utf-8',body:s})}
  if(u.includes('fonts.googleapis.com'))return r.fulfill({contentType:'text/css',body:fcss});
  let m=u.match(/gstatic\.com\/(latin|thai)-(\d+)/);if(m)return r.fulfill({headers:{'access-control-allow-origin':'*'},contentType:'font/woff2',body:fs.readFileSync(NM+`@fontsource/ibm-plex-sans-thai/files/ibm-plex-sans-thai-${m[1]}-${m[2]}-normal.woff2`)});
  if(u.includes('font-awesome')){const p=u.split('6.4.0/')[1].split('?')[0];return r.fulfill({headers:{'access-control-allow-origin':'*'},contentType:p.endsWith('css')?'text/css':'font/woff2',body:fs.readFileSync(NM+'@fortawesome/fontawesome-free/'+p)})}
  if(u.includes('chart.js'))return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(NM+'chart.js/dist/chart.umd.min.js')});
  if(u.includes('ui-avatars')){const n=decodeURIComponent((u.match(/name=([^&]*)/)||[])[1]||'?');const hue=[...n].reduce((a,c)=>a+c.charCodeAt(0),0)*37%60+250;return r.fulfill({contentType:'image/svg+xml',body:`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="hsl(${hue},65%,58%)"/><text x="40" y="52" font-size="34" font-family="sans-serif" fill="#fff" text-anchor="middle">${n[0]}</text></svg>`})}
  return r.abort()});
 await page.addInitScript(`window.__names=${JSON.stringify(o.names)};window.__role=${JSON.stringify(role)};(${mock})()`);
 if(o.clock)await page.clock.install();await page.goto('https://app.test/');
 await page.waitForFunction(()=>window.aceAppRuntime&&window.aceAppRuntime.modulesReady,null,{timeout:20000});
 if(!o.login){await page.evaluate(([r,tok])=>showMainApp({role:r,name:'มีน',username:'meen',sessionToken:tok}),[role,o.token]);
 await page.waitForTimeout(4500); if(!o.keepAlert)await page.evaluate(()=>{const m=document.getElementById('pendingAlertModal');if(m)m.classList.add('hidden')});
 await page.evaluate(()=>{document.querySelectorAll('.fixed.inset-0').forEach(e=>{if(e.id&&e.id!=='mobileMenuBackdrop'&&e.id!=='loginOverlay'&&!e.classList.contains('hidden'))console.log(e.id)})});}
 return page}
module.exports={open,chromium,mock};
