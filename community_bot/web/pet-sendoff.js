/* A client-only sendoff. The expedition is already committed before this opens. */
window.NoraPetSendoff = (() => {
  const crossings = [2400, 4600, 6800];
  const finishAt = 8000, duration = 10000, jumpTime = 740;
  const obstacles = [
    '<ellipse cx="22" cy="25" rx="20" ry="6" fill="#6ba8be"/><path d="M12 24h17m-11 3h7" stroke="#d2e7ef" stroke-linecap="round"/>',
    '<path d="m6 27 5-12 13-7 11 8 4 11z" fill="#848982"/><path d="m11 15 13-7 11 8-13-3z" fill="#b9b8a5"/>',
    '<path d="m6 26 31-9m-17 5 5-10m4 8 6 6" fill="none" stroke="#b48368" stroke-width="4" stroke-linecap="round"/>',
  ];
  const forest = '<svg viewBox="0 0 360 172" preserveAspectRatio="none" aria-hidden="true"><circle cx="266" cy="45" r="20" fill="#f3ce9f" opacity=".8"/><path d="M0 104Q75 51 142 100q63-62 137-18 44-39 81 7v83H0" fill="#2c4d49"/><path d="M0 120q63-29 113-7t123 1q80-38 124 1v57H0" fill="#355b50"/><path d="M0 144q73-3 130 0t230-1v29H0" fill="#524739"/><path d="m17 142 10-25 10 25m273 0 13-31 13 31m-325 1 4-14 6 14" fill="#5b7760"/><path d="M0 147h360" stroke="#c7a77b" opacity=".68" stroke-width="2"/></svg>';
  const bush = '<svg viewBox="0 0 58 47" aria-hidden="true"><path d="M3 43q-4-10 7-15-1-12 13-13 9-14 22-4 9 6 6 17 10 4 4 15z" fill="#527762"/><path d="m18 38 3-10m11 9 6-14" stroke="#81a484" stroke-linecap="round" stroke-width="2"/></svg>';
  let active;
  const tr = (ru, en) => window.NoraI18n?.language === 'en' ? en : ru;
  const forestView = () => forest + '<span class="pet-sendoff-bush" aria-hidden="true">' + bush + '</span>';
  const host = () => document.querySelector('#app[data-screen="pet"] [data-pet-sendoff-slot]');
  const identity = pet => pet?.created_at + ':' + pet?.expedition_until;
  function wait(pet) {
    const end = Date.parse(pet.expedition_until);
    if (!Number.isFinite(end)) return '';
    const minutes = Math.max(0, Math.ceil((end - Date.now()) / 60000));
    const time = minutes
      ? tr('Осталось ', 'Remaining ') + Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2,'0')
      : tr('Возвращается…', 'Returning…');
    return `<section class="pet-sendoff pet-sendoff-wait" aria-label="${tr('В походе', 'On a trip')}">
      <div class="pet-sendoff-field">${forestView()}</div>
      <p class="pet-sendoff-caption">${tr('Ждём из похода', 'Waiting for your pet')} ·
        <time data-pet-trip-until="${new Date(end).toISOString()}">${time}</time></p>
    </section>`;
  }

  function leave() {
    if (!active) return;
    cancelAnimationFrame(active.frame);
    active.controller.abort();
    active = null;
  }

  function sync(pet) {
    if (!active) return;
    const slot = host();
    if (!slot || !pet?.expedition_until || identity(pet) !== active.key) {leave();return;}
    if (!slot.contains(active.root)) slot.replaceChildren(active.root);
  }

  function open(pet) {
    const slot = host();
    const species = pet?.species;
    const sticker = window.NoraPetSticker?.(species);
    if (!slot || document.hidden || !sticker || !pet?.expedition_until || active) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      slot.scrollIntoView({block:'start',behavior:'instant'});
      return;
    }
    const root = document.createElement('section');
    root.className = 'pet-sendoff';
    root.dataset.phase = 'ready';
    root.innerHTML = `<div class="pet-sendoff-field">${forestView()}
      <button type="button" class="pet-sendoff-pet" aria-label="${tr('Начать проводы', 'Start sendoff')}">
        <span class="pet-sendoff-sticker pc-sticker" data-species="${species}">${sticker}</span>
      </button>
      ${obstacles.map(mark => `<span class="pet-sendoff-obstacle" aria-hidden="true" hidden><svg viewBox="0 0 44 31">${mark}</svg></span>`).join('')}
      </div>
      <p class="pet-sendoff-caption" role="status">${tr('Тапни по питомцу, чтобы проводить его', 'Tap your pet for a sendoff')}</p>
      <button type="button" class="pet-sendoff-skip secondary">${tr('Пропустить','Skip')}</button>`;
    slot.replaceChildren(root);
    slot.scrollIntoView({block:'start',behavior:'instant'});
    const controller = new AbortController();
    const state = active = {controller,frame:0,root,key:identity(pet)};
    const options = {signal:controller.signal};
    function finish() {
      if (active !== state) return;
      const mount = host();
      leave();
      if (mount?.contains(root)) mount.innerHTML = wait(pet);
    }
    root.querySelector('.pet-sendoff-skip').addEventListener('click', finish, options);
    document.addEventListener('visibilitychange', () => {if (document.hidden) finish();}, options);
    const field = root.querySelector('.pet-sendoff-field');
    const runner = root.querySelector('.pet-sendoff-pet');
    const marks = [...root.querySelectorAll('.pet-sendoff-obstacle')];
    const caption = root.querySelector('.pet-sendoff-caption');
    let start = null, jump = -Infinity, bumped = -Infinity, crossingsPassed = 0;
    runner.addEventListener('click', () => {
      const now = performance.now();
      if (start === null) {
        start = now;
        root.dataset.phase = 'running';
        runner.setAttribute('aria-label',tr('Прыгнуть','Jump'));
        caption.textContent = tr('Тапай по питомцу, чтобы прыгать','Tap your pet to jump');
        state.frame = requestAnimationFrame(draw);
      } else if (now - start < finishAt && now - jump >= jumpTime) {
        jump = now;
        root.dataset.motion = 'jump';
      }
    }, options);

    function draw(now) {
      if (!root.isConnected || document.hidden) {finish();return;}
      const t = now - start;
      if (t >= duration) {finish();return;}
      const width = field.clientWidth;
      const runX = width * .23;
      const air = (now - jump) / jumpTime;
      const altitude = air >= 0 && air < 1 ? Math.sin(air * Math.PI) * 55 : 0;
      const speed = width / 1450;
      for (let i = 0; i < crossings.length; i++) {
        const x = runX + (crossings[i] - t) * speed;
        const hidden = x < -46 || x > width + 10;
        if (marks[i].hidden !== hidden) marks[i].hidden = hidden;
        if (!hidden) marks[i].style.transform = `translateX(${x}px)`;
      }
      while (crossingsPassed < crossings.length && t >= crossings[crossingsPassed]) {
        const at = (start + crossings[crossingsPassed++] - jump) / jumpTime;
        if (!(at > .12 && at < .85)) bumped = now;
      }
      const last = t >= finishAt;
      if (last && root.dataset.phase !== 'leave') {
        root.dataset.phase = 'leave';
        runner.disabled = true;
        caption.textContent = tr('В добрый путь!', 'Safe travels!');
        root.querySelector('.pet-sendoff-skip').textContent = tr('Готово','Done');
      }
      const tripEnd = Math.min(1, Math.max(0, (t - finishAt - 420) / 1400));
      const stumble = Math.max(0, 1 - (now - bumped) / 380);
      const motion = last ? (tripEnd ? 'run' : 'wave') : altitude > 1 ? 'jump' : stumble ? 'stumble' : 'run';
      if (root.dataset.motion !== motion) root.dataset.motion = motion;
      runner.style.transform = `translate3d(${runX + tripEnd * width * .83}px,${-altitude}px,0) rotate(${stumble * 12}deg)`;
      state.frame = requestAnimationFrame(draw);
    }
  }
  // Marks are awarded by the existing settlement. Tapping the reveal is local UI only.
  const marks = {
    leaf:[['Дубовый лист','Oak leaf'],['Отряхнулся и показал лист, который нёс всю дорогу.','A quick shake, then out comes a leaf carried all the way home.'], '<path d="M24 7c12 5 17 16 11 24-5 8-17 8-22 0C8 24 13 14 24 7Z" fill="#c18854"/><path d="M21 39l7-21m-5 13-6-4m9-3 6-3" stroke="#6b4c37" stroke-width="2" fill="none" stroke-linecap="round"/>'],
    cone:[['Шишка','Pinecone'],['Выкатил из лап шишку и едва не поймал её носом.','A pinecone rolls out of those paws, almost caught with a nose.'], '<path d="M24 7c7 5 14 13 14 22a14 14 0 0 1-28 0c0-9 7-17 14-22Z" fill="#b18265"/><path d="m18 19 6 4 6-4m-14 8 8 4 8-4m-14 9 6 3 6-3" stroke="#704c3e" stroke-width="2" fill="none" stroke-linecap="round"/>'],
    stone:[['Гладкий камешек','Smooth pebble'],['Прыгнул из-за куста, прямо с камешком из ручья.','A hop out of the bush with a smooth pebble from the stream.'], '<path d="M8 32c0-9 11-17 19-17s14 8 14 16c0 6-7 9-17 9-9 0-16-3-16-8Z" fill="#87a9ac"/><path d="M14 29c3-4 9-8 15-8" stroke="#c6d9ce" stroke-width="2.5" fill="none" stroke-linecap="round"/>'],
  };
  const art = id => '<svg viewBox="0 0 48 48" aria-hidden="true">' + marks[id][2] + '</svg>';
  const tree = id => marks[id]?.[0];
  const localized = pair => tr(...pair);
  const marker = (p,uid) => {
    const trip = p?.forest_return;
    if (p?.expedition_until || !p?.created_at || !trip?.finished_at || !Object.hasOwn(marks,trip.mark)) return '';
    return ['nora.pet.forest.v1',uid,p.created_at,trip.finished_at].join(':');
  };
  const storageKey = uid => 'nora.pet.forest.last-seen.v1:' + uid;
  const seen = new Map();
  let revealKey = '';
  function pending(p, uid) {
    const key = marker(p,uid);
    if (!key || key === seen.get(uid)) return false;
    try { return localStorage.getItem(storageKey(uid)) !== key; } catch (_) { return true; }
  }
  function reunion(p, uid) {
    const key = marker(p,uid);
    if (!key || !(pending(p,uid) || revealKey === key)) return '';
    const id = p.forest_return.mark;
    const revealed = revealKey === key;
    const sticker = window.NoraPetSticker?.(p.species);
    if (!sticker) return '';
    return `<section class="pet-sendoff pet-reunion" data-pet-reunion data-forest-mark="${id}" data-revealed="${revealed}">
      <div class="pet-sendoff-field">${forestView()}
        <button type="button" class="pet-sendoff-pet" data-pet-reunion-open ${revealed ? 'disabled' : ''}
          aria-label="${tr('Встретить питомца', 'Greet your pet')}">
          <span class="pet-sendoff-sticker pc-sticker" aria-hidden="true">${sticker}</span>
        </button>
        ${revealed ? '<span class="pet-forest-find">' + art(id) + '</span>' : '<span aria-hidden="true" class="pet-reunion-spark">✦</span>'}
      </div>
      <p class="pet-sendoff-caption" role="status">${revealed ? localized(marks[id][1]) : tr('Уже дома · тапни по питомцу','Back home · tap your pet')}</p>
      ${revealed ? '<strong class="pet-forest-label">' + localized(tree(id)) + '</strong><button type="button" class="pet-sendoff-skip secondary" data-pet-reunion-close>' + tr('В дом','Go home') + '</button>' : ''}
    </section>`;
  }
  function greet(p,uid,button) {
    const key = marker(p,uid);
    if (!key || !pending(p,uid)) return;
    const root = button.closest('[data-pet-reunion]');
    if (!root || !p || !host()?.contains(root)) return;
    revealKey = key;
    seen.set(uid,key);
    try { localStorage.setItem(storageKey(uid),key); } catch (_) {}
    root.outerHTML = reunion(p,uid);
    host()?.querySelector('[data-pet-reunion-close]')?.focus({preventScroll:true});
  }
  function shelf(p) {
    const unlocked = [...new Set(p.forest_marks || [])].filter(id => Object.hasOwn(marks,id));
    if (!unlocked.length) return '';
    return '<section class="pc-category pet-forest-shelf"><h3>' + tr('На память о походах','From the forest') +
      '</h3><ul>' + unlocked.map(id => '<li>' + art(id) + '<span>' + localized(tree(id)) + '</span></li>').join('') + '</ul></section>';
  }
  return {open,wait,sync,leave,reunion,greet,shelf,pending,closeReunion:()=>{revealKey="";}};
})();
