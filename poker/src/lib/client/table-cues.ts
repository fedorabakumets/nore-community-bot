import type { RoomSnapshot } from "../poker/view";

export type PokerCue = "card" | "chip" | "turn" | "win";
export function soundState(state: RoomSnapshot) {
  return {
    hand: state.hand?.id,
    board: state.hand?.board.length ?? 0,
    winner: state.hand?.winners.some(winner => winner.playerId === state.viewerId) ?? false,
    actor: state.hand?.actorId,
    pot: state.pot,
  };
}
export type SoundState = ReturnType<typeof soundState>;

export function tableCues(old: SoundState | null, current: SoundState, viewer: string | null): PokerCue[] {
  if (!current.hand) return [];
  if (!old || old.hand !== current.hand) return current.board === 0 && current.actor ? ["card"] : [];
  if (current.winner && !old.winner) return ["win"];
  // Play the chip even if the last bet simultaneously advances the street or changes the current player.
  if (current.pot > old.pot) return current.board > old.board ? ["chip", "card"] : ["chip"];
  if (current.board > old.board) return ["card"];
  return viewer && old.actor !== current.actor && current.actor === viewer ? ["turn"] : [];
}
