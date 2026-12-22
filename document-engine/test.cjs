'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const JSZip=require('jszip'),{PDFDocument}=require('pdf-lib');
const {Document, Packer, Paragraph, Header}=require('docx');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
 const page=await browser.newPage({acceptDownloads:true});
 await page.setContent('<!doctype html><html lang="th"><body><img alt="ACE" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j3ioAAAAASUVORK5CYII="></body></html>');
 await page.addScriptTag({path:require.resolve('jszip/dist/jszip.min.js')});
 await page.addScriptTag({path:require.resolve('pdf-lib/dist/pdf-lib.min.js')});
 await page.addScriptTag({content:`var loggedUserInfo={username:'TEST',sessionToken:'TEST_TOKEN'}; var google={script:{run:{withSuccessHandler(fn){this.success=fn;return this},withFailureHandler(fn){this.failure=fn;return this},getWatermarkInfo(){this.success({username:loggedUserInfo.username,name:'ทดสอบ 测试',employeeCode:'TEST-001'})}}}};`});
 const script=fs.readFileSync(path.join(__dirname,'GlobalDocumentEngine.html'),'utf8').split('<script id="ace-global-document-engine">')[1].split('</script>')[0];
 await page.addScriptTag({content:script});
 async function convert(input,name,type='application/octet-stream'){const result=await page.evaluate(async ({a,name,type})=>Array.from(new Uint8Array(await (await AceDocumentEngine.transform(new Blob([new Uint8Array(a)],{type}),name)).arrayBuffer())),{a:[...input],name,type});return Buffer.from(result)}
 const p=await PDFDocument.create();p.addPage([595,842]);p.addPage([842,595]);const out=await convert(await p.save(),'two.pdf');
 const pp=await PDFDocument.load(out);assert.equal(pp.getPageCount(),2);assert(pp.getPages().every(x=>x.node.Contents())); console.log('PASS PDF: two pages, portrait/landscape');
 const x=new JSZip(),n='http://schemas.openxmlformats.org/spreadsheetml/2006/main',c='http://schemas.openxmlformats.org/package/2006/content-types';
 x.file('[Content_Types].xml','<Types xmlns="'+c+'"><Default Extension="xml" ContentType="application/xml"/></Types>');
 const sheet='<worksheet xmlns="'+n+'"><sheetData><row r="1"><c r="A1"><v>42</v></c></row></sheetData><pageSetup orientation="landscape"/><headerFooter><oddFooter>&amp;Rpage</oddFooter></headerFooter></worksheet>';
 x.file('xl/worksheets/sheet1.xml',sheet);x.file('xl/worksheets/sheet2.xml',sheet);
 const z=await JSZip.loadAsync(await convert(await x.generateAsync({type:'nodebuffer'}),'multi.xlsx'));
 for(const i of [1,2]){const s=await z.file('xl/worksheets/sheet'+i+'.xml').async('string');assert(s.includes('<v>42</v>'));assert(s.includes('legacyDrawingHF'));assert(s.includes('picture'));assert(s.includes('&amp;Rpage'));assert(s.includes('&amp;C&amp;G'));}
 assert(Object.keys(z.files).some(n=>n.endsWith('.vml')));console.log('PASS XLSX: two sheets, cells/footer preserved, screen and print relationships');
 const doc=await Packer.toBuffer(new Document({sections:[{headers:{default:new Header({children:[new Paragraph('Existing header')]})},children:[new Paragraph('KEEP TH EN CN')]},{children:[new Paragraph('SECOND')]}]}));
 const wd=await JSZip.loadAsync(await convert(doc,'two.docx'));const xml=await wd.file('word/document.xml').async('string');assert(xml.includes('KEEP TH EN CN'));assert(xml.includes('SECOND'));assert(Object.keys(wd.files).filter(x=>/^word\/aceDocEngine.*\.xml$/.test(x)).length===6);const headers=await Promise.all(Object.keys(wd.files).filter(x=>/^word\/aceDocEngine.*\.xml$/.test(x)).map(n=>wd.file(n).async('string')));assert(headers.every(h=>h.includes('behindDoc="1"')));assert(headers.some(h=>h.includes('Existing header')));console.log('PASS DOCX: two sections, six header parts, existing header and text preserved');
 const h=await convert(Buffer.from('<html><body><table><tr><td>42</td></tr></table></body></html>'),'a.html');assert(h.toString().includes('background-image'));assert(h.toString().includes('TEST-001'));assert(h.toString().includes('42'));console.log('PASS HTML: image and identity text, content unchanged');
 const img=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=800;c.height=400;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,800,400);return c.toDataURL().split(',')[1]});const inP=Buffer.from(img,'base64');const outP=await convert(inP,'img.png','image/png');assert(!inP.equals(outP));assert(outP.readUInt32BE(16)===800);assert(outP.readUInt32BE(20)===400);console.log('PASS PNG: pixels updated, dimensions unchanged');
 const csv=Buffer.from('Name,Score\nTest,42\n');assert(csv.equals(await convert(csv,'data.csv')));console.log('PASS CSV byte-for-byte unchanged');
 const dl=page.waitForEvent('download');await page.evaluate(()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['<html><body>TEST BODY</body></html>'],{type:'text/html'}));a.download='hook.html';a.click();URL.revokeObjectURL(a.href);});const download=await dl;const downloaded=fs.readFileSync(await download.path(),'utf8');assert(downloaded.includes('TEST-001'));console.log('PASS intercepted anchor download despite immediate URL revocation');
 await page.evaluate(()=>{google.script.run.getWatermarkInfo=function(){this.failure()}});await assert.rejects(()=>convert(Buffer.from('<html><body>data</body></html>'),'denied.html'),/Identity lookup failed/);console.log('PASS failed identity rejected');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
