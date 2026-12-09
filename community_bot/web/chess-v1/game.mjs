import { Chessboard, INPUT_EVENT_TYPE as I } from './board.mjs';
import { Chess } from './rules.mjs';

const CAPTION = { w:'Белые', b:'Чёрные' };
const START = 'https://t.me/nora_community_bot?startapp=nora_chess_';
const VALUES = {p:1,n:3,b:3,r:5,q:9,k:0};
let dialog;

export function open({api, tg, code, noOnline = false}) {
  if (dialog?.open) {
    if (code && !noOnline) dialog.noraOpenCode?.(code);
    return;
  }
  const panel = document.createElement('dialog');
  panel.className = 'nch';
  panel.setAttribute('aria-labelledby', 'nch-title');
  panel.innerHTML = `
    <div class="nch-main">
      <div class="nch-top"><div><span class="nch-brand">НОРА / ИГРЫ</span><h2 id="nch-title">Шахматы</h2></div>
        <div class="nch-controls">
          <button type="button" class="nch-icon" data-do="sound" aria-label="Звук" aria-pressed="false" hidden>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 9h4l5-4v14l-5-4H3z"/><path class="nch-sound-on" d="M16 9a5 5 0 0 1 0 6m2.8-8.6a8 8 0 0 1 0 11.2"/>
              <path class="nch-sound-off" d="m16 10 5 5m0-5-5 5"/>
            </svg></button>
          <button type="button" class="nch-icon" data-do="close" aria-label="Закрыть">×</button></div></div>
      <div class="nch-label"><span data-mode>ПАРТИЯ</span><span class="nch-turn" role="status" data-turn></span></div>
      <div class="nch-seats" data-seats hidden>
        <div class="nch-seat" data-seat="top"><div><small></small><strong></strong></div><time></time></div>
        <div class="nch-seat" data-seat="bottom"><div><small></small><strong></strong></div><time></time></div>
      </div>
      <div class="nch-stage"><div class="nch-board" aria-label="Шахматная доска"></div>
        <div class="nch-promote" hidden><span>Во что превратить пешку?</span><div>
          <button data-promote="q" aria-label="Ферзь">♛</button><button data-promote="r" aria-label="Ладья">♜</button>
          <button data-promote="b" aria-label="Слон">♝</button><button data-promote="n" aria-label="Конь">♞</button>
          </div><button class="nch-cancel" data-do="cancel-promote">Отмена</button></div></div>
      <div class="nch-history" data-history aria-label="История ходов">Ходы появятся здесь</div>
      <p class="nch-message" role="status" data-message hidden></p>
      <label class="nch-time-choice" data-time-choice>Время на игрока
        <select data-minutes aria-label="Время на игрока">
          <option value="0">Без таймера</option><option value="3">3 минуты</option>
          <option value="5">5 минут</option><option value="10">10 минут</option><option value="15">15 минут</option>
        </select>
      </label>
      <div class="nch-actions">
        <button class="nch-primary" data-do="online">Играть с другом</button>
        <button class="nch-primary" data-do="join" hidden>Сесть за чёрных</button>
        <button class="nch-primary" data-do="friends" hidden>Позвать друга из Норы</button>
        <button data-do="share" hidden>Отправить в чат</button>
        <button data-do="cpu">С компьютером</button><button data-do="local">На одном экране</button>
        <button data-do="reset" hidden>Новая партия</button><button data-do="resign" hidden>Сдаться</button>
        <button data-do="menu" hidden>Режимы игры</button>
      </div>
      <section class="nch-friends" data-friends hidden aria-label="Друзья из Норы">
        <div class="nch-friends-top"><b>Позвать друга</b><button type="button" data-do="friends-close" aria-label="Закрыть список друзей">×</button></div>
        <div data-friend-list></div>
      </section>
      <details class="nch-credit"><summary>Об игре</summary>Классические шахматы без ставок.
        В партии с таймером время идёт только у того, чей ход. Кто не успел, проигрывает. Фигуры
        <a href="https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces/Standard" target="_blank" rel="noopener noreferrer">Cburnett и Rfc1394, Wikimedia Commons</a>
        (<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 3.0</a>).
        Доска <a href="/chess-v1/LICENSE-board.txt" target="_blank" rel="noopener noreferrer">cm-chessboard (MIT)</a>,
        правила <a href="/chess-v1/LICENSE-rules.txt" target="_blank" rel="noopener noreferrer">chess.js (BSD-2-Clause)</a>.
      </details>
    </div>`;
  document.body.append(panel);
  dialog = panel;
  panel.showModal();
  const $ = sel => panel.querySelector(sel);
  const surface = $('.nch-board');
  const audio = window.NoraCardGameAudio?.channel('chess');
  const soundButton = $('[data-do="sound"]');
  function showSound() {
    soundButton.hidden = !audio?.available;
    soundButton.setAttribute('aria-pressed', String(Boolean(audio?.enabled)));
    soundButton.title = audio?.enabled ? 'Выключить звук' : 'Включить звук';
  }
  showSound();
  audio?.bindLifecycle(panel,tg);
  const board = new Chessboard(surface, {
    position: new Chess().fen(), assetsUrl:'/chess-v1/',
    style:{cssClass:'default',animationDuration:matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 185},
  });
  let game = new Chess(), room, mode = 'menu', epoch = 0, closed = false, orientation = 'w';
  let waiting = false, pendingPromotion = null, pollTimer, cpuTimer, last = null, abort = null, armedResign = false;

  let minutes = 0, clockSampleAt = 0, localClock, localEnd = null;
  let clockTimer, loadingCode;
  const other = side => side === 'w' ? 'b' : 'w';
  const displayClock = ms => {
    const seconds = Math.max(0, Math.ceil(ms / 1000));
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  };

  function clockStatus() {
    const clock = mode === 'online' ? room?.clock : localClock;
    if (!clock) return null;
    const left = {w:clock.w,b:clock.b};
    if (clock.active) left[clock.active] = Math.max(0, left[clock.active] - (performance.now() - clockSampleAt));
    return {left, active:clock.active};
  }

  function tickClock() {
    if (closed || document.hidden || !minutes) return;
    const clock = clockStatus();
    if (!clock) return;
    for (const [slot, side] of [['top',other(orientation)],['bottom',orientation]]) {
      const time = $(`[data-seat="${slot}"] time`);
      const label = displayClock(clock.left[side]);
      if (time.textContent !== label) time.textContent = label;
      time.classList.toggle('nch-low', clock.left[side] <= 15000);
    }
    if (mode !== 'online' && clock.active && clock.left[clock.active] <= 0 && !localEnd) {
      localEnd = {reason:'timeout',winner:other(clock.active)};
      localClock = {...clock.left,active:null};
      pendingPromotion = null;
      $('.nch-promote').hidden = true;
      clearTimeout(cpuTimer);
      playCue(null, true);
      render();
    }
  }

  function renderSeats(online, active, over) {
    const seats = $('[data-seats]');
    seats.hidden = mode === 'menu' || (online && !room);
    if (seats.hidden) return;
    for (const [slot, side] of [['top',other(orientation)],['bottom',orientation]]) {
      const seat = $(`[data-seat="${slot}"]`);
      const playing = !over && active === side && (!online || room.ready);
      seat.dataset.active = String(playing);
      seat.querySelector('small').textContent = CAPTION[side] + (playing ? ' · Ход' : '');
      seat.querySelector('strong').textContent = online
        ? (room.color === side ? 'Ты' : room.players?.[side] || (side === 'b' ? 'Ждём соперника' : CAPTION[side]))
        : mode === 'cpu' ? (side === 'w' ? 'Ты' : 'Компьютер') : CAPTION[side];
      seat.querySelector('time').hidden = !minutes;
    }
    tickClock();
  }

  function showMessage(message = '') {
    $('[data-message]').textContent = message;
    $('[data-message]').hidden = !message;
  }
  const action = (name, show, label) => {
    const button = $('[data-do="' + name + '"]');
    button.hidden = !show;
    button.disabled = waiting;
    if (label) button.textContent = label;
  };
  function render() {
    const end = room?.end || localEnd;
    const over = end || game.isGameOver();
    const online = mode === 'online';
    const color = game.turn();
    let turn = 'Выбери режим';
    if (online && !room) turn = 'Загружаем партию…';
    else if (room?.end?.reason === 'cancel') turn = 'Приглашение отменено';
    else if (end?.winner || game.isCheckmate()) {
      const winner = end?.winner ?? (color === 'w' ? 'b':'w');
      turn = CAPTION[winner] + ' победили';
      if (end?.reason === 'timeout') turn += ' · время вышло';
      else if (game.isCheckmate()) turn += ' · мат';
    } else if (over) turn = game.isStalemate() ? 'Ничья · пат' : 'Ничья';
    else if (online && !room.color) turn = 'Приглашение в партию';
    else if (online && !room.ready) turn = 'Ждём соперника';
    else if (mode === 'cpu' && color === 'b') turn = 'Компьютер думает…';
    else if (mode !== 'menu') {
      turn = online ? (room.color === color ? 'Твой ход' : 'Ход соперника')
        : mode === 'cpu' ? 'Твой ход' : 'Ходят ' + CAPTION[color].toLowerCase();
      if (game.isCheck()) turn += ' · шах';
    }
    if ($('[data-turn]').textContent !== turn) $('[data-turn]').textContent = turn;
    $('[data-time-choice]').hidden = mode !== 'menu';
    renderSeats(online, color, over);
    $('[data-mode]').textContent = online ? (room?.color ? 'ТЫ ЗА ' + (room.color === 'w' ? 'БЕЛЫХ':'ЧЁРНЫХ') : 'ОНЛАЙН')
      : mode === 'cpu' ? 'ТРЕНИРОВКА' : mode === 'local' ? 'ВДВОЁМ' : 'БЕЗ СТАВОК';
    const history = game.history();
    const historyEl = $('[data-history]');
    historyEl.textContent = history.length ? history.map((san, i) => (i % 2 === 0 ? (1 + i/2) + '. ' : '') + san).join('   ') : 'Ходы появятся здесь';
    historyEl.scrollLeft = historyEl.scrollWidth;
    action('online', mode === 'menu' && !noOnline);
    action('cpu', mode === 'menu');
    action('local', mode === 'menu');
    action('join', online && !!room && !room.color && !over);
    action('share', online && !!room?.color && !room.ready && !over);
    action('friends', online && !!room?.color && !room.ready && !over);
    if (!online || !room?.color || room.ready || over) $('[data-friends]').hidden = true;
    action('reset', mode === 'cpu' || mode === 'local');
    action('resign', online && !!room?.color && !over, armedResign ? 'Подтвердить' : room?.ready ? 'Сдаться' : 'Отменить приглашение');
    action('menu', mode !== 'menu');
  }

  function marks(choices = []) {
    const target = new Set(choices.map(m => m.to));
    for (const cell of surface.querySelectorAll('.square[data-square]')) {
      const square = cell.dataset.square;
      cell.classList.toggle('nch-target', target.has(square));
      cell.classList.toggle('nch-last', !!last && (last.from === square || last.to === square));
    }
  }

  function draw(animate = true) {
    if (closed) return;
    void board.setPosition(game.fen(), animate).then(() => { if (!closed) marks(); });
    marks();
    render();
  }

  function clearAsync() {
    clearTimeout(pollTimer);
    clearTimeout(cpuTimer);
    abort?.abort();
    abort = null;
  }

  function switchMode(next) {
    audio?.stop();
    epoch++;
    clearAsync();
    room = null;
    mode = next;
    game = new Chess();
    localEnd = null;
    loadingCode = null;
    $('[data-friends]').hidden = true;
    minutes = (next === 'cpu' || next === 'local') ? Number($('[data-minutes]').value) : 0;
    clockSampleAt = performance.now();
    localClock = minutes ? {w:minutes * 60000,b:minutes * 60000,active:'w'} : null;
    last = pendingPromotion = null;
    waiting = armedResign = false;
    $('.nch-promote').hidden = true;
    showMessage();
    orient('w');
    draw(false);
  }

  function orient(color) {
    if (orientation === color) return;
    orientation = color;
    // The library serializes orientation and piece animations in one queue.
    void board.setOrientation(color, false);
  }

  function playCue(move, ended = false) {
    if (ended) void audio?.play('chessEnd');
    else if (move) void audio?.play(game.isCheck() ? 'chessCheck' : move.captured ? 'chessCapture' : 'chessMove');
  }

  function update(snapshot, animate = true) {
    if (!snapshot) return;
    if (room && snapshot.version < room.version) return;
    if (room?.id === snapshot.id && room.version === snapshot.version && room.ready === snapshot.ready &&
        room.color === snapshot.color && JSON.stringify(room.players) === JSON.stringify(snapshot.players)) {
      room.clock = snapshot.clock;
      clockSampleAt = performance.now();
      tickClock();
      return;
    }
    armedResign = false;
    const previous = room;
    room = snapshot;
    minutes = snapshot.minutes || 0;
    clockSampleAt = performance.now();
    const rebuilt = new Chess();
    let played = null;
    for (const san of snapshot.history) played = rebuilt.move(san, {strict:true});
    game = rebuilt;
    last = played;
    orient(snapshot.color || 'w');
    draw(animate);
    // Initial/resumed snapshots and repeated polls are silent; only new authoritative events play.
    if (previous?.id === snapshot.id) {
      const newMove = snapshot.history.length > previous.history.length;
      const newEnd = !previous.end && snapshot.end && snapshot.end.reason !== 'cancel';
      if (newEnd || newMove) playCue(newMove ? played : null, Boolean(newEnd));
    }
  }

  function poll(after = 1700) {
    clearTimeout(pollTimer);
    if (closed || document.hidden || !room?.color || room.end || waiting) return;
    const now = epoch, id = room.id;
    pollTimer = setTimeout(async () => {
      abort = new AbortController();
      try {
        const response = await api('chess/' + id, undefined, abort.signal);
        if (!closed && now === epoch && !waiting) update(response);
      } catch (e) {
        if (closed || now !== epoch || abort?.signal.aborted) return;
        if (e.status === 401 || e.status === 403 || e.status === 404) {
          showMessage(e.message);
          return;
        }
      }
      if (!closed && now === epoch) poll();
    }, after);
  }

  async function remote(path, body, accept) {
    if (waiting || closed) return;
    const now = epoch;
    waiting = true;
    clearTimeout(pollTimer);
    abort?.abort();
    abort = null;
    render();
    showMessage();
    try {
      const result = await api(path, body);
      if (!closed && now === epoch) accept(result);
    } catch (e) {
      if (!closed && now === epoch) showMessage(e.message);
    } finally {
      if (!closed && now === epoch) {
        waiting = false;
        draw(false);
        poll();
      }
    }
  }

  function canMove() {
    if (mode === 'menu' || game.isGameOver() || localEnd || pendingPromotion || waiting) return false;
    if (mode !== 'online' && localClock && clockStatus().left[game.turn()] <= 0) { tickClock(); return false; }
    if (mode === 'online') return !!room?.ready && !room.end && room.color === game.turn();
    return mode !== 'cpu' || game.turn() === 'w';
  }

  function cpu() {
    const now = epoch;
    clearTimeout(cpuTimer);
    if (mode !== 'cpu' || game.turn() !== 'b' || game.isGameOver() || localEnd) return;
    cpuTimer = setTimeout(() => {
      if (closed || now !== epoch || localEnd) return;
      tickClock();
      if (localEnd) return;
      const candidates = game.moves({verbose:true});
      const scored = candidates.map(move => {
        game.move(move);
        const replyCapture = Math.max(0, ...game.moves({verbose:true}).map(m => VALUES[m.captured] || 0));
        const score = (game.isCheckmate() ? 200 : 0) + (VALUES[move.captured] || 0) * 2
          + (move.promotion ? 8 : 0) - replyCapture + Math.random() * 1.4;
        game.undo();
        return [score, move];
      }).sort((a,b) => b[0] - a[0]);
      if (scored.length) {
        last = game.move(scored[0][1]);
        switchLocalClock();
        playCue(last, game.isGameOver());
        draw();
      }
    }, 300);
  }

  function switchLocalClock() {
    if (!localClock) return;
    localClock = {...clockStatus().left,active:game.isGameOver() ? null : game.turn()};
    clockSampleAt = performance.now();
  }

  function play(move) {
    if (mode === 'online') {
      const base = room.version;
      // Use the same legal-rules engine optimistically; restore authoritative state on failure.
      last = game.move(move);
      draw();
      const original = room;
      void remote('chess/' + room.id, {action:'move',version:base,...move}, update).then(() => {
        if (closed || room !== original || mode !== 'online') return;
        room = null;
        update(original, false);
        poll(40);
      });
    } else {
      last = game.move(move);
      switchLocalClock();
      playCue(last, game.isGameOver());
      draw();
      cpu();
    }
  }

  board.enableMoveInput(event => {
    if (event.type === I.moveInputStarted) {
      if (!canMove()) return false;
      const moves = game.moves({square:event.square,verbose:true});
      marks(moves);
      return moves.length > 0;
    }
    if (event.type === I.validateMoveInput) {
      if (!canMove()) return false;
      const from = event.squareFrom, to = event.squareTo;
      const moves = game.moves({square:from,verbose:true}).filter(m => m.to === to);
      if (!moves.length) return false;
      if (moves[0].promotion) {
        pendingPromotion = {from,to};
        $('.nch-promote').hidden = false;
        $('.nch-promote button').focus();
        return false;
      }
      // Let the SVG board complete its tap/drag animation first; then sync the full FEN.
      queueMicrotask(() => { if (!closed && canMove()) play({from,to}); });
      return true;
    }
    if (event.type === I.moveInputFinished || event.type === I.moveInputCanceled) marks();
    return true;
  });

  function onVisibility() {
    if (document.hidden) {
      clearTimeout(pollTimer);
    } else {
      tickClock();
      poll(20);
    }
  }
  document.addEventListener('visibilitychange', onVisibility);
  clockTimer = setInterval(tickClock, 200);
  panel.addEventListener('close', () => {
    closed = true;
    audio?.close();
    clearAsync();
    clearInterval(clockTimer);
    document.removeEventListener('visibilitychange', onVisibility);
    board.destroy();
    panel.remove();
    if (dialog === panel) dialog = null;
  });
  async function friends() {
    const now = epoch, id = room?.id;
    const holder = $('[data-friends]'), list = $('[data-friend-list]');
    holder.hidden = false;
    list.textContent = 'Загружаем друзей…';
    holder.scrollIntoView({block:'nearest'});
    holder.querySelector('button').focus();
    try {
      const result = await api('friends');
      if (closed || now !== epoch || holder.hidden || room?.id !== id) return;
      const available = (result.friends || []).filter(p => p.available !== false);
      list.replaceChildren();
      for (const p of available) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.friend = p.id;
        button.textContent = p.name || 'Друг';
        list.append(button);
      }
      if (!available.length) list.textContent = 'Нет доступных друзей. Можешь отправить ссылку в чат.';
    } catch (e) {
      if (!closed && now === epoch) list.textContent = e.message || 'Не удалось загрузить друзей.';
    }
  }

  function loadCode(id) {
    if (room?.id === id || loadingCode === id) return;
    switchMode('online');
    loadingCode = id;
    const now = epoch;
    void remote('chess/' + id, undefined, r => update(r, false)).then(() => {
      if (closed || now !== epoch) return;
      loadingCode = null;
      if (!room) { mode='menu'; render(); }
    });
  }
  panel.noraOpenCode = loadCode;

  panel.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.friend && room && !waiting) {
      const id = room.id;
      const epochAtSend = epoch;
      button.disabled = true;
      void api('chess/' + id + '/invite', {user_id:Number(button.dataset.friend)}).then(() => {
        if (closed || epochAtSend !== epoch) return;
        $('[data-friends]').hidden = true;
        $('[data-do="friends"]').focus();
        showMessage('Приглашение отправлено.');
      }).catch(e => {
        if (closed || epochAtSend !== epoch) return;
        button.disabled = false;
        showMessage(e.message);
      });
      return;
    }
    if (button.dataset.promote && pendingPromotion) {
      const move = {...pendingPromotion,promotion:button.dataset.promote};
      pendingPromotion = null;
      $('.nch-promote').hidden = true;
      if (canMove()) play(move);
      return;
    }
    switch (button.dataset.do) {
      case 'close': panel.close(); break;
      case 'sound': audio?.toggle(); showSound(); break;
      case 'cancel-promote': pendingPromotion = null; $('.nch-promote').hidden = true; break;
      case 'menu': switchMode('menu'); break;
      case 'cpu': switchMode('cpu'); break;
      case 'local': switchMode('local'); break;
      case 'reset': switchMode(mode); break;
      case 'online':
        switchMode('online');
        void remote('chess', {minutes:Number($('[data-minutes]').value)}, r => update(r.room, false)).then(() => { if (!closed && mode === 'online' && !room) { mode='menu'; render(); } });
        break;
      case 'join': if (room) void remote('chess/' + room.id, {action:'join'}, update); break;
      case 'resign':
        if (!room) break;
        if (!armedResign) {
          armedResign = true;
          showMessage(room.ready ? 'Нажми ещё раз, чтобы закончить партию.' : 'Нажми ещё раз, чтобы закрыть приглашение.');
          render();
        } else void remote('chess/' + room.id, {action:'resign'}, update);
        break;
      case 'friends': void friends(); break;
      case 'friends-close': $('[data-friends]').hidden = true; $('[data-do="friends"]').focus(); break;
      case 'share': if (room) {
        const link = START + room.id;
        const caption = 'Сыграем в шахматы в Норе?' + (room.minutes ? ' ' + room.minutes + ' мин на игрока.' : '');
        const share = 'https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent(caption);
        try {
          if (tg?.openTelegramLink) tg.openTelegramLink(share);
          else window.open(share,'_blank','noopener');
        } catch { showMessage(link); }
      } break;
    }
  });
  if (code && !noOnline) loadCode(code);
  else render();
}
