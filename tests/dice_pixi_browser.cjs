/* Real GPU-backed browser smoke test under NORA's CSP. No production services. */
const { chromium } = require("../dice-renderer/node_modules/playwright");
const { createServer } = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const web = path.resolve(__dirname, "../community_bot/web");
const files = {"/dice-core.js":path.join(web,"dice-core.js"),"/dice-pixi.js":path.join(web,"dice-pixi.js"),"/vendor/pixi-dice.min.js":path.resolve(__dirname,"../dice-renderer/pixi-dice.min.js")};
const server=createServer((req,res)=>{
 res.setHeader("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self';");
 if(req.url==="/"){res.setHeader("Content-Type","text/html");return res.end('<!doctype html><canvas id="battle"></canvas><script src="/dice-core.js"></script><script src="/dice-pixi.js"></script>')}
 const file=files[req.url.split("?")[0]];if(!file){res.statusCode=404;return res.end()}res.setHeader("Content-Type","text/javascript");res.end(fs.readFileSync(file));
});
(async()=>{
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));let browser;
 try{
 browser=await chromium.launch({headless:true,args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 const page=await browser.newPage({viewport:{width:430,height:900},deviceScaleFactor:2});
 const errors=[];page.on("pageerror",e=>errors.push(String(e)));
 await page.goto("http://127.0.0.1:"+server.address().port);
 const result=await page.evaluate(async()=>{
  const canvas=document.querySelector("canvas"),C=window.NoraDiceCore;
  const renderer=await window.NoraDicePixi.create(canvas,{height:444});
  const g=C.create([0,1,2,3,4],"duel",()=>.4);
  for(let k=0;k<15;k++){C.add(g,g.you,k,k%7+1,k);C.add(g,g.opp,(k+3)%18,k%7+1,k)}
  C.spawn(g,g.you,true);C.spawn(g,g.opp,true);
  for(let n=0;n<45;n++){C.tick(g,1/120);for(const e of g.events.splice(0))renderer.event(e,g);renderer.render(g,{selected:0,drag:-1,fx:[]})}
  const gl=canvas.getContext("webgl2")||canvas.getContext("webgl");
  if(!gl)throw Error("Not WebGL");
  renderer.destroy();
  return {version:window.NoraDicePixiLib.VERSION,width:canvas.width,height:canvas.height};
 });
 assert.equal(result.version,"8.19.0");assert.deepEqual(errors,[]);console.log("Real PixiJS WebGL initialization, render and disposal passed",result);
 }finally{if(browser)await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
