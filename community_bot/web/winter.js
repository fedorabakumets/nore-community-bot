'use strict';

window.NoraWinter = (() => {
  const words = window.NoraI18n.language === 'en' ? {
    ignite: 'Light the tree', visit: 'Courtyard', off: 'Turn off winter mode',
    garland: 'Change the garland lights', sound: 'Holiday music',
    title: 'Winter courtyard', countdown: 'Until New Year', newYear: 'Happy New Year!',
    zone: 'Moscow time', units: ['days', 'hrs', 'min', 'sec'],
    star: 'Light the star', snow: 'Shake the snow globe', gift: 'Open the gift',
    starOn: 'The northern lights are dancing over Nora.', starOff: 'The star is resting.',
    snowing: 'A snowstorm in a glass globe.',
    wish: 'May there always be room at your table for one more friend.',
  } : {
    ignite: 'Зажечь ёлочку', visit: 'Дворик', off: 'Выключить новогодний режим',
    garland: 'Переключить огоньки гирлянды', sound: 'Новогодняя музыка',
    title: 'Зимний дворик', countdown: 'До Нового года', newYear: 'С Новым годом!',
    zone: 'по Москве', units: ['дн', 'ч', 'мин', 'сек'],
    star: 'Зажечь звезду', snow: 'Встряхнуть снежный шар', gift: 'Открыть подарок',
    starOn: 'Над Норой зажглось северное сияние.', starOff: 'Звезда отдыхает.',
    snowing: 'В стеклянном шаре поднялась метель.',
    wish: 'Пусть за твоим столом всегда найдётся место ещё для одного друга.',
  };

  const moscowOffset = 3 * 3600000;
  const storage = 'nora-winter';
  const immersive = new Set(['staffchat', 'dot', 'poker', 'durak', 'barricade', 'dice', 'sea', 'mafia', 'rocket']);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;
  const icons = {
    tree: '<path d="M12 2 6 10h3l-5 7h16l-5-7h3L12 2Zm0 15v4"/>',
    sound: '<path d="M3 9v6h4l5 4V5L7 9H3Zm13 0a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10"/>',
    mute: '<path d="M3 9v6h4l5 4V5L7 9H3Zm13 1 5 5m0-5-5 5"/>',
    off: '<path d="M12 2v9M6.3 5a8 8 0 1 0 11.4 0"/>',
    star: '<path d="m12 2 2.8 6.2 6.7.7-5 4.5 1.4 6.6-5.9-3.3L6.1 20l1.4-6.6-5-4.5 6.7-.7L12 2Z"/>',
    snow: '<path d="M12 3v18M4 7l16 10M4 17 20 7M9 5l3 3 3-3m-6 14 3-3 3 3"/>',
    gift: '<path d="M3 8h18v4H3zM5 12v8h14v-8M12 8v12m0-12c-6 0-6-5-3-5 2 0 3 4 3 5Zm0 0c6 0 6-5 3-5-2 0-3 4-3 5Z"/>',
  };
  const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
  const button = (action, label, contents, extra = '') => '<button type="button" data-winter-action="' + action +
    '" aria-label="' + label + '" title="' + label + '"' + extra + '>' + contents + '</button>';
  const bulbs = '<span class="winter-bulbs" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>';
  const keepsakes = {shop:'gift', wallet:'gift', lk:'globe', pet:'globe', events:'star', community:'lantern'};

  let season, enabled = false, sound = true, palette = 0;
  let app, page, rail, courtyard, stage, clock, feedback, values, clockTimeout;
  let scene, scenePending = false, sceneFailed = false, onScreen = false;
  let aurora = false, gift = false, snowUntil = 0, snowTimer, effect;
  let audio, gain, loop, buffer, scorePending, mediaPaused = false;
  let loopStarted = 0, loopOffset = 0;

  function seasonAt(now = Date.now()) {
    const date = new Date(now + moscowOffset);
    const month = date.getUTCMonth();
    const day = date.getUTCDate();
    const year = date.getUTCFullYear();
    if (month === 11 || (month === 10 && day === 30)) return year;
    if (month === 0 && day < 15) return year - 1;
    return null;
  }

  function readSeason() {
    const next = seasonAt();
    if (next === season) return;
    season = next;
    let saved;
    try { saved = JSON.parse(localStorage.getItem(storage)); } catch {}
    enabled = Boolean(season && saved?.season === season && saved.enabled);
    sound = saved?.sound !== false;
    resetPlay();
  }

  function save() {
    try { localStorage.setItem(storage, JSON.stringify({season, enabled, sound})); } catch {}
  }

  function makeRail() {
    rail = document.createElement('div');
    rail.className = 'winter-rail';
    rail.dataset.noSwipe = '';
    rail.innerHTML =
      '<span class="winter-bulbs-off" aria-hidden="true"></span>' +
      button('garland', words.garland, '<span class="winter-keepsake" aria-hidden="true"></span>' + bulbs) +
      button('ignite', words.ignite, icon('tree') + '<span>' + words.ignite + '</span>') +
      button('visit', words.title, icon('tree') + '<span>' + words.visit + '</span>') +
      button('sound', words.sound, icon('sound'), ' aria-pressed="true"') +
      button('off', words.off, icon('off'));
  }

  function makeCourtyard() {
    courtyard = document.createElement('section');
    courtyard.id = 'winter-courtyard';
    courtyard.setAttribute('aria-labelledby', 'winter-title');
    courtyard.innerHTML =
      '<div class="winter-stage"><div class="winter-aurora" aria-hidden="true"></div><div class="winter-render" aria-hidden="true"></div>' +
      '<h3 id="winter-title" tabindex="-1">' + words.title + '</h3>' +
      button('sound', words.sound, icon('sound'), ' aria-pressed="true"') +
      button('star', words.star, icon('star'), ' aria-pressed="false"') +
      button('snow', words.snow, icon('snow')) +
      button('gift', words.gift, icon('gift'), ' aria-pressed="false"') + '</div>' +
      '<div class="winter-clock" aria-live="off"><div class="winter-clock-title"><b>' + words.countdown +
      '</b><span>' + words.zone + '</span></div><div class="winter-clock-digits">' +
      words.units.map(label => '<span><b>00</b><small>' + label + '</small></span>').join('') +
      '</div></div><p class="winter-message" role="status" hidden></p>';
    stage = courtyard.querySelector('.winter-stage');
    clock = courtyard.querySelector('.winter-clock');
    values = [...clock.querySelectorAll('.winter-clock-digits b')];
    feedback = courtyard.querySelector('.winter-message');
    visibility.observe(stage);
  }

  function updateClock() {
    clearTimeout(clockTimeout);
    if (!courtyard?.isConnected || document.hidden || mediaPaused || !enabled) return;
    const now = Date.now();
    const remaining = Math.max(0, Math.ceil((Date.UTC(season + 1, 0, 1) - moscowOffset - now) / 1000));
    clock.dataset.celebrating = String(remaining === 0);
    clock.querySelector('.winter-clock-title b').textContent = remaining ? words.countdown : words.newYear;
    const parts = [Math.floor(remaining / 86400), Math.floor(remaining / 3600) % 24,
      Math.floor(remaining / 60) % 60, remaining % 60];
    values.forEach((node, index) => {
      const value = String(parts[index]).padStart(2, '0');
      if (node.textContent !== value) node.textContent = value;
    });
    if (remaining) clockTimeout = setTimeout(updateClock, 1000 - now % 1000 + 12);
  }

  const visibility = new IntersectionObserver(entries => {
    onScreen = entries.at(-1).isIntersecting && Boolean(stage?.isConnected);
    syncScene();
  });

  function state() {
    return {palette, aurora, gift, snowUntil};
  }

  function syncScene() {
    const show = enabled && onScreen && stage?.isConnected && !document.hidden && !mediaPaused &&
      !document.querySelector('.nora-game-screen');
    if (scene) {
      if (show) scene.update(state());
      scene.setVisible(Boolean(show), motion.matches);
      return;
    }
    if (!show || scenePending || sceneFailed) return;
    scenePending = true;
    import('/winter-scene.js?v=1').then(module => {
      if (!enabled || !stage?.isConnected || !onScreen || document.hidden || mediaPaused) return;
      scene = module.createWinterScene(stage, () => {
        scene?.destroy();
        scene = null;
        sceneFailed = true;
      });
      if (!scene) sceneFailed = true;
      syncScene();
    }).catch(() => { sceneFailed = true; }).finally(() => { scenePending = false; });
  }

  function resetPlay() {
    effect?.cancel();
    clearTimeout(snowTimer);
    palette = 0;
    aurora = gift = false;
    snowUntil = 0;
    loopOffset = 0;
    sceneFailed = false;
    if (stage) {
      stage.removeAttribute('data-aurora');
      stage.removeAttribute('data-gift');
      stage.classList.remove('winter-shaking');
      for (const control of stage.querySelectorAll('[aria-pressed]:not([data-winter-action="sound"])')) {
        control.setAttribute('aria-pressed', 'false');
      }
      feedback.hidden = true;
      feedback.textContent = '';
    }
  }

  function syncAudio(gesture = false) {
    const playingMedia = window.NoraProfileTrack?.holdsAudio() ||
      [...document.querySelectorAll('audio,video')].some(media => !media.paused && !media.ended && !media.muted);
    const shouldPlay = enabled && sound && app?.isConnected && !immersive.has(page) && !document.hidden &&
      !mediaPaused && !document.body.classList.contains('intro-playing') &&
      !document.querySelector('.nora-game-screen') && !playingMedia;
    if (!shouldPlay) {
      if (loop) {
        loopOffset = enabled ? (loopOffset + audio.currentTime - loopStarted) % buffer.duration : 0;
        loop.stop();
        loop.disconnect();
        loop = null;
      }
      return;
    }
    if (gesture) {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      try {
        if (!audio) {
          audio = new Context();
          gain = audio.createGain();
          gain.gain.value = .14;
          gain.connect(audio.destination);
          audio.addEventListener('statechange', () => syncAudio());
        }
        if (audio.state !== 'running') void audio.resume().catch(() => {});
      } catch { return; }
    }
    if (audio?.state !== 'running' || loop) return;
    if (!buffer) {
      scorePending ||= Promise.resolve().then(buildScore).then(score => {
        buffer = score;
        syncAudio();
      }).catch(() => {}).finally(() => { scorePending = null; });
      return;
    }
    loop = audio.createBufferSource();
    loop.buffer = buffer;
    loop.loop = true;
    loop.connect(gain);
    loopStarted = audio.currentTime;
    loop.start(0, loopOffset);
  }

  // An original celesta waltz, rendered once so the background loop has no timers or network dependency.
  function buildScore() {
    const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const rate = 24000, beat = .56;
    const melody = [
      [76, 79, 81, 79], [74, 76, 79], [72, 76, 81, 84], [83, 79, 74],
      [76, 79, 84, 88], [86, 81, 77], [79, 83, 86, 83], [81, 77, 74],
      [76, 81, 84, 81], [74, 79, 83], [77, 81, 86, 89], [88, 84, 79],
      [84, 81, 76, 72], [77, 81, 84], [74, 77, 83, 86], [84, 79, 72],
    ];
    const chords = [
      [48, 55, 64], [47, 55, 62], [45, 52, 60], [43, 55, 62],
      [48, 55, 64], [41, 53, 60], [43, 55, 62], [50, 57, 65],
      [45, 52, 64], [47, 55, 62], [50, 57, 65], [48, 55, 64],
      [45, 52, 60], [41, 53, 60], [43, 55, 62], [48, 55, 64],
    ];
    const score = new Offline(1, Math.ceil(melody.length * 3 * beat * rate), rate);
    function tone(note, ratio, start, attack, length, volume) {
      const oscillator = score.createOscillator();
      const envelope = score.createGain();
      oscillator.frequency.value = 440 * Math.pow(2, (note - 69) / 12) * ratio;
      envelope.gain.setValueAtTime(.0001, start);
      envelope.gain.exponentialRampToValueAtTime(volume, start + attack);
      envelope.gain.exponentialRampToValueAtTime(.0001, start + length);
      oscillator.connect(envelope).connect(score.destination);
      oscillator.start(start);
      oscillator.stop(start + length);
    }
    melody.forEach((notes, bar) => {
      const start = bar * 3 * beat;
      notes.forEach((note, index) => {
        const offset = (notes.length === 4 ? [0, .75, 1.5, 2.25] : [0, 1, 2])[index] * beat;
        tone(note, 1, start + offset, .009, .45, .25);
        tone(note, 2.01, start + offset, .006, .32, .072);
        tone(note, 3.99, start + offset, .004, .17, .033);
        tone(note, 1, start + offset + .13, .016, .34, .024);
      });
      chords[bar].forEach((note, index) => {
        tone(note, 1, start + .06 + index * .035, .16, 1.47, index ? .085 : .13);
        tone(note + 12, 1, start + .63 + index * .14, .015, .53, .047);
      });
    });
    return score.startRendering();
  }

  function reflect() {
    const active = Boolean(app && enabled);
    const visible = Boolean(app && season && !immersive.has(page) && (page === 'home' || active));
    root.toggleAttribute('data-nora-winter', active && !immersive.has(page));
    if (visible) {
      if (!rail) makeRail();
      if (rail.parentElement !== app) app.prepend(rail);
      rail.dataset.lit = String(active);
      rail.dataset.palette = String(palette);
      rail.dataset.keepsake = keepsakes[page] || '';
    } else rail?.remove();

    const slot = active && app.querySelector('[data-winter-slot]');
    if (slot) {
      if (!courtyard) makeCourtyard();
      if (courtyard.parentElement !== slot) slot.append(courtyard);
    } else {
      courtyard?.remove();
      onScreen = false;
      scene?.destroy();
      scene = null;
    }
    for (const control of app?.querySelectorAll('[data-winter-action="sound"]') || []) {
      if (control.getAttribute('aria-pressed') === String(sound)) continue;
      control.setAttribute('aria-pressed', String(sound));
      control.innerHTML = icon(sound ? 'sound' : 'mute');
    }
    updateClock();
    syncScene();
    syncAudio();
  }

  function mount(container, route) {
    app = container;
    page = route;
    readSeason();
    reflect();
  }

  function visit() {
    if (page !== 'home') {
      goToTab('home', undefined, false, {after: visit});
      return;
    }
    courtyard?.querySelector('h3').focus({preventScroll: true});
    courtyard?.scrollIntoView({behavior: motion.matches ? 'instant' : 'smooth', block: 'center'});
  }

  function sparkle(control) {
    if (motion.matches || typeof control.animate !== 'function') return;
    effect?.cancel();
    effect = control.animate([
      {filter:'brightness(1)'},
      {filter:'brightness(1.6)', offset:.25},
      {filter:'brightness(1)'},
    ], {duration:650, easing:'ease-out'});
  }

  document.addEventListener('click', event => {
    const control = event.target.closest('button[data-winter-action]');
    if (!control || !app?.contains(control)) return;
    const action = control.dataset.winterAction;
    if (action === 'ignite' || action === 'off') {
      enabled = action === 'ignite';
      if (!enabled) resetPlay();
      save();
      reflect();
      if (enabled) {
        sparkle(rail.querySelector('[data-winter-action="garland"]'));
        syncAudio(true);
        visit();
      } else rail.querySelector('[data-winter-action="ignite"]').focus({preventScroll:true});
    } else if (action === 'sound') {
      sound = !sound;
      save();
      reflect();
      syncAudio(true);
    } else if (action === 'visit') {
      visit();
    } else if (action === 'garland') {
      palette = (palette + 1) % 3;
      rail.dataset.palette = String(palette);
      sparkle(control);
      syncScene();
    } else {
      if (action === 'star') {
        aurora = !aurora;
        stage.toggleAttribute('data-aurora', aurora);
        control.setAttribute('aria-pressed', String(aurora));
        feedback.textContent = aurora ? words.starOn : words.starOff;
      } else if (action === 'snow') {
        snowUntil = performance.now() + 2200;
        clearTimeout(snowTimer);
        stage.classList.remove('winter-shaking');
        void stage.offsetWidth;
        stage.classList.add('winter-shaking');
        snowTimer = setTimeout(() => {
          stage.classList.remove('winter-shaking');
          syncScene();
        }, 2200);
        feedback.textContent = words.snowing;
      } else if (action === 'gift') {
        gift = !gift;
        stage.toggleAttribute('data-gift', gift);
        control.setAttribute('aria-pressed', String(gift));
        feedback.textContent = gift ? words.wish : '';
      }
      feedback.hidden = !feedback.textContent;
      sparkle(control);
      syncScene();
    }
    window.NoraLogo?.impact('light');
  });

  // When coming back with lights saved, the WebView still needs a fresh gesture for audio.
  document.addEventListener('click', event => {
    if (event.isTrusted && !event.target.closest('[data-winter-action="sound"],[data-winter-action="off"]') &&
        !event.target.closest('audio,video,[data-track-toggle],[data-music-play],[data-mini-toggle]')) syncAudio(true);
  });
  for (const event of ['play', 'pause', 'ended', 'volumechange']) {
    document.addEventListener(event, () => syncAudio(), true);
  }
  new MutationObserver(records => {
    const gameChanged = records.some(record => [...record.addedNodes, ...record.removedNodes]
      .some(node => node.classList?.contains('nora-game-screen')));
    if (gameChanged) { syncScene(); syncAudio(); }
  }).observe(document.body, {childList: true});
  document.addEventListener('visibilitychange', () => mount(app, page));
  motion.addEventListener?.('change', syncScene);
  window.addEventListener('pagehide', () => { mediaPaused = true; reflect(); });
  window.addEventListener('pageshow', () => { mediaPaused = false; mount(app, page); });
  return {mount, syncAudio};
})();
