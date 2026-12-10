import { score } from './nora-score.js?v=3';
import { makeArena } from './nora-diorama-scene.js?v=3';

const key = 'nora-diorama-v1';
const fmt = new Intl.NumberFormat('ru', { notation: 'compact', maximumFractionDigits: 1 });
const maxHP = wave => Math.round((23 + wave * 2) * 1.18 ** (wave - 1) * (wave % 5 === 0 ? 2 : 1));
const loot = wave => Math.round(6 * 1.22 ** (wave - 1));
const price = level => Math.round(14 * 1.24 ** (level - 1));
const damage = level => Math.round(4 * 1.24 ** (level - 1));
const relics = [
  { title: 'Клык', description: 'Усиливает каждый пятый удар' },
  { title: 'Искра', description: 'Усиливает выброс и ускоряет заряд' },
  { title: 'Эхо', description: 'Усиливает атаки спутника, пока ты отдыхаешь' },
];
const sounds = {
  tap: [[0, 245, 128, .075, .047, 'sine']],
  critical: [[0, 470, 160, .09, .055, 'triangle'], [.023, 940, 630, .078, .019, 'sine']],
  skill: [[0, 320, 130, .17, .044, 'triangle'], [.045, 570, 890, .14, .033, 'sine']],
  victory: [[0, 523, 523, .16, .055, 'triangle'], [.087, 659, 659, .19, .05, 'triangle'],
    [.174, 784, 784, .23, .047, 'triangle'], [.27, 1047, 1047, .27, .034, 'sine']],
};

export function openDiorama(options = {}) {
  const { storage = localStorage, telegram = window.Telegram?.WebApp, profile = 'solo' } = options;
  const saveKey = key + ':' + profile;
  const previous = document.querySelector('.diorama');
  if (previous?.open) return;
  const state = { wave: 1, best: 0, gold: 0, weapon: 1, charge: 0, hp: maxHP(1), relics: [0,0,0], relicPoints: 0, music: true, sound: true, haptic: true, farm: false };
  try { Object.assign(state, JSON.parse(storage.getItem(saveKey))); } catch { /* Storage may be unavailable. */ }
  const offline = state.best && state.saved
    ? Math.floor(Math.min(14400, Math.max(0, (Date.now() - state.saved) / 1000)) * loot(state.best) / 25)
    : 0;
  state.gold += offline;

  const dialog = document.createElement('dialog');
  dialog.className = 'diorama';
  dialog.setAttribute('aria-labelledby', 'diorama-title');
  dialog.innerHTML = `
    <div class="diorama-inner">
      <button type="button" class="diorama-stage" aria-label="Атаковать"></button>
      <header class="diorama-header">
        <button type="button" data-action="close" aria-label="Назад">‹</button>
        <div><h1 id="diorama-title">Грибная поляна</h1><small class="diorama-wave"></small></div>
        <button type="button" data-action="settings" aria-label="Настройки">⚙</button>
      </header>
      <div class="diorama-enemy"><strong></strong><progress class="diorama-hp" aria-label="Здоровье врага"></progress><small></small></div>
      <output class="diorama-hit" aria-hidden="true"></output>
      <p class="diorama-status" role="status"></p>
      <footer class="diorama-controls">
        <button type="button" data-action="satchel" aria-label="Реликвии"><span>◇</span><small>Реликвии</small></button>
        <button type="button" data-action="burst" aria-label="Выброс"><span>✦</span><small>Выброс</small></button>
        <span class="diorama-wallet"><span>◆</span><small class="diorama-gold"></small></span>
      </footer>
      <div class="diorama-overlay" hidden>
        <section class="diorama-sheet" aria-labelledby="diorama-sheet-title">
          <div class="diorama-sheet-header"><h2 id="diorama-sheet-title"></h2><button type="button" data-action="resume" aria-label="Продолжить бой">×</button></div>
          <div class="diorama-inventory">
            <p class="diorama-points"></p>
            <div class="diorama-relics">${relics.map((relic,i)=>`<button type="button" data-relic="${i}"><strong>${relic.title}</strong><small>${relic.description}</small><b></b></button>`).join('')}</div>
            <button type="button" data-action="upgrade"></button>
            <button type="button" data-action="farm"></button>
          </div>
          <div class="diorama-settings">
            <button type="button" data-action="music" aria-label="Музыка">Музыка</button>
            <button type="button" data-action="sound" aria-label="Звуки боя">Звуки боя</button>
            <button type="button" data-action="haptic" aria-label="Вибрация">Вибрация</button>
          </div>
        </section>
      </div>
    </div>`;
  document.body.append(dialog);

  const get = selector => dialog.querySelector(selector);
  const action = name => get(`[data-action="${name}"]`);
  const hp = get('.diorama-hp');
  const status = get('.diorama-status');
  const hit = get('.diorama-hit');
  const stage = get('.diorama-stage');
  let arena;
  try { arena = makeArena(stage); } catch { stage.classList.add('diorama-stage-fallback'); }

  let audio;
  let musicBus;
  let beat = 0;
  let combo = 0;
  let panelStarted = null;
  let noticeTimeout;
  let gesture;
  let burstGesture = false;
  const overlay = get('.diorama-overlay');
  const requestedFullscreen = !telegram?.isFullscreen && Boolean(telegram?.requestFullscreen);
  function safeInsets() {
    const inset = telegram?.contentSafeAreaInset;
    dialog.style.setProperty('--diorama-safe-top', `${inset?.top || 0}px`);
    dialog.style.setProperty('--diorama-safe-bottom', `${inset?.bottom || 0}px`);
  }
  try {
    telegram?.expand?.();
    if (requestedFullscreen) telegram.requestFullscreen();
    telegram?.onEvent?.('contentSafeAreaChanged',safeInsets);
    safeInsets();
  } catch { /* Older clients can still use the full viewport. */ }
  function announce(message) {
    status.textContent = message;
    clearTimeout(noticeTimeout);
    noticeTimeout = setTimeout(() => { status.textContent = ''; }, 2000);
  }
  function panel(mode) {
    if (mode) {
      panelStarted = Date.now();
      overlay.hidden = false;
      stage.inert = true;
      get('.diorama-header').inert = true;
      get('.diorama-controls').inert = true;
      get('.diorama-inventory').hidden = mode === 'settings';
      get('.diorama-settings').hidden = mode !== 'settings';
      get('#diorama-sheet-title').textContent = mode === 'settings' ? 'Настройки' : 'Реликвии';
      action('resume').focus({preventScroll:true});
    } else {
      bossStarted += Date.now() - panelStarted;
      panelStarted = null;
      overlay.hidden = true;
      stage.inert = false;
      get('.diorama-header').inert = false;
      get('.diorama-controls').inert = false;
      stage.focus({preventScroll:true});
    }
  }
  let parried = -1;
  let resolved = -1;
  const biome = () => Math.floor((state.wave - 1) / 5) % 3;
  const names = ['Янтарная роща','Лунный перевал','Сад углей'];
  function unlockAudio() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio || !(state.sound || state.music)) return;
    try {
      if (!audio) {
        audio = new Audio();
        musicBus = audio.createGain();
        musicBus.gain.value = state.music ? .75 : 0;
        musicBus.connect(audio.destination);
      }
      if (audio.state !== 'running') void audio.resume().catch(() => {});
    } catch { /* Audio may be unavailable. */ }
  }
  dialog.addEventListener('click', unlockAudio, true);
  let hitAnimation;
  let bossStarted = Date.now();
  let hiddenAt = null;
  const lifecycle = new AbortController();
  function save() {
    try { storage.setItem(saveKey, JSON.stringify({ ...state, saved: Date.now() })); } catch { /* Play can continue without persistence. */ }
  }
  function feedback(kind) {
    if (state.haptic && kind !== 'tap') {
      try { telegram?.HapticFeedback?.impactOccurred(kind === 'skill' ? 'medium' : 'light'); } catch { /* Older clients may lack haptics. */ }
    }
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!state.sound || !Audio) return;
    try {
      audio ??= new Audio();
      if (audio.state !== 'running') void audio.resume().catch(() => {});
      const now = audio.currentTime;
      for (const [delay, from, to, duration, volume, type] of sounds[kind]) {
        const start = now + delay;
        const tone = audio.createOscillator();
        const envelope = audio.createGain();
        tone.type = type;
        tone.frequency.setValueAtTime(from, start);
        tone.frequency.exponentialRampToValueAtTime(to, start + duration);
        envelope.gain.setValueAtTime(.001, start);
        envelope.gain.exponentialRampToValueAtTime(volume, start + .008);
        envelope.gain.exponentialRampToValueAtTime(.001, start + duration);
        tone.connect(envelope).connect(audio.destination);
        tone.start(start);
        tone.stop(start + duration);
      }
    } catch { /* Audio availability varies by client. */ }
  }
  function render() {
    const boss = state.wave % 5 === 0;
    get('#diorama-title').textContent = names[biome()];
    dialog.dataset.biome = biome();
    get('.diorama-enemy strong').textContent = boss ? ['Грибной страж','Лунный хранитель','Угольный король'][biome()] : ['Мятный слизень','Дух тумана','Огневик'][biome()];
    action('music').setAttribute('aria-pressed',state.music);
    hp.max = maxHP(state.wave);
    hp.value = state.hp;
    get('.diorama-wave').textContent = `Волна ${state.wave}`;
    get('.diorama-enemy small').textContent = boss ? `${Math.max(0, 25 - Math.floor((Date.now() - bossStarted) / 1000))} с` : '';
    get('.diorama-gold').textContent = fmt.format(state.gold);
    action('burst').disabled = state.charge < 100;
    action('burst').style.setProperty('--charge',state.charge+'%');
    action('satchel').classList.toggle('has-loot',state.relicPoints > 0);
    get('.diorama-points').textContent = `Осколки стражей · ${fmt.format(state.relicPoints)}`;
    dialog.querySelectorAll('[data-relic]').forEach((button,i)=>{
      button.disabled = state.relicPoints === 0;
      button.querySelector('b').textContent = 'Ур. '+state.relics[i];
    });
    action('upgrade').disabled = state.gold < price(state.weapon);
    action('upgrade').textContent = `Оружие · ур. ${state.weapon}  ↑  ${fmt.format(price(state.weapon))}`;
    action('farm').disabled = state.best < 1;
    action('farm').textContent = state.farm ? 'Продолжить поход' : 'Фармить пройденную волну';
    action('sound').setAttribute('aria-pressed', state.sound);
    action('haptic').setAttribute('aria-pressed', state.haptic);
    arena?.wave(state.wave, state.weapon);
  }
  function resetEncounter() {
    bossStarted = Date.now();
    combo = 0;
    parried = resolved = -1;

    updateCue();
  }
  function rhythm() {
    const elapsed = Math.max(0,Date.now()-bossStarted);
    return { cycle:Math.floor(elapsed/4800), phase:elapsed%4800 };
  }
  function updateCue() {
    const {cycle,phase} = rhythm();
    const boss = state.wave%5 === 0;
    const incoming = boss && parried !== cycle && phase >= 2400 && phase < 3900;
    const ready = incoming && phase >= 3100;
    dialog.dataset.cue = ready ? 'parry' : incoming ? 'windup' : '';
    arena?.cue(dialog.dataset.cue);
    if (boss && phase >= 3900 && resolved !== cycle) {
      resolved = cycle;
      if (parried !== cycle) {
        state.charge = Math.max(0,state.charge-15);
        combo = 0;
        arena?.hit('enemy');
        render();
        save();
      }
    }
  }
  function attack(kind, power) {
    const manual = kind !== 'auto';
    if (manual) {
      feedback(kind);
      hit.textContent = '−' + fmt.format(power);
      hitAnimation?.cancel();
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        hitAnimation = hit.animate([{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-28px)' }], 400);
      }
    }
    arena?.hit(kind);
    state.hp -= power;
    if (state.hp <= 0) {
      const boss = state.wave % 5 === 0;
      state.gold += loot(state.wave) * (boss ? 3 : 1);
      if (!state.farm) {
        if (boss) {
          state.relicPoints++;
          announce('+1 осколок стража');
          if (manual) feedback('victory');
        }
        state.best = Math.max(state.best, state.wave);
        state.wave++;
      }
      state.hp = maxHP(state.wave);
      resetEncounter();
    }
    save();
    render();
  }

  function burst() {
    if (state.charge < 100) return;
    state.charge = 0;
    attack('skill', damage(state.weapon) * (12 + 3*state.relics[1]));
  }
  stage.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    unlockAudio();
    burstGesture = false;
    gesture = {id:event.pointerId, y:event.clientY, start:performance.now()};
  });
  stage.addEventListener('pointercancel', () => { gesture = null; });
  stage.addEventListener('pointerup', event => {
    if (gesture?.id !== event.pointerId) return;
    const chargedGesture = gesture.y-event.clientY > 38 || performance.now()-gesture.start > 420;
    gesture = null;
    if (chargedGesture && state.charge === 100) {
      burstGesture = true;
      burst();
    }
  });
  stage.addEventListener('click', event => {
    if (event.detail > 0 && burstGesture) return;
    const {cycle,phase} = rhythm();
    if (state.wave%5 === 0 && parried !== cycle && phase >= 3100 && phase < 3900) {
      parried = cycle;
      state.charge = Math.min(100,state.charge+35);
      announce('Парирование');
      attack('critical',damage(state.weapon)*5);
      updateCue();
      return;
    }
    const critical = ++combo % 5 === 0;
    state.charge = Math.min(100,state.charge+7+Math.min(8,state.relics[1]));
    attack(critical ? 'critical' : 'tap', damage(state.weapon) * (critical ? 2+state.relics[0] : 1));
  });
  dialog.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-relic') && state.relicPoints > 0) {
      state.relicPoints--;
      state.relics[Number(button.dataset.relic)]++;
      feedback('skill');
      save();
      render();
      return;
    }
    switch (button.dataset.action) {
      case 'burst': burst(); return;
      case 'settings': panel('settings'); return;
      case 'satchel': panel('satchel'); return;
      case 'resume': panel(null); return;
      case 'close': dialog.close(); return;
      case 'music':
        state.music = !state.music;
        unlockAudio();
        musicBus?.gain.setTargetAtTime(state.music ? .75 : 0,audio.currentTime,.045);
        break;
      case 'sound': state.sound = !state.sound; break;
      case 'haptic': state.haptic = !state.haptic; break;
      case 'upgrade':
        if (state.gold < price(state.weapon)) return;
        state.gold -= price(state.weapon);
        state.weapon++;
        feedback('skill');
        break;
      case 'farm':
        state.farm = !state.farm;
        state.wave = state.farm ? Math.max(1, state.best - (state.best % 5 === 0 ? 1 : 0)) : state.best + 1;
        state.hp = maxHP(state.wave);
        resetEncounter();
        status.textContent = '';
        break;
      default: return;
    }
    save();
    render();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      save();
    } else if (hiddenAt !== null) {
      const elapsed = Date.now() - hiddenAt;
      if (panelStarted === null) bossStarted += elapsed;
      const haul = state.best ? Math.floor(Math.min(14400, elapsed / 1000) * loot(state.best) / 25) : 0;
      state.gold += haul;
      if (haul) status.textContent = 'Питомец принёс янтарь: +' + fmt.format(haul);
      hiddenAt = null;
      save();
      render();
    }
  }, { signal: lifecycle.signal });
  const pulse = setInterval(() => {
    if (document.hidden) return;
    if (panelStarted === null) updateCue();
    if (state.music && audio?.state === 'running') score(audio,musicBus,beat++,biome(),state.wave%5 === 0);
  }, 225);
  const timer = setInterval(() => {
    if (document.hidden || panelStarted !== null) return;
    if (!state.farm && state.wave % 5 === 0 && Date.now() - bossStarted >= 25000) {
      state.farm = true;
      state.wave = Math.max(1, state.best);
      state.hp = maxHP(state.wave);
      resetEncounter();
      announce('Спутник собирает янтарь');
      save();
      render();
      return;
    }
    attack('auto', Math.max(1, Math.floor(damage(state.weapon) * (.5 + state.relics[2]*.3))));
  }, 1250);
  dialog.addEventListener('close', () => {
    clearInterval(timer);
    clearInterval(pulse);
    clearTimeout(noticeTimeout);
    telegram?.offEvent?.('contentSafeAreaChanged',safeInsets);
    try { if (requestedFullscreen && telegram?.isFullscreen) telegram.exitFullscreen?.(); } catch { /* Host handles closing. */ }
    lifecycle.abort();
    arena?.dispose();
    if (audio) void audio.close().catch(() => {});
    save();
    dialog.remove();
  }, { once: true });
  render();
  save();
  dialog.showModal();
  if (offline) announce('+'+fmt.format(offline)+' янтаря за время отдыха');
}
