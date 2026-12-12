/* A short pet visit with a shortcut to its screen. No polling, game state or canvas. */
window.NoraPetRoam = (() => {
  const anchors = {
    home:'button[data-home-filter],button[data-home-chat],button.home-feed-post',
    community:'button.community-launch-tile,button[data-community-metric],button.community-next-meeting',
    lk:'button[data-tab="pet"],button[data-tab="wallet"],button[data-lk-settings],button[data-lk-reputation]',
  };
  const supported = new Set(['fox','cat','dog','dragon','raccoon']);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const between = (lo, hi) => lo + Math.random() * (hi - lo);
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  let screen, pet, openPet, timer = null, walk = null, readyAt = 0, last, uid, reunion;
  const isEligible = () => Object.hasOwn(anchors,screen) && pet?.enabled === true &&
    !pet.sleeping && !pet.expedition_until && supported.has(pet.species) && !document.hidden &&
    !motion.matches && typeof Element.prototype.animate === 'function' && typeof window.NoraPetSticker === 'function';

  function stopWalk() {
    if (!walk) return;
    const active = walk;
    walk = null;
    clearTimeout(active.deadline);
    clearTimeout(active.openTimer);
    active.root.remove();
    active.animation?.cancel();
  }

  function cancel() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    stopWalk();
  }

  function schedule(delay) {
    if (timer !== null || walk || !isEligible()) return;
    timer = setTimeout(visit, Math.max(delay, readyAt - Date.now(), 0));
  }

  function blocked() {
    return document.body.classList.contains('intro-playing') ||
      !!document.querySelector('dialog[open],.nora-game-screen,#app[inert]');
  }

  function route(app, width, height, size) {
    const dock = document.querySelector('#nav');
    const dockRect = dock?.getBoundingClientRect();
    const visibleBtn = (el, nav) => {
      if (el.closest('[hidden],[inert]') || el.disabled || el.getAttribute('aria-disabled') === 'true') return null;
      const r = el.getBoundingClientRect();
      if (r.width < 28 || r.height < 30 || r.top < size + 22 || r.bottom > height - 10 ||
          r.left < 0 || r.right > width) return null;
      if (!nav && dockRect && dockRect.top > 0 && dockRect.top < height && r.bottom > dockRect.top - 8) return null;
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 20));
      if (!hit || !el.contains(hit)) return null;
      return {el, rect:r, nav, key: el.dataset.tab || el.dataset.homeFilter || el.dataset.launch || el.dataset.communityMetric || el.className};
    };
    const pool = [...app.querySelectorAll(anchors[screen])].map(el=>visibleBtn(el,false)).filter(Boolean);
    const dockButtons = [...(dock?.querySelectorAll('button[data-tab]') || [])].map(el=>visibleBtn(el,true)).filter(Boolean);
    const available = pool.length && (!dockButtons.length || Math.random() > .33) ? pool : dockButtons;
    if (!available.length) return null;
    const different = available.filter(x => x.key !== last);
    const candidates = different.length ? different : available;
    const target = candidates[Math.floor(Math.random() * candidates.length)];
    last = target.key;
    const r = target.rect;
    const x = clamp(r.left + r.width * between(.34,.66) - size / 2, 5, width - size - 5);
    const y = r.top - size - 2;
    let direction = Math.random() > .5 ? 1 : -1;
    if (x < size * 1.5) direction = -1;
    if (x > width - size * 2.5) direction = 1;
    const startX = clamp(x - direction * between(52,106), -size, width);
    const exitX = clamp(x + direction * between(45,99), -size, width);
    return {x,y,startX,exitX,direction,target:target.el};
  }

  async function visit() {
    timer = null;
    if (!isEligible()) return;
    const app = document.querySelector('#app');
    const width = document.documentElement.clientWidth;
    const height = Math.min(innerHeight, window.visualViewport?.height || innerHeight);
    const size = width >= 600 ? 58 : 48;
    const path = !blocked() && app?.dataset.screen === screen && route(app,width,height,size);
    if (!path) { schedule(between(4000,7500)); return; }
    readyAt = Date.now() + between(22000,36000);

    const root = document.createElement('div');
    root.className = 'pc-sticker pet-roam';
    root.dataset.species = pet.species;
    if (reunion) root.dataset.forestReturn = 'true';
    const sprite = document.createElement('button');
    sprite.type = 'button';
    sprite.setAttribute('aria-label', reunion
      ? (window.NoraI18n?.language === 'en' ? 'Greet your pet' : 'Встретить питомца')
      : window.NoraI18n?.t('Питомец') || 'Питомец');
    sprite.disabled = true;
    sprite.className = 'pet-roam-sprite';
    sprite.style.width = size + 'px';
    sprite.style.height = size + 'px';
    sprite.style.setProperty('--pet-face', path.direction);
    sprite.innerHTML = window.NoraPetSticker(pet.species);
    root.append(sprite);
    document.body.append(root);
    const active = walk = {root,animation:null,target:path.target,deadline:setTimeout(interrupt, 8000),openTimer:null};
    sprite.addEventListener('click', () => {
      if (walk !== active || root.dataset.gait !== 'peek' || !isEligible() || blocked()) return;
      const heart = document.createElement('span');
      heart.className = 'pet-roam-heart';
      heart.setAttribute('aria-hidden','true');
      heart.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-8.3-5.2-9.4-10C1.4 6 7.3 2.8 12 7c4.7-4.2 10.6-1 9.4 4-1.1 4.8-9.4 10-9.4 10Z"/></svg>';
      sprite.append(heart);
      sprite.style.transform = getComputedStyle(sprite).transform;
      root.dataset.gait = 'tap';
      sprite.disabled = true;
      clearTimeout(active.deadline);
      active.openTimer = setTimeout(() => {
        if (walk !== active) return;
        const canOpen = isEligible() && !blocked();
        stopWalk();
        if (canOpen) openPet?.();
        schedule(0);
      }, 300);
      active.animation?.cancel();
    });

    const frame = (x,y,opacity) => ({transform:`translate3d(${x}px,${y}px,0)`,opacity});
    const {x,y,startX,exitX} = path;
    const step = async (mode, frames, duration, easing) => {
      if (walk !== active || !active.target.isConnected || blocked()) return false;
      root.dataset.gait = mode;
      sprite.disabled = mode !== 'peek';
      const previous = active.animation;
      active.animation = sprite.animate(frames,{duration,easing,fill:'forwards'});
      previous?.cancel();
      try { await active.animation.finished; } catch (_) { return false; }
      return walk === active;
    };
    try {
      if (!await step('walk',[frame(startX,y+12,0),{...frame(startX+(x-startX)*.27,y+4,1),offset:.27},frame(x,y,1)],between(620,880),'linear')) return;
      const rest = reunion ? [frame(x,y,1),frame(x,y,1)]
        : [frame(x,y,1),{...frame(x,y-2,1),offset:.44},frame(x,y,1)];
      if (!await step('peek',rest,reunion ? 5500 : between(3800,5500),'ease-in-out')) return;
      await step('walk',[frame(x,y,1),{...frame(x+(exitX-x)*.66,y+2,1),offset:.66},frame(exitX,y+10,0)],between(640,950),'linear');
    } finally { if (walk === active && active.openTimer === null) { stopWalk(); schedule(0); } }
  }

  function sync(next, companion, onOpen, nextUid) {
    const pending = !!window.NoraPetSendoff?.pending(companion,nextUid);
    if (pending && !reunion) readyAt = 0;
    const change = uid !== nextUid || pending !== reunion || next !== screen || companion?.species !== pet?.species || companion?.created_at !== pet?.created_at;
    screen = next;
    uid = nextUid;
    reunion = pending;
    pet = companion;
    openPet = onOpen;
    if (change || !isEligible()) cancel();
    else if (walk && !walk.target.isConnected) interrupt();
    if (isEligible()) schedule(reunion ? 2000 : between(5000,9000));
  }

  function interrupt() {
    if (walk) { stopWalk(); schedule(0); }
  }
  function recheck() {
    cancel();
    schedule(between(4000,7500));
  }
  document.addEventListener('visibilitychange', recheck);
  motion.addEventListener?.('change', recheck);
  document.addEventListener('pointerdown', event => {
    if (!walk?.root.contains(event.target)) interrupt();
  }, {capture:true,passive:true});
  document.addEventListener('scroll', interrupt, {capture:true,passive:true});
  window.addEventListener('resize', interrupt, {passive:true});
  window.visualViewport?.addEventListener('resize', interrupt, {passive:true});
  return {sync};
})();
