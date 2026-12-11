import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';

const js = readFileSync(new URL('../community_bot/web/pet.js', import.meta.url), 'utf8');
const baseline = {
  enabled:true, species:'fox', created_at:'test', name:'Лис',
  hunger:76, thirst:85, mood:70, min_needs:50, food_units:2, water_units:2,
  development:{stage:1,level:1,rules:{ai_stage:4,video_stage:7,expedition_hours:3},stages:Array.from({length:7},(_,i)=>({stage:i+1,level_name:'Тест',label:'Награда',status:'locked'})),milestones:[],quests:[]},
};
function render(change={},language='ru') {
  const window = {};
  runInNewContext(js, {
    window,document:{addEventListener(){},querySelector(){return null;}},
    data:{pet:{...baseline,...change},products:[]},
    NoraI18n:{language,t:x=>x,html:x=>x,server:x=>x}, NoraPrefix:()=>'',esc:x=>x??'',number:String,
    queueMicrotask(){}, setInterval(){},
  });
  return window.NoraPet.screen();
}
const hint = html => html.match(/role="status" data-care-attention="\w+">([^<]+)</)?.[1];
test('shows only the more urgent need; actions precede the three exact values', () => {
  const html = render({hunger:40,thirst:24,mood:20});
  assert.equal(hint(html),'Хочет пить');
  assert.match(html,/data-care-attention="true"/);
  assert.ok(html.indexOf('data-pet-action="food"') < html.indexOf('data-pet-meter="hunger"'));
  for(const n of [40,24,20]) assert.match(html,new RegExp('<b>'+n+'%</b>'));
  assert.equal(hint(render({hunger:10,thirst:16})),'Хочет есть');
  assert.equal(hint(render({hunger:44,min_needs:40})),'Всё хорошо');
  assert.equal(hint(render({mood:44})),'Хочет внимания');
  assert.equal(hint(render({thirst:5},'en')),'Thirsty');
});
test('sleep, expedition and disabled care take precedence over stats', () => {
  assert.equal(hint(render({thirst:12,sleeping:true})),'Спит');
  assert.equal(hint(render({thirst:12,sleeping:true,expedition_until:'tomorrow'})),'В походе');
  assert.equal(hint(render({enabled:false,expedition_until:'tomorrow'})),'Уход временно отключён');
});

test('a server cooldown keeps affection available and explains the mood limit', () => {
  const strokeReady = new Date(Date.now() + 17.5 * 60000).toISOString();
  assert.match(render({stroke_ready_at:strokeReady}), /data-pet-stroke-detail>Настроение: Через 18 мин<\/span>/);
  assert.match(render({stroke_ready_at:strokeReady},'en'), /data-pet-stroke-detail>Mood: In 18 min<\/span>/);
  assert.doesNotMatch(render({stroke_ready_at:strokeReady}), /data-pet-touch[^>]*disabled/);
  const expired = new Date(Date.now() - 60000).toISOString();
  assert.match(render({stroke_ready_at:expired}), /data-pet-stroke-detail><\/span>/);
  assert.doesNotMatch(render({mood:100}), /data-pet-touch[^>]*disabled/);
});
