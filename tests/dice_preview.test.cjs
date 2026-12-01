const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "../community_bot/web");
const window = {};
const sandbox = vm.createContext({ window });
for (const name of ["dice-core.js", "dice-pixi.js", "dice.js"]) {
  vm.runInContext(fs.readFileSync(path.join(root, name), "utf8"), sandbox);
}
const { previewScenario, previewStep, previewStatus, previewDraw } = window.NoraDice;
const noop = () => {};
const ctx = new Proxy({}, {
  get: (t, k) => t[k] ?? noop,
  set: (t, k, v) => (t[k] = v, true),
});

test("all eighteen previews render and follow merge limits at every rank", () => {
  for (let i = 0; i < 18; i++) {
    for (let rank = 1; rank <= 7; rank++) {
      const s = previewScenario(i, rank);
      previewDraw({render(g){assert.equal(g,s.g)}}, s);
      for (let j = 0; j < 240; j++) previewStep(s, 1 / 60);
      previewDraw({render(g){assert.equal(g,s.g)}}, s);
      assert.ok(previewStatus(s), "empty preview status " + i);
      assert.ok(s.p.board.every(d => !d || (d.p >= 1 && d.p <= 7)));
      if (i >= 9 && i <= 16) assert.equal(s.merged, rank < 7 || i === 9 || i === 14);
      if (i === 8) assert.equal(s.p.board[7].p, Math.min(7, rank + 1));
      if (i === 17) assert.equal(s.p.board[12].i, 17);
    }
  }
});

test("special ability demonstrations change actual simulation state", () => {
  const simulate = (id, rank = 1) => {
    const s = previewScenario(id, rank);
    for (let j = 0; j < 240; j++) previewStep(s, 1 / 60);
    return s;
  };
  const joker = simulate(9, 3);
  assert.equal(joker.p.board[6].i, joker.p.board[8].i);
  assert.equal(joker.p.board[8].p, 3);
  const supplement = simulate(11, 3);
  assert.equal(supplement.p.board[8].i, 0);
  assert.equal(supplement.p.board[8].p, 4);
  assert.equal(simulate(12, 3).p.sp, 740);
  assert.equal(simulate(13).p.board.filter(Boolean).length, 2);
  assert.equal(simulate(14).p.board[6].i, 0);
  assert.equal(simulate(15).g.opp.board[7].p, 2);
  assert.equal(simulate(16).p.combo, 1);
  assert.ok(simulate(2).p.enemies.some(e => e.ice === 3));
  assert.ok(simulate(5).p.enemies.some(e => e.poison > 0));
});


test("local progress sanitizes malformed records and keeps valid deck",()=>{
const {cleanProgress}=window.NoraDice;
const p=cleanProgress({deck:[4,3,2,1,0],mode:"duel",gold:0,levels:[2],copies:[0],records:{duel:{played:3,wins:9}}});
assert.equal(p.deck.join(","),"4,3,2,1,0");assert.equal(p.gold,0);assert.equal(p.levels[0],2);assert.equal(p.copies[0],0);assert.equal(p.records.duel.wins,3);
const bad=cleanProgress({deck:[1,1,1,1,1],mode:"constructor",gold:-5});
assert.equal(bad.deck.join(","),"0,1,2,3,4");assert.equal(bad.mode,"training");assert.equal(bad.gold,1800);
});


test("local rewards exclude unfinished matches, training and short matches",()=>{
const {battleReward}=window.NoraDice;
const g={done:true,time:45,mode:"survival",wave:2,you:{kills:20,hp:0}};
assert.equal(battleReward(g),25);
assert.equal(battleReward({...g,done:false}),0);
assert.equal(battleReward({...g,mode:"training"}),0);
assert.equal(battleReward({...g,time:29}),0);
assert.equal(battleReward({...g,mode:"duel",opp:{},you:{kills:20,hp:1}}),85);
assert.equal(battleReward({...g,wave:100,you:{kills:10000,hp:0}}),300);
});


test("tutorial requires actual sequence and leaves normal deck untouched",()=>{
const {lessonCreate,lessonAction}=window.NoraDice,C=window.NoraDiceCore,l=lessonCreate(),g=l.g,p=g.you;
assert.equal(lessonAction(l,"power"),false);
for(let i=0;i<2;i++){assert.ok(C.summon(g,p));assert.ok(lessonAction(l,"summon"))}
assert.ok(C.merge(g,p,0,1));assert.ok(lessonAction(l,"merge"));assert.ok(C.power(p,0));assert.ok(lessonAction(l,"power"));assert.ok(C.tactic(g,p,"freeze"));assert.ok(lessonAction(l,"freeze"));
for(let i=0;i<1200&&!p.kills;i++)C.tick(g,1/120);
assert.ok(p.kills>0);assert.ok(lessonAction(l,"kill"));assert.equal(l.step,6);
assert.equal(window.NoraDice.battleReward({...g,done:true}),0);
});


test("collection sorting and filters retain exact dice ids",()=>{
const {collectionIds}=window.NoraDice,levels=Array(18).fill(0),copies=Array(18).fill(0);
assert.equal(collectionIds("all","default",levels,copies).join(","),Array.from({length:18},(_,i)=>i).join(","));
assert.equal(collectionIds("merge","default",levels,copies).join(","),"9,10,11,14");
assert.equal(collectionIds("ready","default",levels,copies).length,0);
copies[0]=2;assert.equal(collectionIds("ready","default",levels,copies).join(","),"0");
assert.equal(collectionIds("all","rarity",levels,copies)[0],8);
levels[0]=20;assert.equal(collectionIds("all","level",levels,copies)[0],0);
});

test("DICE mounted navigation and battle controls remain wired after layout rebuild",async()=>{
const win=window,store=new Map(),node=()=>({dataset:{},style:{},classList:{toggle(){}},textContent:"",innerHTML:"",scrollTop:0,disabled:false,setAttribute(){},addEventListener(){},removeEventListener(){},querySelector(){return node()},querySelectorAll(){return Array.from({length:5},node)}});
const drawing=new Proxy({createLinearGradient:()=>({addColorStop(){}})},{get:(t,k)=>t[k]??(()=>{}),set:(t,k,v)=>(t[k]=v,true)});
let html="",click,exits=0;const nodes=new Map();
const host={dataset:{},isConnected:true,contains:()=>true,addEventListener:(type,fn)=>{if(type==="click")click=fn},removeEventListener(){},get innerHTML(){return html},set innerHTML(v){html=v;nodes.clear()},querySelector(sel){if(!nodes.has(sel)){const n=node();if(sel==="canvas")n.getContext=()=>{throw Error("Legacy canvas is forbidden")};nodes.set(sel,n)}return nodes.get(sel)}};
sandbox.requestAnimationFrame=()=>1;sandbox.cancelAnimationFrame=()=>{};sandbox.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
const press=(a,i="")=>{const b=node();b.dataset={dice:a,i:String(i)};click({target:{closest:()=>b}})};
try{
win.NoraDice.mount(host,{api:async()=>({allowed:true}),exit:()=>exits++,tg:{initDataUnsafe:{user:{id:123}}}});
await Promise.resolve();await Promise.resolve();
assert.equal(host.dataset.diceScreen,"arena");assert.ok(html.includes('data-dice="start"'));assert.ok(html.includes('data-dice="tutorial"'));
press("nav","deck");assert.equal(host.dataset.diceScreen,"deck");assert.ok(html.includes('data-dice="sort"'));
press("slot",0);press("card",8);assert.ok(JSON.parse(store.values().next().value).deck.includes(8));
press("nav","shop");assert.equal(host.dataset.diceScreen,"shop");press("buy",0);assert.equal(JSON.parse(store.values().next().value).gold,1720);
press("nav","modes");press("mode","survival");assert.equal(host.dataset.diceScreen,"arena");
win.NoraDicePixi.create=async()=>({render(){},event(){},destroy(){}});press("start");await Promise.resolve();await Promise.resolve();assert.equal(host.dataset.diceScreen,"battle");assert.ok(html.includes('data-dice="freeze"'));assert.ok(html.includes('data-dice="boost"'));assert.ok(html.includes('data-dice="power"'));
press("summon");assert.equal(host.querySelector("[data-dice-occupancy]").textContent,"1 / 15");
press("menu");assert.ok(host.querySelector("[data-dice-dialog]").innerHTML.includes("Покинуть бой?"));
press("leave-cancel");assert.equal(host.querySelector("[data-dice-dialog]").innerHTML,"");
press("exit");press("leave-confirm");assert.equal(exits,1);
}finally{win.NoraDice.unmount();delete sandbox.requestAnimationFrame;delete sandbox.cancelAnimationFrame;delete sandbox.localStorage}
});

test("Pixi retained scene renders every rank, duel, projectiles and destroys resources",()=>{
const C=window.NoraDiceCore;let renders=0,disposed=0,contexts=0;
class Container{constructor(){this.children=[];this.position=this.scale=this.anchor={set(){}}}addChild(...nodes){this.children.push(...nodes)}addChildAt(n,k){this.children.splice(k,0,n)}removeChild(n){this.children=this.children.filter(x=>x!==n)}destroy(){this.destroyed=true}}
class G extends Container{constructor(){super();contexts++}clear(){return this}roundRect(){return this}circle(){return this}fill(){return this}stroke(){return this}moveTo(){return this}lineTo(){return this}}
class Text extends Container{constructor(o){super();this.text=o.text}}
const P={Container,Graphics:G,GraphicsContext:G,Text},app={stage:new Container(),render(){renders++},destroy(){disposed++}};
const scene=window.NoraDicePixi.scene(P,app,444),g=C.create([0,1,2,3,4],"duel",()=>.4);
for(let rank=1;rank<=7;rank++){g.you.board.fill(null);g.opp.board.fill(null);for(let k=0;k<15;k++){C.add(g,g.you,k,rank,k);C.add(g,g.opp,(k+3)%18,rank,k)}scene.render(g,{selected:0,drag:-1,fx:[]})}
const e=C.spawn(g,g.you,true);e.pos=100;C.tick(g,.1);scene.render(g,{selected:-1,drag:0,point:[90,300],fx:[{kind:"ring",x:40,y:40,rad:15,life:.2,max:.4,c:"#ff0000"}]});
scene.destroy();scene.destroy();assert.equal(disposed,1);assert.equal(renders,8);assert.ok(contexts>50)
});
