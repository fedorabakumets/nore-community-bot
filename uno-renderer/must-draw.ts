import { useGameStore } from '../store/useGameStore';
import { hasServerPlayable } from './useSocket';
export const useMustDraw = () => useGameStore(s => s.gameStatus === 'playing' &&
  !!s.player && s.currentPlayerId === s.player.id && !s.isProcessing &&
  !s.isSpectator && (s.playerCards[s.player.seatNumber]?.length ?? 0) > 0 &&
  !hasServerPlayable());
export default useMustDraw;
