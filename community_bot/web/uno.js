(() => {
  const stickers = {fox: "🦊", spark: "✨", oof: "💥", heart: "💗"};
  const stickerNames = {fox: "Лис", spark: "Искры", oof: "Бум", heart: "Сердце"};
  const colors = {rose: "Красный", amber: "Жёлтый", mint: "Зелёный", iris: "Синий"};
  const symbols = {skip: "⊘", reverse: "⇄", wild: "✦"};
  const values = {skip: "Пропуск хода", reverse: "Смена направления", wild: "Выбор цвета"};
  const esc = value => String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
  let active;

  function mount(host, api) {
    if (!host || active?.host === host) return;
    unmount();
    const session = {host};
    active = session;
    const abort = new AbortController();
    const live = () => active === session && host.isConnected;
    let room, scene, arena, surface, signature, reactionKey, stageKey;
    let timer, pending = false, blocked = false;
    let called = false, wild = null, gesture, lastSwipe = 0;
    host.innerHTML = `
      <header class="uno-header"><div><p class="eyebrow">НОРА · ИГРЫ</p><h1>UNO</h1></div>
        <span class="uno-badge">SOON</span></header>
      <p class="uno-notice" role="status"></p><div class="uno-content"></div>`;
    const content = host.querySelector(".uno-content");
    const notice = host.querySelector(".uno-notice");

    function layout() {
      if (!room) {
        if (arena) {
          scene?.dispose();
          scene = arena = surface = null;
        }
        if (content.querySelector(".uno-lobby")) return;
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
          <div class="uno-room-bar"><div class="uno-code-label"></div><button data-uno="copy">Копировать код</button></div>
          <div class="uno-arena"><div class="uno-surface" aria-hidden="true"></div>
            <div class="uno-seats"></div><div class="uno-reaction" aria-live="polite"></div></div>
          <p class="uno-turn" role="status"></p>
          <div class="uno-controls"></div><div class="uno-hand" aria-label="Твои карты"></div>
          <div class="uno-colors" aria-label="Выбери цвет" hidden></div>
          <div class="uno-stickers" aria-label="Стикеры">
            ${Object.entries(stickers).map(([key, sticker]) =>
              `<button data-uno="reaction" data-sticker="${key}" aria-label="${stickerNames[key]}">${sticker}</button>`).join("")}
          </div>
          <details class="uno-rules"><summary>Правила стола</summary>
            <p>Совпади по цвету или значению. Если хода нет, возьми карту и передай ход.
            С дикой картой выбери цвет. +4 доступна, когда в руке нет карты текущего цвета.
            Нажми UNO до хода, который оставляет одну карту, иначе доберёшь две.</p></details>
        </div>`;
      arena = content.querySelector(".uno-arena");
      surface = content.querySelector(".uno-surface");
      const mountedArena = arena;
      import("/uno-scene.js?v=unoverse-1").then(({makeTable}) => {
        if (!live() || arena !== mountedArena) return;
        scene = makeTable(arena, {
          onPlay: id => { if (wild === null) play(id); },
          onDraw: () => { if (room?.phase === "playing" && room.own === room.turn && wild === null && !pending) submit("draw", {revision: room.revision}); },
        });
        scene.update(room, {pending, wild, called});
      }).catch(() => {
        if (live() && arena === mountedArena) arena.classList.add("uno-flat");
      });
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
      if (!room) return;
      const turn = room.phase === "playing" && room.own === room.turn;
      const practice = room.seats.every((seat, index) => seat.bot || index === room.own) && room.seats.length > 1;
      const key = JSON.stringify([room.code, room.phase, room.revision, room.seats, room.own]);
      stageKey = key;
      scene?.update(room, {pending, wild, called});
      const reaction = room.reaction;
      const nextReactionKey = room.code + (reaction?.id || "");
      if (nextReactionKey !== reactionKey) {
        reactionKey = nextReactionKey;
        const element = content.querySelector(".uno-reaction");
        element.className = "uno-reaction" + (reaction ? " uno-slot-" + slot(reaction.seat) : "");
        element.innerHTML = reaction ? `<span>${stickers[reaction.sticker]}</span>` : "";
      }
      const nextSignature = JSON.stringify([key, called, wild]);
      if (nextSignature === signature) return;
      signature = nextSignature;
      const label = content.querySelector(".uno-code-label");
      label.textContent = practice ? "Тренировка" : "Стол " + room.code;
      content.querySelector('[data-uno="copy"]').hidden = practice;
      const top = room.top;
      surface.innerHTML = top
        ? `<div class="uno-fallback-card">${symbols[top.value] || top.value}</div>` : "";
      content.querySelector(".uno-seats").innerHTML = room.seats.map((seat, index) =>
        `<span class="uno-seat uno-slot-${slot(index)}${room.phase === "playing" && room.turn === index ? " is-turn" : ""}">
          <strong>${index === room.own ? "Ты" : esc(seat.name)}</strong>${room.phase !== "lobby" ? `<small>${seat.count}</small>` : ""}
        </span>`).join("");
      const current = colors[room.color] || "";
      const turnLabel = content.querySelector(".uno-turn");
      const status = room.phase === "lobby" ? "Ждём игроков"
        : room.phase === "finished" ? (room.winner === room.own ? "Ты выиграл!" : "Победа · " + room.seats[room.winner].name)
          : turn ? "Твой ход" : "Ходит " + room.seats[room.turn].name;
      turnLabel.innerHTML = esc(status) + (room.phase === "playing"
        ? ` <span class="uno-color-dot uno-dot-${room.color}"></span><small>${current}</small>` : "");
      const controls = content.querySelector(".uno-controls");
      controls.innerHTML = turn
        ? `<button data-uno="draw">Взять карту</button>${room.hand.length === 2
          ? `<button data-uno="call" aria-pressed="${called}">UNO!</button>` : ""}`
        : room.phase !== "playing" && room.own === room.host
          ? `<button class="uno-primary" data-uno="start" ${room.seats.length < 2 ? "disabled" : ""}>
            ${room.phase === "finished" ? "Новая партия" : "Начать партию"}</button>` : "";
      const hand = content.querySelector(".uno-hand");
      const position = hand.scrollLeft;
      hand.innerHTML = room.hand.map(card => cardHTML(card, turn && room.playable.includes(card.id))).join("");
      hand.scrollLeft = position;
      const picker = content.querySelector(".uno-colors");
      picker.hidden = wild === null;
      picker.innerHTML = wild === null ? "" : `<strong>Выбери цвет</strong><div>
        ${Object.entries(colors).map(([color, name]) =>
          `<button class="uno-dot-${color}" data-uno="color" data-color="${color}">${name}</button>`).join("")}
        <button data-uno="cancel">Отмена</button></div>`;
    }

    function accept(result) {
      const next = result.room;
      if (room?.revision !== next?.revision || room?.code !== next?.code) {
        called = false;
        wild = null;
      }
      room = next;
      if (!room) signature = stageKey = reactionKey = undefined;
      paint();
    }

    function showError(error) {
      if (!live() || error.name === "AbortError") return;
      if (error.status === 401 || error.status === 403) {
        blocked = true;
        scene?.dispose();
        scene = null;
        content.replaceChildren();
      }
      notice.textContent = error.message;
    }

    let writeVersion = 0;
    async function refresh() {
      if (!pending && !blocked) {
        const version = writeVersion;
        try {
          const result = await api("uno", undefined, abort.signal);
          if (live() && !pending && version === writeVersion) accept(result);
        } catch (error) {
          showError(error);
        }
      }
      if (live() && !blocked) timer = setTimeout(refresh, document.hidden ? 4000 : room ? 850 : 3000);
    }

    async function submit(action, payload = {}) {
      if (pending || blocked) return;
      pending = true;
      if (room) paint();
      writeVersion++;
      notice.textContent = "";
      try {
        const previous = room?.revision;
        const response = await api("uno", {action, ...payload}, abort.signal);
        if (!live()) return;
        accept(response);
        if (action === "play" && room?.revision !== previous && room?.move?.penalty) {
          notice.textContent = "Не прозвучало UNO. Две карты в руку.";
        }
      } catch (error) {
        showError(error);
      } finally {
        pending = false;
        if (live() && !blocked && room) paint();
      }
    }

    function play(id) {
      const card = room?.hand.find(item => item.id === id);
      if (!card || !room.playable.includes(card.id) || pending) return;
      if (!card.color) {
        wild = id;
        paint();
      } else submit("play", {card: id, called, revision: room.revision});
    }

    function click(event) {
      const button = event.target.closest("button[data-uno]");
      if (!button || blocked || button.disabled) return;
      const {uno, id, color, sticker} = button.dataset;
      if (uno === "card") {
        if (!lastSwipe || performance.now() - lastSwipe > 350) play(Number(id));
      } else if (uno === "color") {
        if (wild !== null) submit("play", {card: wild, color, called, revision: room.revision});
      } else if (uno === "call" || uno === "cancel") {
        if (uno === "call") called = !called;
        else wild = null;
        paint();
      } else if (uno === "copy") {
        const code = room.code;
        const showCode = () => { if (live()) notice.textContent = "Код стола · " + code; };
        if (navigator.clipboard) navigator.clipboard.writeText(code).then(
          () => { if (live()) notice.textContent = "Код скопирован"; }, showCode,
        );
        else showCode();
      } else if (uno === "draw") submit(uno, {revision: room.revision});
      else if (uno === "reaction") submit(uno, {sticker});
      else submit(uno);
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
    session.dispose = () => {
      abort.abort();
      clearTimeout(timer);
      scene?.dispose();
    };
    refresh();
  }

  function unmount() {
    active?.dispose();
    active = null;
  }

  window.NoraUno = {mount, unmount};
})();
