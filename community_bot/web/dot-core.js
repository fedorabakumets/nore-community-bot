"use strict";
globalThis.NoraDotCore=(()=>{
  const W=360,H=500,X=87,R=10,PIPE=46,STEP=1/120;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const lerp=(a,b,t)=>a+(b-a)*t;
  const translate=text=>globalThis.NoraI18n?.t(text)??text;
  const STAGES=[
    {name:"FLOW",start:0,color:[174,164,194],gap:180,shift:66,description:translate("Поймай ритм")},
    {name:"PULSE",start:10,color:[103,151,255],gap:166,shift:85,description:translate("Темп растёт")},
    {name:"SHIFT",start:25,color:[177,118,255],gap:158,shift:76,description:translate("Препятствия движутся")},
    {name:"PRESSURE",start:45,color:[250,181,100],gap:220,shift:54,description:translate("Тап меняет гравитацию · мягкий режим")},
    {name:"CHAOS",start:70,color:[255,83,112],gap:138,shift:75,description:translate("Скорость пульсирует")},
    {name:"VOID",start:100,color:[230,215,255],gap:130,shift:79,description:translate("Предела больше нет")},
    {name:"PARADOX",start:130,color:[102,224,239],gap:178,shift:108,description:translate("Тап меняет гравитацию")}
  ];
  const PARADOX_START=130, INVERT_GRAVITY=670, SOFT_GRAVITY=780;
  const FRACTURE_END=120,fractureMode=(n,start=Infinity)=>n>=start&&n<FRACTURE_END;
  const phaseMode=(n,start,rules)=>rules===5&&fractureMode(n,start);
  const dodgeMode=(n,start,rules)=>rules>=6&&fractureMode(n,start);
  const DODGE_Y=H*.81, DODGE_MOVE=520, ROW_HALF=13, ROW_INTERVAL=1.5;
  function dodgeRow(seed,index,start){
    const rand=seededRandom((seed^Math.imul(index,0x9e3779b1))>>>0),progress=clamp((index-start-1)/19,0,1);
    const gap=lerp(144,116,progress),center=lerp(gap/2+15,W-gap/2-15,rand()),blocks=[];
    for(const [a,b] of [[0,center-gap/2],[center+gap/2,W]])for(let x=a;x<b-.1;){const end=Math.min(b,x+30+rand()*22);blocks.push({x:x+1.5,w:Math.max(0,end-x-3),shape:rand(),tilt:rand()});x=end;}
    return {index,y:-ROW_HALF,center,gap,blocks,coinX:center+(rand()-.5)*(gap-48),kind:Math.floor(rand()*4),collected:false,passed:false};
  }
  const dodgeSpeed=(n,start)=>Math.min(207,175+Math.max(0,n-start)*1.7);
  const CORRIDOR_START=400,CORRIDOR_STEP=170,CORRIDOR_GRID=5;
  const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
  // Preserve replay of v7 flights; v8 uses a constant scrolling speed.
  const corridorSpeed=(n,start,rules=7)=>rules>=8?105:lerp(105,148,clamp((n-start)/(FRACTURE_END-start),0,1));
  function corridorBounds(z,seed,start){
    const u=Math.max(0,z-CORRIDOR_START),p=clamp(u/((FRACTURE_END-start)*CORRIDOR_STEP),0,1);
    const taper=smooth(u/450),phase=(seed>>>0)/4294967296*Math.PI*2;
    const center=W/2+taper*(96*Math.sin(u*.009+phase)+25*Math.sin(u*.017+phase*2));
    const width=lerp(W,lerp(112,62,smooth(p)),taper);
    return {left:clamp(center-width/2,0,W),right:clamp(center+width/2,0,W)};
  }
  function corridorAt(z,seed,start){
    const a=Math.floor(z/CORRIDOR_GRID)*CORRIDOR_GRID,b=a+CORRIDOR_GRID,q=(z-a)/CORRIDOR_GRID;
    const l=corridorBounds(a,seed,start),r=corridorBounds(b,seed,start);
    return {left:lerp(l.left,r.left,q),right:lerp(l.right,r.right,q)};
  }
  function corridorCollision(x,z,seed,start){
    const at=corridorAt(z,seed,start);
    if(x<at.left||x>at.right)return true;
    const first=Math.floor((z-R)/CORRIDOR_GRID)*CORRIDOR_GRID;
    for(let a=first;a<=z+R;a+=CORRIDOR_GRID){
      const l=corridorBounds(a,seed,start),r=corridorBounds(a+CORRIDOR_GRID,seed,start);
      for(const side of ["left","right"]){
        const dx=r[side]-l[side],dz=CORRIDOR_GRID;
        const q=clamp(((x-l[side])*dx+(z-a)*dz)/(dx*dx+dz*dz),0,1);
        if((x-l[side]-q*dx)**2+(z-a-q*dz)**2<R*R)return true;
      }
    }
    return false;
  }
  function corridorCoin(index,seed,start){
    const z=CORRIDOR_START+(index-start)*CORRIDOR_STEP-75,b=corridorAt(z,seed,start);
    return {z,x:(b.left+b.right)/2,kind:(seed^index)&3,index};
  }
  const DRIFT=155;
  const softMode=n=>n>=45&&n<70;
  const gravityMode=n=>softMode(n)||n>=PARADOX_START;
  const acceleration=n=>softMode(n)?SOFT_GRAVITY:INVERT_GRAVITY;
  const stageAt=n=>n>=PARADOX_START?6:n>=100?5:n>=70?4:n>=45?3:n>=25?2:n>=10?1:0;
  const speedAt=(t,passed=0)=>{
    const base=Math.min(365,125+t*3.1);
    const pulse=clamp((passed-70)/12,0,1)*(.5+.5*Math.sin(t*2.1));
    const normal=base*(1-.12*pulse);
    if(softMode(passed))return Math.min(245,normal);
    if(passed>=70&&passed<82){
      const progress=clamp((passed-70)/12,0,1);
      return lerp(Math.min(245,normal),normal,progress);
    }
    return Math.min(365,normal);
  };
  const widths={static:46,zigzag:46,lift:46,iris:46,tunnel:90,double:82,phantom:46,hybrid:46};
  const typeNames={static:"",zigzag:"ZIG",lift:"SHIFT",iris:"IRIS",tunnel:"TUNNEL",double:"DOUBLE",phantom:"GHOST",hybrid:"SHIFT · IRIS"};
  function gateShape(g,t){
    const shift=g.amp*Math.sin(t*g.rate+g.phase),gap=g.gap-g.squeeze*(.5+.5*Math.sin(t*g.rate*.83+g.phase+1));
    return {center:g.center+shift,gap};
  }
  function segments(g,t){
    const {center,gap}=gateShape(g,t);
    return g.type==="double"?[{offset:0,width:30,center,gap},{offset:52,width:30,center:center+g.second,gap}]:[{offset:0,width:g.width,center,gap}];
  }
  function collision(y,d,g,t){
    for(const p of segments(g,t)){
      const x=g.x-d+p.offset,top=p.center-p.gap/2,bottom=p.center+p.gap/2;
      const dx=X-clamp(X,x,x+p.width);
      if(dx>=R)continue;
      const dy1=y-clamp(y,0,top),dy2=y-clamp(y,bottom,H);
      if(dx*dx+dy1*dy1<R*R||dx*dx+dy2*dy2<R*R)return true;
    }
    return false;
  }
  function advance(s,dt,passed,start=Infinity,rules=4){
    s.time+=dt;s.distance+=flightSpeed(s.time,passed,start,rules)*dt;
    if(phaseMode(passed,start,rules)){
      s.gravity=s.gravity||1;s.vy=s.gravity*DRIFT;s.y+=s.vy*dt;
      if(s.y<=R){s.y=H-R-(R-s.y)-.001;s.wrapped=true;}
      else if(s.y>=H-R){s.y=R+(s.y-(H-R))+.001;s.wrapped=true;}
      return;
    }
    if(fractureMode(passed,start)){
      s.vy=clamp(s.vy+(s.gravity||1)*510*dt,-305,305);s.y+=s.vy*dt;
      if(s.y<=R){s.y=2*R-s.y;s.vy=Math.max(145,Math.abs(s.vy)*.82);s.gravity=1;s.bounced=true;}
      else if(s.y>=H-R){s.y=2*(H-R)-s.y;s.vy=-Math.max(145,Math.abs(s.vy)*.82);s.gravity=-1;s.bounced=true;}
      return;
    }
    const limit=softMode(passed)?340:440;
    s.vy=gravityMode(passed)?clamp(s.vy+(s.gravity||1)*acceleration(passed)*dt,-limit,limit):Math.min(440,s.vy+670*dt);
    s.y+=s.vy*dt;
  }
  const flightSpeed=(t,n,start=Infinity,rules=4)=>{
    const base=speedAt(t,n);
    if(rules>=5&&start!==Infinity){
      if(n>=start-5&&n<start)return lerp(base,Math.min(base,195),clamp((n-(start-5))/5,0,1));
      if(n>=start&&n<FRACTURE_END)return Math.min(base,lerp(195,220,clamp((n-start)/5,0,1)),lerp(220,185,clamp((n-(FRACTURE_END-4))/4,0,1)));
      if(rules>=9&&n>=FRACTURE_END&&n<PARADOX_START)return lerp(Math.min(base,185),base,clamp((n-FRACTURE_END)/2,0,1));
      if(n>=FRACTURE_END&&n<PARADOX_START)return Math.min(base,lerp(185,250,clamp((n-FRACTURE_END)/8,0,1)),lerp(250,225,clamp((n-(PARADOX_START-3))/3,0,1)));
      if(n>=PARADOX_START)return Math.min(base,lerp(225,365,clamp((n-PARADOX_START)/24,0,1)));
    }
    return fractureMode(n,start)?Math.min(255,base):base;
  };
  function fractureFlip(s){s.gravity=-(s.gravity||1);s.vy=s.gravity*clamp(Math.abs(s.vy)*.65,150,215);}
  function enterParadox(s){
    // Deterministic handoff toward the center of the field.
    s.vy=clamp(s.vy,-160,160);
    s.gravity=s.y>H/2?-1:s.y<H/2?1:s.vy>0?-1:1;
  }
  function stageHandoff(s,passed,start=Infinity,rules=4){
    if(rules>=5&&passed===start){s.gravity=s.y>H/2?-1:1;s.vy=s.gravity*DRIFT;return;}
    if(rules>=6&&start!==Infinity&&passed===FRACTURE_END)return;
    if(rules>=5&&start!==Infinity&&passed===FRACTURE_END){s.gravity=0;s.vy=s.y>H/2?-220:65;return;}
    if(passed===start){enterParadox(s);s.vy=s.gravity*clamp(Math.abs(s.vy),110,170);return;}
    if(start!==Infinity&&passed===FRACTURE_END){s.gravity=0;s.vy=clamp(s.vy,-145,125);return;}
    if(passed===45||passed===PARADOX_START){
      enterParadox(s);
      if(passed===PARADOX_START)s.vy=s.gravity*clamp(Math.abs(s.vy),160,200);
    }
    else if(passed===70){s.gravity=0;s.vy=clamp(s.vy,-180,160);}
  }
  function flipGravity(s,passed){
    s.gravity=-s.gravity;
    // Both gravity stages respond immediately; PARADOX retains its faster pace.
    if(softMode(passed))s.vy=s.gravity*clamp(Math.abs(s.vy)*.55,145,190);
    else if(passed>=PARADOX_START)s.vy=s.gravity*clamp(Math.abs(s.vy)*.55,180,235);
  }
  function paradoxPilot(s,target,deadband,passed){
    const stopping=s.y+s.vy*.07;
    const desired=stopping>target+deadband?-1:stopping<target-deadband?1:s.gravity;
    if(desired!==s.gravity&&s.time-(s.lastFlip??-1)>=.05){flipGravity(s,passed);s.lastFlip=s.time;}
  }
  // A constructive witness, not a promise that every player position is recoverable.
  // Every accepted gate has an explicit collision-free continuation from the previous witness.
  function witnessFor(start,g,passed,fractureStart=Infinity,rules=4){
    const policies=[[15,-12,0],[8,-24,0],[23,0,0],[12,-45,.12],[20,-20,.20],[5,-10,.12],[30,25,.1],[15,-65,.2],[24,-15,-.10],[12,0,-.12]];
    for(const [threshold,minVy,look] of policies){
      const s={...start};let count=0;
      stageHandoff(s,passed,fractureStart,rules);
      while(g.x+g.width>=s.distance+X-R&&count++<1200){
        const aim=gateShape(g,s.time+look),offset=g.type==="double"&&g.x-s.distance<X-26?g.second:0;
        const target=aim.center+offset-4;
        if(phaseMode(passed,fractureStart,rules)){
          const desired=s.y>target+Math.max(3,threshold*.45)?-1:s.y<target-Math.max(3,threshold*.45)?1:s.gravity;
          if(desired!==s.gravity&&s.time-(s.lastFlip??-1)>=.05){s.gravity=desired;s.lastFlip=s.time;}
        }else if(fractureMode(passed,fractureStart)){
          const stopping=s.y+s.vy*.12,desired=stopping>target+threshold?-1:stopping<target-threshold?1:s.gravity;
          if(desired!==s.gravity&&s.time-(s.lastFlip??-1)>=.07){fractureFlip(s);s.lastFlip=s.time;}
        }else if(gravityMode(passed))paradoxPilot(s,target,Math.max(4,threshold*.45),passed);
        else if(s.y>target+threshold&&s.vy>=minVy){s.vy=-254;s.lastFlip=s.time;}
        advance(s,STEP,passed,fractureStart,rules);
        if(s.y<=R||s.y>=H-R||collision(s.y,s.distance,g,s.time))break;
        if(g.x+g.width<s.distance+X-R)return s;
      }
    }
    return null;
  }
  function seededRandom(seed){
    let n=seed>>>0;return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};
  }
  // Stable independent hash: variation never consumes the gate RNG or changes physics.
  function crumbHash(g){
    let n=(Math.imul(g.index,0x9e3779b1)^Math.floor(g.phase*1000000)^Math.floor(g.center*4096))>>>0;
    n=Math.imul(n^(n>>>16),0x85ebca6b)>>>0;return (n^(n>>>13))>>>0;
  }
  function crumbPosition(g,t,rules=2){
    const shape=gateShape(g,t),hash=crumbHash(g);
    if(rules<2)return {y:shape.center,kind:hash>>>2&3};
    // Four slots within the shared opening, including DOUBLE gates.
    const half=(shape.gap-Math.abs(g.second))/2;
    return {y:shape.center+g.second/2+[-.54,-.18,.18,.54][hash&3]*half,kind:hash>>>2&3};
  }
  function createRun(random=Math.random,rules=2,practice=0){
    const fractureStart=rules>=4?(practice===100?100:100+Math.floor(random()*4)):Infinity;
    const dodgeSeed=rules>=6?Math.floor(random()*4294967296)>>>0:0;
    const initial=rules>=4&&[10,25,45,70,100,120,130].includes(practice)?practice:0;
    const r={y:H*.48,py:H*.48,vy:0,time:0,previousTime:0,distance:0,previousDistance:0,cookies:0,passed:0,gates:[],rules,dead:false,stage:0,ticks:0,generated:0,verified:0,fallbacks:0};
    r.fractureStart=fractureStart;r.passed=r.generated=initial;r.stage=stageAt(initial);
    if(initial){stageHandoff(r,initial,fractureStart,rules);r.vy=0;r.time=r.previousTime=initial*1.35;}
    let witness={y:r.y,vy:initial?0:-254,gravity:r.gravity,time:r.time,distance:0},previous=null,startX=W-30,carryCrumb=false;
    function typeFor(index,stage){
      const since=index-1-STAGES[stage].start;
      if(stage===0)return "static";
      if(stage===1)return since%3===1?"zigzag":"static";
      if(stage===2)return since===0||since%3===1?"lift":since%3===2?"zigzag":"static";
      if(stage===3)return since<4?"static":["static","zigzag","static","tunnel","static","zigzag"][since%6];
      if(stage===6)return since<4?"static":["zigzag","static","tunnel","zigzag","static","zigzag"][since%6];
      if(stage===4)return ["lift","iris","static","double","phantom","tunnel","zigzag","static","hybrid"][since%9];
      return ["hybrid","double","static","phantom","lift","tunnel","iris","zigzag","static","hybrid"][since%10];
    }
    function add(){
      if(rules>=6&&r.generated>=fractureStart&&r.generated<FRACTURE_END)return false;
      const index=r.generated+1,stage=stageAt(index-1),level=STAGES[stage],type=typeFor(index,stage);
      const fractured=fractureMode(index-1,fractureStart),baseSpeed=flightSpeed(witness.time,index-1,fractureStart,rules),priorCenter=previous?.center??H*.48;
      const spacingSpeed=stage===4&&index<=82?Math.max(baseSpeed,Math.min(365,125+witness.time*3.1)*.90):baseSpeed;
      const easy=index%7===0&&index-1!==level.start;
      const desired=easy?"static":fractured?["lift","static","iris","zigzag","tunnel","static"][(index-1-fractureStart)%6]:type;
      let accepted=null,nextWitness=null;
      for(let attempt=0;attempt<16;attempt++){
        const kind=attempt<9?desired:"static",width=widths[kind];
        const amp=kind==="lift"||kind==="hybrid"?Math.min(38,20+stage*3):0;
        const squeeze=kind==="iris"||kind==="hybrid"?Math.min(34,15+stage*3):0;
        const second=kind==="double"?(random()<.5?-1:1)*(13+stage*2):0;
        const gap=Math.max(130,level.gap+(stage===3&&index<=49?28:0)+(stage===6&&index<=PARADOX_START+4?40:0)+(easy?18:0)+(attempt>=9?28:0)+(kind==="tunnel"?14:0)+(fractured?42:0)+(rules>=5&&index-1>=FRACTURE_END&&index-1<FRACTURE_END+4?34:0));
        const shift=kind==="zigzag"?level.shift*1.35:level.shift;
        const margin=gap/2+amp+Math.abs(second)+25;
        const direction=random()<.5?-1:1;
        const center=clamp(attempt>=9?witness.y:priorCenter+(kind==="zigzag"?direction*(shift*.55+random()*shift*.45):(random()-.5)*shift*2),margin,H-margin);
        const interval=Math.max(170,spacingSpeed*(stage===3?(index===46?2.1:1.40):stage===4&&index===71?1.65:stage===6?(index===PARADOX_START+1?2.1:index<=PARADOX_START+4?1.55:1.30):fractured?(rules>=5?1.45:1.20):rules>=5&&index-1>=FRACTURE_END&&index-1<FRACTURE_END+4?1.55:stage>=4?1.02:1.16))+(previous?Math.max(0,previous.width-46):0)+(easy?55:0)+(attempt>=9?50:0);
        const paradoxEntry=rules>=9&&index===PARADOX_START+1;
        const x=previous?previous.x+(paradoxEntry?Math.max(interval,previous.width+baseSpeed*2.8+2*R):interval):startX+(paradoxEntry?baseSpeed*1.2:0);
        const g={index,stage,type:kind,x,width,center,gap,amp,squeeze,second,rate:.85+stage*.14,phase:random()*Math.PI*2,collected:false,passed:false};
        const path=witnessFor(witness,g,index-1,fractureStart,rules);
        if(path){accepted=g;nextWitness=path;break;}
      }
      if(!accepted){
        // Emergency corridor: generous enough for a bounded feedback pilot to re-center.
        // Still verified using the same physical model before being placed.
        for(const center of [H/2,clamp(witness.y,145,H-145),priorCenter]){
          const g={index,stage,type:"static",x:previous?previous.x+Math.max(320,baseSpeed*(rules>=9&&index===PARADOX_START+1?2.8:1.7))+previous.width+(rules>=9&&index===PARADOX_START+1?2*R:0):startX+90+(rules>=9&&index===PARADOX_START+1?baseSpeed*1.2:0),width:46,center:clamp(center,145,H-145),gap:240,amp:0,squeeze:0,second:0,rate:0,phase:0,collected:false,passed:false};
          const path=witnessFor(witness,g,index-1,fractureStart,rules);if(path){accepted=g;nextWitness=path;r.fallbacks++;break;}
        }
      }
      if(!accepted)return false;
      if(carryCrumb){accepted.collected=true;carryCrumb=false;}
      r.gates.push(accepted);r.generated++;r.verified++;witness=nextWitness;previous=accepted;return true;
    }
    let nextRow=0,spawnClock=0,claimed=new Set();
    function beginDodge(revive=false){
      r.gates.length=0;r.generated=r.passed;r.dodgeRows=[];r.dx=r.dpx=r.targetX=W/2;r.y=r.py=DODGE_Y;r.vy=0;
      if(rules>=7){
        r.corridorSeed=dodgeSeed;r.corridorOffset=r.previousCorridorOffset=revive&&r.passed>fractureStart?CORRIDOR_START+(r.passed-fractureStart)*CORRIDOR_STEP-(H-DODGE_Y):0;
        const b=corridorAt(r.corridorOffset+H-DODGE_Y,dodgeSeed,fractureStart);
        r.dx=r.dpx=r.targetX=(b.left+b.right)/2;r.targetY=r.y;
        r.corridorGrace=revive?.65:0;r.corridorCoins=[];
        for(let i=fractureStart+1;i<=FRACTURE_END;i++)if(!claimed.has(i)&&i>r.passed)r.corridorCoins.push(corridorCoin(i,dodgeSeed,fractureStart));
        return;
      }
      nextRow=r.passed+1;spawnClock=revive?-.7:0;
    }
    function finishDodge(){
      r.dodgeRows=[];r.gates.length=0;r.generated=r.passed;previous=null;
      r.y=r.py=H/2;r.vy=-100;r.gravity=0;
      r.previousTime=r.time;r.previousDistance=r.distance;
      startX=r.distance+X+R+flightSpeed(r.time,r.passed,fractureStart,rules)*1.8;
      witness={y:r.y,vy:r.vy,gravity:r.gravity,time:r.time,distance:r.distance};add();
    }
    function stepCorridor(dt,emit){
      r.time+=dt;r.dpx=r.dx;r.previousCorridorOffset=r.corridorOffset;
      const dx=r.targetX-r.dx,dy=r.targetY-r.y,dist=Math.hypot(dx,dy),factor=dist?Math.min(1,DODGE_MOVE*dt/dist):0;
      r.dx+=dx*factor;r.y+=dy*factor;
      if(r.corridorGrace>0)r.corridorGrace=Math.max(0,r.corridorGrace-dt);
      else r.corridorOffset+=corridorSpeed(r.passed,fractureStart,rules)*dt;
      const z=r.corridorOffset+H-r.y;
      if(corridorCollision(r.dx,z,dodgeSeed,fractureStart)){r.dead=true;emit("crash");return;}
      for(const coin of r.corridorCoins)if(!claimed.has(coin.index)&&Math.hypot(r.dx-coin.x,z-coin.z)<R+11){claimed.add(coin.index);coin.collected=true;r.cookies++;emit("cookie");}
      while(r.passed<FRACTURE_END&&z>=CORRIDOR_START+(r.passed-fractureStart+1)*CORRIDOR_STEP){
        r.passed++;r.generated=r.passed;emit("pass");
        if(r.passed===FRACTURE_END){finishDodge();emit("stage");return;}
      }
    }
    function stepDodge(dt,emit){
      if(rules>=7){stepCorridor(dt,emit);return;}
      r.time+=dt;r.dpx=r.dx;r.dx+=clamp(r.targetX-r.dx,-DODGE_MOVE*dt,DODGE_MOVE*dt);
      spawnClock+=dt;
      if(nextRow<=FRACTURE_END&&spawnClock>=0){const row=dodgeRow(dodgeSeed,nextRow++,fractureStart);row.collected=claimed.has(row.index);r.dodgeRows.push(row);spawnClock-=ROW_INTERVAL;}
      for(const row of r.dodgeRows){
        row.y+=dodgeSpeed(r.passed,fractureStart)*dt;
        if(Math.abs(row.y-DODGE_Y)<ROW_HALF+R){
          for(const b of row.blocks){if(b.w<=0)continue;const dx=r.dx-clamp(r.dx,b.x,b.x+b.w),dy=DODGE_Y-clamp(DODGE_Y,row.y-ROW_HALF,row.y+ROW_HALF);if(dx*dx+dy*dy<R*R){r.dead=true;emit("crash");return;}}
          if(!row.collected&&Math.hypot(r.dx-row.coinX,DODGE_Y-row.y)<R+14){row.collected=true;claimed.add(row.index);r.cookies++;emit("cookie");}
        }
        if(!row.passed&&row.y-ROW_HALF>DODGE_Y+R){row.passed=true;r.passed++;r.generated=r.passed;emit("pass");
          if(r.passed===FRACTURE_END){finishDodge();emit("stage");return;}
        }
      }
      r.dodgeRows=r.dodgeRows.filter(row=>row.y-ROW_HALF<H);
    }
    r.dodgeRows=[];r.dx=r.dpx=r.targetX=W/2;
    r.move=(x,y)=>{if(!r.dead&&dodgeMode(r.passed,fractureStart,rules)&&Number.isInteger(x)){r.targetX=clamp(x,R+3,W-R-3);if(rules>=7&&Number.isInteger(y))r.targetY=clamp(y,R+3,H-R-3);}};
    if(dodgeMode(r.passed,fractureStart,rules))beginDodge();else add();
    r.flap=()=>{if(!r.dead){if(dodgeMode(r.passed,fractureStart,rules))return;if(phaseMode(r.passed,fractureStart,rules)){r.gravity=-(r.gravity||1);r.vy=r.gravity*DRIFT;}else if(fractureMode(r.passed,fractureStart))fractureFlip(r);else if(gravityMode(r.passed))flipGravity(r,r.passed);else r.vy=-254;}};
    r.step=(dt,emit=()=>{})=>{
      if(r.dead)return;
      r.ticks++;r.py=r.y;r.previousDistance=r.distance;r.previousTime=r.time;
      if(dodgeMode(r.passed,fractureStart,rules)){stepDodge(dt,emit);return;}
      r.bounced=false;r.wrapped=false;advance(r,dt,r.passed,fractureStart,rules);
      if(r.wrapped){r.py=r.y;emit("warp");}
      if(r.bounced)emit("bounce");
      function die(){r.dead=true;emit("crash");}
      if(r.y-R<=0||r.y+R>=H){r.y=clamp(r.y,R,H-R);die();return;}
      for(const g of r.gates){
        const x=g.x-r.distance,crumb=crumbPosition(g,r.time,rules);
        if(collision(r.y,r.distance,g,r.time)){die();return;}
        if(!g.collected&&Math.hypot(X-x-g.width/2,r.y-crumb.y)<R+17){
          g.collected=true;r.cookies++;emit("cookie");
        }
        if(!g.passed&&x+g.width<X-R){
          g.passed=true;r.passed++;emit("pass");
          const stage=stageAt(r.passed);if(stage!==r.stage||r.passed===fractureStart||(rules>=4&&r.passed===FRACTURE_END)){r.stage=stage;if(dodgeMode(r.passed,fractureStart,rules)){beginDodge();emit("stage");return;}stageHandoff(r,r.passed,fractureStart,rules);emit("stage");}
        }
      }
      const tail=r.gates.at(-1);
      if(!tail||tail.x-r.distance<W-145)add();
      while(r.gates.length>1&&r.gates[0].x+r.gates[0].width<r.distance-30)r.gates.shift();
    };
    r.revive=()=>{
      if(!r.dead||r.revived)return false;
      if(dodgeMode(r.passed,fractureStart,rules)){beginDodge(true);r.dead=false;r.revived=true;return true;}
      if(rules>=3){
        // Restart the obstacle generator from the crash position, not the old witness.
        // Keep the score and stage; a previously collected pending crumb cannot be earned twice.
        carryCrumb=r.gates.some(g=>!g.passed&&g.collected);
        r.gates.length=0;r.generated=r.passed;previous=null;
        r.y=r.py=H/2;r.vy=0;
        if(gravityMode(r.passed)||fractureMode(r.passed,fractureStart))r.gravity=1;
        r.previousTime=r.time;r.previousDistance=r.distance;
        startX=r.distance+X+R+flightSpeed(r.time,r.passed,fractureStart,rules)*1.8;
        witness={y:r.y,vy:r.vy,gravity:r.gravity,time:r.time,distance:r.distance};
        add();r.dead=false;r.revived=true;return true;
      }
      // Reposition in the nearest unpassed corridor, preserving progress and collected coins.
      const next=r.gates.find(g=>!g.passed);
      const shape=next?gateShape(next,r.time):{center:H/2};
      r.y=clamp(shape.center,R+18,H-R-18);r.py=r.y;r.vy=0;
      r.previousTime=r.time;r.previousDistance=r.distance;
      if(gravityMode(r.passed))r.gravity=r.y>H/2?-1:1;
      r.dead=false;r.revived=true;return true;
    };
    r.generate=add;
    return r;
  }


  function replay(seed,ticks,flaps,reviveTick=null,rules=1,moves=[]){
    if(!Array.isArray(moves)||moves.length>ticks||(rules<6&&moves.length))throw Error('invalid movement');
    let lastMove=-1;for(const m of moves){if(!Array.isArray(m)||m.length!==(rules>=7?3:2)||!Number.isInteger(m[0])||m[0]<=lastMove||m[0]>=ticks||!Number.isInteger(m[1])||m[1]<R+3||m[1]>W-R-3||(rules>=7&&(!Number.isInteger(m[2])||m[2]<R+3||m[2]>H-R-3)))throw Error('invalid movement');lastMove=m[0];}
    if(reviveTick!==null&&(!Number.isInteger(reviveTick)||reviveTick<=0||reviveTick>=ticks))throw Error("invalid revive");
    if(!Number.isInteger(seed)||seed<0||seed>4294967295||!Number.isInteger(ticks)||ticks<1||ticks>432000||!Array.isArray(flaps)||flaps.length>ticks||flaps[0]!==0)throw Error("invalid flight");
    let previous=-1;for(const tick of flaps){if(!Number.isInteger(tick)||tick<=previous||tick>=ticks)throw Error("invalid input");previous=tick;}
    const r=createRun(seededRandom(seed),rules);let i=0,mi=0;
    for(let tick=0;tick<ticks;tick++){
      if(tick===reviveTick&&!r.revive())throw Error("revive without crash");
      if(r.dead)throw Error("flight already ended");
      if(moves[mi]?.[0]===tick){if(!dodgeMode(r.passed,r.fractureStart,rules))throw Error('movement outside dodge');const move=moves[mi++];r.move(move[1],move[2]);}
      if(flaps[i]===tick){r.flap();i++;}
      r.step(STEP);
    }
    if(!r.dead||i!==flaps.length||mi!==moves.length)throw Error("flight not finished");
    return {cookies:r.cookies,passed:r.passed,ticks:r.ticks};
  }
  return {W,H,X,R,PIPE,STEP,PARADOX_START,FRACTURE_END,fractureMode,phaseMode,dodgeMode,DODGE_Y,ROW_HALF,dodgeSpeed,corridorSpeed,corridorBounds,corridorAt,CORRIDOR_GRID,flightSpeed,gravityMode,softMode,clamp,lerp,STAGES,stageAt,speedAt,typeNames,gateShape,crumbPosition,segments,witnessFor,createRun,seededRandom,replay};
})();
