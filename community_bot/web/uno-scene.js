// Embed the pinned, locally-built original Unoverse renderer. No remote
// iframe, user token, bot token or separate account crosses this bridge.
export function makeTable(host, actions) {
  const channel = "nora-unoverse-v1";
  const origin = window.location.origin;
  const frame = document.createElement("iframe");
  frame.className = "uno-unoverse-frame";
  frame.title = "UNO — трёхмерная комната";
  frame.src = "/uno-renderer/index.html";
  const roomRoot = host.closest(".uno-room");
  let alive = true, booted = false, snapshot, previous;
  let timeout = setTimeout(fail, 25000);
  function send() {
    if (alive && booted && snapshot) frame.contentWindow?.postMessage(snapshot, origin);
  }
  function update(room, ui = {}) {
    if (!room || !alive) return;
    const {turn_id, turn_ms, ...sceneRoom} = room;
    snapshot = {channel, type:"snapshot", room:sceneRoom, ui:{pending:!!ui.pending, wild:ui.wild??null, called:!!ui.called}};
    const next = JSON.stringify(snapshot);
    if (next === previous) return;
    previous = next;
    send();
  }
  function detach() {
    clearTimeout(timeout);
    window.removeEventListener("message", receive);
    frame.remove();
    host.classList.remove("uno-loading","uno-immersive");
    roomRoot?.classList.remove("uno-room-immersive");
  }
  function fail() {
    if (!alive) return;
    alive=false;
    detach();
    host.classList.add("uno-flat");
  }
  function receive(event) {
    if (!alive || event.origin !== origin || event.source !== frame.contentWindow || event.data?.channel !== channel) return;
    const message = event.data;
    if (message.type === "boot") { booted=true; send(); }
    else if (message.type === "ready") {
      clearTimeout(timeout);
      host.classList.remove("uno-loading","uno-flat");
      host.classList.add("uno-immersive");
      roomRoot?.classList.add("uno-room-immersive");
    } else if (message.type === "error") fail();
    else if (message.type === "play" && typeof message.id === "string" && /^\d+$/.test(message.id)) actions.onPlay(Number(message.id));
    else if (message.type === "draw") actions.onDraw();
    else if (message.type === "exit") actions.onExit();
    else if (message.type === "interact") actions.onInteract();
  }
  window.addEventListener("message",receive);
  frame.addEventListener("error",fail,{once:true});
  host.classList.add("uno-loading");
  host.prepend(frame);
  return {update,dispose(){alive=false;detach();}};
}
