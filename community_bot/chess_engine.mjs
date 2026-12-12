import { Chess } from './web/chess-v1/rules.mjs';

export function adjudicate(history, move) {
  const chess = new Chess();
  for (const san of history) chess.move(san, {strict:true});
  if (chess.isGameOver()) return {illegal:true};
  let played;
  try { played = chess.move(move); } catch { return {illegal:true}; }
  const end = chess.isCheckmate() ? {reason:'mate', winner:played.color}
    : chess.isStalemate() ? {reason:'stalemate'}
    : chess.isInsufficientMaterial() ? {reason:'material'}
    : chess.isThreefoldRepetition() ? {reason:'repetition'}
    : chess.isDrawByFiftyMoves() ? {reason:'fifty'} : null;
  return {fen:chess.fen(), san:played.san, end};
}

if (import.meta.main) {
  const [history, move] = JSON.parse((await new Response(Deno.stdin.readable).text()));
  console.log(JSON.stringify(adjudicate(history, move)));
}
