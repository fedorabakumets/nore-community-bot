// The original renderer never opens a socket to a third-party server.
// Its only transport is the authenticated parent NORA Mini App.
let playable = new Set<string>();
let blocked = true;
export function updateTransport(ids: string[], pending: boolean) {
  playable = new Set(ids);
  blocked = pending;
}
export function isServerPlayable(id: string) { return !blocked && playable.has(id); }
export function hasServerPlayable() { return !blocked && playable.size > 0; }
export function notifyParent(type: string, data: Record<string, unknown> = {}) {
  if (window.parent !== window) window.parent.postMessage({channel:'nora-unoverse-v1', type, ...data}, window.location.origin);
}
function playCard(id: string) {
  if (isServerPlayable(id)) notifyParent('play', {id});
}
function drawCard() { if (!blocked) notifyParent('draw'); }
// NORA's current closed-alpha rules do not permit jump-in.
function jumpIn(_id: string) {}
export function useSocket() { return {playCard, drawCard, jumpIn}; }
