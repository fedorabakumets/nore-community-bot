import React, { useCallback } from 'react';
import { createRoot } from 'react-dom/client';
import { RoomEnvironment } from './components/table/RoomEnvironment';
import { WebGLSeats } from './components/table/WebGLSeats';
import { WebGLCards } from './components/table/WebGLCards';
import { CardFlightAnimations } from './components/table/CardFlightAnimations';
import { ActionEffects3D } from './components/table/ActionEffects3D';
import { PlayerHandHUD } from './components/table/PlayerHandHUD';
import { useGameStore } from './store/useGameStore';
import { useSettingsStore } from './store/useSettingsStore';
import { DEFAULT_HOUSE_RULES } from './lib/houseRules';
import { notifyParent, updateTransport } from './hooks/useSocket';
import type { CardItem, CardColor, CardValue } from './lib/cards/cardEngine';
import type { Player, Room } from './types/game';

type Face = {id:number; color:string; value:string};
type Snapshot = {
  code:string; phase:'lobby'|'playing'|'finished'; revision:number; own:number; host:number;
  seats:{name:string; count:number; bot:boolean}[];
  hand:Face[]; playable:number[]; color:string; turn:number; top:Face|null;
  discard:Face[]; discard_count:number; deck_count:number; direction:number;
  winner:number|null; move:{kind:'play'|'draw';seat:number;penalty?:boolean}|null;
};
const colorMap:Record<string,CardColor> = {rose:'red', amber:'yellow', mint:'green', iris:'blue', '':'wild'};
function card(c:Face):CardItem {
  return {id:String(c.id),color:colorMap[c.color] ?? 'wild',
    value:({'+2':'draw_two','+4':'wild_draw_four'}[c.value] ?? c.value) as CardValue};
}
const seatId = (i:number) => 'seat-'+i;
const rules = {...DEFAULT_HOUSE_RULES,maxPlayers:4,jumpIn:false,stacking:false,
  mustPlayIfPlayable:false,allowWinWithWild:true,allowWinWithDrawCard:true,
  allowWinWithActionCard:true,numberCardFinishOnly:false,spectatorMode:false};
function apply(s:Snapshot, ui:{pending:boolean;wild:number|null;called:boolean}) {
  if (!s || !Array.isArray(s.seats) || !Array.isArray(s.hand) || !s.seats[s.own]) return;
  const players:Player[] = s.seats.map((p,i)=>({id:seatId(i),uid:seatId(i),
    name:p.name,seatNumber:i+1,isHost:i===s.host,isBot:p.bot}));
  const hands:Record<number,CardItem[]>={};
  players.forEach((p,i)=>{hands[i+1]=i===s.own?s.hand.map(card):
    Array.from({length:s.seats[i].count},(_,j)=>({id:seatId(i)+'-back-'+j,color:'wild',value:'wild'}));});
  const room:Room={code:s.code,hostId:seatId(s.host),players,
    status:s.phase==='lobby'?'lobby':'playing',arena:'classic',houseRules:rules};
  const discard=(s.discard ?? (s.top?[s.top]:[])).map(card);
  const processing=!!ui.pending || ui.wild!==null;
  updateTransport(s.playable.map(String),processing);
  useGameStore.setState({
    room,player:players[s.own],spectator:null,isSpectator:false,playerCards:hands,
    discardPile:discard,discardCount:s.discard_count ?? discard.length,drawPileCount:s.deck_count ?? 108,
    currentPlayerId:seatId(s.turn),currentPlayerSeat:s.turn+1,
    direction:s.direction===-1?'counter-clockwise':'clockwise',wildColor:colorMap[s.color]??null,
    gameStatus:s.phase==='finished'?'ended':s.phase,connectionStatus:'connected',
    houseRules:rules,isProcessing:processing,
    winnerId:s.winner===null?null:seatId(s.winner),winnerName:s.winner===null?null:players[s.winner]?.name??null,
    unoCalled:ui.called?{[seatId(s.own)]:true}:{},
    lastAction:s.move?{type:s.move.kind,playerId:seatId(s.move.seat),
      card:s.move.kind==='play'&&s.top?card(s.top):undefined,unoPenalty:s.move.penalty}:null,
  });
}
class SceneBoundary extends React.Component<React.PropsWithChildren,{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  componentDidCatch(){notifyParent('error');}
  render(){return this.state.failed?null:this.props.children;}
}
function Scene() {
  const room=useGameStore(s=>s.room);
  const player=useGameStore(s=>s.player);
  const ready=useCallback(()=>notifyParent('ready'),[]);
  if(!room || !player)return null;
  const localIndex=Math.max(0,room.players.findIndex(p=>p.id===player.id));
  return <div className="nora-unoverse-stage">
    <SceneBoundary>
      <RoomEnvironment key={room.code} numPlayers={Math.max(2,room.players.length)} localIndex={localIndex} onReady={ready}>
        <WebGLSeats/><WebGLCards/><CardFlightAnimations/><ActionEffects3D/>
      </RoomEnvironment>
    </SceneBoundary>
    <SceneBoundary><PlayerHandHUD/></SceneBoundary>
  </div>;
}
// Procedural classic arena only: no external models or audio are loaded.
useSettingsStore.setState({adaptiveQuality:true,autoTier:'medium',cameraMotion:true,cardAnimations:true});
window.addEventListener('message',e=>{
  if(e.source!==window.parent || e.origin!==window.location.origin || e.data?.channel!=='nora-unoverse-v1' || e.data.type!=='snapshot')return;
  apply(e.data.room,e.data.ui);
});
window.addEventListener('pointerup', e => {
  if (e.isTrusted) notifyParent('interact');
}, {capture: true});
window.addEventListener('keydown', e => {
  if (e.isTrusted && (e.key === 'Enter' || e.key === ' ')) notifyParent('interact');
  if (e.key === 'Escape' && !e.repeat && !e.defaultPrevented) notifyParent('exit');
});
createRoot(document.getElementById('root')!).render(<Scene/>);
notifyParent('boot');
