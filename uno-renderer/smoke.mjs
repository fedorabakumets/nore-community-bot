import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
const root=resolve(process.argv[2]);
const snapshot={code:'TEST01',phase:'playing',revision:1,own:0,host:0,
  seats:[{name:'Tester',count:3,bot:false},{name:'Bot',count:7,bot:true}],
  hand:[{id:1,color:'rose',value:'5'},{id:2,color:'mint',value:'2'},{id:3,color:'',value:'+4'}],
  playable:[1],color:'rose',turn:0,top:{id:4,color:'rose',value:'3'},
  discard:[{id:4,color:'rose',value:'3'}],discard_count:1,deck_count:97,direction:1,winner:null,move:null};
const parent=`<!doctype html><meta name="viewport" content="width=device-width"><iframe title="UNO" src="/index.html" style="border:0;width:100vw;height:100vh"></iframe><script>
window.received=[]; const room=${JSON.stringify(snapshot)};
addEventListener('message',e=>{if(e.origin!==location.origin||e.source!==document.querySelector('iframe').contentWindow)return;
 window.received.push(e.data);if(e.data.type==='boot') e.source.postMessage({channel:'nora-unoverse-v1',type:'snapshot',room,ui:{pending:false,wild:null,called:false}},location.origin);});
</script>`;
const server=createServer(async(req,res)=>{
  try{
    if(req.url==='/'){res.setHeader('content-type','text/html');res.end(parent);return;}
    const name=resolve(root,'.'+req.url);
    if(!name.startsWith(root+'/')){res.writeHead(404).end();return;}
    res.setHeader('content-type',({'.html':'text/html','.js':'text/javascript','.css':'text/css'}[extname(name)]??'text/plain'));
    res.setHeader('content-security-policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'self'");
    res.end(await readFile(name));
  }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 const page=await browser.newPage({viewport:{width:390,height:700},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.waitForFunction(()=>window.received.some(e=>e.type==='ready'),{},{timeout:60000});
 const frame=page.frameLocator('iframe');
 assert.equal(await frame.locator('canvas').count(),1);
 await frame.locator('[data-card-id="1"]').click();
 await page.waitForFunction(()=>window.received.some(e=>e.type==='play'&&e.id==='1'));
 assert.equal(await frame.locator('[data-card-id="3"]').getAttribute('aria-disabled'),'true');
 await frame.locator('[data-card-id="3"]').dispatchEvent('click');
 assert.equal(await page.evaluate(()=>window.received.filter(e=>e.type==='play'&&e.id==='3').length),0);
 await frame.locator('body').press('Escape');
 await page.waitForFunction(()=>window.received.some(e=>e.type==='exit'));
 assert.deepEqual(errors,[]);
 console.log('Original 3D arena and authorized card bridge rendered in mobile Chromium');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
