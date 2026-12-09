(() => {
  const Audio = window.AudioContext || window.webkitAudioContext;
  const levels = {deal: .25, draw: .32, play: .36, tick: .24, uno: .28, select: .20, win: .42, chip: .40};
  Object.assign(levels, {chessMove:.30, chessCapture:.32, chessCheck:.28, chessEnd:.28});
  const chessClips = {chessMove:"move", chessCapture:"capture", chessCheck:"check", chessEnd:"end"};
  const effects = {
    durak: ["deal", "draw", "play", "tick", "win"],
    uno: ["deal", "draw", "play", "tick", "uno", "select", "win"],
    barricade: [],
    poker: ["chip"],
    chess: Object.keys(chessClips),
  };
  const buffers = new Map();
  let context, resumed;
  const settings = new Map();
  const keyFor = game => ["barricade", "poker"].includes(game) ? "nora-" + game + "-sound" : "nora." + game + ".sound";
  function enabled(game) {
    if (!settings.has(game) || game === "barricade" || game === "poker") {
      try { return Boolean(Audio) && localStorage.getItem(keyFor(game)) !== "off"; } catch {}
    }
    return Boolean(Audio) && settings.get(game);
  }

  function load(name) {
    if (!buffers.has(name)) {
      const url = chessClips[name] ? "/chess-v1/sounds/" + chessClips[name] + ".wav"
        : name === "chip" ? "/game/sounds/poker/chip.mp3" : "/game/sounds/uno/" + name + ".mp3";
      buffers.set(name, fetch(url)
        .then(response => {
          if (!response.ok) throw Error("Card game audio unavailable");
          return response.arrayBuffer();
        })
        .then(data => context.decodeAudioData(data))
        .catch(() => { buffers.delete(name); return null; }));
    }
    return buffers.get(name);
  }

  function prime(game) {
    if (!effects[game] || !enabled(game) || document.hidden) return;
    try {
      context ||= new Audio();
      // Call resume in the original navigation gesture, not after a dynamic import, network response, or iframe message.
      if (context.state !== "running") resumed = context.resume().catch(() => {});
      for (const name of effects[game]) void load(name);
      return context;
    } catch {}
  }

  function channel(game) {
    const playing = new Set();
    let generation = 0, closed = false;
    const unlock = () => { if (!closed) prime(game); };
    function stop() {
      generation++;
      for (const source of playing) {
        try { source.stop(); } catch {}
      }
      playing.clear();
    }
    async function play(name) {
      if (closed || !enabled(game) || !effects[game].includes(name) || !context || document.hidden) return;
      const at = performance.now(), version = generation;
      const maxAge = name === "tick" ? 350 : 900;
      const buffer = await load(name);
      if (context.state !== "running" && resumed) {
        let timeout;
        await Promise.race([resumed, new Promise(resolve => { timeout = setTimeout(resolve, maxAge); })]);
        clearTimeout(timeout);
      }
      if (!buffer || version !== generation || closed || document.hidden || !enabled(game) ||
          context.state !== "running" || performance.now() - at > maxAge) return;
      try {
        const source = context.createBufferSource(), gain = context.createGain();
        source.buffer = buffer;
        gain.gain.value = levels[name];
        source.connect(gain).connect(context.destination);
        playing.add(source);
        source.onended = () => { source.disconnect(); gain.disconnect(); playing.delete(source); };
        source.start();
      } catch {}
    }
    return {
      get enabled() { return enabled(game); },
      available: Boolean(Audio), unlock, play, stop,
      toggle() {
        if (!Audio) return;
        settings.set(game, !enabled(game));
        try { localStorage.setItem(keyFor(game), settings.get(game) ? "on" : "off"); } catch {}
        if (enabled(game)) { unlock(); if (game !== "chess") void play("select"); }
        else stop();
      },
      close() { closed = true; stop(); },
    };
  }
  window.NoraCardGameAudio = {prime, channel};
})();
