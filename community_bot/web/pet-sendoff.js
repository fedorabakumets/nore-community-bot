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
  function stop() {
    if (!active) return;
    cancelAnimationFrame(active.frame);
    active.controller.abort();
    active = null;
  }

  function open(species) {
    const sticker = window.NoraPetSticker?.(species);
    const dialog = document.querySelector('#sheet');
    if (!dialog || dialog.open || document.hidden || !sticker || active) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const title = tr('В добрый путь!', 'Safe travels!');
    const prompt = tr('Тапни по тропинке, чтобы прыгнуть', 'Tap the trail to jump');
    const goodbye = tr('Питомец уже в походе', 'Your pet is on the trail');
    sheet(`<section class="pet-sendoff" aria-label="${title}">
      <h2>${title}</h2><p class="pet-sendoff-caption" role="status">${reduced ? goodbye : prompt}</p>
      <button type="button" class="pet-sendoff-field" aria-label="${prompt}" ${reduced ? 'disabled' : ''}>
        ${forest}<span class="pet-sendoff-pet pc-sticker" data-species="${species}">${sticker}</span>
        ${reduced ? '' : obstacles.map(mark => `<span class="pet-sendoff-obstacle" aria-hidden="true" hidden><svg viewBox="0 0 44 31">${mark}</svg></span>`).join('')}
        <span class="pet-sendoff-bush" aria-hidden="true">${bush}</span>
      </button>
      <button type="button" class="pet-sendoff-skip secondary">${reduced ? tr('Готово','Done') : tr('Пропустить','Skip')}</button>
      </section>`, {animate:false});
    const root = dialog.querySelector('.pet-sendoff');
    const controller = new AbortController();
    const state = active = {controller,frame:0};
    const options = {signal:controller.signal};
    dialog.addEventListener('close', stop, options);
    root.querySelector('.pet-sendoff-skip').addEventListener('click', () => dialog.close(), options);
    document.addEventListener('visibilitychange', () => { if (document.hidden && root.isConnected) dialog.close(); }, options);
    window.NoraShop?.syncBack();
    if (reduced) return;
    const field = root.querySelector('.pet-sendoff-field');
    const pet = root.querySelector('.pet-sendoff-pet');
    const marks = [...root.querySelectorAll('.pet-sendoff-obstacle')];
    const caption = root.querySelector('.pet-sendoff-caption');
    const start = performance.now();
    let width = field.clientWidth;
    window.addEventListener('resize', () => {width = field.clientWidth;}, options);
    let jump = -Infinity, bumped = -Infinity, crossingsPassed = 0;
    field.addEventListener('click', () => {
      const now = performance.now();
      if (now - start < finishAt && now - jump >= jumpTime) {
        jump = now;
        root.dataset.motion = 'jump';
      }
    }, options);
    function draw(now) {
      if (!root.isConnected || !dialog.open || document.hidden) {stop();return;}
      const t = now - start;
      if (t >= duration) {dialog.close();return;}
      const runX = width * .23;
      const air = (now - jump) / jumpTime;
      const altitude = air >= 0 && air < 1 ? Math.sin(air * Math.PI) * 55 : 0;
      const speed = width / 1450;
      for (let i = 0; i < crossings.length; i++) {
        const x = runX + (crossings[i] - t) * speed;
        const hidden = x < -46 || x > width + 10;
        if (marks[i].hidden !== hidden) marks[i].hidden = hidden;
        if (!marks[i].hidden) marks[i].style.transform = `translateX(${x}px)`;
      }
      while (crossingsPassed < crossings.length && t >= crossings[crossingsPassed]) {
        const at = (start + crossings[crossingsPassed++] - jump) / jumpTime;
        if (!(at > .12 && at < .85)) bumped = now;
      }
      const last = t >= finishAt;
      if (last && root.dataset.phase !== 'leave') {
        root.dataset.phase = 'leave';
        caption.textContent = goodbye;
        root.querySelector('.pet-sendoff-skip').textContent = tr('Готово','Done');
      }
      const tripEnd = Math.min(1, Math.max(0, (t - finishAt - 420) / 1400));
      const stumble = Math.max(0, 1 - (now - bumped) / 380);
      const motion = last ? (tripEnd ? 'run' : 'wave') : altitude > 1 ? 'jump' : stumble ? 'stumble' : 'run';
      if (root.dataset.motion !== motion) root.dataset.motion = motion;
      pet.style.transform = `translate3d(${runX + tripEnd * width * .83}px,${-altitude}px,0) rotate(${stumble * 12}deg)`;
      state.frame = requestAnimationFrame(draw);
    }
    state.frame = requestAnimationFrame(draw);
  }
  return {open};
})();
