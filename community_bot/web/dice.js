/* Local, isolated DICE admin alpha. No real cookies or network match results. */
(function(){
"use strict";
const C=window.NoraDiceCore,D=C.dice,rar=["Обычный","Редкий","Уникальный","Легендарный"],rarColor=["#b7c5df","#78dfff","#c4a0ff","#ffce87"];
const modeNames={training:"Тренировка",duel:"Дуэль с ИИ",survival:"Выживание"};
const modeInfo={training:"Свободные эксперименты: 500 SP и лаборатория.",duel:"Победи ИИ: уничтоженные враги отправляются сопернику.",survival:"Продержись как можно дольше против волн и боссов."};
const bosses=C.bosses;
const lessons=["Призови первый куб. Он автоматически атакует врагов.","Призови ещё один куб за SP.","Соедини два одинаковых куба: нажми на первый и затем на второй или перетащи.","Усиль Ветер за SP: это улучшает все кубы этого типа.","На поле появился враг. Нажми «Заморозка», чтобы замедлить его.","Отлично! Дождись, пока куб уничтожит врага.","Обучение пройдено. Теперь можно собрать собственную колоду и играть."];
function lessonCreate(){const g=C.create([0,1,2,3,4],"training",()=>0);g.you.spawn=Infinity;g.nextBoss=Infinity;return {g,step:0}}
function lessonAction(l,a){if(!l)return false;const expected=["summon","summon","merge","power","freeze","kill"];if(expected[l.step]!==a)return false;l.step++;if(l.step===4){const e=C.spawn(l.g,l.g.you);e.pos=80;}return true}

function battleReward(g){if(!g.done||g.mode==="training"||g.time<30||g.you.kills<1)return 0;return Math.min(300,Math.floor(g.you.kills/2)+Math.max(0,g.wave-1)*15+(g.opp&&g.you.hp>0?60:0))}
const roles=["Атака","Область","Контроль","Область","Босс","Контроль","Поддержка","Поддержка","Рост","Копирование","Слияние","Усиление","Экономика","Призыв","Обмен","Дуэль","Атака","Гармония"];
function cleanProgress(data){
const num=(v,max)=>Number.isInteger(v)&&v>=0&&v<=max?v:0;
const arr=(v,max,fallback)=>D.map((_,i)=>Array.isArray(v)&&Number.isInteger(v[i])&&v[i]>=0&&v[i]<=max?v[i]:fallback);
const deck=Array.isArray(data?.deck)&&data.deck.length===5&&new Set(data.deck).size===5&&data.deck.every(i=>Number.isInteger(i)&&D[i])?data.deck.slice():presets[0].slice();
const played=num(data?.records?.duel?.played,1000000);
return {deck,mode:Object.hasOwn(modeNames,data?.mode)?data.mode:"training",gold:Number.isInteger(data?.gold)&&data.gold>=0&&data.gold<=100000000?data.gold:1800,levels:arr(data?.levels,10000,0),copies:arr(data?.copies,100000000,2),sound:data?.sound!==false,records:{duel:{played,wins:Math.min(played,num(data?.records?.duel?.wins,1000000))},survival:{wave:num(data?.records?.survival?.wave,1000000),kills:num(data?.records?.survival?.kills,100000000)}}};
}

const glyphs={arena:'<path d="M12 3 3 8v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8"/>',deck:'<rect x="7" y="3" width="13" height="16" rx="3"/><path d="M4 7v12a2 2 0 0 0 2 2h10M11 8h5M11 12h5"/>',shop:'<path d="M3 9h18l-2-5H5zM4 9v11h16V9M9 20v-6h6v6"/>',modes:'<rect x="3" y="5" width="18" height="14" rx="5"/><path d="M7 12h6M10 9v6M16 11h.01M19 14h.01"/>',sound:'<path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14"/>',mute:'<path d="M3 9h4l5-4v14l-5-4H3zM16 9l5 6m0-6-5 6"/>',exit:'<path d="M6 6l12 12M18 6 6 18"/>',back:'<path d="m15 6-6 6 6 6"/>',play:'<path d="m8 5 12 7-12 7z"/>',pause:'<path d="M9 5v14M15 5v14"/>',freeze:'<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 3 3-3M9 20l3-3 3 3"/>',boost:'<path d="m13 2-9 12h7l-1 8 10-13h-7z"/>',plus:'<path d="M12 5v14M5 12h14"/>',trophy:'<path d="M8 3h8v9a4 4 0 0 1-8 0zM8 5H4v3a4 4 0 0 0 4 4m8-7h4v3a4 4 0 0 1-4 4M12 16v5m-4 0h8"/>',help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 4m0 4h.01"/>',heart:'<path d="M12 21 4 13C-1 7 6 2 12 8c6-6 13-1 8 5z"/>',coin:'<path d="m12 2 8 10-8 10-8-10zM12 7l4 5-4 5-4-5z"/>'};
function glyph(n){return '<svg class="dice-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(glyphs[n]||glyphs.arena)+'</svg>'}
function collectionIds(filter,sort,levels,copies){const groups={attack:[0,1,2,3,4,5,16,17],utility:[6,7,8,12,13,15],merge:[9,10,11,14]};let list=D.filter(d=>filter==="all"||(filter==="ready"?copies[d.id]>=2+2*d.rarity+levels[d.id]:groups[filter]?.includes(d.id)));if(sort==="rarity")list.sort((a,b)=>b.rarity-a.rarity||a.id-b.id);if(sort==="level")list.sort((a,b)=>(2*b.rarity+levels[b.id])-(2*a.rarity+levels[a.id])||a.id-b.id);return list.map(d=>d.id)}
const presets=[[0,1,2,3,4],[0,8,9,10,11],[1,6,7,12,13],[8,9,11,14,17],[4,9,10,15,16]],pn=["Старт","Слияния","Экономика","Гармония","Атака"];

/* Card demonstrations use the same simulation and merge rules as the match.
   Scripted setups, durable targets and a shortened Growth timer are preview-only. */
const previewNames=[
"Скорострельность","Взрыв по области","Накопление льда","Цепная молния","Удар по сильнейшему","Периодический урон",
"Критический резонанс","Ускорение союзников","Автоматический рост","Копирование","Свободное слияние","Усиление без смены типа",
"Генерация SP","Дополнительный призыв","Обмен клеток","Атака поля соперника","Нарастающий урон","Гармония линий"];
function previewScenario(i,rank){
  const pool=[...new Set([0,i,1,2,3,4])].slice(0,5);
  const g=C.create(pool,i===15?"duel":"training",()=>0.001),p=g.you;
  const s={g,p,i,rank,t:0,acted:false,fx:[],status:"",duration:5.4};
  p.spawn=Infinity;if(g.opp)g.opp.spawn=Infinity;
  const add=(id,n,k)=>C.add(g,p,id,n,k);
  const target=(pos,h,boss=false)=>{const e=C.spawn(g,p,boss);e.pos=pos;e.h=e.max=h;e.skill=Infinity;return e};
  if(i<=5){
    add(i,rank,7);
    if(i===4){target(35,380);target(75,20000,true);target(105,380)}
    else if(i===2||i===5){target(55,20000);if(i===5)target(105,10000)}
    else{target(55,4000);target(72,4000);target(89,4000)}
  }else if(i===6||i===7){
    add(i,rank,6);add(0,rank,7);add(0,rank,11);target(48,20000);target(95,20000);
  }else if(i===8){
    add(i,rank,7);if(rank<7)p.board[7].grow=2.1;
  }else if(i===17){
    for(const k of [2,5,6,7,8,9])add(17,k===7?rank:1,k);
    target(45,20000);
  }else{
    add(i,rank,6);add([12,13,15,16].includes(i)?i:0,rank,8);
    if(i===15)C.add(g,g.opp,2,3,7);
    if(i===16)add(16,rank,11);
  }
  g.events.length=0;
  return s;
}
function previewStep(s,dt){
  const {g,p,i,rank}=s;s.t+=dt;
  const special=i>=9&&i<=16;
  if(special){
    if(!s.acted&&s.t>=1.8){
      s.acted=true;s.merged=C.merge(g,p,6,8);
    }
  }else{
    if(i===17&&!s.acted&&s.t>=1.8){s.acted=true;C.add(g,p,17,1,12)}
    C.tick(g,dt);
  }
  for(const e of g.events.splice(0)){
    if(!["hit","arc","summon","merge","assassin","kill"].includes(e.kind))continue;
    const xy=e.k>=0?C.pos(e.k):[e.x,e.y];
    if(!Number.isFinite(xy[0])||!Number.isFinite(xy[1]))continue;
    s.fx.push({kind:e.kind,x:xy[0],y:xy[1],a:e.a,b:e.b,i:e.i??i,enemy:e.p!==p,life:.45,max:.45});
  }
  s.fx=s.fx.filter(f=>(f.life-=dt)>0).slice(-90);
  return s;
}
function previewStatus(s){
  const {i,rank,p,g,acted,t}=s;
  if(i===0)return rank+" точ. · "+(D[0].interval/rank).toFixed(2)+" с между атаками";
  if(i===1)return "Цель + 70% урона ближайшим противникам";
  if(i===2){const n=Math.max(0,...p.enemies.map(e=>e.ice));return "Обледенение "+n+"/3 · замедление "+(n*8)+"%"}
  if(i===3)return "До 3 целей · 100% → 70% → 30%";
  if(i===4)return "Выбор цели с максимальным HP · ×2 против босса";
  if(i===5)return p.enemies.some(e=>e.poison>0)?"Яд активен · 13 урона/с · 4 с":"Случайная цель · наложение яда";
  if(i===6)return "Соседи: +"+(2.5*rank).toLocaleString("ru-RU")+" п.п. к шансу крита";
  if(i===7)return "Соседи: +"+(7*rank)+"% к скорости атаки";
  if(i===8)return rank===7?"7 точек · рост завершён":p.board[7]?.p>rank?"Результат: случайный тип · +1 точка":"Рост через 14 с · время в превью ускорено";
  if(i===17)return acted?"Гармония: пересечение двух линий · ×5 урон":"Заполнена горизонтальная линия · ×2 урон";
  if(!acted)return "Перетащить на кубик с таким же числом точек";
  if(!s.merged)return "7 точек · дальнейшее слияние недоступно";
  if(i===9)return "Копия создана · оба кубика сохранены";
  if(i===10)return "Случайный кубик · +1 точка";
  if(i===11)return "Тип цели сохранён · +1 точка";
  if(i===12)return "+"+(80*rank)+" SP";
  if(i===13)return "Дополнительный случайный кубик · бесплатно";
  if(i===14)return "Кубики поменялись местами";
  if(i===15)return "Кубик соперника потерял одну точку";
  if(i===16)return "COMBO "+p.combo+" · +"+(p.combo*7)+" урона всем COMBO";
  return "";
}
function previewDraw(ctx,s){
  const {i,rank,g,p,t}=s,c=D[i].color;
  const W=360,H=222;ctx.setTransform(2,0,0,2,0,0);ctx.fillStyle="#090b12";ctx.fillRect(0,0,W,H);
  function rr(x,y,w,h,r,f,stroke){ctx.beginPath();if(ctx.roundRect)ctx.roundRect(x,y,w,h,r);else ctx.rect(x,y,w,h);if(f){ctx.fillStyle=f;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=.9;ctx.stroke()}}
  function dot(x,y,r,col){ctx.beginPath();ctx.arc(x,y,Math.max(.01,r),0,Math.PI*2);ctx.fillStyle=col;ctx.fill()}
  function ring(x,y,r,col,w=1){ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.strokeStyle=col;ctx.lineWidth=w;ctx.stroke()}
  function label(str,x,y,col="#b5bbcc",size=10){ctx.font="600 "+size+"px system-ui,sans-serif";ctx.textAlign="center";ctx.fillStyle=col;ctx.fillText(str,x,y)}
  function line(x,y,a,b,col,w=1){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.strokeStyle=col;ctx.lineWidth=w;ctx.stroke()}
  function lightning(x,y,a,b,col){ctx.beginPath();ctx.moveTo(x,y);for(let k=1;k<6;k++){const f=k/6;ctx.lineTo(x+(a-x)*f+Math.sin(k*17+t*35)*3,y+(b-y)*f+Math.cos(k*13+t*29)*5)}ctx.lineTo(a,b);ctx.strokeStyle=col+"44";ctx.lineWidth=5;ctx.stroke();ctx.strokeStyle=col;ctx.lineWidth=1.5;ctx.stroke()}
  function die(u,x,y,alpha=1){const col=D[u.i].color;ctx.save();ctx.globalAlpha=alpha;rr(x-22,y-21,44,42,10,"#151824",col+"b0");rr(x-18,y-17,36,34,7,col+"1e","#ffffff1f");
    for(const [a,b] of C.pips[u.p]){dot(x+a*10,y-2+b*9,5.4,col+"22");dot(x+a*10,y-2+b*9,3.7,col);dot(x+a*10-.8,y-3+b*9,1.3,"#fff")}
    label(D[u.i].name==="SUPPLEMENT"?"SUPPL.":D[u.i].name,x,y+15,col,6.5);ctx.restore()}
  for(let k=0;k<35;k++)dot((k*97.3)%W,(k*63.7)%H,.5,"#9aaed525");
  const combat=i<=7||i===17;
  if(combat){
    line(18,29,342,29,"#ffffff1c",11);line(342,29,342,195,"#ffffff16",11);
    for(const e of p.enemies){const [x,y]=C.path(e.pos),r=e.boss?10:5.5,col=e.poison>0?"#92e47e":e.ice?"#75dfff":"#d6ddef";
      if(e.poison>0)ring(x,y,r+5,col+"77",2);
      ctx.save();ctx.translate(x,y);ctx.rotate(t*.4);rr(-r,-r,r*2,r*2,2,e.flash>0?"#fff":col+"30",col);ctx.restore();
      rr(x-10,y-r-6,20,2,1,"#ffffff20");rr(x-10,y-r-6,20*Math.max(0,e.h/e.max),2,1,col);
      for(let j=0;j<e.ice;j++)dot(x+Math.cos(j*2.094)*8,y+Math.sin(j*2.094)*8,2.5,"#9de8ff");
      if(e.boss)label("MAX HP",x,y+23,col,8);
    }
  }
  for(let k=0;k<15;k++){const [x,y]=C.pos(k);rr(x-24,y-22,48,43,10,"#ffffff03","#ffffff12")}
  if(i===6||i===7){
    const [x,y]=C.pos(6);for(const k of [7,11]){const[a,b]=C.pos(k);line(x,y,a,b,c+"80",2);ring(a,b,24,c+"50",1.5)}
    ring(x,y,26,c+"55",1.6);
  }
  if(i===17){
    line(72,108,288,108,c+"40",7);if(s.acted)line(180,63,180,153,c+"60",7);
  }
  const dragging=i>=9&&i<=16&&rank<7||[9,14].includes(i);
  const move=dragging&&!s.acted?Math.max(0,Math.min(1,(t-.65)/1.15)):0;
  for(let k=0;k<15;k++){
    const u=p.board[k];if(!u)continue;const[x,y]=C.pos(k);
    if(k===6&&move>0){const[a,b]=C.pos(8);die(u,x+(a-x)*move,y+(b-y)*move,.86)}
    else die(u,x,y);
    if(i===8&&u.i===8&&u.p<7){rr(x-19,y+24,38,3,1,"#ffffff15");rr(x-19,y+24,38*Math.max(0,1-u.grow/2.1),3,1,c)}
  }
  if(i>=9&&i<=16&&!s.acted){const [x,y]=C.pos(6),[a,b]=C.pos(8);if(dragging){line(x+25,y,a-25,b,c+"99",1.5);line(a-31,b-4,a-25,b,c,1.5);line(a-31,b+4,a-25,b,c,1.5)}}
  if(i===15){const u=g.opp.board[7];label("ПОЛЕ СОПЕРНИКА",90,203,"#ff8fa9",9);if(u)die(u,245,198);else label("−1 точка",245,203,"#ff8fa9")}
  for(const shot of g.shots){const col=D[shot.i].color,x=shot.x,y=shot.y;
    if(shot.i===3){lightning(shot.sx,shot.sy,x,y,col);continue}
    ctx.save();ctx.translate(x,y);ctx.rotate(shot.angle);
    if(shot.i===0){rr(-8,-1,13,2,1,col);dot(4,0,1.5,"#fff")}
    else if(shot.i===1){dot(0,0,9,col+"25");dot(0,0,5,col);dot(1,-1,2.6,"#ffdfa7")}
    else if(shot.i===2){ctx.beginPath();ctx.moveTo(7,0);ctx.lineTo(-5,-3);ctx.lineTo(-1,0);ctx.lineTo(-5,3);ctx.closePath();ctx.fillStyle=col;ctx.fill()}
    else if(shot.i===4)rr(-4,-3,8,6,1,col,"#fff");
    else{dot(0,0,5,col+"35");dot(0,0,3,col)}
    ctx.restore();
  }
  for(const f of s.fx){const col=D[f.i]?.color||c,q=1-f.life/f.max;ctx.globalAlpha=1-q;
    if(f.kind==="arc")lightning(f.x,f.y,f.a,f.b,col);
    else if(f.enemy&&i===15)ring(245,198,12+16*q,"#ff557c",2);
    else{ring(f.x,f.y,4+(f.i===1?35:19)*q,col,1.8);if(f.i===1&&f.kind==="hit")dot(f.x,f.y,6+20*q,col+"40")}
    ctx.globalAlpha=1;
  }
  if(i===12&&s.acted&&s.merged)label("+"+80*rank+" SP",180,65,c,18);
  if(i===16&&s.acted&&s.merged)label("COMBO "+p.combo,180,55,c,16);
}
function mountPreview(panel,i,rank){
  const canvas=panel.querySelector("canvas"),ctx=canvas?.getContext("2d");if(!ctx)return ()=>{};
  const status=panel.querySelector("[data-preview-status]"),toggle=panel.querySelector("[data-preview-toggle]"),replay=panel.querySelector("[data-preview-replay]");
  let s=previewScenario(i,rank),raf=0,last=0,visible=true,disposed=false,playing=!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  function paint(){previewDraw(ctx,s);const next=previewStatus(s);if(status.textContent!==next)status.textContent=next}
  function syncButton(){toggle.textContent=playing?"Ⅱ":"▶";toggle.setAttribute("aria-label",playing?"Приостановить демонстрацию":"Воспроизвести демонстрацию");toggle.setAttribute("aria-pressed",String(!playing))}
  function frame(now){
    raf=0;if(disposed||!panel.isConnected||!playing||!visible||document.hidden)return;
    if(last&&now-last<30){raf=requestAnimationFrame(frame);return}
    const dt=last?Math.min(.075,(now-last)/1000):0;last=now;
    if(s.t>=s.duration)s=previewScenario(i,rank);
    const steps=Math.max(1,Math.ceil(dt*60));for(let j=0;j<steps;j++)previewStep(s,dt/steps);
    paint();raf=requestAnimationFrame(frame);
  }
  function sync(){cancelAnimationFrame(raf);raf=0;last=0;if(!disposed&&playing&&visible&&!document.hidden)raf=requestAnimationFrame(frame)}
  function onToggle(){playing=!playing;syncButton();sync()}
  function onReplay(){s=previewScenario(i,rank);playing=true;paint();syncButton();sync()}
  toggle.addEventListener("click",onToggle);replay.addEventListener("click",onReplay);
  const observer=typeof IntersectionObserver==="function"?new IntersectionObserver(entries=>{visible=entries[0]?.isIntersecting!==false;sync()},{threshold:.01}):null;
  observer?.observe(panel);document.addEventListener("visibilitychange",sync);
  paint();syncButton();sync();
  return ()=>{disposed=true;cancelAnimationFrame(raf);observer?.disconnect();document.removeEventListener("visibilitychange",sync);toggle.removeEventListener("click",onToggle);replay.removeEventListener("click",onReplay)};
}

let active=null;
function mount(host,{api,exit,tg}){
if(active?.host===host)return;
unmount();
const state={host,dead:false,raf:0,ac:null,master:null,game:null,fx:[],trail:new Map(),last:0,selected:-1,drag:-1,point:null,tab:"arena",mode:"training",deck:presets[0].slice(),slot:-1,detail:-1,rank:1,gold:1800,levels:D.map(()=>0),copies:D.map(()=>2),sound:true,volume:.4,paused:false,speed:1,lab:false,notice:""};
active=state;
const $=s=>host.querySelector(s), S=state;
const uid=tg?.initDataUnsafe?.user?.id;
const storageKey=Number.isSafeInteger(uid)&&uid>0?"nora-dice-alpha-v1:"+uid:null;
function restore(){try{Object.assign(S,cleanProgress(storageKey?JSON.parse(localStorage.getItem(storageKey)||"null"):null))}catch{Object.assign(S,cleanProgress(null))}}
function save(){if(!storageKey)return;try{localStorage.setItem(storageKey,JSON.stringify({deck:S.deck,mode:S.mode,gold:S.gold,levels:S.levels,copies:S.copies,sound:S.sound,records:S.records}))}catch{}}
S.filter="all";S.sort="default";restore();
function actionName(a){return {copy:"Скопировать",switch:"Поменять местами",upgrade:"Повысить ранг",merge:"Слить в случайный куб"}[a]||""}
function battleHint(g){const p=g.you,k=S.drag>=0?S.drag:S.selected,u=p.board[k];
if(u){const targets=p.board.reduce((n,_,j)=>n+(C.mergeAction(p,k,j)?1:0),0);return D[u.i].ru+" · "+u.p+" точ. · "+D[u.i].description+(targets?" Подсвечено целей: "+targets+".":" Нет совместимых целей.");}
if(p.board.every(Boolean))return "Поле заполнено. Объедини совместимые кубы или усиль тип за SP.";
if(!p.board.some(Boolean))return "Призови кубы за SP. Они атакуют автоматически.";
return "Нажми куб для подсказки; перетащи на подсвеченную цель или нажми её."}
function summary(g){const p=g.you,win=g.opp&&p.hp>0,draw=g.opp&&p.hp===0&&g.opp.hp===0;
if(g.mode==="duel"){S.records.duel.played++;if(win)S.records.duel.wins++;}
if(g.mode==="survival"){S.records.survival.wave=Math.max(S.records.survival.wave,g.wave);S.records.survival.kills=Math.max(S.records.survival.kills,p.kills);}
const reward=battleReward(g);S.gold=Math.min(100000000,S.gold+reward);save();const seconds=Math.floor(g.time);return '<div class="dice-panel dice-detail"><h2>'+(draw?"Ничья":win?"Победа":g.opp?"Поражение":g.mode==="training"?"Тренировка завершена":"Выживание завершено")+'</h2><p>Волна '+g.wave+' · Врагов уничтожено '+p.kills+' · Боссов '+p.bossKills+' · Урон '+Math.round(p.damage)+' · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,"0")+'</p><p>'+(reward?"Награда: +"+reward+" ◈":"Без награды")+' · Баланс '+S.gold+' ◈</p><p>Локальный результат, без печенек и рейтинга.</p>'+btn("start","Играть снова","","dice-primary")+btn("menu","На арену")+'</div>'}

const tap=()=>{try{tg?.HapticFeedback?.impactOccurred?.("light")}catch{}};
function audio(){
if(!S.sound)return;
try{if(!S.ac){const A=window.AudioContext||window.webkitAudioContext;if(!A)return;S.ac=new A();S.master=S.ac.createGain();S.master.gain.value=S.volume;S.master.connect(S.ac.destination)}if(S.ac.state==="suspended")S.ac.resume().catch(()=>{})}catch{}
}
const stamps={};
function tone(f,to,d,v=.07,w="sine",delay=0){if(!S.ac||!S.sound)return;try{const t=S.ac.currentTime+delay,o=S.ac.createOscillator(),a=S.ac.createGain();o.type=w;o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(Math.max(20,to),t+d);a.gain.setValueAtTime(.0001,t);a.gain.exponentialRampToValueAtTime(v,t+.009);a.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(a);a.connect(S.master);o.start(t);o.stop(t+d+.02)}catch{}}
function noise(d,f,v=.05){if(!S.ac||!S.sound)return;try{const a=S.ac.createGain(),b=S.ac.createBiquadFilter(),s=S.ac.createBufferSource(),t=S.ac.currentTime;if(!S.noise){S.noise=S.ac.createBuffer(1,Math.ceil(S.ac.sampleRate*.4),S.ac.sampleRate);const ar=S.noise.getChannelData(0);for(let i=0;i<ar.length;i++)ar[i]=Math.random()*2-1}s.buffer=S.noise;b.type="bandpass";b.frequency.value=f;a.gain.setValueAtTime(v,t);a.gain.exponentialRampToValueAtTime(.0001,t+d);s.connect(b);b.connect(a);a.connect(S.master);s.start(t);s.stop(t+d)}catch{}}
function sfx(k){if(!S.ac||!S.sound)return;const t=S.ac.currentTime;if(t-(stamps[k]??-10)<.10)return;stamps[k]=t;
if(k==="wind"){noise(.07,3300,.035);tone(950,420,.08,.025)}
else if(k==="fire"){noise(.18,600,.09);tone(120,38,.2,.09,"triangle")}
else if(k==="ice"){tone(1900,880,.12,.035);noise(.08,6400,.025)}
else if(k==="electric"){noise(.12,2200,.075);tone(150,620,.075,.03,"sawtooth")}
else if(k==="iron"){tone(155,42,.18,.1,"triangle");noise(.07,1400,.035)}
else if(k==="poison"){tone(570,260,.15,.035);tone(390,700,.12,.02,"sine",.025)}
else if(k==="merge"){tone(440,740,.15,.065);tone(660,1050,.18,.04,"sine",.045);tone(880,1320,.2,.025,"sine",.09)}
else if(k==="summon"){tone(300,740,.13,.06)}
else if(k==="boss"){tone(90,38,.65,.09,"triangle")}
else if(k==="hurt"){tone(230,75,.23,.07,"triangle")}
else if(k==="power"){tone(350,700,.13,.05);tone(700,1050,.15,.03,"sine",.06)}
else tone(700,420,.065,.02)
}
let serial=0;
function art(i,n=1){const c=D[i].color,id="diceGrad"+(++serial);return '<svg viewBox="0 0 72 72" aria-hidden="true"><defs><linearGradient id="'+id+'" x1="0%" y1="0%" x2="100%" y2="100%"><stop stop-color="'+c+'" stop-opacity=".53"/><stop offset=".55" stop-color="'+c+'" stop-opacity=".07"/><stop offset="1" stop-color="'+c+'" stop-opacity=".3"/></linearGradient></defs><rect x="8" y="10" width="56" height="57" rx="13" fill="#050609" stroke="'+c+'" stroke-opacity=".25"/><rect x="8" y="5" width="56" height="56" rx="13" fill="url(#'+id+')" stroke="'+c+'" stroke-opacity=".8"/><rect x="12" y="9" width="48" height="48" rx="10" fill="none" stroke="#fff" stroke-opacity=".17"/>'+C.pips[n].map(([x,y])=>'<circle cx="'+(36+x*14)+'" cy="'+(33+y*14)+'" r="7" fill="'+c+'" opacity=".14"/><circle cx="'+(36+x*14)+'" cy="'+(33+y*14)+'" r="4.8" fill="'+c+'"/><circle cx="'+(35+x*14)+'" cy="'+(32+y*14)+'" r="1.6" fill="#fff" opacity=".8"/>').join("")+'</svg>'}
const btn=(a,label,i="",cl="dice-secondary")=>'<button type="button" class="'+cl+'" data-dice="'+a+'" data-i="'+i+'">'+label+'</button>';

function iconBtn(a,n,label){return '<button type="button" class="dice-iconbtn" data-dice="'+a+'" aria-label="'+label+'" title="'+label+'">'+glyph(n)+'</button>'}
function balance(){return '<span class="dice-balance" aria-label="Игровая валюта">'+glyph("coin")+'<b>'+S.gold.toLocaleString("ru-RU")+'</b></span>'}
function card(i,small=false){const d=D[i],level=1+2*d.rarity+S.levels[i],need=level+1,ready=S.copies[i]>=need,inDeck=S.deck.includes(i);
return '<button type="button" data-dice="'+(small?"slot":"card")+'" data-i="'+i+'" class="dice-card '+(small?"dice-small":"dice-collect")+' '+(small&&S.slot===S.deck.indexOf(i)?"chosen":"")+'" style="--dc:'+d.color+';--edge:'+rarColor[d.rarity]+'" aria-label="'+d.ru+', класс '+level+'">'+(small?'':'<span class="dice-rarity">'+rar[d.rarity]+'</span>'+(inDeck?'<span class="dice-in-deck">✓</span>':""))+art(i)+'<b>'+d.ru+'</b><small>Класс '+level+'</small>'+(small?"":'<div class="dice-copy-meter '+(ready?"ready":"")+'"><span style="width:'+Math.min(100,S.copies[i]/need*100)+'%"></span></div><small class="dice-copy-label">'+S.copies[i]+'/'+need+' копий</small>')+'</button>'}
function top(){return '<header class="dice-top"><div class="dice-brand"><span class="dice-brand-mark">'+glyph("arena")+'</span><div><strong>DICE<span>.</span></strong><small>ИГРЫ НОРЫ</small></div></div><div class="dice-top-actions">'+(S.game?"":balance())+iconBtn("sound",S.sound?"sound":"mute",S.sound?"Выключить звук":"Включить звук")+iconBtn("exit","exit","Выйти из DICE")+'</div></header>'}
function nav(){return '<nav class="dice-nav" aria-label="Разделы DICE">'+[["shop","Магазин"],["deck","Кубы"],["arena","Арена"],["modes","Режимы"]].map(([a,n])=>'<button type="button" data-dice="nav" data-i="'+a+'" class="dice-tab '+(S.tab===a?"chosen":"")+'" '+(S.tab===a?'aria-current="page"':'')+'>'+glyph(a)+'<span>'+n+'</span></button>').join("")+'</nav>'}
function heading(k,title,sub=""){return '<div class="dice-heading"><small>'+k+'</small><h2>'+title+'</h2>'+(sub?'<p>'+sub+'</p>':"")+'</div>'}
function deckStrip(){return '<div class="dice-deck">'+S.deck.map(i=>card(i,true)).join("")+'</div>'}
function modeCard(id){const data={training:["Лаборатория","Свободный бой и тестирование кубов","help"],duel:["Дуэль","Сразись с локальным ИИ","boost"],survival:["Выживание","Волны, боссы и личный рекорд","trophy"]}[id];return '<button type="button" data-dice="mode" data-i="'+id+'" class="dice-mode '+(S.mode===id?"chosen":"")+'"><span class="dice-mode-art '+id+'">'+glyph(data[2])+'</span><span class="dice-mode-copy"><b>'+data[0]+'</b><small>'+data[1]+'</small></span><span class="dice-mode-state">'+(S.mode===id?"✓":"›")+'</span></button>'}
function detailView(i){const d=D[i],level=1+2*d.rarity+S.levels[i],damage=d.damage*(1+.05*S.levels[i]),need=level+1,price=100*level;
return '<div class="dice-detail-head">'+btn("back",glyph("back")+" Коллекция","","dice-secondary")+'<span style="color:'+rarColor[d.rarity]+'">'+rar[d.rarity]+'</span></div><div class="dice-die-hero" style="--dc:'+d.color+'"><div class="dice-hero-art">'+art(i,S.rank)+'</div><div><small>'+roles[i]+' · Класс '+level+'</small><h2>'+d.ru+'</h2><p>'+d.description+'</p></div></div><div class="dice-stats dice-detail-stats"><div><strong>'+Math.round(damage)+'</strong><small>Урон</small></div><div><strong>'+(d.interval/S.rank).toFixed(2)+'с</strong><small>Интервал</small></div><div><strong>'+Math.round(damage*S.rank/d.interval)+'</strong><small>DPS</small></div></div><div class="dice-section-line"><h3>Ранг в бою</h3><small>'+S.rank+' из 7 точек</small></div><div class="dice-ranks">'+[1,2,3,4,5,6,7].map(n=>btn("rank",n,n,"dice-secondary "+(S.rank===n?"chosen":""))).join("")+'</div><section class="dice-preview" style="--dc:'+d.color+'"><header><div><small>В ДЕЙСТВИИ</small><b>'+previewNames[i]+'</b></div><div class="dice-preview-buttons"><button type="button" class="dice-secondary" data-preview-replay aria-label="Повторить демонстрацию">↻</button><button type="button" class="dice-secondary" data-preview-toggle aria-label="Приостановить демонстрацию">Ⅱ</button></div></header><canvas width="720" height="444" aria-label="Демонстрация способности '+d.ru+'"></canvas><p data-preview-status></p></section><article class="dice-panel dice-upgrade"><div class="dice-section-line"><h3>Улучшение класса</h3><small>Класс '+level+' → '+(level+1)+'</small></div><p>+5% базового урона за уровень. Ранг в бою не меняется.</p><div class="dice-copy-meter"><span style="width:'+Math.min(100,S.copies[i]/need*100)+'%"></span></div><div class="dice-section-line"><small>'+S.copies[i]+' / '+need+' копий</small><small>'+price+' ◈</small></div><button type="button" data-dice="upgrade" data-i="'+i+'" class="dice-primary" '+(S.copies[i]<need||S.gold<price?"disabled":"")+'>Улучшить · '+price+' ◈</button></article>'}
function deckView(){const ids=collectionIds(S.filter,S.sort,S.levels,S.copies);return heading("КОЛЛЕКЦИЯ","Твои кубы","18 из 18 доступно")+'<section class="dice-panel dice-deck-panel"><div class="dice-section-line"><h3>Активная колода</h3><small>5 / 5</small></div>'+deckStrip()+'<p class="dice-deck-hint">'+(S.slot>=0?"Замена: "+D[S.deck[S.slot]].ru+". Выбери новый куб ниже.":"Нажми на куб в колоде, чтобы заменить его.")+'</p>'+(S.slot>=0?btn("cancel-slot","Отменить замену"):"")+'<div class="dice-presets">'+pn.map((n,k)=>btn("preset",n,k,"dice-chip "+(presets[k].every((id,j)=>id===S.deck[j])?"chosen":""))).join("")+'</div></section><div class="dice-section-line"><h3>Коллекция</h3>'+btn("sort",S.sort==="rarity"?"Редкость ↓":S.sort==="level"?"Класс ↓":"По порядку","","dice-chip")+'</div><div class="dice-filters">'+[["all","Все"],["attack","Атака"],["utility","Поддержка"],["merge","Слияния"],["ready","Есть копии"]].map(([id,n])=>btn("filter",n,id,"dice-chip "+(S.filter===id?"chosen":""))).join("")+'</div><div class="dice-collection">'+ids.map(i=>card(i)).join("")+'</div>'+(ids.length?"":'<div class="dice-empty">Здесь пока нет кубов. Попробуй другой фильтр.</div>')}
function shopView(){return heading("МАГАЗИН","Усиление колоды","Копии кубов за игровую валюту")+'<section class="dice-shop-hero"><div class="dice-shop-art">'+art(9,4)+art(8,3)+art(1,5)+'</div><small>12 СЛУЧАЙНЫХ КОПИЙ</small><h2>Origin Cache</h2><p>Собери копии для повышения класса.</p><button type="button" data-dice="chest" class="dice-primary" '+(S.gold<180?"disabled":"")+'>Открыть · 180 ◈</button></section><div class="dice-section-line"><h3>Кубы в продаже</h3><small>По 5 копий</small></div><div class="dice-shop-grid">'+[0,8,9,12,15].map(i=>'<article class="dice-offer" style="--dc:'+D[i].color+'">'+art(i)+'<div><b>'+D[i].ru+'</b><small>5 копий · '+rar[D[i].rarity]+'</small></div><button type="button" data-dice="buy" data-i="'+i+'" class="dice-secondary" '+(S.gold<80+40*D[i].rarity?"disabled":"")+'>'+(80+40*D[i].rarity)+' ◈</button></article>').join("")+'</div><details class="dice-panel dice-disclosure"><summary>Как заработать валюту</summary><p>Завершай выживание и дуэли с ИИ длительностью от 30 секунд. Тренировка не даёт наград.</p></details>'}
function modesView(){return heading("РЕЖИМЫ","Выбери битву","Выбранный режим появится на арене.")+["survival","duel","training"].map(modeCard).join("")+'<button type="button" class="dice-mode" data-dice="tutorial"><span class="dice-mode-art training">'+glyph("help")+'</span><span class="dice-mode-copy"><b>Обучение</b><small>Семь интерактивных шагов</small></span><span>›</span></button><div class="dice-panel dice-coming"><b>Кооператив</b><small>В разработке</small></div><details class="dice-panel dice-disclosure"><summary>Тактика боя</summary><p>Заморозка: −45% скорости врагов на 4 с. Ускорение: +40% скорости атак на 5 с. Общая перезарядка 20 с.</p><p>Огонь по дважды обледенелой цели и молния по отравленной цели наносят на 30% больше урона.</p></details>'}
function arenaView(){return '<section class="dice-arena-hero"><div class="dice-orbit" aria-hidden="true"></div><div class="dice-hero-copy"><small>СЕЗОН 01 · ORIGIN</small><h2>Твоя<br>арена.</h2><p>Собирай. Объединяй. Побеждай.</p></div><div class="dice-arena-art" aria-hidden="true">'+art(0,3)+art(1,5)+art(2,2)+'</div></section><section class="dice-arena-records"><div>'+glyph("trophy")+'<strong>'+S.records.survival.wave+'</strong><small>Рекорд волн</small></div><div>'+glyph("boost")+'<strong>'+S.records.duel.wins+' / '+S.records.duel.played+'</strong><small>Победы в дуэлях</small></div><div>'+glyph("deck")+'<strong>18</strong><small>В коллекции</small></div></section><section class="dice-panel dice-deck-panel"><div class="dice-section-line"><h3>Твоя колода</h3>'+btn("nav","Изменить ›","deck","dice-chip")+'</div>'+deckStrip()+'</section><div class="dice-arena-start"><div class="dice-section-line"><h3>Режим</h3>'+btn("nav","Все режимы ›","modes","dice-chip")+'</div>'+modeCard(S.mode)+btn("start",glyph("play")+" Начать бой","","dice-primary")+'</div><button type="button" class="dice-tutorial-link" data-dice="tutorial">'+glyph("help")+'<span><b>Как играть</b><small>Пройти интерактивное обучение</small></span><span>›</span></button><small class="dice-local-note">Закрытая альфа · локальные матчи · без печенек</small>'}
function menu(){if(S.dead)return;S.previewStop?.();S.previewStop=null;cancelAnimationFrame(S.raf);S.game=null;S.lesson=null;S.fx=[];S.trail.clear();const i=S.detail,screen=i>=0?"detail":S.tab,prevScroll=host.dataset.diceScreen===screen?($(".dice-body")?.scrollTop||0):0;const h=i>=0?detailView(i):S.tab==="deck"?deckView():S.tab==="shop"?shopView():S.tab==="modes"?modesView():arenaView();host.dataset.diceScreen=screen;host.innerHTML=top()+(S.notice?'<p class="dice-notice dice-menu-notice" role="status">'+S.notice+'</p>':"")+'<div class="dice-body">'+h+'</div>'+(i<0?nav():"");$(".dice-body").scrollTop=prevScroll;if(i>=0)S.previewStop=mountPreview($(".dice-preview"),i,S.rank)}
function start(tutorial=false){S.previewStop?.();S.previewStop=null;audio();cancelAnimationFrame(S.raf);S.leaveTarget=null;S.lesson=tutorial?lessonCreate():null;S.game=S.lesson?S.lesson.g:C.create(S.deck,S.mode,Math.random,S.levels);S.fx=[];S.trail.clear();S.selected=S.drag=-1;S.point=null;S.last=0;acc=0;hudAt=0;S.paused=false;S.speed=1;S.lab=false;S.notice="Призови кубик. Слияние: одинаковый тип и точки.";const g=S.game;if(g.opp){C.summon(g,g.opp);C.summon(g,g.opp)}

const h=g.opp?444:222;host.dataset.diceScreen="battle";
host.innerHTML=top()+'<div class="dice-body dice-battle-body"><div class="dice-battle-hud"><div class="dice-battle-head">'+iconBtn("menu","back","На арену")+'<span class="dice-battle-mode">'+(S.lesson?"Обучение":modeNames[S.mode])+'</span><span class="dice-health" data-dice-hp aria-label="Жизни">♥♥♥</span>'+btn("speed","1×","","dice-chip")+iconBtn("pause","pause","Пауза")+'</div><div class="dice-stats dice-battle-stats"><div><small>ВОЛНА</small><strong data-dice-wave>01</strong></div><div><small>ЭНЕРГИЯ SP</small><strong data-dice-sp>100</strong></div><div><small>ДО БОССА</small><strong data-dice-boss>45с</strong></div></div><div class="dice-bossbrief" data-dice-bossbrief></div></div>'+(S.lesson?'<div class="dice-panel dice-lesson" data-dice-lesson></div>':"")+'<div class="dice-stage '+(g.opp?"duel":"")+'"><canvas width="720" height="'+h*2+'" class="dice-canvas" aria-label="Игровое поле"></canvas></div><div class="dice-combat-dock"><div class="dice-context" data-dice-hint></div><div class="dice-action-grid">'+btn("freeze",glyph("freeze")+'<span class="dice-tactic-name">Заморозка</span><span data-tactic-label>40 SP</span>','','dice-ability')+btn("summon",glyph("plus")+'<span data-summon-label>Призвать</span>','','dice-primary dice-summon')+btn("boost",glyph("boost")+'<span class="dice-tactic-name">Ускорение</span><span data-tactic-label>60 SP</span>','','dice-ability')+'</div><div class="dice-section-line dice-power-heading"><small>УСИЛЕНИЯ В БОЮ</small><small data-dice-occupancy>0 / 15</small></div><div class="dice-deck dice-power-deck">'+g.you.pool.map(i=>'<button type="button" class="dice-card dice-small" data-dice="power" data-i="'+i+'" style="--dc:'+D[i].color+';--edge:'+D[i].color+'" aria-label="Усилить '+D[i].ru+'">'+art(i)+'<b>'+D[i].ru+'</b><span class="dice-bars">'+("<i></i>".repeat(5))+'</span><small>100 SP</small></button>').join("")+'</div><p class="dice-notice" role="status"></p>'+(g.mode==="training"&&!S.lesson?'<div class="dice-training-actions">'+btn("lab","Лаборатория")+btn("demo","Тест атак")+'</div>':"")+'<div data-dice-lab></div></div><div data-dice-result></div></div><div data-dice-dialog></div>';
const cv=$("canvas");S.cv=cv;S.ctx=cv.getContext("2d");
const pointer=e=>{const r=cv.getBoundingClientRect();return [(e.clientX-r.left)*360/r.width,(e.clientY-r.top)*h/r.height]};
const cell=pt=>{const x=Math.floor((pt[0]-45)/54),y=Math.floor((pt[1]-(g.opp?222:0)-40)/45);return x>=0&&x<5&&y>=0&&y<3?y*5+x:-1};
cv.onpointerdown=e=>{if(g.done||S.leaveTarget||S.lesson&&S.lesson.step!==2)return;S.point=pointer(e);S.drag=cell(S.point);try{cv.setPointerCapture(e.pointerId)}catch{}};
cv.onpointermove=e=>{if(S.drag>=0){S.point=pointer(e);draw();}};
cv.onpointercancel=()=>{S.drag=-1;S.point=null};
cv.onpointerup=e=>{if(g.done||S.leaveTarget||S.lesson&&S.lesson.step!==2)return;const k=cell(pointer(e)),a=S.drag;S.drag=-1;S.point=null;if(k<0)return;
const source=a>=0&&a!==k?a:S.selected>=0&&S.selected!==k?S.selected:-1;
if(source>=0){const action=C.mergeAction(g.you,source,k);if(action&&C.merge(g,g.you,source,k)){S.selected=-1;S.notice=actionName(action)+" — готово";lessonAction(S.lesson,"merge");tap()}else{S.notice="Эти кубы несовместимы. Нужен равный ранг и подходящий тип.";S.selected=g.you.board[k]?k:-1}}else{S.selected=g.you.board[k]&&S.selected!==k?k:-1;S.notice=""}events();hud();draw()};
hud();draw();S.raf=requestAnimationFrame(loop)}
function offset(p){return S.game.opp&&p===S.game.you?222:0}
function eventFx(e){const g=S.game,p=e.p,y0=offset(p),c=D[e.i]?.color||"#cad6ef",local=!p.bot;let [x,y]=e.k>=0?C.pos(e.k):[e.x||0,e.y||0];y+=y0;
if(e.kind==="fire"){if(local&&e.i===0)sfx("wind");return}
if(e.kind==="hit"&&local&&e.i!==0)sfx(["wind","fire","ice","electric","iron","poison"][e.i]||"tick");
if(["merge","summon","boss","hurt"].includes(e.kind)&&local)sfx(e.kind);
if(e.kind==="boss"&&local)S.notice=e.name?"Босс: "+(bosses.find(b=>b[0]===e.name)?.[1]||e.name):"Босс на маршруте!";
if(e.kind==="warning"&&local){S.notice="Внимание: способность босса через 2 секунды!";return}
if(e.kind==="tactic"){if(local){S.notice=e.id==="freeze"?"Заморозка активна":"Ускорение атак активно";sfx("power")}return}
if(e.kind==="synergy"){if(local)S.notice="Комбинация стихий · +30% урона";}
if(e.kind==="hurt"&&local)S.notice="Прорыв обороны!";
if(e.kind==="arc"){S.fx.push({kind:"arc",x,y,a:e.a,b:e.b+y0,c,life:.2,max:.2});return}
if(["hurt","boss"].includes(e.kind))return;
const big=e.kind==="merge"||e.kind==="hit"&&e.i===1,rad=big?34:e.kind==="summon"?22:13;
S.fx.push({kind:"ring",x,y,c,life:.32,max:.32,rad});
for(let j=0;j<(big?12:4);j++){const a=Math.random()*6.283,v=22+Math.random()*65;S.fx.push({kind:"spark",x,y,c,life:.35,max:.35,vx:Math.cos(a)*v,vy:Math.sin(a)*v})}
if(S.fx.length>280)S.fx.splice(0,S.fx.length-280)
}
function events(){for(const e of S.game.events.splice(0))eventFx(e)}
function hud(){const g=S.game,p=g.you;const n=$(".dice-notice");if(n)n.textContent=S.notice;if(S.lesson){$('[data-dice="pause"]').disabled=true;$('[data-dice="speed"]').disabled=true;}const hp=$("[data-dice-hp]");hp.textContent="♥".repeat(p.hp)+"♡".repeat(3-p.hp);$("[data-dice-occupancy]").textContent=p.board.filter(Boolean).length+" / 15";
const hint=$("[data-dice-hint]");if(hint){const message=battleHint(g);if(hint.textContent!==message)hint.textContent=message}
$("[data-dice-wave]").textContent=String(g.wave).padStart(2,"0");$("[data-dice-sp]").textContent=Math.floor(p.sp);$("[data-dice-boss]").textContent=S.lesson?"—":Math.max(0,Math.ceil(g.nextBoss-g.time))+"с";
const brief=$("[data-dice-bossbrief]"),boss=bosses[(g.wave-1)%bosses.length],live=p.enemies.find(e=>e.boss&&e.h>0),liveInfo=live&&bosses.find(b=>b[0]===live.kind);
const bossText=S.lesson?"Безопасная тренировочная партия":liveInfo?liveInfo[1]+" · "+(live.warned?"⚠ ":"")+"Навык через "+Math.max(0,Math.ceil(live.skill))+" с · "+liveInfo[2]:"Следующий босс: "+boss[1]+" · "+boss[2];if(brief.textContent!==bossText)brief.textContent=bossText;
if(S.lesson){const l=$("[data-dice-lesson]"),html="<small>ШАГ "+Math.min(S.lesson.step+1,7)+" / 7</small><b>"+lessons[S.lesson.step]+"</b>"+(S.lesson.step===6?btn("menu","Вернуться на арену","","dice-primary"):"");if(S.lesson.rendered!==S.lesson.step){l.innerHTML=html;S.lesson.rendered=S.lesson.step;}}
for(const id of ["freeze","boost"]){const el=$('[data-dice="'+id+'"]'),cd=Math.ceil(p.tacticCd);el.querySelector("[data-tactic-label]").textContent=p[id]>0?Math.ceil(p[id])+"с":cd?cd+"с":C.tactics[id].cost+" SP";el.setAttribute("aria-label",id==="freeze"?"Заморозка":"Ускорение");el.classList.toggle("active",p[id]>0);el.disabled=!C.canTactic(g,p,id)||!!S.lesson&&(id!=="freeze"||S.lesson.step!==4);}
const b=$('[data-dice="summon"]');b.querySelector("[data-summon-label]").textContent="Призвать · "+p.cost+" SP";b.disabled=g.done||p.sp<p.cost||p.board.every(Boolean)||!!S.lesson&&S.lesson.step>1;
const pause=$('[data-dice="pause"]');if(pause.dataset.paused!==String(S.paused)){pause.dataset.paused=String(S.paused);pause.innerHTML=glyph(S.paused?"play":"pause");pause.setAttribute("aria-label",S.paused?"Продолжить":"Пауза");}$('[data-dice="speed"]').textContent=S.speed+"×";
for(const i of p.pool){const b=$('[data-dice="power"][data-i="'+i+'"]'),n=p.power[i];b.disabled=g.done||n===5||p.sp<C.costs[n]||!!S.lesson&&(S.lesson.step!==3||i!==0);b.querySelector("small").textContent=n===5?"MAX":C.costs[n]+" SP";b.querySelectorAll("i").forEach((el,k)=>el.style.background=k<n?D[i].color:"#ffffff18")}
}
function draw(){const g=S.game,ctx=S.ctx;if(!g||!ctx)return;const h=g.opp?444:222;ctx.setTransform(2,0,0,2,0,0);ctx.fillStyle="#090b12";ctx.fillRect(0,0,360,h);
function dot(x,y,r,c){ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=c;ctx.fill()}
function rr(x,y,w,h,r,c,stroke){ctx.beginPath();if(ctx.roundRect)ctx.roundRect(x,y,w,h,r);else ctx.rect(x,y,w,h);if(c){ctx.fillStyle=c;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=.8;ctx.stroke()}}
function ring(x,y,r,c,w=1){ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.strokeStyle=c;ctx.lineWidth=w;ctx.stroke()}
function die(u,x,y,ghost=false){const c=D[u.i].color;ctx.save();ctx.translate(x,y);if(ghost)ctx.globalAlpha=.75;const grad=ctx.createLinearGradient(-23,-22,23,20);grad.addColorStop(0,c+"70");grad.addColorStop(.55,c+"10");grad.addColorStop(1,c+"33");rr(-23,-21,46,43,10,"#080a10");rr(-23,-22,46,42,10,grad,c+"bb");rr(-19,-18,38,34,8,null,"#ffffff22");
if(u.p>=5){ring(0,-2,21,c+"45",1);ring(0,-2,24,c+"20",.6)}
for(const[a,b]of C.pips[u.p]){const xx=a*10,yy=b*9-2;dot(xx,yy,5.4,c+"21");dot(xx,yy,3.7,c);dot(xx-.8,yy-.9,1.4,"#ffffffa0")}
ctx.font="700 6px system-ui";ctx.textAlign="center";ctx.fillStyle=c;ctx.fillText(D[u.i].ru,0,16);
if(u.i===8&&u.p<7){rr(-17,19,34,2,1,"#ffffff18");rr(-17,19,34*Math.max(0,1-u.grow/14),2,1,c)}if(u.silence>0){rr(-23,-22,46,42,10,"#06070ac0");ctx.fillStyle="#ffd0db";ctx.font="18px system-ui";ctx.fillText("×",0,5)}ctx.restore()}
function field(p){const y=offset(p);rr(3,y+1,354,218,15,"#ffffff03","#ffffff10");ctx.font="600 10px system-ui";ctx.textAlign="left";ctx.fillStyle=p.bot?"#ff91a7":"#b0e8d0";ctx.fillText(p.bot?"СОПЕРНИК / ИИ":"ТВОЁ ПОЛЕ",14,y+15);ctx.textAlign="right";ctx.fillText("♥".repeat(p.hp)+"♡".repeat(3-p.hp)+" · "+Math.floor(p.sp)+" SP",346,y+15);
ctx.beginPath();ctx.moveTo(18,y+29);ctx.lineTo(342,y+29);ctx.lineTo(342,y+195);ctx.lineTo(18,y+195);ctx.lineJoin="round";ctx.strokeStyle="#ffffff0c";ctx.lineWidth=12;ctx.stroke();ctx.strokeStyle="#ffffff25";ctx.lineWidth=.8;ctx.stroke();dot(18,y+29,3,"#91caff");dot(18,y+195,6,"#ff648024");dot(18,y+195,3,"#ff6480");
for(let k=0;k<15;k++){const[x,yy]=C.pos(k),u=p.board[k],sel=!p.bot&&(S.drag>=0?S.drag:S.selected)===k,action=!p.bot?C.mergeAction(p,S.drag>=0?S.drag:S.selected,k):null;rr(x-25,y+yy-23,50,44,11,sel?"#ffffff14":action?"#75e9a024":"#ffffff04",sel?"#eeeaff":action?"#75e9a0":"#ffffff12");if(u)die(u,x,y+yy);else dot(x,y+yy,1.4,"#ffffff24")}
for(const e of p.enemies){const[x,yy]=C.path(e.pos),a=yy+y,r=e.boss?10:e.type==="tank"?8:e.type==="runner"?4:5.4,c=e.boss?"#ff829b":e.poison>0?"#a3e98a":e.type==="tank"?"#e9b67d":e.type==="runner"?"#71e4ff":"#d9e2f4";if(e.poison>0)dot(x,a,r+6,"#92e47e18");ctx.save();ctx.translate(x,a);ctx.rotate(e.pos*.01);rr(-r,-r,r*2,r*2,2,e.flash>0?"#fff":c+"33",c);ctx.restore();for(let j=0;j<e.ice;j++){const an=j*2.094+g.time*.3;dot(x+Math.cos(an)*r,a+Math.sin(an)*r,2.5,"#91e0ff")}rr(x-8,a-r-5,16,2,1,"#ffffff20");rr(x-8,a-r-5,16*Math.max(0,e.h/e.max),2,1,c);if(e.shield>0||e.warned)ring(x,a,r+4,e.warned?"#ffce87":"#8ec9ff",1.3);if(e.boss){ctx.font="7px system-ui";ctx.textAlign="center";ctx.fillStyle=c;ctx.fillText(bosses.find(b=>b[0]===e.kind)?.[1]||e.kind,x,a+r+8)}}
ctx.font="8px system-ui";ctx.textAlign="left";ctx.fillStyle="#8e96aa";ctx.fillText("УБИТО "+p.kills+(p.combo?" / КОМБО "+p.combo:""),28,y+212)}
function lightning(x,y,a,b,c,seed){ctx.beginPath();ctx.moveTo(x,y);const dx=a-x,dy=b-y,len=Math.hypot(dx,dy)||1;for(let j=1;j<6;j++){const t=j/6,n=Math.sin(seed+j*18.2)*5;ctx.lineTo(x+dx*t-dy/len*n,y+dy*t+dx/len*n)}ctx.lineTo(a,b);ctx.strokeStyle=c+"44";ctx.lineWidth=5;ctx.stroke();ctx.strokeStyle=c;ctx.lineWidth=1.4;ctx.stroke();ctx.strokeStyle="#fff7df";ctx.lineWidth=.5;ctx.stroke()}
for(let j=0;j<50;j++)dot(j*137.3%360,j*83.7%h,.5,"#a9bada26");if(g.opp)field(g.opp);field(g.you);
const alive=new Set(g.shots);for(const s of S.trail.keys())if(!alive.has(s))S.trail.delete(s);
for(const s of g.shots){const c=D[s.i].color,y0=offset(s.p),x=s.x,y=s.y+y0;let trail=S.trail.get(s)||[];trail.push([x,y]);if(trail.length>6)trail.shift();S.trail.set(s,trail);if(s.i===3){lightning(s.sx,s.sy+y0,x,y,c,s.age*30);continue}trail.forEach(([a,b],j)=>{const t=(j+1)/trail.length;ctx.globalAlpha=t*.28;dot(a,b,(s.i===1?4:2)*t,c)});ctx.globalAlpha=1;ctx.save();ctx.translate(x,y);ctx.rotate(s.angle);if(s.i===0){rr(-7,-1,12,2,1,c)}else if(s.i===1){dot(0,0,8,"#ff6a3020");dot(0,0,5,"#ff703e");dot(1,-1,3,"#ffc36f")}else if(s.i===2){ctx.beginPath();ctx.moveTo(7,0);ctx.lineTo(-4,-3);ctx.lineTo(-1,0);ctx.lineTo(-4,3);ctx.closePath();ctx.fillStyle=c;ctx.fill()}else if(s.i===4){rr(-4,-3,8,6,1,"#9faac0","#f1f5ff")}else if(s.i===5){dot(0,0,5,c+"25");dot(0,0,3.3,c)}else{dot(0,0,3,c)}ctx.restore()}
for(const f of S.fx){const t=1-f.life/f.max;ctx.globalAlpha=1-t;if(f.kind==="arc")lightning(f.x,f.y,f.a,f.b,f.c,t*30);else if(f.kind==="ring")ring(f.x,f.y,3+f.rad*t,f.c,1.5);else dot(f.x,f.y,1.3,f.c)}ctx.globalAlpha=1;
if(S.drag>=0&&S.point&&g.you.board[S.drag])die(g.you.board[S.drag],S.point[0],S.point[1],true);
if(S.paused){rr(136,3,88,18,8,"#1c202b","#ffffff20");ctx.fillStyle="#fff";ctx.font="9px system-ui";ctx.textAlign="center";ctx.fillText("ПАУЗА",180,15)}
}
let hudAt=0,acc=0;
function loop(now){if(S.dead||!S.host.isConnected||!S.game)return;const g=S.game,dt=S.last?Math.min(.075,(now-S.last)/1000):0;S.last=now;
if(!S.paused&&!g.done&&(!S.lesson||S.lesson.step===5)){acc+=dt*S.speed;let count=0;while(acc>=1/120&&count++<20&&!g.done){C.tick(g,1/120);acc-=1/120}events();if(S.lesson&&g.you.kills>0)lessonAction(S.lesson,"kill");S.fx=S.fx.filter(f=>{f.life-=dt*S.speed;if(f.kind==="spark"){f.x+=f.vx*dt;f.y+=f.vy*dt}return f.life>0});if(now-hudAt>100||S.lesson?.step===6){hud();hudAt=now}if(g.done){hud();$("[data-dice-result]").innerHTML=summary(g)}}
draw();if(!g.done)S.raf=requestAnimationFrame(loop)}
function lab(){const el=$("[data-dice-lab]");el.innerHTML=S.lab?'<div class="dice-panel"><h3>Лаборатория</h3><div class="dice-labgrid"><select aria-label="Кубик" data-dice-type>'+S.deck.map(i=>'<option value="'+i+'">'+D[i].name+'</option>').join("")+'</select><select aria-label="Точки" data-dice-rank>'+[1,2,3,4,5,6,7].map(i=>'<option>'+i+'</option>').join("")+'</select>'+btn("add","Создать")+btn("sp","+500 SP")+btn("boss","Босс")+btn("clear","Очистить")+'</div></div>':""}
function openExit(target){if(S.leaveTarget)return;S.leaveTarget=target;S.wasPaused=S.paused;S.paused=true;S.drag=-1;S.point=null;const el=$("[data-dice-dialog]");el.innerHTML='<div class="dice-dialog-backdrop"><section class="dice-dialog" role="dialog" aria-modal="true" aria-label="Завершение боя"><h2>Покинуть бой?</h2><p>Незавершённый матч не принесёт награды.</p>'+btn("leave-cancel","Продолжить игру","","dice-primary")+btn("leave-confirm","Покинуть бой","","dice-secondary")+'</section></div>';hud();draw()}
function closeExit(){S.leaveTarget=null;S.paused=!!S.wasPaused;$("[data-dice-dialog]").innerHTML="";hud();draw()}
function click(e){const b=e.target.closest("[data-dice]");if(!b||!host.contains(b)||b.disabled)return;const a=b.dataset.dice,i=Number(b.dataset.i);audio();if(a==="exit"){if(S.game&&!S.game.done&&S.lesson?.step!==6){openExit("exit");return}exit();return}if(a==="sound"){S.sound=!S.sound;if(S.master)S.master.gain.value=S.sound?S.volume:0;if(S.sound)audio();b.innerHTML=glyph(S.sound?"sound":"mute");b.setAttribute("aria-label",S.sound?"Выключить звук":"Включить звук");save();return}
if(a==="leave-cancel"){closeExit();return}if(a==="leave-confirm"){const target=S.leaveTarget;S.leaveTarget=null;if(target==="exit"){exit();return}S.tab="arena";menu();return}if(a==="menu"){if(S.game&&!S.game.done&&S.lesson?.step!==6){openExit("menu");return}S.tab="arena";menu();return}if(a==="start"){start();return}if(a==="tutorial"){start(true);return}
if(S.game){const g=S.game,p=g.you;if(g.done||S.leaveTarget)return;
if(a==="summon"){if(C.summon(g,p)){lessonAction(S.lesson,"summon");tap()}}
if(a==="power"&&C.power(p,i)){lessonAction(S.lesson,"power");sfx("power");tap()}
if((a==="freeze"||a==="boost")&&C.tactic(g,p,a)){lessonAction(S.lesson,a);tap()}
if(a==="pause"&&!S.lesson)S.paused=!S.paused;if(a==="speed"&&!S.lesson)S.speed=S.speed===1?2:1;
if(g.mode==="training"&&!S.lesson){
if(a==="lab"){S.lab=!S.lab;lab()}if(a==="add")C.add(g,p,Number($("[data-dice-type]").value),Number($("[data-dice-rank]").value));if(a==="sp")p.sp+=500;if(a==="boss")C.spawn(g,p,true);
if(a==="clear"||a==="demo"){p.board.fill(null);p.enemies=[];g.shots=[];S.fx=[];S.trail.clear();p.hp=3;S.selected=-1;if(a==="demo"){for(let j=0;j<5;j++){C.add(g,p,p.pool[j],1,j);C.add(g,p,p.pool[j],5,j+5)}for(let j=0;j<5;j++){const en=C.spawn(g,p);en.pos=25+j*40;en.h*=2;en.max*=2}S.paused=false}}}
events();hud();draw();return}
S.notice="";if(a==="cancel-slot")S.slot=-1;if(a==="sort")S.sort=S.sort==="default"?"rarity":S.sort==="rarity"?"level":"default";if(a==="filter")S.filter=b.dataset.i;if(a==="nav"){S.tab=b.dataset.i;S.detail=-1;S.slot=-1}if(a==="mode"){if(S.tab==="arena"){S.tab="modes"}else{S.mode=b.dataset.i;S.tab="arena"}}if(a==="slot"){const wasDeck=S.tab==="deck";S.tab="deck";const slot=S.deck.indexOf(i);S.slot=wasDeck&&S.slot===slot?-1:slot;S.filter="all"}
if(a==="card"){if(S.slot>=0){if(!S.deck.includes(i)){S.deck[S.slot]=i;S.slot=-1;S.notice="Колода обновлена"}else if(S.deck[S.slot]===i){S.slot=-1}else{S.notice="Этот куб уже в колоде"}}else{S.detail=i;S.rank=1}}
if(a==="back"){S.detail=-1;S.tab="deck"}if(a==="rank")S.rank=i;
if(a==="preset"){S.deck=presets[i].slice();S.slot=-1}
if(a==="upgrade"){const n=1+2*D[i].rarity+S.levels[i];if(S.copies[i]>=n+1&&S.gold>=100*n){S.gold-=100*n;S.copies[i]-=n+1;S.levels[i]++;S.notice="Класс повышен"}else S.notice="Недостаточно копий или тестовой валюты"}
if(a==="chest"){if(S.gold>=180){S.gold-=180;for(let j=0;j<12;j++)S.copies[Math.floor(Math.random()*D.length)]++;S.notice="12 копий добавлены"}else S.notice="Недостаточно тестовой валюты"}
if(a==="buy"){const price=80+40*D[i].rarity;if(S.gold>=price){S.gold-=price;S.copies[i]+=5;S.notice=D[i].name+" ×5"}else S.notice="Недостаточно тестовой валюты"}
save();menu()}
S.dispose=()=>{S.dead=true;S.previewStop?.();S.previewStop=null;cancelAnimationFrame(S.raf);host.removeEventListener("click",click);S.ac?.close().catch(()=>{});S.game=null;S.fx=[];S.trail.clear()};
host.innerHTML='<p class="sub">Проверяем доступ к закрытой альфе…</p>';
api("dice/access").then(r=>{if(S.dead||!host.isConnected)return;if(r.allowed!==true)throw Error("SOON");host.addEventListener("click",click);menu()}).catch(()=>{if(!S.dead&&host.isConnected){host.innerHTML='<p class="sub">DICE · SOON</p><button type="button" class="secondary" data-tab="games">К играм</button>'}});
}
function unmount(){if(active){active.dispose();active=null}}
window.NoraDice={mount,unmount,previewScenario,previewStep,previewStatus,previewDraw,cleanProgress,battleReward,lessonCreate,lessonAction,collectionIds};
})();
