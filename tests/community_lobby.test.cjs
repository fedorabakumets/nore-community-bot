const {readFileSync} = require('node:fs');
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');

test('Community keeps invited and open friend matches clickable with friends online', async () => {
  const handlers = {};
  const calls = [];
  const rooms = [
    {game:'durak', id:'private', host:5, title:'Друг', players:1, capacity:2, locked:true, stake:5, action:'invite', config:{}},
    {game:'barricade', id:'fast', host:5, title:'Друг', players:1, capacity:2, locked:false, stake:5, action:'preview', config:{quick:true}},
    {game:'chess', id:'invite-token', host:5, title:'Друг', players:1, capacity:2, locked:true, stake:0, action:'invite'},
    {game:'durak', id:'stranger', host:9, title:'Другой участник', players:1, capacity:2, locked:false, stake:5, action:'preview', config:{}},
  ];
  const t = value => String(value);
  const c = {
    window:{}, document:{addEventListener:(name, fn) => {handlers[name]=fn;}},
    auth:'test', data:{}, tab:'community', NoraI18n:{t,html:t}, number:t, esc:t,
    setTimeout(){}, clearTimeout(){}, setInterval(){}, cancelAnimationFrame(){}, performance:{now:()=>1},
    $:()=>null,
    api:async route=>route==='friends' ? {friends:[{id:5,name:'Друг',presence:{visible:true,online:true}}]} : {rooms},
    openNoraChessInvitation:token=>calls.push(['chess-invite', token]),
    openNoraChess:id=>calls.push(['chess-resume', id]),
    openDurak:entry=>calls.push(['durak', entry]), openBarricade:entry=>calls.push(['barricade', entry]),
  };
  vm.runInNewContext(readFileSync('community_bot/web/interactive.js', 'utf8'), c);
  c.window.NoraInteractive.mount();
  await new Promise(setImmediate);
  const rendered = c.window.NoraInteractive.communityNow();
  assert.match(rendered, /Друзья онлайн/);
  assert.match(rendered, /data-durak-lobby="private"/);
  assert.match(rendered, /data-barricade-lobby="fast"/);
  assert.match(rendered, /data-chess-lobby="invite-token" data-chess-lobby-action="invite"/);
  assert.doesNotMatch(rendered, /stranger/);
  for(const dataset of [{durakLobby:'private'}, {barricadeLobby:'fast'}, {chessLobby:'invite-token',chessLobbyAction:'invite'}]){
    await handlers.click({target:{closest:()=>({dataset})}});
  }
  assert.equal(calls[0][0], 'durak');
  assert.equal(calls[0][1].room.id, 'private');
  assert.equal(calls[1][0], 'barricade');
  assert.equal(calls[1][1].quick, 'fast');
  assert.deepEqual(calls[2], ['chess-invite','invite-token']);
  rooms[1].config.quick = false;
  await handlers.click({target:{closest:()=>({dataset:{barricadeLobby:'fast'}})}});
  assert.equal(calls[3][0], 'barricade');
  assert.equal(calls[3][1].room.id, 'fast');
});
