import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const script = readFileSync(new URL('../community_bot/web/profile-track.js', import.meta.url), 'utf8');
const cache = script.slice(script.indexOf('  const musicCache ='), script.indexOf('  // Analyse'));
const playback = script.slice(script.indexOf('  function waitMediaEvent('), script.indexOf('  function stop() {'));

function harness({progressive = false, failAppend = false} = {}) {
  const urls = new Map();
  let urlId = 0, plays = 0;
  const requests = [];
  class Media extends EventTarget {
    static isTypeSupported(mime) { return mime === 'audio/mpeg'; }
    readyState = 'closed';
    addSourceBuffer() {
      const buffer = new EventTarget();
      buffer.appendBuffer = () => {
        if (failAppend) throw Error('Unsupported bytes');
        queueMicrotask(() => buffer.dispatchEvent(new Event('updateend')));
      };
      return buffer;
    }
    endOfStream() { this.readyState = 'ended'; }
  }
  const context = vm.createContext({
    auth: 'session-1', active: null, Date, Blob, setTimeout, clearTimeout, URLSearchParams, AbortController,
    navigator:{connection:{}}, queue:[], queueIndex:0, shuffle:false, repeat:false, shuffledNext:null,
    queueLoading:null, playIntent:0, hasWaveContinuation:() => false,
    window: progressive ? {MediaSource:Media} : {},
    URL: {
      createObjectURL(value) { const url = 'blob:' + (++urlId); urls.set(url,value); return url; },
      revokeObjectURL(url) { urls.delete(url); }
    },
    fetch: async (src, options) => {
      requests.push({src,options:{...options,headers:{...options.headers}}});
      return context.respond(src, options);
    },
    paint() {},
    async toggleActive(state) { plays++; state.wantsPlayback = true; state.audio.paused = false; }
  });
  vm.runInContext(cache + playback + '\nthis.load = loadTrack; this.remember = rememberTrack; this.cached = cachedTrack;' +
    'this.preload = preloadNext; this.cancelPreload = cancelNextPreload; this.ready = () => nextPreload;' +
    'this.nextIndex = nextQueueIndex;', context);
  function state(src = '/api/profile/track?v=one') {
    const audio = new EventTarget();
    audio.paused = true;
    audio.currentTime = 0;
    audio.pause = () => { audio.paused = true; };
    Object.defineProperty(audio, 'src', {
      set(url) {
        const media = urls.get(url);
        if (media instanceof Media) {
          media.readyState = 'open';
          queueMicrotask(() => media.dispatchEvent(new Event('sourceopen')));
        }
      }
    });
    return context.active = {src, audio, loading:true, controller:new AbortController()};
  }
  return {context, state, requests, plays:() => plays};
}

test('session cache rechecks access and avoids another audio download', async () => {
  const h = harness();
  h.context.respond = src => src.endsWith('&check=1')
    ? new Response(null,{status:204})
    : new Response(new Blob(['first'],{type:'audio/mpeg'}));
  await h.context.load(h.state());
  await h.context.load(h.state());
  assert.equal(h.requests.length,2);
  assert.match(h.requests[1].src,/&check=1$/);
  assert.equal(h.plays(),2);
  h.context.respond = () => new Response(null,{status:404});
  await assert.rejects(h.context.load(h.state()));
  assert.equal(h.context.cached('/api/profile/track?v=one'),null);
});

test('same media through a different route reuses bytes only after checking the new route', async () => {
  const h = harness();
  const track = {id:'a'.repeat(64)};
  h.context.respond = src => src.endsWith('&check=1')
    ? new Response(null,{status:204})
    : new Response(new Blob(['media'],{type:'audio/mpeg'}));
  await h.context.load(Object.assign(h.state(), {track}));
  await h.context.load(Object.assign(h.state('/api/music-library/history/id?v=one'), {track}));
  assert.deepEqual(h.requests.map(request=>request.src), [
    '/api/profile/track?v=one', '/api/music-library/history/id?v=one&check=1'
  ]);
});

test('bounded LRU and auth changes clear cached tracks', () => {
  const h = harness();
  for (let i=0;i<9;i++) h.context.remember('track'+i,new Blob(['x']));
  assert.equal(h.context.cached('track0'),null);
  assert.equal(h.context.cached('track8').size,1);
  h.context.auth = 'session-2';
  assert.equal(h.context.cached('track8'),null);
});

test('progressive MP3 starts before response completes and uses same bytes for analysis', async () => {
  const h = harness({progressive:true});
  let controller;
  const stream = new ReadableStream({start(c){controller=c;c.enqueue(new Uint8Array([1,2]));}});
  h.context.respond = () => new Response(stream,{headers:{'Content-Type':'audio/mpeg'}});
  const state = h.state();
  const loading = h.context.load(state);
  for (let i=0;i<30 && h.plays()===0;i++) await new Promise(r=>setTimeout(r,5));
  assert.equal(h.plays(),1);
  assert.equal(state.loading,false);
  assert.equal(state.blob,undefined);
  controller.enqueue(new Uint8Array([3,4])); controller.close();
  await loading;
  assert.equal(state.blob.size,4);
  assert.equal(h.requests.length,1);
});

test('append failure falls back to complete blob without a second request', async () => {
  const h = harness({progressive:true,failAppend:true});
  h.context.respond = () => new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'audio/mpeg'}});
  const state = h.state();
  await h.context.load(state);
  assert.equal(state.blob.size,3);
  assert.equal(state.loading,false);
  assert.equal(h.requests.length,1);
  assert.equal(h.plays(),1);
});

const nextTrack = {id:'a'.repeat(64)};
const nextSource = '/api/music-library/next?v=two';
const preloadResponse = () => new Response('audio', {headers:{
  'Content-Type':'audio/mp4', 'Content-Length':'5', 'X-Music-Track-Id':nextTrack.id,
}});

test('one next track starts preloading as soon as the current track plays, even without MediaSource', async () => {
  const h = harness();
  const first = h.state();
  const next = {src:nextSource, track:nextTrack};
  h.context.queue = [first, next, {wave:true,catalogId:'42'}];
  h.context.respond = preloadResponse;
  await h.context.preload(first);
  assert.equal(h.requests.length, 0);
  first.audio.paused = false;
  h.context.navigator.connection.saveData = true;
  await h.context.preload(first);
  assert.equal(h.requests.length, 0);
  h.context.navigator.connection.saveData = false;
  await h.context.preload(first);
  await h.context.preload(first);
  assert.equal(h.requests.length, 1);
  assert.match(h.requests[0].src, /^\/api\/music-library\/preload\?/);
  assert.equal(new URLSearchParams(h.requests[0].src.split('?')[1]).get('source'),nextSource.split('?')[0]);
  assert.equal(h.context.ready().item,next);
  assert.equal(h.context.ready().blob.type,'audio/mp4');

  // The natural pause/ended events keep the finished preload for the switch.
  h.context.cancelPreload(true);
  const ready = h.context.ready();
  h.context.cancelPreload();
  h.context.respond = () => new Response(null,{status:204});
  await h.context.load(Object.assign(h.state(nextSource), {track:nextTrack}), ready);
  assert.deepEqual(h.requests.slice(1).map(({src}) => src), [nextSource + '&check=1']);
  assert.equal(h.plays(),1);
});

test('a shuffled Wave track keeps its chosen index and a canceled preload falls back to streaming', async () => {
  const h = harness();
  const first = h.state();
  first.audio.paused = false;
  h.context.queue = [first, {wave:true,catalogId:'42'}, {wave:true,catalogId:'43'}];
  h.context.shuffle = true;
  const index = h.context.nextIndex();
  let finish;
  h.context.respond = () => new Promise(resolve => { finish = resolve; });
  const pending = h.context.preload(first);
  assert.equal(h.context.nextIndex(),index);
  assert.equal(new URLSearchParams(h.requests[0].src.split('?')[1]).get('wave'),
    h.context.queue[index].catalogId);
  h.context.cancelPreload();
  assert.ok(h.requests[0].options.signal.aborted);
  finish(preloadResponse());
  await pending;
  assert.equal(h.context.ready(),null);
  h.context.respond = () => new Response(new Blob(['normal'],{type:'audio/mpeg'}));
  await h.context.load(Object.assign(h.state(nextSource), {track:nextTrack}));
  assert.equal(h.requests[1].src,nextSource);
  assert.equal(h.plays(),1);
});

test('the last Wave track starts preparing and preloading the next batch before it ends', async () => {
  const h = harness();
  const state = h.state();
  state.audio.paused = false;
  h.context.queue = [state];
  h.context.hasWaveContinuation = () => true;
  const next = {wave:true,catalogId:'42'};
  let selections = 0;
  h.context.continueWave = async () => { selections++; return [next]; };
  h.context.respond = preloadResponse;
  await Promise.all([h.context.preload(state), h.context.preload(state)]);
  assert.equal(selections,1);
  assert.deepEqual(await state.followingWave,[next]);
  assert.equal(h.requests.length,1);
  assert.equal(h.requests[0].src,'/api/music-library/preload?wave=42');
  assert.equal(h.context.ready().item,next);
});

test('denied access never plays the preloaded track', async () => {
  const h = harness();
  const state = Object.assign(h.state(nextSource), {track:nextTrack});
  h.context.respond = () => new Response(null,{status:404});
  await assert.rejects(h.context.load(state, {auth:'session-1', id:nextTrack.id, blob:new Blob(['warm'])}));
  assert.equal(h.requests[0].src,nextSource + '&check=1');
  assert.equal(h.plays(),0);
});

test('shuffled genre playback exhausts each batch and rejects a repeated continuation', async () => {
  const queueing = script.slice(script.indexOf('  function canStep('),
    script.indexOf("  document.addEventListener('click'", script.indexOf('  async function stepQueue(')));
  const requests = [], played = [];
  const station = {genre:'electronic'};
  const items = ['1','2','3'].map(catalogId => ({wave:true,catalogId,station}));
  const context = vm.createContext({
    URLSearchParams, queue:items, queueIndex:0, queueLoading:null, playIntent:0, active:null,
    shuffle:true, shuffledNext:null, Math:{floor:Math.floor,random:() => .99},
    async api(url) {
      requests.push(url);
      return {tracks:items.map(item => ({id:item.catalogId}))};
    },
    async startTrack(item) {
      played.push(item.catalogId);
      context.shuffledNext = null;
    }
  });
  const waveRequest = script.slice(script.indexOf('  async function waveQueue('),
    script.indexOf('  async function startTrack('));
  const nextIndex = script.slice(script.indexOf('  function nextQueueIndex('),
    script.indexOf('  function canPreload('));
  vm.runInContext(waveRequest + queueing + nextIndex + '\nthis.step = stepQueue; paintQueue = () => {};', context);
  for (let step = 0; step < 3; step++) await context.step(1);
  assert.deepEqual(played,['3','2']);
  assert.deepEqual(requests,['music-library/wave?genre=electronic&next=1']);
});

test('music mini player moves into modal, preserves scrolling and returns the same element', () => {
  const code = script.slice(script.indexOf('  function syncMiniHost()'),script.indexOf('  function paintMini()'));
  const classes = new Set(), panel = {focus() {}};
  const content = {scrollTop:125,replaceChildren(node){assert.equal(node,panel); dialog.library=panel;dialog.full=null;}};
  const mini = {parentElement:null, hidden:true,animate() {}};
  const home = {insertBefore(node){node.parentElement=this;}};
  mini.parentElement=home;
  const dialog = {open:true,library:panel,full:null,scrollTop:125,append(node){node.parentElement=this;},
    querySelector(s){return s==='#music-library-profile'?this.library:this.full;},
    classList:{contains(v){return classes.has(v);},toggle(v,on){if(on) classes.add(v);else classes.delete(v);}}};
  const context = vm.createContext({mini,miniHome:home,miniNext:null,miniMotion:{matches:true},closeMotion:null,animateContent(){},
    $:s=>s==='#sheet'?dialog:content,active:{},playerReturn:null,libraryReturn:null,window:{},paint() {}});
  vm.runInContext(code+'\nthis.sync=syncMiniHost;this.closeFull=closeNowPlaying;',context);
  assert.equal(context.sync(),true);
  assert.equal(mini.parentElement,dialog);
  assert.equal(mini.hidden,false);
  assert.equal(content.scrollTop,125);
  context.playerReturn={panel,libraryReturn:7,scrollTop:88};
  dialog.library=null;dialog.full={};
  assert.equal(context.sync(),false);
  assert.equal(mini.parentElement,dialog); // preserve the touch target during the swipe
  assert.equal(mini.inert,true);
  assert.equal(context.closeFull(),true);
  assert.equal(dialog.library,panel);
  assert.equal(content.scrollTop,88);
  assert.equal(context.libraryReturn,7);
  assert.equal(mini.inert,false);
  assert.equal(mini.parentElement,dialog);
  dialog.open=false;
  context.sync();
  assert.equal(mini.parentElement,home);
});

test('music mini is a viewport overlay and modal gestures do not depend on main nav', () => {
  const css = readFileSync(new URL('../community_bot/web/style.css', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../community_bot/web/app.js', import.meta.url), 'utf8');
  const rule = css.match(/#sheet\[open\]\.music-mini-docked > #nora-mini-player:not\(\[hidden\]\) \{([^}]+)\}/)?.[1];
  assert.ok(rule);
  assert.match(rule, /position:absolute/);
  assert.match(rule, /bottom:calc\(/);
  assert.match(rule, /z-index:20/);
  assert.match(rule, /touch-action:none/);
  const ready = app.slice(app.indexOf('  const miniReady ='), app.indexOf('  const pageReady ='));
  const player = {open:true,classList:{contains:()=>true}};
  const mini = {hidden:false,parentElement:player};
  const context = vm.createContext({player,mini,blocked:()=>true,document:{querySelector:()=>player}});
  vm.runInContext(ready + '\nthis.ready=miniReady;',context);
  assert.equal(context.ready(),true);
  mini.hidden=true;
  assert.equal(context.ready(),false);
  mini.hidden=false; player.open=false;
  assert.equal(context.ready(),false);
});

test('presence skips repeat requests for private listeners and preserves stop/start ordering', async () => {
  const code = script.slice(script.indexOf('  function trackReference('),script.indexOf('  function paintNowSaved('));
  const calls = [];
  let respond;
  const context = vm.createContext({
    Date, active:null, activityPublic:undefined, activityVersion:0, pendingPresence:null, presenceRequest:null,
    api(path, payload) {
      calls.push([path, payload.source, payload.playing]);
      return new Promise(resolve => { respond = resolve; });
    }
  });
  vm.runInContext(code + '\nthis.announce=announcePresence;this.setPublic=setActivityPublic;', context);
  const first = {src:'/api/profile/track?v=first'};
  const second = {src:'/api/music-library/second?v=1'};
  const wait = () => new Promise(resolve => setImmediate(resolve));
  context.announce(first, true);
  respond({public:false});
  await wait();
  context.announce(first, true);
  context.announce(first, false);
  context.announce(second, true);
  assert.equal(calls.length, 1);
  context.setPublic(true);
  context.announce(first, true);
  context.announce(first, false);
  context.announce(second, true);
  respond({public:true});
  await wait();
  assert.deepEqual(calls, [
    ['music-library/playing','/api/profile/track',true],
    ['music-library/playing','/api/profile/track',true],
    ['music-library/playing','/api/music-library/second',true],
  ]);
  respond({public:true});
  await wait();
  context.announce(second, false);
  assert.deepEqual(calls.at(-1), ['music-library/playing','/api/music-library/second',false]);
  respond({ok:true});
});
