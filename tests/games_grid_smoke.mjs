import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const styles=['style.css','dice.css','desktop.css','winter.css'].map(p=>readFileSync('community_bot/web/'+p,'utf8')).join('\n');
const games=['Дурак','Баррикада','Покер','DOT','DICE','UNO','Ракетка'];
const tiles=games.map((name,i)=>`<button class="game-shortcut game-shortcut-mono"><span class="game-shortcut-art"><svg viewBox="0 0 104 96"><rect x="4" y="4" width="96" height="88" fill="gray"/></svg>${i===4||i===5?'<span class="game-soon">SOON</span>':''}</span><span class="game-shortcut-name">${name}${i===4||i===5?'':'<small style="display:block;font-size:10px;white-space:nowrap">● 4 онлайн</small>'}</span></button>`).join('');
const check=`<script>
try {
 const grid=document.querySelector('.game-shortcuts').getBoundingClientRect();
 const cards=[...document.querySelectorAll('.game-shortcut')];
 const rows=new Map();
 for(const card of cards){
  const r=card.getBoundingClientRect(), svg=card.querySelector('svg').getBoundingClientRect(), name=card.querySelector('.game-shortcut-name');
  if(svg.bottom>name.getBoundingClientRect().top+1) throw Error('icon overlaps '+name.textContent);
  if(name.scrollWidth>name.clientWidth+1) throw Error('clipped '+name.textContent);
  const badge=card.querySelector('.game-soon');
  if(badge&&badge.getBoundingClientRect().width>r.width+1)throw Error('SOON clipped');
  const key=Math.round(r.top);const row=rows.get(key)||[];row.push(r);rows.set(key,row);
 }
 const expected=innerWidth>=580||innerHeight<=570&&innerWidth>=460?[7]:[3,4];
 if(JSON.stringify([...rows.values()].map(row=>row.length))!==JSON.stringify(expected))throw Error('wrong rows');
 for(const row of rows.values()){
  if(Math.abs(row[0].left-grid.left)>1||Math.abs(row.at(-1).right-grid.right)>1)throw Error('row does not fill width');
  if(Math.max(...row.map(r=>r.width))-Math.min(...row.map(r=>r.width))>1)throw Error('unequal tiles');
 }
 document.body.dataset.result='pass';
} catch(e){document.body.dataset.result='fail';document.body.append(e.message);}
</script>`;
const html=`<!doctype html><meta charset="utf-8"><style>${styles}</style><body><main id="app" data-screen="games"><section class="games-screen-fit"><div class="games-heading"><h1>Игры</h1></div><div class="games-catalog"><div class="game-shortcuts">${tiles}</div><button class="nora-game-card">NORA</button></div><section class="game-lobbies">Лобби</section></section></main>${check}</body>`;
const browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});
try {
 for(const [w,h] of [[320,568],[375,667],[390,844],[430,932],[844,390]]){
 const page=await browser.newPage({viewport:{width:w,height:h},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 try {
 await page.setContent(html.replace('<meta charset="utf-8">','<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'));
 const result=await page.evaluate(()=>({status:document.body.dataset.result,message:document.body.innerText,width:innerWidth,height:innerHeight}));
 assert.equal(result.width,w);assert.equal(result.height,h);
 assert.equal(result.status,'pass',w+'x'+h+': '+result.message);
 console.log('PASS '+w+'x'+h);
 } finally {await page.close();}
 }
} finally {await browser.close();}
