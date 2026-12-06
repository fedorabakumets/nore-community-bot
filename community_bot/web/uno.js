(() => {
  const stickers = {fox: "🦊", spark: "✨", oof: "💥", heart: "💗"};
  const stickerNames = {fox: "Лис", spark: "Искры", oof: "Бум", heart: "Сердце"};
  const colors = {rose: "Красный", amber: "Жёлтый", mint: "Зелёный", iris: "Синий"};
  const symbols = {skip: "⊘", reverse: "⇄", wild: "✦"};
  const values = {skip: "Пропуск хода", reverse: "Смена направления", wild: "Выбор цвета"};
  const esc = value => String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
  const volumes = {deal: .25, draw: .32, play: .36, tick: .24, uno: .28, select: .20, win: .42};
  const soundKey = "nora.uno.sound";
  let active;

  function makeSound(signal) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    const buffers = new Map(), playing = new Set();
    let context, enabled = Boolean(AudioContext), generation = 0;
    try { enabled &&= localStorage.getItem(soundKey) !== "off"; } catch {}

    function load(name) {
      if (!buffers.has(name)) {
        buffers.set(name, fetch(`/game/sounds/uno/${name}.mp3`, {signal})
          .then(response => {
            if (!response.ok) throw Error("UNO audio unavailable");
            return response.arrayBuffer();
          })
          .then(data => context.decodeAudioData(data))
          .catch(() => { buffers.delete(name); return null; }));
      }
      return buffers.get(name);
    }

    function unlock() {
      if (!enabled || document.hidden) return;
      try {
        context ||= new AudioContext();
        if (context.state !== "running") context.resume().catch(() => {});
        for (const name of Object.keys(volumes)) load(name);
      } catch {}
    }

    function stop() {
      generation++;
      for (const source of playing) source.stop();
      playing.clear();
    }

    async function play(name) {
      if (!enabled || !context || document.hidden) return;
      const at = performance.now(), version = generation;
      const buffer = await load(name);
      if (!buffer || version !== generation || signal.aborted || document.hidden ||
          context.state !== "running" || performance.now() - at > (name === "tick" ? 350 : 900)) return;
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      gain.gain.value = volumes[name];
      source.connect(gain).connect(context.destination);
      playing.add(source);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        playing.delete(source);
      };
      source.start();
    }

    function toggle() {
      if (!AudioContext) return;
      enabled = !enabled;
      try { localStorage.setItem(soundKey, enabled ? "on" : "off"); } catch {}
      if (enabled) { unlock(); void play("select"); }
      else stop();
    }

    return {
      get enabled() { return enabled; },
      available: Boolean(AudioContext), unlock, play, toggle, stop,
      close() { stop(); context?.close().catch(() => {}); },
    };
  }

  function mount(host, {api, tg, user, inviteCode, onAccount}) {
    if (!host || active?.host === host) return;
    unmount();
    const session = {host};
    active = session;
    const abort = new AbortController();
    const sound = makeSound(abort.signal);
    const live = () => active === session && host.isConnected;
    const requestSignal = () => AbortSignal.any && AbortSignal.timeout
      ? AbortSignal.any([abort.signal, AbortSignal.timeout(12000)]) : abort.signal;
    let room, scene, arena, surface, signature, reactionKey, clock, handMarkup;
    let mode, rendererTicket = 0;
    let deadline = null, lastTick = Infinity, lastTickAt = -Infinity;
    let timer, write, leaving = false, blocked = false;
    let pollError = null;
    let requestedFullscreen = false;
    try {
      if (tg?.isVersionAtLeast?.("8.0") && tg.requestFullscreen && !tg.isFullscreen) {
        tg.requestFullscreen();
        requestedFullscreen = true;
      }
    } catch {}
    const busy = () => Boolean(write || leaving);
    let called = false, wild = null, gesture, lastSwipe = 0;
    host.innerHTML = `
      <header class="uno-header">
        <h1>UNO</h1>
        <div class="uno-account">
          <span class="uno-avatar" data-person-avatar="${esc(user.user_id)}" aria-hidden="true"></span>
          <div class="uno-account-info"><strong class="uno-name"></strong>
            <span class="uno-balance" aria-label="Баланс печенек"></span></div>
        </div>
        <button type="button" class="uno-mode-toggle" data-uno="mode" hidden></button>
        <button type="button" class="uno-sound" data-uno="sound" aria-label="Звук UNO" aria-pressed="false">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M11 5 6 9H3v6h3l5 4z"/>
            <path class="uno-sound-on" d="M15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>
            <path class="uno-sound-off" d="m16 9 5 6m0-6-5 6"/>
          </svg>
        </button>
        <button type="button" class="uno-exit" data-tab="games">К играм</button>
      </header>
      <p class="uno-notice" role="status"></p><div class="uno-content"></div>`;
    const content = host.querySelector(".uno-content");
    const notice = host.querySelector(".uno-notice");
    const exit = host.querySelector(".uno-exit");
    const soundButton = host.querySelector(".uno-sound");
    const modeButton = host.querySelector(".uno-mode-toggle");
    soundButton.hidden = !sound.available;
    const paintSound = () => {
      soundButton.setAttribute("aria-pressed", String(sound.enabled));
      soundButton.title = sound.enabled ? "Выключить звук" : "Включить звук";
    };
    paintSound();
    const name = host.querySelector(".uno-name");
    const avatar = host.querySelector(".uno-avatar");
    const fallback = document.createElement("span");
    avatar.append(fallback);
    const balance = host.querySelector(".uno-balance");
    const format = new Intl.NumberFormat(window.NoraI18n?.locale || "ru");

    function paintAccount(account) {
      if (!account) return;
      if (account.name !== name.textContent) {
        name.textContent = account.name;
        fallback.textContent = (account.name.match(/[\p{L}\p{N}]/u)?.[0] || "?").toUpperCase();
      }
      const amount = format.format(account.cookies) + " 🍪";
      if (amount !== balance.textContent) balance.textContent = amount;
    }
    paintAccount({name: user.profile_name || user.telegram_name || "Игрок", cookies: user.cookies});

    function disposeRenderer() {
      rendererTicket++;
      scene?.dispose();
      scene = null;
    }

    function syncRenderer() {
      disposeRenderer();
      if (!arena) return;
      arena.classList.toggle("uno-flat", mode === "2d");
      if (mode === "2d") return;
      const ticket = rendererTicket;
      const current = () => live() && rendererTicket === ticket;
      const fallbackTo2D = () => {
        if (!current()) return;
        setMode("2d");
        notice.textContent = "3D недоступно. Стол открыт в 2D.";
      };
      import("/uno-scene.js?v=uno-render-modes-1").then(({makeTable}) => {
        if (!current()) return;
        scene = makeTable(arena, {
          onExit: escape,
          onInteract: sound.unlock,
          onPlay: play,
          onDraw: () => content.querySelector('[data-uno="draw"]:not([hidden])')?.click(),
          onFallback: fallbackTo2D,
        });
        scene.update(room, {pending: busy(), wild, called});
      }).catch(fallbackTo2D);
    }

    function setMode(next) {
      mode = next;
      modeButton.hidden = false;
      modeButton.textContent = mode.toUpperCase();
      modeButton.title = mode === "2d" ? "Переключить на 3D" : "Переключить на 2D";
      modeButton.setAttribute("aria-label", modeButton.title);
      if (arena) syncRenderer();
      else paint();
    }

    function layout() {
      if (arena && !room) {
        disposeRenderer();
        arena = surface = clock = handMarkup = null;
      }
      if (!mode) {
        if (content.querySelector(".uno-mode-picker")) return;
        content.innerHTML = `<section class="uno-lobby uno-mode-picker" aria-labelledby="uno-mode-title">
          <div class="uno-intro"><h2 id="uno-mode-title">Как открыть стол?</h2>
            <p>${inviteCode ? "Приглашение за стол " + esc(inviteCode) : "Режим можно сменить во время игры."}</p></div>
          <button type="button" class="uno-mode-option" data-uno="choose-mode" data-mode="2d">
            <strong>2D</strong><span>Обычное поле<small>Для слабых устройств</small></span></button>
          <button type="button" class="uno-mode-option" data-uno="choose-mode" data-mode="3d">
            <strong>3D</strong><span>Трёхмерная комната<small>С анимациями карт</small></span></button>
        </section>`;
        return;
      }
      if (!room) {
        if (content.querySelector(".uno-lobby:not(.uno-mode-picker)")) return;
        content.innerHTML = `<div class="uno-lobby"><div class="uno-intro">
            <h2>Карточный стол Норы</h2><p>Бросай карты, меняй цвет и успей сказать UNO.</p>
          </div><button class="uno-primary" data-uno="create">Открыть стол</button>
          <button data-uno="practice">Сыграть с ботами</button>
          <form class="uno-join"><label for="uno-code">Код стола</label><div>
            <input id="uno-code" name="code" maxlength="6" minlength="6" pattern="[A-Za-z0-9]{6}" required
              autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Код из 6 символов">
            <button type="submit">Войти</button></div></form></div>`;
        return;
      }
      if (arena) return;
      content.innerHTML = `
        <div class="uno-room">
          <div class="uno-room-bar">
            <div class="uno-room-info"><div class="uno-code-label"></div>
              <p class="uno-turn" role="status"></p></div>
            <span class="uno-timer" role="timer" aria-label="До конца хода" hidden></span>
            <button type="button" data-uno="copy" aria-label="Копировать код стола" title="Копировать код стола">Код</button>
            <button type="button" class="uno-share" data-uno="share" aria-label="Поделиться в Telegram" hidden>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="m22 3-4 18-6-4-3 3v-5l9-8L7 13l-6-2z"/>
              </svg>
              Поделиться
            </button>
            <div class="uno-controls">
              <button type="button" class="uno-primary" data-uno="start" hidden>Начать партию</button>
              <button type="button" data-uno="draw" aria-label="Взять карту" hidden>Взять</button>
              <button type="button" data-uno="call" aria-pressed="false" hidden>UNO!</button>
            </div>
          </div>
          <div class="uno-table">
            <div class="uno-arena"><div class="uno-surface">
              <div class="uno-piles" hidden>
                <div class="uno-pile">
                  <button type="button" class="uno-deck" data-uno="deck" aria-label="Взять карту из колоды">UNO</button>
                  <span class="uno-deck-count"></span>
                </div>
                <div class="uno-pile">
                  <span class="uno-fallback-card" role="img"></span><span>Сброс</span>
                </div>
              </div>
            </div>
              <div class="uno-seats"></div><div class="uno-reaction" aria-live="polite"></div></div>
            <div class="uno-colors" aria-label="Выбери цвет" hidden></div>
          </div>
          <div class="uno-hand" aria-label="Твои карты"></div>
          <div class="uno-footer">
            <div class="uno-stickers" aria-label="Стикеры">
              ${Object.entries(stickers).map(([key, sticker]) =>
                `<button type="button" data-uno="reaction" data-sticker="${key}" aria-label="${stickerNames[key]}">${sticker}</button>`).join("")}
            </div>
            <details class="uno-rules"><summary>Правила</summary>
              <p>Совпади по цвету или значению. Если хода нет, возьми карту и передай ход.
              С дикой картой выбери цвет. +4 доступна, когда в руке нет карты текущего цвета.
              Нажми UNO до хода, который оставляет одну карту, иначе доберёшь две.</p></details>
          </div>
        </div>`;
      arena = content.querySelector(".uno-arena");
      surface = content.querySelector(".uno-surface");
      clock = content.querySelector(".uno-timer");
      syncRenderer();
    }

    function slot(index) {
      const offset = (index - room.own + room.seats.length) % room.seats.length;
      return room.seats.length === 2 && offset === 1 ? 2 : offset;
    }

    function cardHTML(card, enabled) {
      const {id, color, value} = card;
      const label = [colors[color], values[value] || value].filter(Boolean).join(" ");
      return `<button class="uno-card uno-card-${color || "wild"}" data-uno="card" data-id="${id}"
        aria-label="${esc(label)}" ${enabled ? "" : "disabled"}>
        <small aria-hidden="true">${symbols[value] || value}</small><strong aria-hidden="true">${symbols[value] || value}</strong></button>`;
    }

    function paint() {
      layout();
      if (!room || !mode) return;
      const turn = room.phase === "playing" && room.own === room.turn;
      const practice = room.practice;
      const key = JSON.stringify([room.code, room.phase, room.revision, room.seats, room.own]);
      scene?.update(room, {pending: busy(), wild, called});
      const reaction = room.reaction;
      const nextReactionKey = room.code + (reaction?.id || "");
      if (nextReactionKey !== reactionKey) {
        reactionKey = nextReactionKey;
        const element = content.querySelector(".uno-reaction");
        element.className = "uno-reaction" + (reaction ? " uno-slot-" + slot(reaction.seat) : "");
        element.innerHTML = reaction ? `<span>${stickers[reaction.sticker]}</span>` : "";
      }
      const nextSignature = JSON.stringify([key, called, wild, busy()]);
      if (nextSignature === signature) return;
      signature = nextSignature;
      const label = content.querySelector(".uno-code-label");
      label.textContent = practice ? "Тренировка" : "Стол " + room.code;
      content.querySelector('[data-uno="copy"]').hidden = practice;
      content.querySelector('[data-uno="share"]').hidden =
        practice || room.phase !== "lobby" || room.seats.length >= 4;
      const top = room.top;
      surface.querySelector(".uno-piles").hidden = !top;
      if (top) {
        const card = surface.querySelector(".uno-fallback-card");
        card.className = "uno-fallback-card uno-card-" + (top.color || "wild");
        card.textContent = symbols[top.value] || top.value;
        card.setAttribute("aria-label", [colors[top.color], values[top.value] || top.value].filter(Boolean).join(" "));
        surface.querySelector(".uno-deck-count").textContent = "Колода · " + room.deck_count;
      }
      content.querySelector(".uno-seats").innerHTML = room.seats.map((seat, index) =>
        `<span class="uno-seat uno-slot-${slot(index)}${room.phase === "playing" && room.turn === index ? " is-turn" : ""}">
          <strong>${index === room.own ? "Ты" : esc(seat.name)}</strong>${room.phase !== "lobby" ? `<small>${seat.count}</small>` : ""}
        </span>`).join("");
      const current = colors[room.color] || "";
      const turnLabel = content.querySelector(".uno-turn");
      const status = room.phase === "lobby" ? "Ждём игроков"
        : room.phase === "finished" ? (room.winner === room.own ? "Ты выиграл!" : "Победа · " + room.seats[room.winner].name)
          : turn ? "Твой ход" : "Ходит " + room.seats[room.turn].name;
      turnLabel.title = status;
      turnLabel.innerHTML = esc(status) + (room.phase === "playing"
        ? ` <span class="uno-color-dot uno-dot-${room.color}"></span><small>${current}</small>` : "");
      const start = content.querySelector('[data-uno="start"]');
      const draw = content.querySelector('[data-uno="draw"]');
      const call = content.querySelector('[data-uno="call"]');
      const startLabel = room.phase === "finished" ? "Новая партия" : "Начать партию";
      if (start.textContent !== startLabel) start.textContent = startLabel;
      start.hidden = room.phase === "playing" || room.own !== room.host;
      start.disabled = busy() || room.seats.length < 2;
      draw.hidden = !turn;
      call.hidden = !turn || room.hand.length !== 2;
      draw.disabled = call.disabled = busy() || wild !== null;
      surface.querySelector('[data-uno="deck"]').disabled = !turn || draw.disabled;
      call.setAttribute("aria-pressed", String(called));
      const hand = content.querySelector(".uno-hand");
      const position = hand.scrollLeft;
      const cards = room.hand.map(card => cardHTML(card, turn && !busy() && wild === null &&
        room.playable.includes(card.id))).join("");
      if (handMarkup !== cards) {
        hand.innerHTML = cards;
        handMarkup = cards;
        hand.scrollLeft = position;
      }
      const picker = content.querySelector(".uno-colors");
      picker.hidden = wild === null;
      picker.innerHTML = wild === null ? "" : `<strong>Выбери цвет</strong><div>
        ${Object.entries(colors).map(([color, name]) =>
          `<button class="uno-dot-${color}" data-uno="color" data-color="${color}">${name}</button>`).join("")}
        <button data-uno="cancel">Отмена</button></div>`;
      content.querySelectorAll(".uno-stickers button").forEach(button => { button.disabled = busy(); });
      if (busy()) content.querySelectorAll(".uno-colors button").forEach(button => { button.disabled = true; });
    }

    function paintClock() {
      if (!clock || blocked) return;
      clock.hidden = deadline === null;
      if (deadline === null) return;
      const now = performance.now();
      const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
      const text = seconds + " с";
      if (clock.textContent !== text) clock.textContent = text;
      clock.classList.toggle("is-urgent", seconds <= 5 && room.own === room.turn);
      if (seconds > 0 && seconds <= 5 && seconds < lastTick) {
        lastTick = seconds;
        if (room.own === room.turn && !busy() && now - lastTickAt >= 700 && !document.querySelector("dialog[open]")) {
          lastTickAt = now;
          void sound.play("tick");
        }
      }
    }

    function accept(result) {
      const next = result.room;
      const sameTable = room?.code === next?.code;
      const remaining = Number.isFinite(next?.turn_ms) ? next.turn_ms : null;
      if (!sameTable || room?.turn_id !== next?.turn_id) {
        lastTick = remaining === null ? Infinity : Math.ceil(remaining / 1000);
        lastTickAt = -Infinity;
      }
      deadline = remaining === null ? null : performance.now() + remaining;
      if (!leaving && next) {
        if (sameTable && room?.phase !== "finished" && next.phase === "finished" && next.own === next.winner) {
          void sound.play("win");
        } else if (sameTable && next.move && next.move.revision !== room?.move?.revision) {
          void sound.play(next.move.kind);
        } else if ((!sameTable || room?.phase !== "playing") && next.phase === "playing" && !next.move) {
          void sound.play("deal");
        }
      }
      if (room?.revision !== next?.revision || room?.code !== next?.code) {
        called = false;
        wild = null;
      }
      if (room && !next && !leaving) {
        mode = undefined;
        modeButton.hidden = true;
      }
      room = next;
      if (!room) signature = reactionKey = undefined;
      exit.textContent = room ? "Выйти" : "К играм";
      paintAccount(result.account);
      if (result.account) onAccount(result.account);
      paint();
      paintClock();
    }

    function showError(error) {
      if (!live() || error.name === "AbortError") return;
      if (error.status === 401 || error.status === 403) {
        blocked = true;
        sound.stop();
        disposeRenderer();
        modeButton.hidden = true;
        content.replaceChildren();
        exit.textContent = "К играм";
      }
      notice.textContent = error.message;
    }

    let writeVersion = 0;
    async function refresh() {
      if (!busy() && !blocked) {
        const version = writeVersion;
        const current = () => live() && !busy() && version === writeVersion;
        try {
          const result = await api("uno", undefined, requestSignal());
          if (current()) {
            if (pollError && notice.textContent === pollError) notice.textContent = "";
            pollError = null;
            accept(result);
          }
        } catch (error) {
          if (current()) {
            pollError = error.message;
            showError(error);
          }
        }
      }
      if (live() && !blocked) timer = setTimeout(refresh, document.hidden ? 4000 : room ? 850 : 3000);
    }

    async function submit(action, payload = {}) {
      if (busy() || blocked) return;
      writeVersion++;
      notice.textContent = "";
      const previous = room?.revision;
      const scope = room ? {room_code: room.code} : {};
      write = api("uno", {action, ...scope, ...payload}, requestSignal());
      if (room) paint();
      try {
        const response = await write;
        if (!live()) return;
        accept(response);
        if (action === "play" && room?.revision !== previous && room?.move?.penalty) {
          notice.textContent = "Не прозвучало UNO. Две карты в руку.";
        }
      } catch (error) {
        showError(error);
      } finally {
        write = null;
        if (live() && !blocked && room) paint();
      }
    }

    session.outsideTable = () => blocked || room === null && !busy();
    session.leave = async () => {
      leaving = true;
      writeVersion++;
      if (room && !blocked) paint();
      try {
        await write?.catch(() => {});
        // If access expired, the player can still return to the game catalog.
        if (blocked || !live()) return;
        const scope = room ? {room_code: room.code} : {};
        const result = await api("uno", {action: "leave", ...scope}, requestSignal(), true);
        if (live()) accept(result);
      } catch (error) {
        if (error.status !== 401 && error.status !== 403) throw error;
      } finally {
        leaving = false;
        if (live() && !blocked && room) paint();
      }
    };

    function play(id) {
      const card = room?.hand.find(item => item.id === id);
      if (!card || !room.playable.includes(card.id) || busy() || wild !== null) return;
      if (!card.color) {
        wild = id;
        void sound.play("select");
        paint();
        content.querySelector(".uno-colors button")?.focus({preventScroll: true});
      } else submit("play", {card: id, called, revision: room.revision});
    }

    function cancelColor() {
      wild = null;
      paint();
      if (arena.classList.contains("uno-immersive")) arena.querySelector("iframe")?.focus();
      else content.querySelector(".uno-card:enabled")?.focus({preventScroll: true});
    }

    function escape() {
      if (document.querySelector("dialog[open]") || leaving) return;
      if (wild !== null) {
        if (!busy()) cancelColor();
        return;
      }
      exit.click();
    }

    function click(event) {
      const button = event.target.closest("button[data-uno]");
      if (!button || button.disabled || button.hidden) return;
      const {uno, id, color, sticker} = button.dataset;
      if (uno === "sound") { sound.toggle(); paintSound(); return; }
      if (blocked) return;
      if (uno === "choose-mode") {
        setMode(button.dataset.mode);
        if (inviteCode) {
          const code = inviteCode;
          inviteCode = undefined;
          submit("join", {code});
        }
        return;
      }
      if (uno === "mode") {
        setMode(mode === "2d" ? "3d" : "2d");
        notice.textContent = "";
        return;
      }
      if (busy() || !mode) return;
      if (uno === "card") {
        if (!lastSwipe || performance.now() - lastSwipe > 350) play(Number(id));
      } else if (uno === "color") {
        if (wild !== null) submit("play", {card: wild, color, called, revision: room.revision});
      } else if (uno === "call") {
        called = !called;
        if (called) void sound.play("uno");
        paint();
      } else if (uno === "cancel") {
        cancelColor();
      } else if (uno === "share") {
        const invite = "https://t.me/nora_community_bot?startapp=nora_uno_" + room.code;
        const link = "https://t.me/share/url?" + new URLSearchParams({
          url: invite, text: "Сыграем в UNO в Норе?",
        });
        try {
          if (tg?.openTelegramLink) tg.openTelegramLink(link);
          else window.open(link, "_blank", "noopener,noreferrer");
        } catch {
          notice.textContent = "Приглашение · " + invite;
        }
      } else if (uno === "copy") {
        const code = room.code;
        const showCode = () => { if (live()) notice.textContent = "Код стола · " + code; };
        if (navigator.clipboard) navigator.clipboard.writeText(code).then(
          () => { if (live()) notice.textContent = "Код скопирован"; }, showCode,
        );
        else showCode();
      } else if (uno === "draw" || uno === "deck") submit("draw", {revision: room.revision});
      else if (uno === "reaction") submit(uno, {sticker});
      else submit(uno);
    }

    for (const event of ["pointerup", "click", "keydown"]) {
      host.addEventListener(event, sound.unlock, {capture: true, signal: abort.signal});
    }
    host.addEventListener("click", click, {signal: abort.signal});
    host.addEventListener("submit", event => {
      event.preventDefault();
      submit("join", {code: new FormData(event.target).get("code")});
    }, {signal: abort.signal});
    host.addEventListener("pointerdown", event => {
      const card = event.target.closest(".uno-card:enabled");
      gesture = card && {id: Number(card.dataset.id), x: event.clientX, y: event.clientY, pointer: event.pointerId};
    }, {signal: abort.signal});
    host.addEventListener("pointerup", event => {
      if (gesture?.pointer === event.pointerId &&
          gesture.y - event.clientY > 26 && Math.abs(gesture.x - event.clientX) < 70) {
        lastSwipe = performance.now();
        event.preventDefault();
        play(gesture.id);
      }
      gesture = null;
    }, {signal: abort.signal});
    host.addEventListener("pointercancel", () => { gesture = null; }, {signal: abort.signal});
    window.addEventListener("keydown", event => {
      if (event.key === "Escape" && !event.repeat && !document.querySelector("dialog[open]")) {
        event.preventDefault();
        escape();
      }
    }, {capture: true, signal: abort.signal});
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) sound.stop();
      paintClock();
    }, {signal: abort.signal});
    const clockTimer = setInterval(paintClock, 200);
    session.dispose = () => {
      abort.abort();
      clearTimeout(timer);
      clearInterval(clockTimer);
      sound.close();
      disposeRenderer();
      if (requestedFullscreen) {
        try { tg.exitFullscreen?.(); } catch {}
      }
    };
    paint();
    refresh();
  }

  function unmount() {
    active?.dispose();
    active = null;
  }

  window.NoraUno = {
    mount, unmount, leave: () => active?.leave(), outsideTable: () => active?.outsideTable(),
  };
})();
