'use strict';

window.NoraStories = (() => {
  const stories = {
    reward: {
      title: '1000🍪', label: 'История 1000🍪: условия награды',
      cover: '/story/cookie-reward-cover.png',
    },
    nora: {
      label: 'Музыка, питомцы и игры НОРЫ', cover: NoraHomeScreen.icon,
    },
    install: {
      title: "Нора на главном экране", label: "История: добавить Нору на экран телефона",
      cover: NoraHomeScreen.icon,
    },
  };
  const feed = [
    {story: 'nora', title: 'Музыка в НОРЕ', target: 'music',
      video: '/intro/story-music-v6.mp4', poster: '/intro/story-music-v6.jpg'},
    {story: 'nora', title: 'Питомцы НОРЫ', target: 'pet',
      video: '/intro/story-pets-v1.mp4', poster: '/intro/story-pets-v1.jpg'},
    {story: 'nora', title: 'Игры НОРЫ', target: 'games',
      video: '/intro/story-games-v2.mp4', poster: '/intro/story-games-v2.jpg'},
  ];
  // Existing deep links are standalone dialogs and never join the home playlist.
  const install = [{story: 'install', step: 0, seconds: 12}, {story: 'install', step: 1, seconds: 24}];
  const reward = [{story: 'reward'}];
  let slides = feed, bars = [], destination = null;
  const dialog = document.querySelector('#home-story-viewer');
  const stage = dialog.querySelector('.home-story-stage');
  const shade = dialog.querySelector('.home-story-shade');
  const deck = dialog.querySelector('.home-story-deck');
  const heading = dialog.querySelector('#home-story-title');
  const avatar = dialog.querySelector('.home-story-avatar');
  const pauseButton = dialog.querySelector('.home-story-pause');
  const soundButton = dialog.querySelector('.home-story-sound');
  const closeButton = dialog.querySelector('.home-story-close');
  const progress = dialog.querySelector('.home-story-progress');
  const accessibleProgress = document.createElement('progress');
  accessibleProgress.className = 'sr-only';
  accessibleProgress.max = 1;
  function setPlaylist(entries) {
    slides = entries;
    bars = entries.map(() => {
      const track = document.createElement('span');
      track.setAttribute('aria-hidden', 'true');
      return track.appendChild(document.createElement('i'));
    });
    progress.replaceChildren(...bars.map(bar => bar.parentElement), accessibleProgress);
  }
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const ease = 'cubic-bezier(.2,.72,.22,1)';
  stage.toggleAttribute('data-client-header', ['ios', 'android', 'android_x'].includes(tg?.platform));
  let current, opener, gesture, frame = 0, previousTick = 0;
  let paused = false, muted = false, closing = false;
  let windowMotion = [], slideMotion = [], outgoing;

  // Store views per Telegram account and per content version, not per cover slot.
  const viewKey = 'nora:home-story-views:v1:' + (tg?.initDataUnsafe?.user?.id ?? 'guest');
  const slideKey = entry => {
    const story = {...stories[entry.story], ...entry};
    return JSON.stringify([entry.story, story.video || story.cover, story.poster || '', entry.step ?? null]);
  };
  const validKeys = new Set(feed.map(slideKey));
  const seen = new Set();
  try {
    const stored = JSON.parse(localStorage.getItem(viewKey) || '[]');
    if (Array.isArray(stored)) stored.filter(key => validKeys.has(key)).forEach(key => seen.add(key));
  } catch { /* Storage can be unavailable in a webview. */ }
  function storyRing(id) {
    const entries = feed.filter(entry => entry.story === id);
    const step = 360 / entries.length;
    const gap = entries.length > 1 ? Math.min(5, step / 4) : 0;
    const length = (step - 2 * gap) * Math.PI * 28 / 180;
    const arcs = entries.map((entry, i) => {
      const color = seen.has(slideKey(entry)) ? '#72727d' : '#f32843';
      return '<circle cx="30" cy="30" r="28" stroke="' + color +
        '" stroke-dasharray="' + length + ' 180" transform="rotate(' +
        (i * step + gap - 90) + ' 30 30)"/>';
    });
    return '<svg class="home-story-ring" aria-hidden="true" viewBox="0 0 60 60" fill="none" stroke-width="3" stroke-linecap="round">' +
      arcs.join('') + '</svg>';
  }
  function markViewed(index) {
    const entry = slides[index];
    if (slides !== feed) return;
    const key = slideKey(entry);
    if (seen.has(key)) return;
    seen.add(key);
    try { localStorage.setItem(viewKey, JSON.stringify([...seen])); } catch {}
    for (const trigger of document.querySelectorAll('[data-home-story="' + entry.story + '"]')) {
      trigger.querySelector('.home-story-ring')?.remove();
      trigger.insertAdjacentHTML('afterbegin', storyRing(entry.story));
    }
  }

  function triggers() {
    return '<div class="home-stories"><div class="home-feed-story">' +
      '<button type="button" class="home-story-trigger" data-home-story="nora" aria-label="' +
      (NoraI18n.language === 'en' ? 'NORA music, pets and games' : stories.nora.label) +
      '" aria-haspopup="dialog" aria-controls="home-story-viewer">' + storyRing('nora') +
      '<img src="' + stories.nora.cover + '" alt="" width="52" height="52"></button>' +
      '<span class="home-feed-story-label">НОРА</span></div>' +
      '<div class="home-feed-story"><button type="button" class="home-story-trigger guide-launch" data-guide-launch aria-haspopup="dialog" aria-label="' +
      (NoraI18n.language === 'en' ? 'Start guide' : 'Запустить гайд') + '">' +
      '<svg viewBox="0 0 32 32" width="32" height="32" fill="none" aria-hidden="true"><circle cx="16" cy="16" r="13" stroke="currentColor" stroke-width="1.6"/><path d="m23 9-4 10-10 4 4-10z" fill="currentColor"/><circle cx="16" cy="16" r="2" fill="#121215"/></svg></button>' +
      '<span class="home-feed-story-label">' + (NoraI18n.language === 'en' ? 'GUIDE' : 'ГАЙД') + '</span></div>' +
      NoraI18n.button() + '</div>';
  }

  function coverFor(story) {
    return document.querySelector('#app [data-home-story="' + story + '"]');
  }

  function paintProgress(ratio) {
    if (current.ratio === ratio) return;
    current.ratio = ratio;
    bars[current.index].style.transform = 'scaleX(' + ratio + ')';
    accessibleProgress.value = ratio;
  }

  function playbackAllowed() {
    return dialog.open && !closing && !document.hidden && !paused && !gesture &&
      slides[current?.index]?.story !== 'reward';
  }

  function syncControls() {
    pauseButton.setAttribute('aria-pressed', String(paused));
    pauseButton.setAttribute('aria-label', NoraI18n.t(paused ? "Продолжить историю" : "Приостановить историю"));
    soundButton.setAttribute('aria-pressed', String(muted));
    soundButton.setAttribute('aria-label', NoraI18n.t(muted ? "Включить звук" : "Выключить звук"));
  }

  function duration(slide) {
    return slide.video ? slide.video.duration : slides[slide.index].seconds;
  }

  function tick(now) {
    frame = 0;
    if (!playbackAllowed() || current.failed) return;
    const total = duration(current);
    if (current.video) current.elapsed = current.video.currentTime;
    else if (previousTick) current.elapsed += (now - previousTick) / 1000;
    previousTick = now;
    if (Number.isFinite(total) && total > 0) paintProgress(Math.min(1, current.elapsed / total));
    if (!current.video && current.elapsed >= total) advance(1);
    else if (!current.video?.paused) frame = requestAnimationFrame(tick);
  }

  function stopPlayback() {
    cancelAnimationFrame(frame);
    frame = previousTick = 0;
    if (!current?.video) return;
    current.attempt++;
    current.video.pause();
  }

  async function play(slide) {
    const attempt = ++slide.attempt;
    try {
      await slide.video.play();
    } catch (error) {
      if (slide !== current || attempt !== slide.attempt || !playbackAllowed() || error.name === 'AbortError') return;
      if (error.name === 'NotAllowedError' && !muted) {
        muted = slide.video.muted = true;
        syncControls();
        await play(slide);
      } else {
        fail(slide);
      }
    }
  }

  function resumePlayback() {
    if (!playbackAllowed() || current.failed) return;
    if (!current.video) markViewed(current.index);
    if (current.video?.ended) {
      advance(1);
      return;
    }
    if (current.video?.paused) void play(current);
    if (!frame) frame = requestAnimationFrame(tick);
  }

  function setPaused(value) {
    paused = value;
    syncControls();
    if (paused) stopPlayback();
    else resumePlayback();
  }

  function fail(slide) {
    if (slide !== current || closing) return;
    slide.failed = true;
    slide.error.hidden = false;
    stopPlayback();
  }

  function mountVideo(slide, story) {
    const video = slide.video = document.createElement('video');
    video.playsInline = true;
    video.disablePictureInPicture = true;
    video.disableRemotePlayback = true;
    video.muted = muted;
    video.preload = 'auto';
    video.poster = story.poster;
    slide.card.style.setProperty('--story-poster', 'url("' + story.poster + '")');
    video.setAttribute('aria-label', NoraI18n.t(story.title));
    const error = slide.error = document.createElement('p');
    error.className = 'home-story-error';
    error.setAttribute('role', 'status');
    error.hidden = true;
    error.textContent = NoraI18n.t("Не удалось загрузить историю.");
    video.addEventListener('error', () => fail(slide));
    video.addEventListener('playing', () => {
      if (slide === current && playbackAllowed() && !slide.failed) markViewed(slide.index);
    });
    video.addEventListener('ended', () => {
      if (slide === current && playbackAllowed()) advance(1);
    });
    slide.card.append(video, error);
    video.src = story.video;
  }

  function mountAction(slide, target) {
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'home-story-action';
    const music = target === 'music';
    const games = target === 'games';
    const label = games ? 'Открыть игры' : music ? 'Открыть музыку' : data.pet ? 'К питомцу' : 'Выбрать питомца';
    action.textContent = NoraI18n.language === 'en'
      ? (games ? 'Open games' : music ? 'Open music' : data.pet ? 'My pet' : 'Choose a pet') : label;
    action.addEventListener('click', () => {
      if (closing || current !== slide) return;
      destination = target;
      close();
    });
    slide.card.append(action);
  }

  function mountReward(slide, story) {
    const handle = '@nora_community_bot';
    const shareImage = '/story/cookie-reward-share.png';
    const panel = document.createElement('section');
    panel.className = 'home-story-reward';
    panel.dataset.storyScroll = '';
    panel.innerHTML = `
      <img class="home-story-reward-art" src="${story.cover}" alt="1000 печенек за публичную историю">
      <div class="home-story-reward-panel">
        <h2>Как получить 1000 🍪</h2>
        <ol>
          <li>Опубликуй картинку с «О» в своей истории Telegram. Выбери «Все» и срок 24 часа.</li>
          <li>Обязательно укажи <b>${handle}</b> в описании истории.</li>
          <li>Сразу отправь ссылку на свою историю и оставь её открытой минимум на 23 часа.</li>
        </ol>
        <div class="home-story-reward-actions">
          <button type="button" class="home-story-copy">Скопировать ${handle}</button>
          <button type="button" class="home-story-share">В мою историю</button>
          <a class="home-story-download" href="${shareImage}" download>Скачать картинку</a>
        </div>
        <form class="home-story-reward-form">
          <label>Ссылка на твою историю
            <input name="url" type="url" inputmode="url" placeholder="https://t.me/имя/s/1" maxlength="100" required>
          </label>
          <button type="submit">Проверить сторис</button>
        </form>
        <p>Проверяем вручную. Если удалить или скрыть историю до проверки, начисление отменится. Награда один раз на аккаунт.</p>
        <p class="home-story-reward-state" role="status" hidden></p>
        <p class="home-story-reward-notice" role="status" hidden></p>
      </div>`;
    slide.card.append(panel);
    const form = panel.querySelector('form');
    const notice = panel.querySelector('.home-story-reward-notice');
    const status = panel.querySelector('.home-story-reward-state');
    const field = form.elements.url;
    const submit = form.querySelector('button');
    let timer;
    function announce(text) {
      notice.textContent = text;
      notice.hidden = false;
      clearTimeout(timer);
      timer = setTimeout(() => { notice.hidden = true; }, 15000);
    }
    function showState(result) {
      const labels = {
        pending: 'Заявка на проверке.',
        paid: '1000 🍪 уже начислены.',
        rejected: 'Заявка отклонена. Можно отправить новую историю.',
      };
      status.textContent = labels[result.status] || '';
      status.hidden = !status.textContent;
      form.hidden = result.status === 'paid' || result.status === 'pending';
    }
    slide.dispose = () => clearTimeout(timer);
    panel.querySelector('.home-story-copy').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(handle);
        announce('Ник скопирован.');
      } catch {
        const input = document.createElement('textarea');
        input.value = handle;
        input.setAttribute('readonly', '');
        input.style.position = 'absolute';
        input.style.opacity = '0';
        panel.append(input);
        input.select();
        try {
          announce(document.execCommand('copy') ? 'Ник скопирован.' : handle);
        } catch {
          announce(handle);
        } finally {
          input.remove();
        }
      }
    });
    const share = panel.querySelector('.home-story-share');
    const download = panel.querySelector('.home-story-download');
    const canShare = typeof tg?.shareToStory === 'function' && tg.isVersionAtLeast?.('7.8') !== false;
    share.hidden = !canShare;
    download.hidden = canShare;
    function openEditor() {
      if (canShare) {
        try {
          tg.shareToStory(new URL(shareImage, location.origin).href, {text: handle});
          return;
        } catch { /* Older clients may expose the method without opening the editor. */ }
      }
      download.hidden = false;
      download.scrollIntoView({block: 'nearest'});
      announce('Скачай картинку и опубликуй её в Telegram.');
    }
    slide.rewardAction = action => {
      if (action === 'share') openEditor();
      else form.scrollIntoView({block: 'center'});
    };
    share.addEventListener('click', openEditor);
    panel.querySelectorAll('input, a').forEach(element => {
      element.addEventListener('pointerdown', event => event.stopPropagation());
    });
    submit.disabled = true;
    api('story/cookie-reward').then(result => {
      if (current === slide) showState(result);
    }).catch(() => {}).finally(() => { submit.disabled = false; });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        const result = await api('story/cookie-reward', {url: field.value.trim()});
        if (slide !== current) return;
        showState(result);
        if (result.status === 'pending') {
          announce('Заявка принята. Нора проверит историю позже. Если удалить или скрыть её раньше, награда сгорит.');
        }
      } catch (error) {
        if (slide === current) announce(error.message);
      } finally {
        submit.disabled = false;
      }
    });
  }

  function removeSlide(slide) {
    if (!slide) return;
    slide.dispose?.();
    slide.card.remove();
    if (slide.video) {
      slide.video.removeAttribute('src');
      slide.video.load();
    }
  }

  function clearSlideMotion() {
    slideMotion.forEach(animation => animation.cancel());
    slideMotion = [];
    removeSlide(outgoing);
    outgoing = null;
  }

  function animateSlide(previous, direction, drag) {
    if (!previous) return;
    if (reducedMotion.matches) {
      removeSlide(previous);
      return;
    }
    outgoing = previous;
    const amount = Math.min(92, stage.clientWidth * .23);
    const shift = (x, rotation) => 'perspective(900px) translateX(' + x + 'px) rotateY(' + rotation + 'deg)';
    const timing = {duration: 280, easing: ease, fill: 'both'};
    slideMotion = [
      previous.card.animate([
        {transform: shift(drag, 0), opacity: 1},
        {transform: shift(-direction * amount, direction * 16), opacity: 0},
      ], timing),
      current.card.animate([
        {transform: shift(direction * amount + drag, -direction * 16), opacity: .2},
        {transform: shift(0, 0), opacity: 1},
      ], timing),
    ];
    const motion = slideMotion[1];
    motion.onfinish = () => { if (slideMotion[1] === motion) clearSlideMotion(); };
  }

  function show(index, drag = 0) {
    const entry = slides[index];
    const story = {...stories[entry.story], ...entry};
    stopPlayback();
    clearSlideMotion();
    const previous = current;
    const moveFocus = previous?.card.contains(document.activeElement) ||
      (!story.video && document.activeElement === soundButton);
    if (previous) previous.card.inert = true;
    const card = document.createElement('div');
    card.className = 'home-story-card';
    current = {index, card, elapsed: 0, attempt: 0};
    const slide = current;
    if (story.video) {
      mountVideo(slide, story);
      mountAction(slide, entry.target);
    } else if (entry.story === 'reward') {
      mountReward(slide, story);
      markViewed(index);
    } else {
      if (slides[previous?.index]?.story !== 'install') NoraHomeScreen.reset();
      slide.dispose = NoraHomeScreen.mount(card, entry.step, () => advance(1), close, () => {
        if (slide === current && !closing) setPaused(true);
      });
    }
    deck.append(card);
    heading.textContent = NoraI18n.t(story.title);
    avatar.src = story.cover;
    soundButton.hidden = !story.video;
    pauseButton.hidden = entry.story === 'reward';
    bars.forEach((bar, i) => {
      bar.style.transform = 'scaleX(' + Number(i < index) + ')';
      bar.parentElement.classList.toggle('is-current', i === index);
    });
    accessibleProgress.setAttribute('aria-label', NoraI18n.t("Прогресс истории") + ' (' + (index + 1) + '/' + slides.length + ')');
    paintProgress(0);
    if (moveFocus) closeButton.focus({preventScroll: true});
    animateSlide(previous, previous && Math.sign(index - previous.index || -1), drag);
    resumePlayback();
  }

  function advance(direction, drag = 0) {
    if (closing || !current) return;
    const index = current.index + direction;
    if (index >= slides.length) close();
    else show(Math.max(0, index), drag);
  }

  function swipe(direction, drag) {
    if (direction < 0 && current.index === 0) settleDrag();
    else advance(direction, drag);
  }

  const fullFrame = {transform: 'none', clipPath: 'inset(0px round 0px)', opacity: 1};

  function thumbnailFrame(button) {
    const target = button?.getBoundingClientRect();
    const bounds = stage.getBoundingClientRect();
    if (!target?.width || target.bottom <= 0 || target.top >= innerHeight || !bounds.width || !bounds.height) {
      return {...fullFrame, transform: 'translateY(18px) scale(.96)', opacity: 0};
    }
    const size = Math.min(bounds.width, bounds.height);
    const x = target.left + target.width / 2 - (bounds.left + bounds.width / 2);
    const y = target.top + target.height / 2 - (bounds.top + bounds.height / 2);
    const insetY = (bounds.height - size) / 2;
    const insetX = (bounds.width - size) / 2;
    return {
      transform: 'translate(' + x + 'px,' + y + 'px) scale(' + target.width / size + ')',
      clipPath: 'inset(' + insetY + 'px ' + insetX + 'px round ' + size / 2 + 'px)',
      opacity: .65,
    };
  }

  function clearWindowMotion() {
    windowMotion.forEach(animation => animation.cancel());
    windowMotion = [];
  }

  function open(entries, trigger) {
    if (dialog.open) return;
    setPlaylist(entries);
    const index = entries === feed ? Math.max(0, feed.findIndex(item => !seen.has(slideKey(item)))) : 0;
    opener = trigger;
    muted = paused = false;
    show(index);
    syncControls();
    dialog.showModal();
    window.NoraShop?.syncBack();
    if (!reducedMotion.matches) {
      const timing = {duration: 290, easing: ease};
      windowMotion = [
        stage.animate([thumbnailFrame(trigger), fullFrame], timing),
        shade.animate([{opacity: 0}, {opacity: 1}], timing),
      ];
    }
    resumePlayback();
  }

  function close() {
    if (!dialog.open || closing) return;
    closing = true;
    clearGesture();
    stopPlayback();
    const visible = getComputedStyle(stage);
    const from = {transform: visible.transform, clipPath: visible.clipPath === 'none' ? fullFrame.clipPath : visible.clipPath, opacity: visible.opacity};
    const shadeOpacity = getComputedStyle(shade).opacity;
    clearWindowMotion();
    clearSlideMotion();
    stage.style.transform = deck.style.transform = shade.style.opacity = '';
    if (reducedMotion.matches) {
      finishClose();
      return;
    }
    const cover = coverFor(slides[current.index].story) || opener;
    const timing = {duration: 240, easing: 'cubic-bezier(.42,0,.3,1)', fill: 'forwards'};
    windowMotion = [
      stage.animate([from, {...thumbnailFrame(cover), opacity: 0}], timing),
      shade.animate([{opacity: shadeOpacity}, {opacity: 0}], timing),
    ];
    windowMotion[0].onfinish = finishClose;
  }

  function finishClose() {
    const fallback = current && coverFor(slides[current.index].story);
    const returnFocus = opener?.isConnected ? opener : fallback;
    dialog.close();
    clearWindowMotion();
    removeSlide(current);
    current = opener = null;
    closing = false;
    window.NoraShop?.syncBack();
    const target = destination;
    destination = null;
    if (target === 'music') void window.NoraProfileTrack.showLibrary();
    else if (target === 'games') goToTab('games');
    else if (target === 'pet') {
      if (data.pet || data.preview) goToTab('pet', null, true);
      else if (data.profile.fill_percent < 100) toast(NoraI18n.t("Заполни профиль на 100% в ЛК"));
      else NoraShop.openCategory('pets');
    } else returnFocus?.focus({preventScroll: true});
  }

  function clearGesture() {
    if (!gesture) return;
    clearTimeout(gesture.timer);
    gesture = null;
    stage.classList.remove('is-holding');
  }

  function settleDrag() {
    const timing = {duration: 180, easing: ease};
    for (const element of [stage, deck, shade]) {
      const property = element === shade ? 'opacity' : 'transform';
      if (!element.style[property]) continue;
      const from = element.style[property];
      element.style[property] = '';
      if (!reducedMotion.matches) element.animate([{[property]: from}, {[property]: element === shade ? 1 : 'none'}], timing);
    }
    resumePlayback();
  }

  stage.addEventListener('pointerdown', event => {
    if (gesture || closing || !event.isPrimary || event.button !== 0 || event.target.closest('button')) return;
    if (event.pointerType === 'touch' && atBackSwipeEdge(event.clientX)) return;
    stage.setPointerCapture(event.pointerId);
    stopPlayback();
    const press = gesture = {
      id: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now(),
      elapsed: current.video?.currentTime ?? current.elapsed, drag: 0,
      scrollable: Boolean(event.target.closest('[data-story-scroll]')),
    };
    press.timer = setTimeout(() => {
      press.holding = true;
      stage.classList.add('is-holding');
    }, 240);
  });

  stage.addEventListener('pointermove', event => {
    const press = gesture;
    if (press?.id !== event.pointerId) return;
    const dx = event.clientX - press.x;
    const dy = event.clientY - press.y;
    const x = Math.abs(dx);
    const y = Math.abs(dy);
    if (press.holding) {
      const total = duration(current);
      if ((x < 8 && !press.scrubbing) || !(total > 0 && Number.isFinite(total))) return;
      press.scrubbing = true;
      current.elapsed = Math.max(0, Math.min(Math.max(0, total - .05), press.elapsed + dx / stage.clientWidth * total));
      if (current.video) current.video.currentTime = current.elapsed;
      paintProgress(current.elapsed / total);
      return;
    }
    if (!press.axis && Math.max(x, y) >= 10) {
      clearTimeout(press.timer);
      press.axis = x > y ? 'x' : 'y';
    }
    if (reducedMotion.matches) return;
    if (press.axis === 'x') {
      press.drag = dx * .42;
      deck.style.transform = 'translateX(' + press.drag + 'px)';
    } else if (!press.scrollable && press.axis === 'y' && dy > 0) {
      const offset = dy * .66;
      stage.style.transform = 'translateY(' + offset + 'px) scale(' + Math.max(.86, 1 - offset / 1500) + ')';
      shade.style.opacity = String(Math.max(.28, 1 - offset / 420));
    } else if (press.axis === 'y') {
      stage.style.transform = shade.style.opacity = '';
    }
  });

  function release(event) {
    const press = gesture;
    if (press?.id !== event.pointerId) return;
    clearGesture();
    if (event.type !== 'pointerup' || press.holding) {
      settleDrag();
      return;
    }
    const dx = event.clientX - press.x;
    const dy = event.clientY - press.y;
    const quick = performance.now() - press.time < 220;
    if (press.axis === 'x' && Math.abs(dx) >= (quick ? 36 : 62)) {
      deck.style.transform = '';
      swipe(dx < 0 ? 1 : -1, press.drag);
    } else if (!press.scrollable && press.axis === 'y' && dy >= (quick ? 48 : 80)) {
      close();
    } else if (!press.axis && Math.max(Math.abs(dx), Math.abs(dy)) < 10) {
      const bounds = stage.getBoundingClientRect();
      advance(event.clientX - bounds.left < bounds.width * .33 ? -1 : 1);
    } else {
      settleDrag();
    }
  }

  // The viewer owns drags on the media surface. Keep native scrolling
  // available in the shortcut instructions when their content overflows.
  stage.addEventListener('touchmove', event => {
    if (gesture && (!gesture.scrollable || gesture.holding || gesture.axis === 'x') && event.cancelable) {
      event.preventDefault();
    }
  }, {passive: false});

  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(type, release);
  stage.addEventListener('contextmenu', event => {
    if (!event.target.closest('button, input, a, .home-story-reward-panel')) event.preventDefault();
  });
  closeButton.addEventListener('click', close);
  shade.addEventListener('click', close);
  pauseButton.addEventListener('click', () => setPaused(!paused));
  soundButton.addEventListener('click', () => {
    if (closing || !current.video) return;
    muted = current.video.muted = !muted;
    syncControls();
  });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener('keydown', event => {
    if (closing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      advance(event.key === 'ArrowLeft' ? -1 : 1);
    } else if (event.key.toLowerCase() === 'k') {
      event.preventDefault();
      setPaused(!paused);
    }
  });
  for (const button of stage.querySelectorAll('[data-story-step]')) {
    button.addEventListener('click', () => advance(Number(button.dataset.storyStep)));
  }
  document.addEventListener('visibilitychange', () => {
    if (!dialog.open || closing) return;
    if (document.hidden) {
      clearGesture();
      settleDrag();
      stopPlayback();
    } else resumePlayback();
  });
  document.addEventListener('click', event => {
    const guide = event.target.closest('#app [data-guide-launch]');
    if (guide) {
      if (event.detail) guide.blur();
      return window.NoraAppTour.replay(event.detail === 0);
    }
    const trigger = event.target.closest('#app [data-home-story]');
    if (trigger?.dataset.homeStory === 'nora') open(feed, trigger);
  });

  return {
    triggers, isOpen: () => dialog.open,
    openInstall: () => open(install),
    openReward(action) {
      open(reward);
      current?.rewardAction?.(action);
    },
    back() {
      if (!dialog.open) return false;
      close();
      return true;
    },
  };
})();
