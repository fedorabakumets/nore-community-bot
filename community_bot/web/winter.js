'use strict';

window.NoraWinter = (() => {
  const words = window.NoraI18n.language === 'en' ? {
    ignite: 'Turn on winter mode', visit: 'Courtyard', off: 'Turn off winter mode',
    garland: 'Change the garland lights', sound: 'Holiday music',
    title: 'Winter courtyard', countdown: 'Until New Year', newYear: 'Happy New Year!',
    zone: 'Moscow time', units: ['days', 'hrs', 'min', 'sec'],
    star: 'Light the star', snow: 'Shake the snow globe', gift: 'Open the gift',
    starOn: 'The northern lights are dancing over Nora.', starOff: 'The star is resting.',
    snowing: 'A snowstorm in a glass globe.',
    wish: 'May there always be room at your table for one more friend.',
  } : {
    ignite: 'Включить новогодний режим', visit: 'Дворик', off: 'Выключить новогодний режим',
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
  const reported = new Set();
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
  let app, page, rail, courtyard, stage, clock, feedback, values, clockTimeout, snowfall;
  let scene, scenePending = false, sceneFailed = false, onScreen = false;
  let aurora = false, gift = false, snowUntil = 0, snowTimer, effect;
  let audio, audioUnlocked = false, mediaPaused = false;
  let songStarted = false, songFinished = false, playPending = false, audioFrame = 0, audioEpoch = 0, fadeStart = 0, fadeOut = false;
  let audioContext, gain;
  const songVolume = .28, fadeSeconds = 1.8;
  const ornamentTargets = [
    '.home-shortcut', '.home-community-grid > button', '.home-meetup .primary',
    '.community-launch-tile',
    '.event-detail .primary', '#app[data-screen="events"] :is(.category-card, .card.empty, [data-event-create])',
    '.tg-profile-action',
    '.game-shortcut', '.desktop-world-entry',
  ].join(',');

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
    reported.clear();
    let saved;
    try { saved = JSON.parse(localStorage.getItem(storage)); } catch {}
    enabled = Boolean(season && saved?.season === season && saved.enabled);
    sound = saved?.sound !== false;
    resetSong();
    songStarted = songFinished = Boolean(enabled && saved?.songStarted);
    resetPlay();
  }

  function save() {
    try { localStorage.setItem(storage, JSON.stringify({season, enabled, sound, songStarted})); } catch {}
  }

  function makeRail() {
    rail = document.createElement('div');
    rail.className = 'winter-rail';
    rail.dataset.noSwipe = '';
    rail.innerHTML =
      button('garland', words.garland, '<span class="winter-keepsake" aria-hidden="true"></span>' + bulbs) +
      button('toggle', words.ignite, '<span class="winter-switch" aria-hidden="true"><i class="winter-switch-stars">✦ ·</i><i class="winter-switch-orb"></i></span>', ' role="switch" aria-checked="false"') +
      button('visit', words.title, icon('tree') + '<span>' + words.visit + '</span>') +
      button('sound', words.sound, icon('sound'), ' aria-pressed="true"');
  }

  function makeCourtyard() {
    courtyard = document.createElement('section');
    courtyard.id = 'winter-courtyard';
    courtyard.setAttribute('aria-label', words.title);
    courtyard.tabIndex = -1;
    courtyard.innerHTML =
      '<div class="winter-stage"><div class="winter-aurora" aria-hidden="true"></div><div class="winter-render" aria-hidden="true"></div>' +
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
    import('/winter-scene.js?v=2').then(module => {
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

  function setVolume(value) {
    value = Math.max(0, Math.min(songVolume, value));
    if (gain) gain.gain.value = value;
    else if (audio) audio.volume = value;
  }

  function cancelFade() {
    cancelAnimationFrame(audioFrame);
    audioFrame = 0;
    fadeOut = false;
  }

  function resetSong() {
    ++audioEpoch;
    cancelFade();
    if (audio) { audio.pause(); audio.currentTime = 0; }
    setVolume(0);
    playPending = songStarted = songFinished = false;
  }

  function animateVolume() {
    cancelFade();
    fadeStart = performance.now();
    const tick = now => {
      if (!audio || audio.paused || audio.ended || fadeOut) { audioFrame = 0; return; }
      const elapsed = Math.max(0, (now - fadeStart) / 1000);
      const remaining = Number.isFinite(audio.duration) ? Math.max(0, audio.duration - audio.currentTime) : Infinity;
      setVolume(songVolume * Math.min(1, elapsed / fadeSeconds, remaining / fadeSeconds));
      audioFrame = requestAnimationFrame(tick);
    };
    audioFrame = requestAnimationFrame(tick);
  }

  function stopSong(smooth = false) {
    if (!audio || audio.paused) { cancelFade(); return; }
    if (!smooth) { cancelFade(); audio.pause(); setVolume(0); return; }
    if (fadeOut) return;
    cancelFade();
    fadeOut = true;
    const start = performance.now(), volume = gain ? gain.gain.value : audio.volume;
    const tick = now => {
      const remaining = Math.max(0, 1 - (now - start) / 600);
      setVolume(volume * remaining);
      if (remaining > 0) audioFrame = requestAnimationFrame(tick);
      else { audio.pause(); cancelFade(); }
    };
    audioFrame = requestAnimationFrame(tick);
  }

  function syncAudio(gesture = false) {
    const playingMedia = window.NoraProfileTrack?.holdsAudio() ||
      [...document.querySelectorAll('audio,video')].some(media => !media.paused && !media.ended && !media.muted);
    const shouldPlay = enabled && sound && app?.isConnected && !immersive.has(page) && !document.hidden &&
      !mediaPaused && !document.body.classList.contains('intro-playing') &&
      !document.querySelector('.nora-game-screen') && !playingMedia;
    if (!shouldPlay) {
      stopSong(!document.hidden && !mediaPaused && !playingMedia && !immersive.has(page) && (!enabled || !sound));
      return;
    }
    if (songFinished || playPending || (!gesture && !audioUnlocked)) return;
    if (!audio) {
      audio = new Audio('/winter-theme.mp3?v=1');
      audio.loop = false;
      audio.preload = 'metadata';
      audio.addEventListener('ended', () => { songFinished = true; cancelFade(); setVolume(0); });
    }
    if (gesture && !audioContext) {
      try {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (Context) {
          audioContext = new Context();
          const source = audioContext.createMediaElementSource(audio);
          gain = audioContext.createGain();
          gain.gain.value = 0;
          source.connect(gain); gain.connect(audioContext.destination);
          audio.volume = 1;
        }
      } catch { gain = null; }
    }
    if (gesture && audioContext?.state === 'suspended') void audioContext.resume().catch(() => {});
    if (!audio.paused) { if (fadeOut) animateVolume(); return; }
    if (!songStarted && audio.currentTime > 0) audio.currentTime = 0;
    setVolume(0);
    const epoch = audioEpoch;
    playPending = true;
    audioUnlocked = true;
    audio.play().then(() => {
      if (epoch !== audioEpoch) return;
      playPending = false;
      if (!enabled || !sound || document.hidden || mediaPaused) { stopSong(); return; }
      songStarted = true;
      save();
      animateVolume();
    }).catch(error => {
      if (epoch !== audioEpoch) return;
      playPending = false;
      if (error.name !== 'AbortError') audioUnlocked = false;
    });
  }

  function decorate(element) {
    for (const target of element.querySelectorAll(ornamentTargets)) {
      if (target.dataset.winterTrim !== undefined) continue;
      target.dataset.winterTrim = getComputedStyle(target).position === 'static' ? 'relative' : '';
      const trim = document.createElement('span');
      trim.className = 'winter-trim-lights';
      trim.setAttribute('aria-hidden', 'true');
      trim.innerHTML = '<i></i><i></i><i></i><i></i><i></i>';
      target.insertBefore(trim, target.children.length > 1 ? target.lastElementChild : null);
    }
  }

  function syncSnowfall(themed) {
    const visible = themed && !document.hidden && !mediaPaused && !document.querySelector('.nora-game-screen');
    if (visible && !snowfall) {
      snowfall = document.createElement('div');
      snowfall.className = 'winter-snowfall';
      snowfall.setAttribute('aria-hidden', 'true');
      for (let index = 0; index < 12; index++) {
        const flake = document.createElement('i');
        flake.style.setProperty('--left', `${2 + index * 8.5}%`);
        flake.style.setProperty('--size', `${26 + (index * 13) % 30}px`);
        flake.style.setProperty('--time', `${10 + (index * 3) % 8}s`);
        flake.style.setProperty('--delay', `${-1.3 * index - .7}s`);
        flake.style.setProperty('--drift', `${index % 2 ? 32 : -32}px`);
        flake.style.setProperty('--angle', `${index % 2 ? 140 : -140}deg`);
        flake.style.setProperty('--rest', `${7 + (index * 19) % 82}%`);
        snowfall.append(flake);
      }
      document.body.prepend(snowfall);
    }
    if (snowfall) snowfall.hidden = !visible;
  }

  function reflect() {
    const active = Boolean(app && enabled);
    const themed = active && !immersive.has(page);
    const showRail = Boolean(app && season && (page === 'home' || (themed && page !== 'lk')));
    syncSnowfall(themed);
    if (root.hasAttribute('data-nora-winter') !== themed) {
      root.toggleAttribute('data-nora-winter', themed);
      applyProfileTheme(data?.profile);
    }
    if (themed) decorate(app);
    else for (const target of app?.querySelectorAll('[data-winter-trim]') || []) {
      target.querySelector(':scope > .winter-trim-lights')?.remove();
      delete target.dataset.winterTrim;
    }
    if (showRail) {
      if (!rail) makeRail();
      if (rail.parentElement !== app) app.prepend(rail);
      rail.dataset.lit = String(active);
      const toggle = rail.querySelector('[data-winter-action="toggle"]');
      toggle.setAttribute('aria-checked', String(active));
      toggle.setAttribute('aria-label', active ? words.off : words.ignite);
      toggle.title = active ? words.off : words.ignite;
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
    courtyard?.focus({preventScroll: true});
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

  function reportAction(action) {
    if (reported.has(action)) return;
    reported.add(action);
    void api('winter/interact', {action}, undefined, true).then(result => {
      if (!result.awarded) return;
      void window.NoraLiveNotices?.poll();
      void refresh();
    }).catch(error => {
      reported.delete(action);
      toast(error.message);
    });
  }

  document.addEventListener('click', event => {
    const control = event.target.closest('button[data-winter-action]');
    if (!control || !app?.contains(control)) return;
    const action = control.dataset.winterAction;
    if (action === 'toggle') {
      enabled = !enabled;
      if (enabled) resetSong();
      else resetPlay();
      save();
      reflect();
      if (enabled) {
        sparkle(rail.querySelector('[data-winter-action="garland"]'));
        syncAudio(true);
        visit();
      } else { songStarted = songFinished = true; save(); control.focus({preventScroll:true}); }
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
      reportAction(action);
      sparkle(control);
      syncScene();
    }
    window.NoraLogo?.impact('light');
  });

  // When coming back with lights saved, the WebView still needs a fresh gesture for audio.
  document.addEventListener('click', event => {
    if (enabled && event.isTrusted && !event.target.closest('[data-winter-action="sound"],[data-winter-action="toggle"]') &&
        !event.target.closest('audio,video,[data-track-toggle],[data-music-play],[data-mini-toggle]')) syncAudio(true);
  });
  for (const event of ['play', 'pause', 'ended', 'volumechange']) {
    document.addEventListener(event, () => syncAudio(), true);
  }
  new MutationObserver(records => {
    const gameChanged = records.some(record => [...record.addedNodes, ...record.removedNodes]
      .some(node => node.classList?.contains('nora-game-screen')));
    if (gameChanged) { syncScene(); syncAudio(); syncSnowfall(root.hasAttribute('data-nora-winter')); }
  }).observe(document.body, {childList: true});
  document.addEventListener('visibilitychange', () => mount(app, page));
  motion.addEventListener?.('change', syncScene);
  window.addEventListener('pagehide', () => { mediaPaused = true; reflect(); });
  window.addEventListener('pageshow', () => { mediaPaused = false; mount(app, page); });
  return {mount, syncAudio};
})();
