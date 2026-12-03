/* NORA DICE: local admin alpha. No wallet, ranking or network writes. */
(function(global){
"use strict";
const defs=[
["WIND","Ветер","#d5e6f4",19,.45,"Быстрые воздушные импульсы."],
["FIRE","Огонь","#ff8055",20,.8,"Взрыв по области при попадании."],
["ICE","Лёд","#75dfff",16,1.15,"Три ступени замедления цели."],
["ELECTRIC","Молния","#ffe080",19,.95,"Цепной разряд до трёх целей."],
["IRON","Железо","#b6c4dd",52,1.1,"Атака по наибольшему текущему HP; двойной урон боссам."],
["POISON","Яд","#92e47e",12,1.15,"Случайная цель, периодический урон."],
["CRITICAL","Крит","#ff9bd1",5,1.2,"Повышает шанс критической атаки соседей."],
["LIGHT","Свет","#fff0b0",5,1.2,"Ускоряет соседние кубики."],
["GROWTH","Рост","#75e9a0",4,1.4,"Через 14 секунд превращается в случайный кубик на одну точку выше."],
["JOKER","Джокер","#b3a1ff",5,1.4,"Копирует цель с равным числом точек, не уничтожая её."],
["MIMIC","Мимик","#6ad0bd",5,1.3,"Сливается с любым типом равного ранга."],
["SUPPLEMENT","Усилитель","#ffb97e",4,1.4,"Добавляет точку цели, сохраняя её тип."],
["SACRIFICE","Жертва","#ff8f9f",12,1.2,"Даёт SP при слиянии."],
["SUMMONER","Призыватель","#82a7ff",6,1.35,"При слиянии создаёт дополнительный кубик."],
["SWITCH","Обмен","#a1aaff",10,1.15,"Меняется местами с кубиком равного ранга."],
["ASSASSIN","Ассасин","#f2638e",8,1.3,"При слиянии удаляет точку случайного кубика соперника."],
["COMBO","Комбо","#edb6ff",13,.9,"Урон увеличивается после слияний."],
["YIN YANG","Инь-Ян","#e0e6f3",18,1.1,"Полные линии активируют гармонию."]];

// Original NORA art direction. Normalized glyph geometry is shared by SVG menu icons and Pixi textures.
// Each motif is a list of [coordinates, closed] paths on a 32x32 coordinate system centered at 0.
const skins=[
["#42576c","#b7e5ff",[[[-14,-8,0,-8,6,-13],0],[[-15,0,9,0,14,-5],0],[[-12,8,2,8,8,13],0]]],
["#a62925","#ffd18b",[[[0,-15,6,-5,11,-8,14,4,8,13,0,15,-9,10,-13,2,-7,-7,-4,0],1],[[0,2,5,8,0,12,-5,8],1]]],
["#17618a","#d8f8ff",[[[0,-15,0,15],0],[[-13,-7,13,7],0],[[-13,7,13,-7],0],[[-5,-10,0,-5,5,-10],0],[[-5,10,0,5,5,10],0]]],
["#8b5a11","#fff4a8",[[[4,-16,-11,2,-2,2,-6,16,12,-4,2,-4],1]]],
["#495567","#ecf1ff",[[[-14,-7,-5,-14,9,-14,14,-7,14,8,6,14,-8,14,-14,6],1],[[-7,-7,7,-7,7,7,-7,7],1],[[-14,0,-7,0],0],[[7,0,14,0],0]]],
["#32621e","#cfff9d",[[[0,-15,12,4,12,9,6,14,-6,14,-12,9,-12,4],1],[[-5,3,-2,7,3,7,6,3],0]]],
["#8e235b","#ffd1ea",[[[0,-15,3,-5,13,-10,7,0,14,8,3,6,0,15,-3,6,-14,8,-7,0,-13,-10,-3,-5],1]]],
["#92752d","#fff7c7",[[[0,-15,0,15],0],[[-15,0,15,0],0],[[-10,-10,10,10],0],[[-10,10,10,-10],0],[[0,-7,7,0,0,7,-7,0],1]]],
["#21764b","#c5ffd3",[[[0,14,0,-3,-10,-11,-13,-5,-5,2,0,2],0],[[0,-3,10,-14,14,-9,9,1,0,6],0],[[-10,14,10,14],0]]],
["#6544a9","#e7d5ff",[[[-14,5,-12,-12,-3,-6,0,-15,5,-6,13,-12,14,5,7,12,-7,12],1],[[-8,2,-3,0],0],[[3,0,8,2],0]]],
["#236e69","#b3fff0",[[[-14,-10,-3,-14,4,-6,0,2,-10,5,-14,-2],1],[[0,2,10,-2,14,6,8,14,-3,12,-5,7],1]]],
["#a75121","#ffe3ae",[[[-5,-15,5,-15,5,-5,15,-5,15,5,5,5,5,15,-5,15,-5,5,-15,5,-15,-5,-5,-5],1]]],
["#912d45","#ffd0d5",[[[0,-15,12,-4,9,7,0,15,-9,7,-12,-4],1],[[0,-7,5,0,0,7,-5,0],1]]],
["#334b9d","#c4dcff",[[[-14,-14,14,-14,14,14,-14,14],1],[[0,-10,10,0,0,10,-10,0],1],[[-14,-14,-7,-7],0],[[14,14,7,7],0]]],
["#514b99","#d7ddff",[[[-14,-6,12,-6,6,-12],0],[[12,-6,6,0],0],[[14,6,-12,6,-6,0],0],[[-12,6,-6,12],0]]],
["#711a3f","#ffb5d4",[[[-14,-14,14,-14,4,-2,0,15,-4,-2],1],[[-8,-9,-2,-5],0],[[8,-9,2,-5],0]]],
["#753997","#fae1ff",[[[-14,8,-7,1,0,8,7,1,14,8],0],[[-14,-2,-7,-9,0,-2,7,-9,14,-2],0],[[-7,12,7,12],0]]],
["#384052","#ffffff",[[[0,-15,10,-11,15,0,10,11,0,15,-10,11,-15,0,-10,-11],1],[[0,-15,6,-9,6,-3,0,0,-6,4,-6,10,0,15],0]]]
];
const bossSkins={
KNIGHT:["#657bc2","#d8e6ff",4],SILENCE:["#8265af","#e3d3ff",9],LEON:["#b67537","#ffe3ac",6],SNAKE:["#479b61","#c0ffad",5],MAGICIAN:["#9c4a9d","#fbd0ff",16],GUARDIAN:["#507baf","#c0f1ff",13],HEALER:["#4c956f","#c6ffe0",11]};
const rarities=[0,0,0,1,0,1,1,1,3,3,2,3,2,3,2,3,3,3];
const dice=defs.map((d,i)=>({id:i,name:d[0],ru:d[1],color:d[2],damage:d[3],interval:d[4],description:d[5],rarity:rarities[i]}));
const pips=[[],[[0,0]],[[-1,-1],[1,1]],[[-1,-1],[0,0],[1,1]],[[-1,-1],[1,-1],[-1,1],[1,1]],[[-1,-1],[1,-1],[0,0],[-1,1],[1,1]],[[-1,-1],[-1,0],[-1,1],[1,-1],[1,0],[1,1]],[[-1,-1],[-1,0],[-1,1],[1,-1],[1,0],[1,1],[0,0]]];
const costs=[0,100,200,400,700], length=814;
const bosses=[
["KNIGHT","Рыцарь","Меняет типы кубов, сохраняя ранг."],["SILENCE","Тишина","Отключает три случайных куба на 5 секунд."],["LEON","Леон","Может уменьшить ранг кубов."],["SNAKE","Змея","Призывает трёх дополнительных врагов."],["MAGICIAN","Маг","Уничтожает один случайный куб."],["GUARDIAN","Страж","Получает щит на 6 секунд: −50% входящего урона."],["HEALER","Целитель","Восстанавливает 25% максимального HP себе и врагам рядом."]];
const enemyTypes={normal:{hp:1,speed:1,reward:10},runner:{hp:.65,speed:1.55,reward:12},tank:{hp:2.6,speed:.65,reward:22}};
const tactics={freeze:{cost:40,duration:4},boost:{cost:60,duration:5}};
function canTactic(g,p,id){return !g.done&&Object.hasOwn(tactics,id)&&p.tacticCd<=0&&p.sp>=tactics[id].cost&&(id==="freeze"?p.enemies.some(e=>e.h>0):p.board.some(Boolean))}
function tactic(g,p,id){if(!canTactic(g,p,id))return false;p.sp-=tactics[id].cost;p.tacticCd=20;p[id]=tactics[id].duration;emit(g,"tactic",p,-1,{id});return true}
function enemyType(g,p){const n=++p.spawnCount;if(g.wave>=3&&n%7===0)return "tank";if(g.wave>=2&&n%4===0)return "runner";return "normal"}
function waveStats(w){return {hp:(55+20*w)*Math.pow(1.20,w-1),interval:Math.max(.55,1.35-w*.045),speed:Math.min(70,32+w*2)}}

const choose=(a,rng)=>a[Math.floor(rng()*a.length)];
function player(pool,training=false,bot=false){return {pool:pool.slice(),bot,board:Array(15).fill(null),sp:training?500:100,cost:10,power:Array(dice.length).fill(1),hp:3,kills:0,combo:0,enemies:[],spawn:.6,queued:0,transfer:0,ai:.8,spawnCount:0,tacticCd:0,freeze:0,boost:0,bossKills:0,damage:0}}
function create(pool,mode="training",rng=Math.random,levels=[]){
if(pool.length!==5||new Set(pool).size!==5||pool.some(i=>!dice[i]))throw Error("Invalid deck");
return {you:player(pool,mode==="training"),opp:mode==="duel"?player([0,1,2,3,4],false,true):null,mode,rng,levels,time:0,wave:1,nextBoss:45,shots:[],events:[],done:false};
}
function emit(g,kind,p,k,extra={}){if(g.events.length<400)g.events.push({kind,p,k,...extra})}
function make(i,p=1){return {i,p,cd:0,grow:14,silence:0}}
function add(g,p,i,rank=1,k=-1){if(!dice[i]||rank<1||rank>7)return false;const free=p.board.flatMap((v,j)=>v?[]:[j]);if(!free.length)return false;if(!free.includes(k))k=choose(free,g.rng);p.board[k]=make(i,rank);emit(g,"summon",p,k,{i});return true}
function summon(g,p){if(p.sp<p.cost||!add(g,p,choose(p.pool,g.rng)))return false;p.sp-=p.cost;p.cost+=10;return true}
function power(p,i){const n=p.power[i];if(!p.pool.includes(i)||n>=5||p.sp<costs[n])return false;p.sp-=costs[n];p.power[i]++;return true}
function rival(g,p){return p===g.you?g.opp:g.you}
function mergeAction(p,a,b){
if(!Number.isInteger(a)||!Number.isInteger(b)||a===b||a<0||b<0)return null;
const u=p.board[a],v=p.board[b];if(!u||!v||u.p!==v.p)return null;
if(u.i===9&&v.i!==9)return "copy";
if(u.i===14&&v.i!==14)return "switch";
if(u.p===7)return null;
if(u.i===11&&v.i!==11)return "upgrade";
return u.i===v.i||u.i===10||v.i===10?"merge":null;
}
function merge(g,p,a,b){
if(!mergeAction(p,a,b))return false;
const u=p.board[a],v=p.board[b],n=u.p;
if(u.i===9&&v.i!==9){p.board[a]=make(v.i,n);emit(g,"merge",p,a,{i:v.i});return true}
if(u.i===14&&v.i!==14){p.board[a]=v;p.board[b]=u;emit(g,"merge",p,b,{i:u.i});return true}
if(n===7)return false;
if(u.i===11&&v.i!==11){p.board[a]=null;p.board[b]=make(v.i,n+1);emit(g,"merge",p,b,{i:v.i});return true}
if(u.i!==v.i&&u.i!==10&&v.i!==10)return false;
const tags=new Set([u.i,v.i]),i=choose(p.pool,g.rng);p.board[a]=null;p.board[b]=make(i,n+1);
if(tags.has(12))p.sp+=80*n;
if(tags.has(13))add(g,p,choose(p.pool,g.rng),1+Math.floor(g.rng()*n));
if(tags.has(16))p.combo++;
const o=rival(g,p);if(tags.has(15)&&o){const k=choose(o.board.flatMap((d,j)=>d?[j]:[]),g.rng);if(k!==undefined){const target=o.board[k];if(--target.p===0)o.board[k]=null;emit(g,"assassin",o,k,{i:15})}}
emit(g,"merge",p,b,{i});return true;
}
function pos(k){return [72+k%5*54,63+Math.floor(k/5)*45]}
function path(s){return s<=324?[18+s,29]:s<=490?[342,29+s-324]:[342-(s-490),195]}
function spawn(g,p,boss=false,transfer=false,variant="normal"){const type=boss?"normal":Object.hasOwn(enemyTypes,variant)?variant:"normal",hp=waveStats(g.wave).hp*(boss?10:enemyTypes[type].hp);const e={pos:0,h:hp,max:hp,boss,transfer,type,ice:0,slow:0,poison:0,pd:0,flash:0,dead:false,shield:0,warned:false,kind:boss?bosses[(g.wave-1)%bosses.length][0]:"",skill:7};p.enemies.push(e);return e}
function damage(p,e,n){if(e.h<=0)return;const value=n*(e.shield>0?.5:1);p.damage+=Math.min(e.h,value);e.h-=value}

function adjacent(a,b){return a!==b&&Math.abs(a%5-b%5)<=1&&Math.abs(Math.floor(a/5)-Math.floor(b/5))<=1}
function harmony(p,k){const r=Math.floor(k/5),c=k%5,h=[0,1,2,3,4].every(j=>p.board[r*5+j]?.i===17),v=[0,1,2].every(j=>p.board[j*5+c]?.i===17);return h&&v?5:h||v?2:1}
function fire(g,p,k,u,e,d){const i=u.i,[x,y]=pos(k),[a,b]=path(e.pos),speed=[520,230,340,650,300,260][i]||420;const shot={p,e,i,d,power:p.power[i],sx:x,sy:y,x,y,age:0,dur:Math.max(.06,Math.hypot(a-x,b-y)/speed),arc:i===1?28:i===5?17:0,angle:0};if(g.shots.length<300)g.shots.push(shot);else hit(g,shot,a,b);emit(g,"fire",p,k,{i});}
function hit(g,s,x,y){const {p,e,i,power}=s;let {d}=s;if(e.dead||e.h<=0)return;const synergy=(i===1&&e.ice>=2)||(i===3&&e.poison>0);if(synergy){d*=1.3;emit(g,"synergy",p,-1,{i,x,y});}damage(p,e,d);e.flash=.1;
if(i===1){for(const f of p.enemies){const [a,b]=path(f.pos);if(f!==e&&f.h>0&&Math.hypot(a-x,b-y)<35){damage(p,f,d*.7);f.flash=.12}}}
if(i===2){e.ice=Math.min(3,e.ice+1);e.slow=Math.min(.5,e.ice*(.08+.02*(power-1)))}
if(i===3){let last=e,es=p.enemies.filter(f=>f!==e&&f.h>0);for(let j=0;j<2&&es.length;j++){const [a,b]=path(last.pos);es.sort((u,v)=>dist(u,a,b)-dist(v,a,b));const f=es.shift(),[xx,yy]=path(f.pos);if(Math.hypot(xx-a,yy-b)>85)break;damage(p,f,d*(j===0?.7:.3));f.flash=.13;emit(g,"arc",p,-1,{i,x:a,y:b,a:xx,b:yy});last=f}}
if(i===5){e.poison=4;e.pd=Math.max(e.pd,8+power*5)}
emit(g,"hit",p,-1,{i,x,y});}
function dist(e,x,y){const[a,b]=path(e.pos);return Math.hypot(a-x,b-y)}
function skill(g,p,e){const keys=p.board.flatMap((u,k)=>u?[k]:[]);
if(e.kind==="KNIGHT")for(const k of keys)p.board[k]=make(choose(p.pool,g.rng),p.board[k].p);
if(e.kind==="SILENCE")for(let j=0;j<3&&keys.length;j++)p.board[keys.splice(Math.floor(g.rng()*keys.length),1)[0]].silence=5;
if(e.kind==="LEON")for(const k of keys)if(p.board[k].p>1&&g.rng()<.45)p.board[k].p--;
if(e.kind==="SNAKE")for(let j=0;j<3;j++)spawn(g,p);
if(e.kind==="MAGICIAN"&&keys.length)p.board[choose(keys,g.rng)]=null;
if(e.kind==="GUARDIAN")e.shield=6;
if(e.kind==="HEALER")for(const f of p.enemies)if(f.h>0&&Math.abs(f.pos-e.pos)<=110)f.h=Math.min(f.max,f.h+f.max*.25);
emit(g,"boss",p,-1,{name:e.kind})}
function update(g,p,dt){
p.tacticCd=Math.max(0,p.tacticCd-dt);p.freeze=Math.max(0,p.freeze-dt);p.boost=Math.max(0,p.boost-dt);
p.spawn-=dt;if(p.spawn<=0){spawn(g,p,false,false,enemyType(g,p));p.spawn=waveStats(g.wave).interval}
if(p.queued>0){p.transfer-=dt;if(p.transfer<=0){p.queued--;spawn(g,p,false,true);p.transfer=.32}}
for(const e of p.enemies){e.pos+=waveStats(g.wave).speed*(1-e.slow)*(e.boss?.67:enemyTypes[e.type].speed)*(p.freeze>0?.55:1)*dt;e.flash=Math.max(0,e.flash-dt);e.shield=Math.max(0,e.shield-dt);if(e.poison>0){damage(p,e,e.pd*Math.min(dt,e.poison));e.poison=Math.max(0,e.poison-dt)}if(e.boss&&e.h>0&&e.pos<length){e.skill-=dt;if(!e.warned&&e.skill<=2){e.warned=true;emit(g,"warning",p,-1,{name:e.kind})}if(e.skill<=0){skill(g,p,e);e.skill=12;e.warned=false}}}
for(let k=0;k<15;k++){let u=p.board[k];if(!u)continue;if(u.silence>0){u.silence-=dt;continue}
if(u.i===8&&u.p<7){u.grow-=dt;if(u.grow<=0){let i=choose(p.pool,g.rng);p.board[k]=make(i,u.p+1);emit(g,"merge",p,k,{i});continue}}
u.cd-=dt;if(u.cd>0)continue;
const es=p.enemies.filter(e=>e.h>0&&e.pos<length).sort((a,b)=>b.pos-a.pos);if(!es.length)continue;
const i=u.i,t=dice[i],pow=p.power[i],e=i===4?es.reduce((a,b)=>a.h>b.h?a:b):i===5?choose(es,g.rng):es[0];let d=t.damage*(1+.32*(pow-1))*(1+(p.bot?0:(g.levels[i]||0)*.05)),haste=p.boost>0?1.4:1,crit=.05;
for(let j=0;j<15;j++){const v=p.board[j];if(!v||!adjacent(k,j)||v.silence>0)continue;if(v.i===7)haste+=.07*v.p;if(v.i===6)crit+=.025*v.p}
if(i===4&&e.boss)d*=2;if(i===16)d+=p.combo*7;if(i===17){const f=harmony(p,k);d*=f;if(f===5)haste*=2}if(g.rng()<Math.min(.65,crit))d*=2;
fire(g,p,k,u,e,d);u.cd+=t.interval/u.p/Math.min(3,haste);u.cd=Math.max(0,u.cd)}
}
function settle(g,p){p.enemies=p.enemies.filter(e=>{if(e.h<=0){e.dead=true;p.sp+=e.boss?125:enemyTypes[e.type].reward;p.kills++;if(e.boss)p.bossKills++;const o=rival(g,p);if(o&&!e.boss&&!e.transfer)o.queued=Math.min(16,o.queued+1);const[x,y]=path(e.pos);emit(g,"kill",p,-1,{x,y,boss:e.boss});return false}if(e.pos>=length){e.dead=true;p.hp=Math.max(0,p.hp-(e.boss?2:1));emit(g,"hurt",p,-1);return false}return true})}
function bot(g,p,dt){p.ai-=dt;if(p.ai>0)return;p.ai=.75;const occupied=p.board.filter(Boolean).length;
if(p.enemies.some(e=>e.pos>610)&&tactic(g,p,"freeze"))return;
if(occupied<9&&summon(g,p))return;
if(occupied>=5&&p.enemies.some(e=>e.boss)&&tactic(g,p,"boost"))return;
const ranked=p.pool.map(i=>({i,n:p.board.filter(u=>u?.i===i).reduce((n,u)=>n+u.p,0)})).filter(x=>x.n>0&&p.power[x.i]<5&&p.sp>=costs[p.power[x.i]]).sort((a,b)=>b.n-a.n);
if(ranked.length&&(occupied>=12||g.rng()<.4)&&power(p,ranked[0].i))return;
if(occupied<13&&summon(g,p))return;
for(let a=0;a<15;a++)for(let b=0;b<15;b++){const action=mergeAction(p,a,b);if(action&&action!=="switch"&&merge(g,p,a,b))return}
summon(g,p)}
function tick(g,dt){if(g.done)return;g.time+=dt;if(g.time>=g.nextBoss){spawn(g,g.you,true);if(g.opp)spawn(g,g.opp,true);emit(g,"boss",g.you,-1);g.wave++;g.nextBoss+=45}update(g,g.you,dt);if(g.opp){update(g,g.opp,dt);bot(g,g.opp,dt)}
g.shots=g.shots.filter(s=>{if(s.e.dead||s.e.h<=0)return false;s.age+=dt;const [a,b]=path(s.e.pos),t=Math.min(1,s.age/s.dur),ox=s.x,oy=s.y;s.x=s.sx+(a-s.sx)*t;s.y=s.sy+(b-s.sy)*t-Math.sin(t*Math.PI)*s.arc;s.angle=Math.atan2(s.y-oy,s.x-ox);if(t>=1){hit(g,s,a,b);return false}return true});settle(g,g.you);if(g.opp)settle(g,g.opp);g.done=g.you.hp===0||g.opp?.hp===0;}
// Fixed 64-unit artwork, shared by collection icons and cached Pixi textures.
const faceInks=["#058eaa","#d43841","#2686cc","#e68312","#566174","#449927","#c42a77","#b98906","#398650","#7949bb","#177c80","#c37018","#a72e55","#3b61b1","#6654ae","#9c2858","#8640a1","#343442"];
const faceMarks=[
  "M7 22Q14 8 34 12Q22 13 13 25ZM8 37Q18 19 41 22Q24 24 11 42ZM29 51Q41 52 56 34Q53 51 35 55Z",
  "M8 44Q15 38 14 28Q20 32 19 39Q27 33 25 20Q38 35 25 48Q36 46 41 35Q43 48 34 55H18Q9 55 8 44ZM42 16Q47 15 50 9Q56 19 46 26Z",
  "M29 9H35V17L42 13L44 17L35 23V28L41 25L44 16L48 18L46 23L53 19L56 24L48 29L54 31L53 35L42 32L35 36V42L44 47L42 51L35 47V55H29V47L22 51L20 47L29 41V35L23 32L13 35L11 31L17 29L9 24L12 19L19 23L17 17L21 16L24 25L29 28V23L20 17L22 13L29 17Z",
  "M36 8L13 37H28L20 57L52 26H36L46 8Z",
  "M24 9H40L41 15L47 18L53 16L57 25L52 30V35L56 41L50 49L44 47L39 50L38 56H25L23 50L17 47L12 48L8 38L13 34V28L8 23L14 15L21 17L24 15ZM32 21A11 11 0 1 0 32.1 21Z",
  "M32 9C31 21 15 29 15 40A17 15 0 0 0 49 40C49 30 39 22 32 9ZM21 38Q22 47 30 49Q17 50 21 38ZM46 11A4 4 0 1 0 46.1 11Z",
  "M31 8L37 22L49 14L43 28L56 32L43 38L49 49L36 42L30 56L26 42L13 49L20 36L8 32L22 26L17 14L28 21Z",
  "M32 8L38 25L55 32L38 38L32 56L26 39L9 32L26 25ZM48 10L50 15L55 17L50 19L48 24L46 19L41 17L46 15Z",
  "M28 52Q32 37 25 31Q12 32 10 16Q27 13 31 30Q33 12 52 10Q54 30 36 34L34 52ZM15 54Q31 45 49 54Z",
  "M10 19L23 24L32 11L40 24L53 17L47 41Q32 55 17 42ZM17 29L28 32L23 35ZM36 32L47 27L42 35ZM24 41Q33 45 41 39Q36 50 24 41Z",
  "M32 25C14 3 2 32 15 40Q23 47 32 36C51 58 62 32 51 24Q41 17 32 25ZM28 30Q17 42 15 32Q14 22 22 25ZM37 31Q48 22 49 32Q49 41 42 37Z",
  "M26 10H38V25H53V38H38V53H26V38H11V25H26Z",
  "M32 8L51 31L32 56L12 31ZM32 18L20 31L32 44L43 31Z",
  "M12 14H52V52H12ZM17 19V47H47V19ZM32 20L44 33L32 46L20 33Z",
  "M9 22H40V13L55 25L40 37V29H9ZM55 42H24V51L9 39L24 28V35H55Z",
  "M12 12L29 20L46 46L40 49L20 28ZM43 12L52 16L31 43L24 39ZM14 38L32 50L29 55L11 43ZM36 42L54 34L56 39L39 48Z",
  "M9 35L23 20L32 29L45 14L55 23L45 20L33 38L24 29L14 41ZM15 48L26 36L34 44L49 29L55 35L34 55L26 46L20 53Z",
  "M32 8A24 24 0 1 0 32 56A12 12 0 0 0 32 32A12 12 0 0 1 32 8ZM32 15A4 4 0 1 0 32.1 15ZM32 39A4 4 0 1 1 31.9 39Z"
];
function faceSvg(i,rank=1){
  const ink=faceInks[i], legendary=dice[i].rarity===3;
  // Explicit vertices keep the four corner ornaments identical in SVG and Pixi.
  const corner=(points,turn)=>points.map(([x,y])=>{
    for(let n=0;n<turn;n++)[x,y]=[64-y,x];
    return x+","+y;
  }).join(" ");
  const claws=[[2,23],[5,10],[2,12],[8,5],[18,4],[24,1],[21,5],[34,3],[29,8],[17,9],[11,14],[7,12]];
  const facets=[[5,18],[10,8],[19,6],[14,10],[23,7],[28,6],[22,9],[13,12],[10,16],[9,12]];
  const frame=legendary ? [0,1,2,3].map(turn=>`<polygon points="${corner(claws,turn)}" fill="#352839"/><polygon points="${corner(facets,turn)}" fill="${ink}"/><polygon points="${corner([[9,8],[17,5],[14,8]],turn)}" fill="#fff4dd"/>`).join("") : "";
  const dots=pips[rank].map(([x,y])=>`<circle cx="${32+x*13}" cy="${32+y*13}" r="5.1" fill="#fff"/><circle cx="${32+x*13}" cy="${32+y*13}" r="3.9" fill="${ink}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" aria-hidden="true"><rect x="5" y="7" width="54" height="54" rx="11" fill="#abb0b5"/><rect x="5" y="4" width="54" height="54" rx="11" fill="${ink}"/><rect x="8" y="7" width="48" height="48" rx="8" fill="#fff"/><path d="${faceMarks[i]}" fill="${ink}" fill-opacity=".42"/>${frame}${dots}</svg>`;
}
global.NoraDiceCore={faceSvg,dice,pips,skins,bossSkins,costs,bosses,enemyTypes,tactics,canTactic,tactic,waveStats,create,add,summon,power,mergeAction,merge,tick,spawn,pos,path};
})(typeof window==="undefined"?globalThis:window);
