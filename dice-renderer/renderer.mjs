import "pixi.js/unsafe-eval";
import { WebGLRenderer, Container, Graphics, Text, Sprite } from "pixi.js";

// One GPU scene per active match or preview. Simulation is deliberately read-only here.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const col=(c)=>typeof c==="number"?c:Number.parseInt(c.slice(1,7),16);
const fill=(g,c,a=1)=>g.fill({color:col(c),alpha:a});
const stroke=(g,c,w=1,a=1)=>g.stroke({color:col(c),width:w,alpha:a,cap:"round",join:"round"});
const rect=(g,x,y,w,h,r,c,a=1)=>fill(g.roundRect(x,y,w,h,r),c,a);
const disc=(g,x,y,r,c,a=1)=>fill(g.circle(x,y,Math.max(.05,r)),c,a);
const ring=(g,x,y,r,c,w=1,a=1)=>stroke(g.circle(x,y,Math.max(.05,r)),c,w,a);
const line=(g,x,y,a,b,c,w=1,opacity=1)=>stroke(g.moveTo(x,y).lineTo(a,b),c,w,opacity);
const text=(str,size=10,color="#ffffff")=>new Text({text:str,style:{fontFamily:"Arial, sans-serif",fontSize:size,fontWeight:"700",fill:col(color)},resolution:2});
function sprite(texture){const s=new Sprite(texture);s.anchor.set(.5);return s}
function pool(layer,make){const items=[];let used=0;return {reset(){used=0},take(){let n=items[used++];if(!n){n=make();items.push(n);layer.addChild(n)}n.visible=true;return n},finish(){for(let i=used;i<items.length;i++)items[i].visible=false}}}
function motif(g,paths,x=0,y=0,scale=1,c="#ffffff",a=.65){
for(const [xy,closed] of paths){const coords=xy.map((v,k)=>(k%2?y:x)+v*scale);g.moveTo(coords[0],coords[1]);for(let k=2;k<coords.length;k+=2)g.lineTo(coords[k],coords[k+1]);if(closed)g.lineTo(coords[0],coords[1]);stroke(g,c,Math.max(.7,1.35*scale),a)}
}
function boardDie(C,i,rank){const c=C.dice[i].color,[base,accent,paths]=C.skins[i],g=new Graphics();
// Fixed bounds keep the anchor stable for every type and rank.
rect(g,-25,-25,50,50,10,"#080a10",.015);
rect(g,-23,-19,46,43,9,"#030407",.95);rect(g,-23,-23,46,43,9,base);
rect(g,-21,-21,42,38,8,"#101724",.55);rect(g,-20,-20,40,12,6,accent,.13);
stroke(g.roundRect(-23,-23,46,43,9),accent,1.4,.95);
line(g,-16,-21,15,-21,accent,1.2,.7);line(g,-15,18,14,18,c,1.3,.65);
motif(g,paths,0,-2,1.18,accent,.54);
for(const [x,y] of C.pips[rank]){const a=x*10,b=y*9-3;disc(g,a,b,6.1,"#070b13",.9);ring(g,a,b,5.5,accent,.75,.72);disc(g,a,b,3.8,accent);disc(g,a-.8,b-.9,1.4,"#ffffff",.9)}
if(rank>=5){line(g,-23,-13,-23,-20,accent,2);line(g,-23,-20,-15,-23,accent,2);line(g,23,10,23,17,accent,2);line(g,23,17,15,20,accent,2)}
return g}
function polygon(g,xy,c,alpha=1){g.moveTo(xy[0],xy[1]);for(let k=2;k<xy.length;k+=2)g.lineTo(xy[k],xy[k+1]);g.lineTo(xy[0],xy[1]);fill(g,c,alpha)}
function enemyArt(C,kind){
const g=new Graphics(),boss=C.bossSkins[kind],c=boss?boss[1]:kind==="tank"?"#ffc581":kind==="runner"?"#69dbff":"#c0cce8",base=boss?boss[0]:kind==="tank"?"#8b562c":kind==="runner"?"#286989":"#4d5971",r=boss?12:kind==="tank"?9:kind==="runner"?6:6.5;
disc(g,0,0,r+4,c,.10);disc(g,0,2,r+1,"#000000",.55);
if(boss){
const shape=kind==="SNAKE"?[0,-14,11,-6,8,1,12,8,3,13,-8,10,-11,1,-7,-7]:kind==="GUARDIAN"?[-11,-10,0,-14,11,-10,11,3,0,14,-11,3]:kind==="MAGICIAN"?[0,-15,5,-6,13,-4,8,4,9,13,0,8,-9,13,-8,4,-13,-4,-5,-6]:kind==="LEON"?[0,-14,7,-10,13,-9,11,-1,14,6,7,12,-7,12,-14,6,-11,-1,-13,-9,-7,-10]:[-9,-12,9,-12,13,-5,12,7,5,13,-5,13,-12,7,-13,-5];
polygon(g,shape,base);g.moveTo(shape[0],shape[1]);for(let k=2;k<shape.length;k+=2)g.lineTo(shape[k],shape[k+1]);g.lineTo(shape[0],shape[1]);stroke(g,c,1.7,.95);
motif(g,C.skins[boss[2]][2],0,0,.62,c,.95);ring(g,0,0,14,c,1,.35);
}else if(kind==="runner"){polygon(g,[-8,-5,8,0,-8,5,-4,0],base);line(g,-6,-3,7,0,c,1.5);line(g,7,0,-6,3,c,1.5);disc(g,-3,0,1.7,c)}
else if(kind==="tank"){rect(g,-9,-8,18,16,3,base);stroke(g.roundRect(-9,-8,18,16,3),c,1.5);for(let k=-6;k<=6;k+=4){line(g,k,-7,k,-4,c,1.6);line(g,k,4,k,7,c,1.6)}rect(g,-4,-4,8,8,2,"#242b39");disc(g,0,0,2.4,c)}
else{polygon(g,[0,-7,6,-4,7,3,0,7,-7,3,-6,-4],base);disc(g,0,0,3.4,c,.75);disc(g,-1,-1,1.2,"#ffffff")}
return g;
}
export async function createRenderer(canvas,C,options={}){
const h=options.height||222,renderer=new WebGLRenderer();
let stage,disposed=false,lost=false;
try{await renderer.init({canvas,width:360,height:h,resolution:Math.min(2,Math.max(1,options.resolution||1)),antialias:true,backgroundColor:0x090b12,backgroundAlpha:1,autoDensity:false,preference:"webgl",eventMode:"none",powerPreference:"high-performance"});}
catch(e){try{renderer.destroy()}catch{}throw e}
try{
stage=new Container();stage.eventMode="none";
const bg=new Graphics(),marks=new Graphics(),diceLayer=new Container(),enemies=new Container(),shots=new Container(),fx=new Graphics(),labels=new Container();
stage.addChild(bg,marks,diceLayer,enemies,shots,fx,labels);
const dieTextures=new Map(),enemyTextures=new Map(),animations=new WeakMap(),shotTrails=new WeakMap();

const tex=(g)=>{const t=renderer.generateTexture({target:g,resolution:2});g.destroy();return t};
function dieTexture(i,p){const key=i+":"+p;if(!dieTextures.has(key))dieTextures.set(key,tex(boardDie(C,i,p)));return dieTextures.get(key)}
function enemyTexture(kind){if(!enemyTextures.has(kind))enemyTextures.set(kind,tex(enemyArt(C,kind)));return enemyTextures.get(kind)}
const glowG=new Graphics();for(let i=12;i>=1;i--)disc(glowG,0,0,i,"#ffffff",.028+(12-i)*.008);const glow=tex(glowG);
const projectileTextures=C.dice.map((d,i)=>{const g=new Graphics(),c=C.skins[i][1];disc(g,0,0,8,"#080b13",.015);
if(i===0){polygon(g,[-7,-1,5,-3,8,0,5,3,-7,1],c)}
else if(i===1){disc(g,0,0,5.5,"#ff6a30");disc(g,2,0,3.5,"#ffe5a1");polygon(g,[-9,0,-3,-4,-3,4],"#ff8849")}
else if(i===2){polygon(g,[-6,0,0,-3,8,0,0,3],c);line(g,-3,0,6,0,"#ffffff",1)}
else if(i===4){rect(g,-6,-2.5,10,5,1.3,c);rect(g,3,-1.7,3,3.4,1,"#ffffff")}
else if(i===5){disc(g,0,0,4.7,"#507b2b");disc(g,1,-1,3,c);disc(g,-2,2,1.5,"#a2ed85")}
else{motif(g,C.skins[i][2],0,0,.35,c,.95);disc(g,0,0,1.9,c)}
return tex(g)});
const dp=pool(diceLayer,()=>{const c=new Container(),s=new Sprite(),overlay=new Graphics(),label=text("",6);s.anchor.set(.5);label.anchor.set(.5);label.y=14;c.addChild(s,overlay,label);return Object.assign(c,{skin:s,overlay,label})});
const ep=pool(enemies,()=>{const c=new Container(),s=new Sprite(),overlay=new Graphics();s.anchor.set(.5);c.addChild(s,overlay);return Object.assign(c,{skin:s,overlay})});
const sp=pool(shots,()=>{const c=new Container(),a=sprite(glow),b=sprite(projectileTextures[0]);a.blendMode="add";c.addChild(a,b);return Object.assign(c,{halo:a,body:b})});
const tp=pool(labels,()=>{const t=text("");t.anchor.set(.5);return t});
const label=(s,x,y,color="#b7c1d7",size=9)=>{const t=tp.take();if(t.text!==s)t.text=s;t.position.set(x,y);t.style.fill=col(color);t.style.fontSize=size;return t};
const offset=(g,p)=>g.opp&&p===g.you&&!options.preview?222:0;
const bossNames=Object.fromEntries(C.bosses.map(b=>[b[0],b[1]]));
function paintBase(){rect(bg,0,0,360,h,0,"#090b12");for(let y=0;y<h;y+=222){rect(bg,3,y+1,354,218,14,"#101724");stroke(bg.roundRect(3,y+1,354,218,14),"#647795",.8,.34);rect(bg,40,y+37,270,141,12,"#090e19");for(let x=45;x<310;x+=12)for(let v=42;v<175;v+=12)disc(bg,x,y+v,.45,"#8ba2cf",.12);for(let i=0;i<15;i++){const[x,a]=C.pos(i);rect(bg,x-24,a+y-23,48,44,8,"#162132",.9);stroke(bg.roundRect(x-24,a+y-23,48,44,8),"#60718f",.7,.34);disc(bg,x,a+y,1,"#a8b8d7",.2)}const path=()=>bg.moveTo(18,y+29).lineTo(342,y+29).lineTo(342,y+195).lineTo(18,y+195);stroke(path(),"#04060b",14,.95);stroke(path(),"#485e83",11,.35);stroke(path(),"#94b1ed",.9,.45);for(let i=0;i<21;i++){const x=21+i*15;disc(bg,x,y+29,1.1,"#91caff",.27);disc(bg,x,y+195,1.1,"#ff8199",.2)}ring(bg,18,y+29,6,"#8acfff",1.3,.8);ring(bg,18,y+195,6,"#ff5679",1.3,.8);disc(bg,18,y+29,2.4,"#8acfff");disc(bg,18,y+195,2.4,"#ff5679")}}
paintBase();
function zap(g,x,y,a,b,c,seed,alpha=1){const dx=a-x,dy=b-y,len=Math.hypot(dx,dy)||1;const path=()=>{g.moveTo(x,y);for(let i=1;i<7;i++){const f=i/7,n=Math.sin(seed+i*16.8)*4.3;g.lineTo(x+dx*f-dy/len*n,y+dy*f+dx/len*n)}return g.lineTo(a,b)};stroke(path(),c,7,.13*alpha);stroke(path(),c,3,.52*alpha);stroke(path(),"#fff8e4",.9,alpha)}
function drawDie(u,x,y,time,alpha=1,ghost=false){const n=dp.take(),c=C.dice[u.i].color;let a=animations.get(u);if(!a){a={birth:time};animations.set(u,a)}const age=clamp((time-a.birth)/.24),bounce=1+Math.sin(age*Math.PI)*.17;
const recoil=u.cd>0?Math.max(0,1-(C.dice[u.i].interval/u.p-u.cd)/.14):0;
const idle=1+Math.sin(time*2.7+u.i)*.018,scale=ghost?1.12:options.reducedMotion?1:bounce*idle*(1-.055*clamp(recoil));n.position.set(x,y);n.scale.set(scale,scale*(ghost?1:.92+age*.08));n.alpha=alpha;n.skin.texture=dieTexture(u.i,u.p);if(n.label.text!==C.dice[u.i].ru)n.label.text=C.dice[u.i].ru;n.label.style.fill=col(C.skins[u.i][1]);n.overlay.clear();
if(!options.reducedMotion&&[6,7,8,17].includes(u.i)){const a=.18+.10*Math.sin(time*4+u.i);ring(n.overlay,0,-2,22,c,1,a)}
if(u.i===17&&u.p>=3){const q=time*1.7;disc(n.overlay,Math.cos(q)*20,Math.sin(q)*20-2,2,c,.85)}
if(u.i===8&&u.p<7){rect(n.overlay,-18,22,36,2,1,"#ffffff",.1);rect(n.overlay,-18,22,36*clamp(1-u.grow/(options.preview?2.1:14)),2,1,c)}
if(u.silence>0){rect(n.overlay,-23,-23,46,43,9,"#080b13",.73);line(n.overlay,-7,-7,7,7,"#ff829b",2);line(n.overlay,7,-7,-7,7,"#ff829b",2)}
if(ghost)ring(n.overlay,0,0,25,c,1.5,.75);
}
function enemy(e,y,time){const n=ep.take(),[x,a]=C.path(e.pos),kind=e.boss?e.kind:e.type||"normal",r=e.boss?11:kind==="tank"?8:kind==="runner"?4.8:5.8,c=e.boss?"#ff688d":e.poison>0?"#a3ef85":e.ice?"#82dfff":kind==="tank"?"#ffc581":kind==="runner"?"#69dbff":"#c0cce8";
n.position.set(x,a+y);n.skin.texture=enemyTexture(kind);n.skin.rotation=e.boss?Math.sin(time*2)*.08:kind==="runner"?(e.pos<324?0:e.pos<490?Math.PI/2:Math.PI):Math.sin(time*3+e.pos*.04)*.2;n.skin.tint=e.poison>0?0xc0ffb3:e.ice?0xb7eaff:0xffffff;n.skin.alpha=e.flash>0?.75:1;n.overlay.clear();rect(n.overlay,-r-3,-r-6,r*2+6,3,1,"#000000",.8);rect(n.overlay,-r-3,-r-6,(r*2+6)*clamp(e.h/e.max),3,1,c);if(e.poison>0)ring(n.overlay,0,0,r+5,"#94ec80",2,.5);for(let i=0;i<e.ice;i++)disc(n.overlay,Math.cos(i*2.094+time)* (r+3),Math.sin(i*2.094+time)*(r+3),1.8,"#a0e9ff");if(e.shield>0||e.warned)ring(n.overlay,0,0,r+5,e.warned?"#ffda80":"#75caff",1.7,.75+.2*Math.sin(time*8));if(e.boss)label(bossNames[e.kind]||e.kind,x,a+y+r+9,c,7)}
function field(g,p,s,t){const y=offset(g,p),source=s.drag>=0?s.drag:s.selected;
label(p.bot?"СОПЕРНИК / ИИ":"ТВОЁ ПОЛЕ",49,y+12,p.bot?"#ff91a7":"#a8e8d1",8);label("♥".repeat(p.hp)+" · "+Math.floor(p.sp)+" SP",306,y+12,"#d4ddeb",8);label("УБИТО "+p.kills+(p.combo?" / КОМБО "+p.combo:""),55,y+211,"#a1aec4",8);
for(let k=0;k<15;k++){const[x,a]=C.pos(k),u=p.board[k],selected=!p.bot&&source===k,action=!p.bot&&C.mergeAction(p,source,k);if(selected||action){const c=selected?"#e6f4ff":"#75e9a0";rect(marks,x-24,a+y-23,48,44,8,c,.13);stroke(marks.roundRect(x-24,a+y-23,48,44,8),c,1.7,.9)}if(u)drawDie(u,x,a+y,t,s.drag===k&&!p.bot?.45:1)}
for(const e of p.enemies)enemy(e,y,t);if(p.freeze>0)stroke(marks.roundRect(4,y+2,352,216,14),"#80eaff",2,.6);if(p.boost>0)stroke(marks.roundRect(6,y+4,348,212,13),"#ffd080",2,.65)}
function previewField(s,t){const p=s.p,i=s.i,c=C.dice[i].color;label("ДЕМОНСТРАЦИЯ",67,12,"#adbad1",9);for(let k=0;k<15;k++){const u=p.board[k];if(!u)continue;let[x,y]=C.pos(k);if(k===6&&i>=9&&i<=16&&!s.acted&&(s.rank<7||i===9||i===14)){const[a,b]=C.pos(8),q=clamp((s.t-.65)/1.15);line(marks,x+23,y,a-23,b,c,1.5,.65);x+=(a-x)*q;y+=(b-y)*q}drawDie(u,x,y,t)}
for(const e of p.enemies)enemy(e,0,t);
if(i===6||i===7){const[x,y]=C.pos(6);for(const k of [7,11]){const[a,b]=C.pos(k);line(marks,x,y,a,b,c,2,.55);ring(marks,a,b,24,c,1.4,.65)}}
if(i===17){line(marks,72,108,288,108,c,6,.25);if(s.acted)line(marks,180,63,180,153,c,6,.4)}
if(i===15){label("ПОЛЕ СОПЕРНИКА",90,203,"#ff91a7",9);const u=s.g.opp.board[7];if(u)drawDie(u,245,198,t);else label("−1 точка",245,203,"#ff91a7",9)}
if(i===12&&s.acted&&s.merged)label("+"+80*s.rank+" SP",180,35,c,15);if(i===16&&s.acted&&s.merged)label("COMBO "+p.combo,180,35,c,14)}
function draw(g,s={}){if(disposed||lost)return;const t=options.preview?s.preview.t:g.time;marks.clear();fx.clear();dp.reset();ep.reset();sp.reset();tp.reset();
if(options.preview)previewField(s.preview,t);else{if(g.opp)field(g,g.opp,s,t);field(g,g.you,s,t)}
for(const q of g.shots){if(options.preview&&q.p!==g.you)continue;const y=offset(g,q.p),x=q.x,a=q.y+y,c=C.dice[q.i].color;if(q.i===3){zap(fx,q.sx,q.sy+y,x,a,c,q.age*40);continue}
const n=sp.take();n.position.set(x,a);n.rotation=q.angle||0;n.halo.tint=col(c);n.halo.scale.set(q.i===1?1.25:.65);n.body.texture=projectileTextures[q.i];n.body.tint=0xffffff;n.body.scale.set(q.i===1?1.05:.9);
let trail=shotTrails.get(q);if(!trail){trail=[];shotTrails.set(q,trail)}const prev=trail[trail.length-1];if(!prev||Math.hypot(prev[0]-x,prev[1]-a)>1){trail.push([x,a]);if(trail.length>8)trail.shift()}for(let j=1;j<trail.length;j++){const v=j/trail.length;line(fx,...trail[j-1],...trail[j],c,Math.max(.6,v*(q.i===1?5:2.5)),v*.42)}}
for(const f of options.preview?s.preview.fx:s.fx||[]){
const i=f.i,c=f.c||C.dice[i]?.color||"#d6e5ff",q=clamp(1-f.life/f.max),a=1-q,x=f.enemy&&options.preview?245:f.x,y=f.enemy&&options.preview?198:f.y;
if(f.kind==="arc"){zap(fx,x,y,f.a,f.b,c,t*30,a);continue}
if(f.kind==="spark"){disc(fx,x,y,1.4*a+.2,c,a);continue}
if(f.kind==="recoil"){if(!options.reducedMotion){ring(fx,x,y,17+7*q,c,1.4*a,a*.55);disc(fx,x,y,4+4*q,c,a*.16)}continue}
const radius=4+(f.rad||20)*q;
if(f.kind==="impact"&&i===1){disc(fx,x,y,radius*.72,"#ff6a2f",.21*a);ring(fx,x,y,radius,"#ffb14f",3*a+.3,a);for(let k=0;k<8;k++){const v=k*Math.PI/4;disc(fx,x+Math.cos(v)*radius,y+Math.sin(v)*radius,2.4*a,"#ffe6ad",a)}}
else if(f.kind==="impact"&&i===2){for(let k=0;k<6;k++){const v=k*Math.PI/3;line(fx,x+Math.cos(v)*3,y+Math.sin(v)*3,x+Math.cos(v)*radius,y+Math.sin(v)*radius,"#a8eeff",1.7*a,a)}ring(fx,x,y,radius*.7,c,1,a)}
else if(f.kind==="impact"&&i===3){for(let k=0;k<3;k++){const v=k*Math.PI*2/3+t*4;zap(fx,x,y,x+Math.cos(v)*radius,y+Math.sin(v)*radius,c,t*25+k,a)}}
else if(f.kind==="impact"&&i===5){for(let k=0;k<5;k++){const v=k*Math.PI*2/5;disc(fx,x+Math.cos(v)*radius*.55,y+Math.sin(v)*radius*.55,4+q*3,c,a*.24)}ring(fx,x,y,radius,c,1.5,a*.8)}
else if(f.kind==="impact"&&i===4){for(let k=0;k<4;k++){const v=k*Math.PI/2+.5;line(fx,x,y,x+Math.cos(v)*radius,y+Math.sin(v)*radius,"#e8eeff",2*a,a)}ring(fx,x,y,radius,c,1.2,a)}
else if(f.kind==="fusion"||f.kind==="summon"){const rr=radius*.8;ring(fx,x,y,rr,c,2*a+.2,a);for(let k=0;k<4;k++){const v=k*Math.PI/2+q*1.5;disc(fx,x+Math.cos(v)*rr,y+Math.sin(v)*rr,2*a,c,a)}disc(fx,x,y,7+q*5,c,.25*a)}
else if(f.kind==="death"){for(let k=0;k<6;k++){const v=k*Math.PI/3;rect(fx,x+Math.cos(v)*radius-1,y+Math.sin(v)*radius-1,2.5*a,2.5*a,.4,c,a)}ring(fx,x,y,radius,c,1,a)}
else{ring(fx,x,y,radius,c,2*a+.2,a);ring(fx,x,y,radius+3,c,4,a*.15);if(q<.35)disc(fx,x,y,6+10*q,c,a*.2)}
}
if(!options.preview&&s.drag>=0&&s.point&&g.you.board[s.drag])drawDie(g.you.board[s.drag],s.point[0],s.point[1],t,.9,true);if(s.paused)label("ПАУЗА",180,12,"#ffffff",11);dp.finish();ep.finish();sp.finish();tp.finish();renderer.render({container:stage})}
function contextLost(e){e.preventDefault();lost=true;options.onLost?.()}
function contextRestored(){// Rebuild resources on a new match instead of reviving stale GPU textures.
options.onLost?.()}
canvas.addEventListener("webglcontextlost",contextLost);canvas.addEventListener("webglcontextrestored",contextRestored);
return {draw,destroy(){if(disposed)return;disposed=true;canvas.removeEventListener("webglcontextlost",contextLost);canvas.removeEventListener("webglcontextrestored",contextRestored);stage.destroy({children:true});for(const t of [...dieTextures.values(),...enemyTextures.values(),glow,...projectileTextures])t.destroy(true);renderer.destroy({removeView:false})}};
}catch(e){try{stage?.destroy({children:true});renderer.destroy({removeView:false})}catch{}throw e}
}
