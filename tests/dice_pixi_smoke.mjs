import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const root=fileURLToPath(new URL("../",import.meta.url));
const html='<!doctype html><meta charset="utf-8"><body data-result="pending"><canvas id="battle"></canvas><canvas id="preview"></canvas><script src="/dice-core.js"></script><script src="/dice.js"></script><script type="module" src="/smoke.mjs"></script>';
const browserTest=`
import {createRenderer} from "/bundle.js";
try{
const C=window.NoraDiceCore;
const canvas=document.getElementById("battle"),g=C.create([0,1,2,3,4],"duel",()=>.25);
const scene=await createRenderer(canvas,C,{height:444,resolution:1});
for(let i=0;i<5;i++){C.add(g,g.you,i,i+1,i);C.add(g,g.opp,i,i+1,i)}
for(let i=0;i<C.bosses.length;i++){g.wave=i+1;const boss=C.spawn(g,g.you,true);boss.pos=30+i*32;}g.wave=3;C.spawn(g,g.you,false,false,"runner");C.spawn(g,g.you,false,false,"tank");
for(let f=0;f<120;f++){C.tick(g,1/60);if(f%4===0)scene.draw(g,{selected:0,drag:-1,fx:[...Array.from({length:6},(_,i)=>({kind:"impact",i,x:35+i*50,y:80,life:.2,max:.4,rad:15})),{kind:"fusion",x:180,y:108,i:9,life:.2,max:.4,rad:20}]})}
const gl=canvas.getContext("webgl2")||canvas.getContext("webgl");
if(!gl||gl.isContextLost())throw Error("Missing WebGL context");
scene.destroy();
const previewCanvas=document.getElementById("preview");
const preview=await createRenderer(previewCanvas,C,{height:222,preview:true,resolution:1});
for(let i=0;i<18;i++)for(const rank of [1,7]){const s=window.NoraDice.previewScenario(i,rank);preview.draw(s.g,{preview:s});for(let j=0;j<120;j++)window.NoraDice.previewStep(s,1/60);preview.draw(s.g,{preview:s})}
preview.destroy();
document.body.dataset.result="pass";
}catch(e){document.body.dataset.result="fail";document.body.textContent=String(e.stack||e)}
`;
const server=createServer(async(req,res)=>{try{
const route=req.url.split("?")[0];const files={"/dice-core.js":"community_bot/web/dice-core.js","/dice.js":"community_bot/web/dice.js","/bundle.js":"dice-renderer/dist/dice-pixi.bundle.js"};
res.setHeader("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self';");
if(route==="/"){res.setHeader("Content-Type","text/html");res.end(html)}else if(route==="/smoke.mjs"){res.setHeader("Content-Type","text/javascript");res.end(browserTest)}else if(files[route]){res.setHeader("Content-Type","text/javascript");res.end(await readFile(root+files[route]))}else{res.statusCode=404;res.end()}
}catch(e){res.statusCode=500;res.end(String(e))}});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
try{
const url="http://127.0.0.1:"+server.address().port;
const child=spawn(process.env.CHROME_BIN||"google-chrome",["--headless","--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--dump-dom","--virtual-time-budget=15000",url]);
let out="",err="";child.stdout.on("data",b=>out+=b);child.stderr.on("data",b=>err+=b);const kill=setTimeout(()=>child.kill("SIGKILL"),60000);
const code=await new Promise((resolve,reject)=>{child.on("error",reject);child.on("close",resolve)}).finally(()=>clearTimeout(kill));
assert.equal(code,0,err.slice(-2000));assert.ok(out.includes('data-result="pass"'),out+"\n"+err.slice(-2000));console.log("Pixi WebGL battle and 36 previews passed under strict CSP");
}finally{server.close()}
