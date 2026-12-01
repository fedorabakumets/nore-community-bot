/* DICE REBORN: retained PixiJS scene, no alternate renderer. Simulation stays in dice-core. */
(function(global){
"use strict";
const C=global.NoraDiceCore,D=C.dice;
let loading=null;
function load(){
 if(global.NoraDicePixiLib)return Promise.resolve(global.NoraDicePixiLib);
 if(loading)return loading;
 loading=new Promise((resolve,reject)=>{
  const script=document.createElement("script");script.src="/vendor/pixi-dice.min.js?v=8.19.0";script.async=true;
  const fail=()=>{script.remove();reject(Error("PixiJS unavailable"))};
  const timer=setTimeout(()=>fail(),20000);script.onload=()=>{clearTimeout(timer);global.NoraDicePixiLib?resolve(global.NoraDicePixiLib):fail()};script.onerror=()=>{clearTimeout(timer);fail()};
  document.head.appendChild(script);
 }).catch(e=>{loading=null;throw e});
 return loading;
}
const color=(s)=>typeof s==="number"?s:parseInt(String(s).replace(/^#/,"").slice(0,6),16)||0xffffff;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>{a=color(a);b=color(b);return [16,8,0].reduce((r,k)=>r|(Math.round(((a>>k)&255)*(1-t)+((b>>k)&255)*t)<<k),0)};
const fill=(g,c,a=1)=>g.fill({color:color(c),alpha:clamp(a)});
const stroke=(g,c,w=1,a=1)=>g.stroke({color:color(c),width:w,alpha:clamp(a),cap:"round",join:"round"});
function rect(g,x,y,w,h,r,c,a=1){g.roundRect(x,y,w,h,r);fill(g,c,a)}
function outline(g,x,y,w,h,r,c,a=1,l=1){g.roundRect(x,y,w,h,r);stroke(g,c,l,a)}
function dot(g,x,y,r,c,a=1){if(r>0){g.circle(x,y,r);fill(g,c,a)}}
function ring(g,x,y,r,c,a=1,w=1){g.circle(x,y,r);stroke(g,c,w,a)}
function line(g,xy,c,w=1,a=1){g.moveTo(xy[0],xy[1]);for(let k=2;k<xy.length;k+=2)g.lineTo(xy[k],xy[k+1]);stroke(g,c,w,a)}
function lightning(g,x,y,a,b,c,phase){const dx=a-x,dy=b-y,len=Math.hypot(dx,dy)||1,xy=[x,y];for(let j=1;j<7;j++){const t=j/7,n=Math.sin(phase*37+j*18.2)*5;xy.push(x+dx*t-dy/len*n,y+dy*t+dx/len*n)}xy.push(a,b);line(g,xy,c,8,.12);line(g,xy,c,3,.8);line(g,xy,0xfff8de,1,.95)}
function dieArt(g,i,rank){
 const c=color(D[i].color),dark=mix(c,0x080a15,.78),mid=mix(c,0x111526,.48);
 rect(g,-24,-17,48,42,10,0x000000,.5);rect(g,-23,-22,46,44,10,dark);
 rect(g,-22,-21,44,39,9,mid);rect(g,-20,-19,40,33,8,mix(c,0xffffff,.07),.17);
 outline(g,-23,-22,46,44,10,c,.82,1.3);outline(g,-19,-18,38,34,8,c,.23);
 line(g,[-16,-19,13,-19,19,-15],0xffffff,1.4,.48);
 line(g,[-17,17,14,17,20,12],0x000000,2,.45);
 if(rank>=5){outline(g,-25,-24,50,48,12,c,.32,1);outline(g,-27,-26,54,52,14,c,.12,1)}
 for(const [x,y] of C.pips[rank]){const xx=x*10,yy=y*9-1;dot(g,xx,yy+1,5.1,0x050611,.72);dot(g,xx,yy,7,c,.13);dot(g,xx,yy,4.1,c);dot(g,xx-.8,yy-1,2.1,0xffffff,.67)}
}
function label(P,t,x,y,size=9,c=0xa7b0c9){const v=new P.Text({text:t,style:{fontFamily:"Arial",fontSize:size,fontWeight:"600",fill:c}});v.anchor.set(.5);v.position.set(x,y);return v}
function scene(P,app,h){
 const stage=app.stage,background=new P.Graphics(),slotsLayer=new P.Graphics(),diceLayer=new P.Container(),enemyLayer=new P.Graphics(),shotLayer=new P.Graphics(),fxLayer=new P.Graphics(),labels=new P.Container(),ghostLayer=new P.Container();
 for(const child of [background,slotsLayer,diceLayer,enemyLayer,shotLayer,fxLayer,labels,ghostLayer])stage.addChild(child);
 const contexts=new Map(),cells=[],trails=new Map(),hitPulse=new Map(),floating=[],panels=[],enemyLabels=new Map();
 let dead=false;
 const duel=h===444;
 for(let f=0;f<(duel?2:1);f++){
  const y=f*222;
  rect(background,3,y+1,354,220,15,0x111522);outline(background,3,y+1,354,220,15,0x66769e,.35);
  rect(background,6,y+3,348,215,13,0x080b12,.46);
  for(let k=0;k<15;k++){const [x,v]=C.pos(k);rect(background,x-25,y+v-23,50,44,9,0x1b2234,.85);outline(background,x-25,y+v-23,50,44,9,0x8597bd,.17);dot(background,x,y+v,1.2,0xa0add0,.25)}
  const route=[18,y+29,342,y+29,342,y+195,18,y+195];line(background,route,0x04060c,19);line(background,route,0x273148,14);line(background,route,0x7288b8,1,.45);line(background,[18,y+29,342,y+29],0x7288b8,1,.23);
  dot(background,18,y+29,6,0x80e4ff,.22);dot(background,18,y+29,3,0x80e4ff);dot(background,18,y+195,8,0xff496a,.15);dot(background,18,y+195,3,0xff496a);
  const title=label(P,duel&&f===0?"СОПЕРНИК":"ТВОЁ ПОЛЕ",54,y+13,9,duel&&f===0?0xff9aab:0x9fe5ca),hp=label(P,"",290,y+13,9,0xd4e0ff),count=label(P,"",68,y+212,8,0x9ba8c7);labels.addChild(title,hp,count);panels.push({hp,count});
  for(let k=0;k<15;k++){const [x,v]=C.pos(k),node=new P.Container(),status=new P.Graphics(),name=label(P,"",0,15,6,0xe9efff);node.position.set(x,v+y);node.addChild(status,name);node.visible=false;diceLayer.addChild(node);cells.push({node,status,name,art:null,key:null,u:null,started:0})}
 }
 const ghost=new P.Graphics(),pauseBg=new P.Graphics(),pauseText=label(P,"ПАУЗА",180,13,10,0xffffff);ghostLayer.addChild(ghost,pauseBg,pauseText);pauseText.visible=false;
 function context(i,p){const key=i+":"+p;if(!contexts.has(key)){const ctx=new P.GraphicsContext();dieArt(ctx,i,p);contexts.set(key,ctx)}return contexts.get(key)}
 function syncDie(cell,u,now,isDragged){
  if(!u){cell.node.visible=false;cell.u=null;return}
  cell.node.visible=true;const key=u.i+":"+u.p;
  if(cell.key!==key){if(cell.art){cell.node.removeChild(cell.art);cell.art.destroy()}cell.art=new P.Graphics(context(u.i,u.p));cell.node.addChildAt(cell.art,0);cell.key=key;cell.name.text=D[u.i].ru;cell.started=now}
  if(cell.u!==u){cell.u=u;cell.started=now}
  const dt=now-cell.started,pulse=hitPulse.get(u)||0,age=now-pulse;
  let scale=dt<.32?1-Math.exp(-dt*13)*Math.cos(dt*17)*.37:1;if(pulse&&age<.18)scale+=.09*Math.sin(age/.18*Math.PI);
  cell.node.scale.set(scale);cell.node.alpha=isDragged?.42:1;cell.status.clear();
  if(u.i===8&&u.p<7){rect(cell.status,-17,20,34,2,1,0xffffff,.16);rect(cell.status,-17,20,34*clamp(1-u.grow/14),2,1,D[u.i].color)}
  if(u.silence>0){rect(cell.status,-23,-22,46,44,10,0x03050a,.75);line(cell.status,[-9,-9,9,9],0xffa0ae,2);line(cell.status,[-9,9,9,-9],0xffa0ae,2)}
 }
 const off=(g,p)=>g.opp&&p===g.you?222:0;
 function event(e,g){
  if(dead)return;const now=typeof performance!=="undefined"?performance.now()/1000:Date.now()/1000;
  if(e.kind==="fire"&&e.k>=0){const u=e.p.board[e.k];if(u)hitPulse.set(u,now||.001)}
  if(e.kind==="kill"&&Number.isFinite(e.x)&&Number.isFinite(e.y)){const t=label(P,e.boss?"BOSS DOWN":"+ SP",e.x,e.y+off(g,e.p)-10,9,e.boss?0xffd480:0xa8f3bc);labels.addChild(t);floating.push({t,x:e.x,y:e.y+off(g,e.p)-10,at:now});if(floating.length>24){floating.shift().t.destroy()}}
 }
 function render(g,opt={}){
  if(dead)return;
  const now=typeof performance!=="undefined"?performance.now()/1000:Date.now()/1000;
  slotsLayer.clear();enemyLayer.clear();shotLayer.clear();fxLayer.clear();ghost.clear();pauseBg.clear();
  const ps=g.opp?[g.opp,g.you]:[g.you],liveEnemies=new Set(),liveDice=new Set();
  for(let f=0;f<ps.length;f++){const p=ps[f],y=f*222,info=panels[f],source=opt.drag>=0?opt.drag:opt.selected;
   const hp="♥".repeat(p.hp)+"♡".repeat(3-p.hp)+" · "+Math.floor(p.sp)+" SP";if(info.hp.text!==hp)info.hp.text=hp;
   const stat="УБИТО "+p.kills+(p.combo?" / КОМБО "+p.combo:"");if(info.count.text!==stat)info.count.text=stat;
   for(let k=0;k<15;k++){const u=p.board[k], [x,v]=C.pos(k);if(u)liveDice.add(u);const selected=p===g.you&&source===k,valid=p===g.you&&C.mergeAction(p,source,k);
    if(selected||valid){rect(slotsLayer,x-25,v+y-23,50,44,9,selected?0xffffff:0x6ff5af,.13);outline(slotsLayer,x-25,v+y-23,50,44,9,selected?0xe9e9ff:0x77f3a5,.9,1.5)}
    syncDie(cells[f*15+k],u,now,p===g.you&&opt.drag===k&&!!opt.point)}
   for(const e of p.enemies){liveEnemies.add(e);const [x,v]=C.path(e.pos),yy=v+y,r=e.boss?11:e.type==="tank"?8:e.type==="runner"?4.8:5.8,c=e.boss?0xff7189:e.poison>0?0xa2ed85:e.type==="tank"?0xffbf79:e.type==="runner"?0x6ee5ff:0xcbd8f4;
    dot(enemyLayer,x,yy+2,r+2,0x000000,.58);dot(enemyLayer,x,yy,r+4,c,.14);
    rect(enemyLayer,x-r,yy-r,2*r,2*r,e.boss?5:3,e.flash>0?0xffffff:mix(c,0x121726,.52));outline(enemyLayer,x-r,yy-r,2*r,2*r,3,c,.95,1.2);
    dot(enemyLayer,x-r*.3,yy-r*.3,r*.26,0xffffff,.65);
    if(e.boss){ring(enemyLayer,x,yy,r+3,c,.5+.18*Math.sin(now*6),1.6);if(!enemyLabels.has(e)){const t=label(P,e.kind,x,yy+r+9,7,0xffb3c0);labels.addChild(t);enemyLabels.set(e,t)}enemyLabels.get(e).position.set(x,yy+r+9)}
    rect(enemyLayer,x-r-1,yy-r-5,2*r+2,2.4,1,0x090b12);rect(enemyLayer,x-r-1,yy-r-5,(2*r+2)*clamp(e.h/e.max),2.4,1,c);
    if(e.shield>0||e.warned)ring(enemyLayer,x,yy,r+6,e.warned?0xffce87:0x8ec9ff,.9,1.7);
    for(let j=0;j<(e.ice||0);j++){const a=j*2.094+now*2;dot(enemyLayer,x+Math.cos(a)*(r+2),yy+Math.sin(a)*(r+2),2,0x9eeaff)}
   }
  }
  for(const [e,t] of enemyLabels)if(!liveEnemies.has(e)){t.destroy();enemyLabels.delete(e)}
  for(const u of hitPulse.keys())if(!liveDice.has(u))hitPulse.delete(u);
  const active=new Set(g.shots);for(const k of trails.keys())if(!active.has(k))trails.delete(k);
  for(const s of g.shots){const y=s.y+off(g,s.p),x=s.x,c=D[s.i].color;let trail=trails.get(s);if(!trail){trail=[];trails.set(s,trail)}const prev=trail[trail.length-1];if(!prev||Math.hypot(x-prev[0],y-prev[1])>.8){trail.push([x,y]);if(trail.length>8)trail.shift()}
   if(s.i===3){lightning(shotLayer,s.sx,s.sy+off(g,s.p),x,y,c,s.age);continue}
   for(let k=0;k<trail.length;k++){const t=(k+1)/trail.length;dot(shotLayer,...trail[k],(s.i===1?4:2.5)*t,c,t*.29)}
   if(s.i===0){line(shotLayer,[x-Math.cos(s.angle)*9,y-Math.sin(s.angle)*9,x,y],c,2.5,.9)}
   else if(s.i===1){dot(shotLayer,x,y,9,0xff5d2c,.13);dot(shotLayer,x,y,5.3,0xff713b);dot(shotLayer,x,y,2.7,0xffe6a8)}
   else if(s.i===2){line(shotLayer,[x-Math.cos(s.angle)*5,y-Math.sin(s.angle)*5,x+Math.cos(s.angle)*5,y+Math.sin(s.angle)*5],0xb1eaff,3)}
   else if(s.i===4){rect(shotLayer,x-3,y-3,6,6,1,0xd5dff2);dot(shotLayer,x-1,y-1,1,0xffffff)}
   else{dot(shotLayer,x,y,6,c,.18);dot(shotLayer,x,y,3,c);dot(shotLayer,x,y,1.1,0xffffff,.8)}
  }
  for(const f of opt.fx||[]){const t=1-clamp(f.life/f.max),a=1-t,c=f.c||D[f.i]?.color||0xffffff,y=f.y+(f.enemy?0:opt.preview&&g.opp?222:0);if(f.kind==="arc"){lightning(fxLayer,f.x,y,f.a,f.b+(y-f.y),c,t);continue}if(f.kind==="spark")dot(fxLayer,f.x,y,1.6,c,a);else {const r=3+(f.rad||23)*t;ring(fxLayer,f.x,y,r,c,a*.8,1.7);ring(fxLayer,f.x,y,r+3,c,a*.2,4);if(f.kind==="kill")for(let j=0;j<7;j++){const ang=j*Math.PI*2/7;dot(fxLayer,f.x+Math.cos(ang)*r,y+Math.sin(ang)*r,2*a,c,a)}}}
  for(let k=floating.length-1;k>=0;k--){const f=floating[k],age=now-f.at;if(age>.65){f.t.destroy();floating.splice(k,1)}else{f.t.position.set(f.x,f.y-age*24);f.t.alpha=1-age/.65}}
  if(opt.drag>=0&&opt.point&&g.you.board[opt.drag]){const u=g.you.board[opt.drag];ghost.position.set(opt.point[0],opt.point[1]);ghost.alpha=.88;dieArt(ghost,u.i,u.p)}
  pauseText.visible=!!opt.paused;if(opt.paused)rect(pauseBg,136,3,88,20,9,0x202838,.95);
  app.render();
 }
 function destroy(){if(dead)return;dead=true;trails.clear();hitPulse.clear();enemyLabels.clear();floating.length=0;app.destroy({removeView:false},{children:true});for(const ctx of contexts.values())ctx.destroy();contexts.clear()}
 return {render,event,destroy};
}
async function create(canvas,{height=222}={}){
 const P=await load(),app=new P.Application();
 try{await app.init({canvas,width:360,height,preference:["webgl"],autoStart:false,sharedTicker:false,antialias:true,resolution:Math.min(2,global.devicePixelRatio||1),autoDensity:false,background:0x090b12});app.stage.eventMode="none";return scene(P,app,height)}
 catch(e){try{app.destroy({removeView:false},{children:true})}catch{}throw e}
}
global.NoraDicePixi={create,scene};
})(window);
