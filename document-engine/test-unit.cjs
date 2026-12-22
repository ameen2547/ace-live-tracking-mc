'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {createCanvas,loadImage}=require('@napi-rs/canvas');
const PDFLib=require('pdf-lib'),JSZip=require('jszip');
function domCanvas(){const c=createCanvas(1,1);c.toBlob=(cb,type,quality)=>{try{cb(new Blob([c.toBuffer(type||'image/png',quality)],{type}))}catch(e){cb(null)}};return c}
const doc={createElement:tag=>{assert.equal(tag,'canvas');return domCanvas()},querySelectorAll:()=>[],addEventListener(){},documentElement:{lang:'th'},fonts:{ready:Promise.resolve()}};
const url={createObjectURL(){return 'blob:test'},revokeObjectURL(){}};
const callbacks={withSuccessHandler(f){this.success=f;return this},withFailureHandler(f){this.failure=f;return this},getWatermarkInfo(){this.success({username:'TEST',name:'ทดสอบ 测试',employeeCode:'EMP-TEST'})}};
const sandbox={console,document:doc,Blob,Intl,Date,Map,Set,WeakMap,WeakSet,Array,Object,Promise,Uint8Array,Math,setTimeout:(fn,ms)=>{const t=setTimeout(fn,ms);t.unref();return t},clearTimeout,loggedUserInfo:{username:'TEST',sessionToken:'test'},google:{script:{run:callbacks}},URL:url,HTMLAnchorElement:class {click(){}},EventTarget:class{dispatchEvent(){}},MutationObserver:class{observe(){}},PDFLib,JSZip,createImageBitmap:async b=>{const im=await loadImage(Buffer.from(await b.arrayBuffer())); im.close=()=>{};return im}};
sandbox.window=sandbox;
const source=fs.readFileSync(path.join(__dirname,'GlobalDocumentEngine.html'),'utf8').split('<script id="ace-global-document-engine">')[1].split('</script>')[0];
vm.runInNewContext(source,sandbox);
const E=sandbox.AceDocumentEngine;
(async()=>{
 const p=await PDFLib.PDFDocument.create();p.addPage([595,842]);p.addPage([842,595]);const out=await E.transform(new Blob([await p.save()]),'two.pdf');const pp=await PDFLib.PDFDocument.load(await out.arrayBuffer());assert.equal(pp.getPageCount(),2);assert(pp.getPages().every(x=>x.node.Contents()));console.log('PASS PDF: actual pdf-lib, two page contents');
 const c=createCanvas(800,400);c.getContext('2d').fillRect(0,0,800,400);const orig=c.toBuffer('image/png');const b=await E.transform(new Blob([orig],{type:'image/png'}),'test.png');const res=Buffer.from(await b.arrayBuffer());assert(!res.equals(orig));assert.equal(res.readUInt32BE(16),800);assert.equal(res.readUInt32BE(20),400);console.log('PASS PNG: actual canvas, output differs, dimensions preserved');
 const csv=new Blob(['Name,Score\nTest,42']);assert.equal(await E.transform(csv,'x.csv'),csv);console.log('PASS CSV: same blob, no data changed');
 assert.equal(E.kind('Report.DOCX'),'docx');assert.equal(E.kind('Report.XLSX'),'xlsx');assert.equal(E.kind('a.jpeg'),'jpeg');assert.equal(E.kind('a.exe'),'');console.log('PASS type routing');
 callbacks.getWatermarkInfo=function(){this.failure()};await assert.rejects(()=>E.transform(new Blob(['test']),'bad.pdf'),/Identity lookup failed/);console.log('PASS failed identity rejection');
 callbacks.getWatermarkInfo=function(){this.success({username:'OTHER'})};await assert.rejects(()=>E.transform(new Blob(['test']),'bad.pdf'),/Identity changed/);console.log('PASS identity mismatch rejection');
})().catch(e=>{console.error(e);process.exitCode=1});
