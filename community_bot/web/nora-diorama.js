import { score } from './nora-score.js';
import { makeArena } from './nora-diorama-scene.js';

const key = 'nora-diorama-v1';
const fmt = new Intl.NumberFormat('ru', { notation: 'compact', maximumFractionDigits: 1 });
const maxHP = wave => Math.round((23 + wave * 2) * 1.18 ** (wave - 1) * (wave % 5 === 0 ? 2 : 1));
const loot = wave => Math.round(6 * 1.22 ** (wave - 1));
const price = level => Math.round(14 * 1.24 ** (level - 1));
const damage = level => Math.round(4 * 1.24 ** (level - 1));
const skills = [
  { title: 'Вспышка', charge: 25, power: 4 },
  { title: 'Разлом', charge: 50, power: 9 },
  { title: 'Метеор', charge: 100, power: 20 },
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
  const state = { wave: 1, best: 0, gold: 0, weapon: 1, charge: 0, hp: maxHP(1), music: true, sound: true, haptic: true, farm: false };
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
      <header class="diorama-header">
        <button type="button" data-action="close" aria-label="Назад">‹</button>
        <h1 id="diorama-title">Грибная поляна</h1>
        <div class="diorama-settings">
          <button type="button" data-action="music" aria-label="Музыка">♫</button>
          <button type="button" data-action="sound" aria-label="Звуки боя">♪</button>
          <button type="button" data-action="haptic" aria-label="Вибрация">≋</button>
        </div>
      </header>
      <section class="diorama-fight" aria-label="Бой">
        <div class="diorama-enemy"><strong></strong><progress class="diorama-hp" aria-label="Здоровье врага"></progress><small></small></div>
        <button type="button" class="diorama-stage" aria-label="Атаковать"></button>
        <output class="diorama-hit" aria-hidden="true"></output>
        <p class="diorama-hint">Коснись арены, чтобы ударить</p>
      </section>
      <section class="diorama-controls" aria-label="Улучшения и навыки">
        <div class="diorama-stats"><span>Заряд <strong class="diorama-charge"></strong></span><span>Янтарь <strong class="diorama-gold"></strong></span></div>
        <div class="diorama-skills">${skills.map((skill, i) => `<button type="button" data-skill="${i}">${skill.title}<small>${skill.charge} ⚡</small></button>`).join('')}</div>
        <button type="button" data-action="upgrade"></button>
        <button type="button" data-action="farm"></button>
        <p class="diorama-status" role="status">${offline ? 'Питомец принёс янтарь: +' + fmt.format(offline) : ''}</p>
      </section>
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
  let beat = 0;
  let poison = 0;
  let guardUntil = 0;
  let parried = -1;
  let resolved = -1;
  const biome = () => Math.floor((state.wave - 1) / 5) % 3;
  const names = ['Янтарная роща','Лунный перевал','Сад углей'];
  function unlockAudio() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio || !(state.sound || state.music)) return;
    try {
      audio ??= new Audio();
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
    get('.diorama-enemy small').textContent = `Волна ${state.wave}` +
      (boss ? ` · ${Math.max(0, 25 - Math.floor((Date.now() - bossStarted) / 1000))} с` : '');
    get('.diorama-charge').textContent = state.charge + '%';
    get('.diorama-gold').textContent = fmt.format(state.gold);
    dialog.querySelectorAll('[data-skill]').forEach((button, i) => {
      button.disabled = state.charge < skills[i].charge;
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
    poison = 0;
    parried = resolved = -1;
    guardUntil = 0;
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
    get('.diorama-hint').textContent = ready ? 'Сейчас! Тап для парирования' : incoming ? 'Страж замахивается…' : boss ? 'Следи за замахом стража' : 'Тап — удар и заряд навыков';
    if (boss && phase >= 3900 && resolved !== cycle) {
      resolved = cycle;
      if (parried !== cycle) {
        state.charge = Math.max(0,state.charge-15);
        status.textContent = 'Удар стража · −15 заряда';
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
          status.textContent = 'Страж побеждён. Путь открыт!';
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

  stage.addEventListener('click', () => {
    const {cycle,phase} = rhythm();
    if (state.wave%5 === 0 && parried !== cycle && phase >= 2400 && phase < 3900) {
      if (phase < 3100) guardUntil = Date.now()+600;
      else if (Date.now() >= guardUntil) {
        parried = cycle;
        state.charge = Math.min(100,state.charge+25);
        status.textContent = 'Парирование · +25 заряда';
        attack('critical',damage(state.weapon)*4);
        updateCue();
        return;
      }
    }
    const critical = Math.random() < .14;
    state.charge = Math.min(100, state.charge + 5);
    attack(critical ? 'critical' : 'tap', damage(state.weapon) * (critical ? 2 : 1));
  });
  dialog.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const skill = skills[button.dataset.skill];
    if (skill && state.charge >= skill.charge) {
      state.charge -= skill.charge;
      if (button.dataset.skill === '1') poison = 4;
      attack('skill', damage(state.weapon) * skill.power);
      status.textContent = ['Вспышка · быстрый удар','Разлом · ещё четыре тика урона','Метеор · мощный удар'][button.dataset.skill];
    }
    switch (button.dataset.action) {
      case 'close': dialog.close(); return;
      case 'music': state.music = !state.music; unlockAudio(); break;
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
      bossStarted += elapsed;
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
    updateCue();
    if (state.music && audio?.state === 'running') score(audio,beat++,biome(),state.wave%5 === 0);
  }, 225);
  const timer = setInterval(() => {
    if (document.hidden) return;
    if (!state.farm && state.wave % 5 === 0 && Date.now() - bossStarted >= 25000) {
      state.farm = true;
      state.wave = Math.max(1, state.best);
      state.hp = maxHP(state.wave);
      status.textContent = 'Питомец фармит предыдущую волну. Улучши оружие и попробуй снова.';
      save();
      render();
      return;
    }
    const burn = poison > 0 ? damage(state.weapon) : 0;
    poison = Math.max(0,poison-1);
    attack('auto', burn + Math.max(1, Math.floor(damage(state.weapon) / 2)));
  }, 1250);
  dialog.addEventListener('close', () => {
    clearInterval(timer);
    clearInterval(pulse);
    lifecycle.abort();
    arena?.dispose();
    if (audio) void audio.close().catch(() => {});
    save();
    dialog.remove();
  }, { once: true });
  render();
  save();
  dialog.showModal();
}
