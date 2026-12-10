import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';

const js = readFileSync(new URL('../community_bot/web/pet-roam.js', import.meta.url), 'utf8');
function harness() {
  const timers = new Map(), events = {};
  let id = 0;
  const motion = {matches:false, addEventListener(name,fn){events[name]=fn}};
  const window = {NoraPetSticker(){}, addEventListener(){}};
  const document = {hidden:false, addEventListener(name,fn){events[name]=fn}};
  class Element { animate() {} }
  runInNewContext(js, {
    document,window,Element,matchMedia:()=>motion,
    setTimeout(fn,delay){timers.set(++id,{fn,delay}); return id;},
    clearTimeout(id){timers.delete(id);},
  });
  return {sync:window.NoraPetRoam.sync,timers,document,motion,events};
}
const pet={species:'fox', created_at:'test', enabled:true};
test('only the three requested screens schedule a single delayed visit', () => {
  const {sync,timers}=harness();
  for(const screen of ['home','community','lk']){
    sync(screen,pet); sync(screen,pet);
    assert.equal(timers.size,1);
    const [{delay}]=timers.values();
    assert.ok(delay>=7000&&delay<=14000);
  }
  for(const screen of ['pet','wallet','games','admin']){
    sync(screen,pet);
    assert.equal(timers.size,0);
  }
});
test('sleep, expedition, hidden page and the motion setting cancel pending visits', () => {
  const {sync,timers,document,motion,events}=harness();
  sync('home',pet);
  for(const companion of [{...pet,sleeping:true},{...pet,expedition_until:'later'},{...pet,enabled:false},null]){
    sync('home',companion);
    assert.equal(timers.size,0);
  }
  sync('home',pet);
  document.hidden=true; events.visibilitychange();
  assert.equal(timers.size,0);
  document.hidden=false; events.visibilitychange();
  assert.equal(timers.size,1);
  motion.matches=true; events.change();
  assert.equal(timers.size,0);
});
