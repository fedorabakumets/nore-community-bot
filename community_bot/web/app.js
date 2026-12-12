'use strict';
const tg = window.Telegram?.WebApp;
const atBackSwipeEdge = x => x >= 0 && x <= 22;
const hapticFallback = {
  selection: 9, soft: 12, light: 16, medium: 24,
  success: [15, 40, 22], warning: [24, 45, 16], error: [30, 45, 30],
};
let lastUiHaptic = -Infinity;
function uiHaptic(kind) {
  const now = performance.now(), native = tg?.HapticFeedback;
  const notification = ['success', 'warning', 'error'].includes(kind);
  if (!notification && now - lastUiHaptic < 55) return;
  lastUiHaptic = now;
  try {
    if (native && tg.isVersionAtLeast?.('6.1') !== false) {
      if (notification && native.notificationOccurred) return native.notificationOccurred(kind);
      if (kind === 'selection' && native.selectionChanged) return native.selectionChanged();
      if (!notification && native.impactOccurred) return native.impactOccurred(kind === 'selection' ? 'light' : kind);
    }
  } catch { /* Fall back when the client cannot send this event. */ }
  try { navigator.vibrate?.(hapticFallback[kind]); } catch {}
}
// Suppress browser viewport zoom, not app-owned gestures or desktop zoom.
(function lockMobileViewportZoom() {
  const mobile=matchMedia('(pointer:coarse)');
  const enabled=()=>['ios','android','android_x'].includes(tg?.platform)||mobile.matches;
  const sync=()=>document.documentElement.classList.toggle('nora-no-viewport-zoom',enabled());
  const prevent=event=>{if(enabled()&&event.cancelable)event.preventDefault();};
  sync();
  mobile.addEventListener?.('change',sync);
  for(const type of ['gesturestart','gesturechange','gestureend'])
    document.addEventListener(type,prevent,{capture:true,passive:false});
  document.addEventListener('touchmove',event=>{
    if(event.touches.length>1)prevent(event);
  },{capture:true,passive:false});
})();
function syncTelegramPalette() {
  const root = document.documentElement;
  const foreign = document.querySelector('#sheet[open]:has(#person-profile)');
  const scene = foreign ? (foreign.classList.contains('nora-profile-music') ? foreign : null)
    : document.querySelector('body.nora-profile-music:has(#app[data-screen="lk"])');
  const giftSheet = document.querySelector('#sheet[open][data-gift-theme]:has(#person-profile)');
  const giftRoot = root.hasAttribute('data-gift-theme')&&!root.hasAttribute('data-nora-winter');
  const giftScope = giftSheet || (giftRoot&&!document.querySelector('#sheet[open]:has(#person-profile)')?root:null);
  const color = (giftScope?.style.getPropertyValue('--gift-edge') || getComputedStyle(scene || foreign || root).getPropertyValue(
    scene ? '--theme-music-bg' : '--nora-background'
  ).trim()) || (scene ? '#354451' : '#111013');
  root.classList.toggle('nora-music-shell', !!scene);
  if (scene) root.style.setProperty('--active-music-bg', color);
  else root.style.removeProperty('--active-music-bg');
  $('meta[name="theme-color"]')?.setAttribute('content', color);
  const desktopHeader = !scene && !foreign && !giftScope && document.body.classList.contains('nora-desktop') &&
    !document.querySelector('#app:is([data-screen="dot"], [data-screen="poker"]), .nora-game-screen');
  const headerColor = desktopHeader ? getComputedStyle(root).getPropertyValue('--nora-surface').trim() || color : color;
  for (const [method, version] of [['setBackgroundColor','6.1'], ['setHeaderColor','6.9'], ['setBottomBarColor','7.10']]) {
    try { if (tg?.isVersionAtLeast?.(version)) tg[method]?.(method === 'setHeaderColor' ? headerColor : color); } catch {}
  }
}
if (tg) {
  if (tg.isVersionAtLeast?.('7.7')) tg.disableVerticalSwipes?.();
  tg.ready();
  tg.expand();
}
const memberStartTab = 'community';
const auth=tg?.initData||'';const demo=false;let tab=memberStartTab,filter='all',data,busy=false;
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function tgkLink(url){
  const href=String(url||'');
  if(!/^https:\/\/t\.me\/(?:[A-Za-z0-9_]{5,32}|\+[A-Za-z0-9_-]{8,128}|joinchat\/[A-Za-z0-9_-]{8,128})$/.test(href))return '';
  return `<a class="tgk-link" data-tgk href="${esc(href)}" aria-label="${NoraI18n.html("Открыть ТГК в Telegram")}" title="${NoraI18n.html("Telegram-канал")}"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.6 3.3 2.7 10.7c-1.1.4-1.1 1.1-.2 1.4l4.9 1.6 1.9 5.7c.3.8.6.9 1.2.3l2.7-2.6 5.1 3.8c1 .6 1.6.3 1.8-.8l3.1-15c.3-1.3-.4-2-1.6-1.8ZM9 13.5l10.4-6.7-8 8.7-.4 3-2-5Z"/></svg></a>`;
}
function twitchLink(url){
  const href=String(url||'');
  if(!/^https:\/\/www\.twitch\.tv\/[a-z0-9_]{3,25}$/.test(href))return '';
  return `<a class="tgk-link twitch-link" data-twitch href="${esc(href)}" aria-label="${NoraI18n.html("Открыть канал Twitch")}" title="Twitch" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z"/></svg></a>`;
}
function profileSocialLinks(user){
  const links=tgkLink(user.tg_channel_url)+twitchLink(user.twitch_url);
  return links ? `<span class="profile-social-links">${links}</span>` : '';
}
document.addEventListener('click',event=>{
  const link=event.target.closest('a[data-tgk],a[data-twitch]');
  if(link?.hasAttribute('data-tgk')&&tg?.openTelegramLink){
    event.preventDefault();
    tg.openTelegramLink(link.href);
  }else if(link?.hasAttribute('data-twitch')&&tg?.openLink){
    event.preventDefault();
    tg.openLink(link.href);
  }
});
function profileTabLocked(target) {
  return !data?.user || (data.preview === true && target !== 'home');
}
const number=n=>new Intl.NumberFormat(NoraI18n.locale).format(Number(n||0));
const profileLikeText=likes=>`${likes>=50?'💜':'❤️'} ${number(likes)}`;
const profileThemes = Object.freeze({
  black: 'Чёрный', white: 'Белый', blue: 'Нежно-голубой', yellow: 'Жёлтый',
  mint: 'Мятный', pink: 'Розовый', purple: 'Фиолетовый', red: 'Красный',
  nft: 'NFT-подарок', winter: 'Новогодняя'
});
function profileTheme(profile) {
  return Object.hasOwn(profileThemes, profile?.theme) ? profile.theme : '';
}
function applyProfileTheme(profile) {
  const root = document.documentElement;
  const selected = profileTheme(profile) || 'black';
  window.NoraGiftAppearance?.refresh();
  const theme = selected === 'winter' ? (root.hasAttribute('data-nora-winter') ? 'winter' : 'black') : selected === 'nft' ? 'black' : selected;
  if (root.dataset.appTheme === theme) return;
  root.dataset.appTheme = theme;
  syncTelegramPalette();
}
syncTelegramPalette();
const plural=(n,one,few,many)=>{n=Math.abs(Math.trunc(Number(n)||0));if(NoraI18n.language==='en')return n===1?one:many;return n%100>=11&&n%100<=14?many:n%10===1?one:n%10>=2&&n%10<=4?few:many};
const gameViews = new Set(['durak', 'barricade', 'sea', 'mafia', 'rocket', 'dot', 'poker', 'dice', 'uno']);
const gameWrites = new Map();
function api(path, body, signal, keepalive = false) {
  const request = (async () => {
    const r = await fetch('/api/'+path, {signal, keepalive, method:body?'POST':'GET', headers:{
      Authorization:'tma '+auth, ...(body?{'Content-Type':'application/json'}:{})
    }, body:body?JSON.stringify(body):undefined});
    let j;
    try {j=await r.json()} catch {throw Error(NoraI18n.t("Сервис пока недоступен. Попробуй ещё раз"))}
    if (!r.ok) {
      const serverMessage = j.error || j.message;
      throw Object.assign(Error(NoraI18n.server(serverMessage) || NoraI18n.t("Не удалось выполнить действие")),
        {status: r.status, serverMessage});
    }
    if (typeof j?.message === 'string') j.message = NoraI18n.server(j.message);
    return j;
  })();
  const game = path.split('/')[0];
  if (body && gameViews.has(game)) {
    if (!gameWrites.has(game)) gameWrites.set(game, new Set());
    const writes = gameWrites.get(game);
    writes.add(request);
    const remove = () => writes.delete(request);
    request.then(remove, remove);
  }
  return request;
}

function currentGame() {
  return window.NoraGame?.isOpen?.() ? 'world' : gameViews.has(tab) ? tab : null;
}

function requestGameExit(onExit) {
  const game = currentGame(), dialog = $('#game-exit');
  if (!game || (game === 'uno' && window.NoraUno?.outsideTable())) { onExit(); return; }
  if (dialog.open) return;
  const exit = $('#game-exit-confirm'), stay = $('#game-exit-stay'), error = $('#game-exit-error');
  error.textContent = '';
  $('#game-exit-details').textContent = {
    world: NoraI18n.t("Ты покинешь мир Норы."),
    dot: NoraI18n.t("Текущий полёт завершится."),
    uno: NoraI18n.t("Ты покинешь карточный стол."),
    dice: NoraI18n.t("Текущий тестовый бой завершится."),
    poker: NoraI18n.t("Место и печеньки сохранятся за столом. Забрать их можно после раздачи. При закрытии неактивного стола остаток вернётся на баланс."),
    rocket: NoraI18n.t("Текущий полёт завершится. Ставка будет проиграна."),
    mafia: NoraI18n.t("Ты выйдешь из лобби или сдашься в начавшейся партии."),
  }[game] || NoraI18n.t("Поиск отменится. Если партия уже началась, тебе засчитается поражение.");
  stay.onclick = () => dialog.close();
  dialog.oncancel = event => { if (exit.disabled) event.preventDefault(); };
  exit.onclick = async () => {
    exit.disabled = stay.disabled = true;
    exit.textContent = NoraI18n.t("Выходим…");
    error.textContent = '';
    try {
      if (game !== 'world' && game !== 'dot' && game !== 'poker' && game !== 'dice') {
        if (game === 'uno') await window.NoraUno?.leave();
        else {
          await Promise.allSettled(gameWrites.get(game) || []);
          await api('games/exit/' + game, {});
        }
        if (game === 'durak') window.NoraDurak?.clearRoom?.();
      }
      dialog.close();
      if ($('#sheet').open) $('#sheet').close();
      onExit();
    } catch (e) {
      error.textContent = e.message;
    } finally {
      exit.disabled = stay.disabled = false;
      exit.textContent = NoraI18n.t("Выйти");
    }
  };
  dialog.showModal();
}

window.addEventListener('pagehide', () => {
  const game = currentGame();
  if (game === 'world') window.NoraGame.close();
  else if (game && game !== 'dot' && game !== 'poker' && game !== 'dice' && game !== 'uno' && auth) api('games/exit/' + game, {}, undefined, true).catch(() => {});
});
let applicationScreen = null;

function showCitySetup(registration = {}) {
  window.NoraWinter?.mount(null);
  document.body.classList.remove('nora-desktop', 'nora-desktop-context');
  applicationScreen = null;
  cancelPageSwipe?.();
  barricadeView?.unmount();
  unmountPoker?.();
  unmountPoker = pokerHost = pokerCode = null;
  window.NoraDice?.unmount();
  data = null;
  clearNav();
  if ($('#sheet').open) $('#sheet').close();
  tg?.BackButton?.hide?.();
  const app = $('#app');
  app.dataset.screen = 'city';
  window.scrollTo(0, 0);
  app.innerHTML = `<section class="application-panel card"><div class="application-language">${NoraI18n.button()}</div>
    <span class="eyebrow">${NoraI18n.html("Нора · твой профиль")}</span>
    <h1>${NoraI18n.html("Добро пожаловать в Нору")}</h1>
    <p class="sub">${NoraI18n.html("Имя и возраст — и ты в Норе.")}</p>
    <form id="city-setup-form">
      ${registration.name ? '' : `<label>${NoraI18n.html("Имя")}<input name="name" autocomplete="given-name" maxlength="50" required value="${esc(registration.suggested_name || '')}"></label>`}
      ${registration.age ? '' : `<label>${NoraI18n.html("Возраст")}<input name="age" type="number" inputmode="numeric" min="14" max="120" step="1" required></label>`}
      <p class="application-error" id="city-setup-error" role="alert"></p>
      <button type="submit" class="primary">${NoraI18n.html("Войти")}</button>
    </form>
    <button type="button" class="secondary" id="skip-profile">${NoraI18n.html("Заполнить позже")}</button>
    ${registration.onboarding ? `<button type="button" class="secondary" id="open-application">${NoraI18n.html("Анкета на вступление")}</button>` : ''}
    ${registration.community_url ? `<button type="button" class="secondary" id="join-community">${NoraI18n.html("Чат сообщества")}</button>` : ''}
  </section>`;
  $('#skip-profile').onclick = async () => {
    if (busy) return;
    busy = true;
    try {
      if (registration.ownerPreview) await api('owner-welcome-preview', {});
      await openApp(await api('me'), false, true);
    } catch (err) { $('#city-setup-error').textContent = err.message; }
    finally { busy = false; }
  };
  const application = $('#open-application');
  if (application) application.onclick = () => showApplication(registration.onboarding, true);
  const community = $('#join-community');
  if (community) community.onclick = () => {
    if (tg?.openTelegramLink) tg.openTelegramLink(registration.community_url);
    else window.open(registration.community_url, '_blank', 'noopener,noreferrer');
  };
  const form = $('#city-setup-form');
  form.onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    const button = form.querySelector('[type="submit"]');
    const error = $('#city-setup-error');
    busy = button.disabled = true;
    button.textContent = NoraI18n.t("Сохраняем…");
    error.textContent = '';
    try {
      const fields = Object.fromEntries(new FormData(form));
      if ('age' in fields) fields.age = Number(fields.age);
      if (registration.ownerPreview) await api('owner-welcome-preview', {});
      else await api('register', fields);
      await openApp(await api('me'), true);
    } catch (err) {
      error.textContent = err.message;
    } finally {
      busy = button.disabled = false;
      button.textContent = NoraI18n.t("Войти");
    }
  };
}

function showApplication(application, canGoBack = false) {
  window.NoraWinter?.mount(null);
  document.body.classList.remove('nora-desktop', 'nora-desktop-context');
  cancelPageSwipe?.();
  applicationScreen = {...application, canGoBack};
  barricadeView?.unmount();
  unmountPoker?.();
  unmountPoker = pokerHost = pokerCode = null;
  window.NoraDice?.unmount();
  data = null;
  clearNav();
  if ($('#sheet').open) $('#sheet').close();
  tg?.BackButton?.hide?.();
  const app = $('#app');
  app.dataset.screen = 'application';
  window.scrollTo(0, 0);

  const backButton = canGoBack
    ? `<button type="button" class="secondary" id="application-back">${NoraI18n.html("В мини-приложение")}</button>`
    : '';
  const bindBack = () => {
    const back = $('#application-back');
    if (back) back.onclick = async () => {
      if (busy) return;
      try { await openApp(await api('me')); }
      catch (err) { $('#application-error').textContent = err.message; }
    };
  };
  if (application.status !== 'form') {
    const waiting = application.status === 'pending';
    app.innerHTML = `<section class="application-panel card"><div class="application-language">${NoraI18n.button()}</div>
      <h1>${waiting ? NoraI18n.t("Анкета на проверке") : NoraI18n.t("Анкета пока недоступна")}</h1>
      <p>${waiting ? NoraI18n.t("Нора сообщит решение в Telegram.")
        : NoraI18n.t("Ты сможешь подать анкету после разбана.")}</p>
      ${canGoBack ? backButton : `<button type="button" class="primary" id="application-close">${NoraI18n.html("Вернуться в чат")}</button>`}
      <button type="button" class="secondary" id="application-check">${NoraI18n.html("Проверить статус")}</button>
      <p class="application-error" id="application-error" role="status"></p>
    </section>`;
    const close = $('#application-close');
    if (close) close.onclick = () => tg?.close?.();
    bindBack();
    $('#application-check').onclick = event => refreshApplication(event.currentTarget);
    return;
  }

  app.innerHTML = `<section class="application-panel card"><div class="application-language">${NoraI18n.button()}</div>
    <h1>${NoraI18n.html("Анкета на вступление")}</h1>
    <p class="sub">${NoraI18n.html("Анкета нужна только для входа в закрытый чат.")}</p>
    <form id="application-form">
      <label>${NoraI18n.html("Имя")}
        <input name="name" autocomplete="given-name" maxlength="50" required value="${esc(application.name)}">
      </label>
      <label>${NoraI18n.html("Дата рождения")}
        <input name="birth_date" type="date" autocomplete="bday" required value="${esc(application.birth_date)}">
      </label>
      <p class="application-error" id="application-error" role="alert"></p>
      <button type="submit" class="primary">${NoraI18n.html("Отправить анкету")}</button>
    </form>
    ${backButton}
  </section>`;
  bindBack();
  const form = $('#application-form');
  form.onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    const submit = form.querySelector('[type=submit]');
    const error = $('#application-error');
    const answers = Object.fromEntries(new FormData(form));
    busy = submit.disabled = true;
    submit.textContent = NoraI18n.t("Отправляем…");
    error.textContent = '';
    try {
      const result = await api('application', {...answers, ban_version: application.ban_version});
      if (result.status === 'admitted') await openApp(await api('me'));
      else if (result.status === 'blocked') await openApp(await api('me'));
      else showApplication(result, canGoBack);
    } catch (err) {
      error.textContent = err.message;
    } finally {
      busy = submit.disabled = false;
      submit.textContent = NoraI18n.t("Отправить анкету");
    }
  };
}

async function refreshApplication(button) {
  if (busy) return;
  busy = true;
  const message = $('#application-error');
  if (button) {
    button.disabled = true;
    message.textContent = '';
  }
  try {
    const result = await api('me');
    const next = result.onboarding || (applicationScreen.canGoBack
      ? result.home?.onboarding || result.registration_required?.onboarding
      : null);
    if (next?.status !== applicationScreen.status) {
      if (next && applicationScreen.canGoBack && !result.onboarding) showApplication(next, true);
      else await openApp(result);
    }
    else if (button) message.textContent = applicationScreen.status === 'pending' ? NoraI18n.t("Модераторы ещё проверяют анкету.") : NoraI18n.t("Анкета пока недоступна.");
  } catch (err) {
    if (button) message.textContent = err.message;
  } finally {
    busy = false;
    if (button) button.disabled = false;
  }
}
function toast(s){
  const notice=$('#toast');
  const dialog=$('#sheet');
  const parent=dialog.open?dialog:document.body;
  if(notice.parentElement!==parent)parent.append(notice);
  notice.textContent=s;
  notice.style.display='block';
  clearTimeout(window.toastTimer);
  window.toastTimer=setTimeout(()=>notice.style.display='none',4000);
}
function products(list){return window.NoraShop?NoraShop.cards(list):''}
function eventCard(e){return `<article class="card event"><span class="eyebrow"><i class="dot"></i>${NoraI18n.html("Собираемся вместе")}</span><h2>${esc(e.title)}</h2>${e.starts_at?`<p>📅 ${esc(new Date(e.starts_at).toLocaleString(NoraI18n.locale,{timeZone:data.profile.timezone}))}</p>`:''}${e.description?`<p>${esc(e.description)}</p>`:''}<p>${number(e.count)} ${NoraI18n.html("в списке участников")}</p><div class="price">${e.price?number(e.price)+' 🍪':NoraI18n.t("Бесплатно")}</div><button class="primary" data-event="${esc(e.id)}" ${e.paid||(!e.price&&e.joined)?'disabled':''}>${e.paid?NoraI18n.t("Билет оплачен"):!e.price&&e.joined?NoraI18n.t("Ты в списке ✓"):e.price?NoraI18n.t("Купить билет"):NoraI18n.t("Я буду")}</button></article>`}
function navIcon(id){if(id==='interactive')return window.NoraInteractive?.icon('game')||'';const paths={community:'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M3 17c-5-1 1-7 9-10s15-2 9 3S4 19 3 17',home:'M5 3h14v18H5z M8 8h8 M8 12h8 M8 16h6',shop:'M4 8h16v13H4z M8 8V5a4 4 0 0 1 8 0v3',events:'M4 5h16v16H4z M4 10h16 M8 2v5 M16 2v5',wallet:'M3 6h17v15H3z M3 6V3h14 M15 12h6v5h-6z',pet:'M8 11c-2 0-4 3-4 5s2 3 4 2c2-1 2-1 4-1s2 0 4 1c2 1 4 0 4-2s-2-5-4-5c-2 0-2 1-4 1s-2-1-4-1z M5 5v2 M10 3v3 M15 3v3 M20 5v2',lk:'M5 21v-2a7 7 0 0 1 14 0v2 M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8'};return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="${paths[id]}"/></svg>`}
const navTabShapes={home:'<rect x="14" y="9" width="36" height="46" rx="6"/><path d="M23 22h18M23 32h18M23 42h12"/>',shop:'<rect x="11" y="24" width="42" height="33" rx="6"/><path d="M22 26v-7a10 10 0 0 1 20 0v7"/>',community:'<circle cx="32" cy="32" r="17"/><path d="M13.2 37.2C3 43.4 4.5 48 10.8 48.3c7.7.4 22.5-5.7 33.4-12.2C54.7 29.9 60 24.4 57 20.9c-2.4-2.8-8-1.9-14.7.7"/>',events:'<rect x="12" y="17" width="40" height="39" rx="6"/><path d="M22 10v14M42 10v14M12 29h40"/><circle cx="23" cy="40" r="2.5" fill="currentColor" stroke="none"/>'};
function navTabIcon(id){return navTabShapes[id]?`<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${navTabShapes[id]}</svg>`:navIcon(id)}
let pokerModule, pokerHost, unmountPoker, pokerCode;
const pokerViewportStyle = document.createElement('style');
pokerViewportStyle.textContent = `
html:has(#app[data-screen="poker"]),body:has(#app[data-screen="poker"]){height:100%;overflow:hidden!important;overscroll-behavior:none}
#app[data-screen="poker"],body.nora-mini-player-active #app[data-screen="poker"]{position:fixed!important;inset:0;height:100dvh;min-height:0!important;max-height:100dvh;overflow:hidden!important;box-sizing:border-box;background:#09090b}
#app[data-screen="poker"] #poker-root{height:100%;min-height:0;overflow:hidden;overscroll-behavior:none}
`;
document.head.append(pokerViewportStyle);
function mountPoker() {
  if (tab !== 'poker') {
    unmountPoker?.();
    unmountPoker = pokerHost = pokerCode = null;
    return;
  }
  const host = $('#poker-root');
  if (!host || host === pokerHost) return;
  pokerHost = host;
  tg?.expand?.();
  const tournament = pokerCode === 'dec26-tournament';
  const code = tournament ? undefined : pokerCode;
  pokerModule ??= import('/poker-assets/table.js?v=dec26-table-1').catch(error => {
    pokerModule = null;
    throw error;
  });
  pokerModule.then(module => {
    if (tab !== 'poker' || !host.isConnected) return;
    host.replaceChildren();
    unmountPoker = module.mount(host, {
      api,
      code,
      tournament,
      playerId: String(tg?.initDataUnsafe?.user?.id ?? data.user.user_id),
      exit: () => goToTab('games'),
      share: url => {
        const link = 'https://t.me/share/url?url=' + encodeURIComponent(url)
          + '&text=' + encodeURIComponent(NoraI18n.t("Сыграем в покер в Норе?"));
        if (tg?.openTelegramLink) tg.openTelegramLink(link);
        else window.open(link, '_blank', 'noopener');
      },
    });
  }).catch(() => {
    if (host.isConnected) host.innerHTML = ("<p class=\"sub\">" + NoraI18n.html("Покер пока недоступен.") + "</p><button type=\"button\" data-tab=\"games\" class=\"secondary\">" + NoraI18n.html("К играм") + "</button>");
  });
}

let durakModule, durakInboxRoom, durakEntry;
function openDurak(entry) {
  goToTab('durak', () => { durakEntry = entry; });
}
function mountDurak() {
  if (tab !== 'durak') { durakEntry = null; window.NoraDurak?.unmount(); return; }
  const root = document.getElementById('durak-root');
  if (window.NoraDurak) { window.NoraDurak.mount(root); return; }
  if (!document.getElementById('durak-style')) {
    const css = document.createElement('link');
    css.id = 'durak-style'; css.rel = 'stylesheet'; css.href = '/durak.css?v=logo-accent';
    document.head.append(css);
  }
  durakModule ??= import('/durak.js?v=card-audio-1').catch(() => {
    durakModule = null;
    if (tab === 'durak' && root.isConnected) {
      const retry = document.createElement('button');
      retry.className = 'secondary'; retry.textContent = NoraI18n.t("Загрузить стол ещё раз");
      retry.onclick = mountDurak; root.replaceChildren(retry);
    }
  });
  durakModule.then(module => { if (module && tab === 'durak') module.mount(document.getElementById('durak-root')); });
}
let barricadeModule, barricadeView, barricadeEntry;

function openBarricade(entry) {
  goToTab('barricade', () => { barricadeEntry = entry; });
}
function mountBarricade() {
  if (tab !== 'barricade') { barricadeEntry = null; barricadeView?.unmount(); return; }
  const root = document.getElementById('barricade-root');
  for (const [id, href] of [['durak-style', '/durak.css?v=logo-accent'], ['barricade-style', '/barricade.css?v=logo-accent']]) {
    if (document.getElementById(id)) continue;
    const css = document.createElement('link');
    css.id = id; css.rel = 'stylesheet'; css.href = href;
    document.head.append(css);
  }
  barricadeModule ??= import('/barricade.js?v=community-open-1').catch(() => {
    barricadeModule = null;
    if (!root.isConnected || tab !== 'barricade') return;
    const retry = document.createElement('button');
    retry.className = 'secondary'; retry.textContent = NoraI18n.t("Загрузить Баррикаду ещё раз");
    retry.onclick = mountBarricade; root.replaceChildren(retry);
  });
  barricadeModule.then(view => {
    if (!view || !root.isConnected || tab !== 'barricade') return;
    barricadeView = view;
    view.mount(root, barricadeEntry);
    barricadeEntry = null;
  });
}

const mainTabScreens = {
  home: () => window.NoraHome?.screen(),
  shop: category => window.NoraShop?.screen(category),
  community: () => window.NoraCommunity?.screen(),
  events: variant => window.NoraEvents?.screen(variant === 'list'),
  lk: () => profileScreen(data.user),
  commands: () => window.NoraCommands?.screen(),
  staffchat: () => window.NoraStaffChat?.screen() || ("<section class=\"nora-staff-chat\"><h1>" + NoraI18n.html("Чат Норы") + "</h1><p class=\"sub\">" + NoraI18n.html("Экран чата не загрузился. Закрой и заново открой Нору.") + "</p><button type=\"button\" data-tab=\"community\" class=\"secondary\">" + NoraI18n.html("Назад") + "</button></section>"),
  admin: () => window.NoraAdmin?.render() || ("<p>" + NoraI18n.html("Открываем админ-панель…") + "</p>"),
  wallet: () => window.NoraCabinet?.walletScreen(),
  pet: () => window.NoraPet?.screen(),
  history: () => window.NoraCabinet?.historyScreen(),
  notices: () => window.NoraCabinet?.noticesScreen(),
};
function viewContent(view, variant) {
  if (Object.hasOwn(mainTabScreens, view)) return mainTabScreens[view](variant) || '';
  if (window.NoraSea?.handles(view)) return NoraSea.screen(view);
  if (window.NoraInteractive?.handles(view)) return NoraInteractive.screen(view);
  return '';
}
const screenHTML = content => `${demo?("<div class=\"demo\">" + NoraI18n.html("Демонстрация · пример данных, покупки отключены") + "</div>"):''}${content}`;
const viewKey = (view, variant) => view + ':' + (variant ?? '');
const viewScroll = new Map();
let renderedViewKey;
function rememberViewScroll() {
  const variant = tab === 'shop' ? window.NoraShop?.currentCategory() :
    tab === 'events' ? (window.NoraEvents?.editorOpen() ? 'editor' : 'list') : null;
  const key = viewKey(tab, variant);
  if (renderedViewKey && key !== renderedViewKey && !routeMotionExcluded.has($('#app').dataset.screen)) {
    viewScroll.delete(renderedViewKey);
    viewScroll.set(renderedViewKey, window.scrollY);
    if (viewScroll.size > 12) viewScroll.delete(viewScroll.keys().next().value);
  }
  const changed = Boolean(renderedViewKey && key !== renderedViewKey);
  renderedViewKey = key;
  return changed;
}
let cancelPageSwipe, pageTouchInProgress;

function renderAppPreview() {
  const app = $('#app');
  const profile = data.registration_required;
  const name = data.user.profile_name || data.user.telegram_name || NoraI18n.t("Друг");
  const application = data.home?.onboarding;
  const mainAction = data.needs_review
    ? (application?.status === 'pending' ? "Статус заявки" : "Анкета на вступление")
    : "Войти";
  const description = data.needs_review
    ? "Мини-приложение можно посмотреть. Чтобы вернуть доступ к остальным разделам, дождись одобрения новой анкеты."
    : "Знакомься с Норой. Для входа нужны только имя и возраст.";
  app.dataset.screen = 'home';
  app.innerHTML = `<section class="community-home">
    <div class="home-intro">${NoraLogo.markup(true)}<div class="home-intro-copy">
      <h1>${NoraI18n.html("Добро пожаловать в Нору")}</h1><p class="home-tagline">${esc(name)}</p>
    </div></div>
    <section class="home-access">
      <span class="eyebrow">${NoraI18n.html("Профиль ·")} ${number(data.profile.fill_percent)}%</span>
      <h2>${NoraI18n.html("Знакомство с Норой")}</h2><p>${NoraI18n.html(description)}</p>
      <button type="button" class="primary" id="complete-pre-profile">${NoraI18n.html(mainAction)}</button>
      ${!data.needs_review && (application || data.home?.community_url)
        ? `<button type="button" class="text-btn" data-home-chat>${NoraI18n.html("Чат сообщества")}</button>` : ''}
    </section>
    <div class="home-shortcuts">
      <button class="home-shortcut home-shortcut-games" data-tab="games"><b>${NoraI18n.html("Игры")}</b>
        <span>${NoraI18n.html("Вместе или соло")}</span>${window.NoraInteractive?.icon('game') || ''}</button>
      ${data.needs_review ? '' : '<button type="button" class="home-shortcut" data-open-chess><b>Шахматы</b><span>Бесплатно · с другом</span></button>'}
      <button class="home-shortcut home-shortcut-pet" data-tab="pet"><b>${NoraI18n.html("Питомец")}</b>
        <span>${NoraI18n.html("Твой спутник")}</span>${window.NoraShop?.svg('pets') || ''}</button>
    </div>
    <section class="home-news"><div class="home-section-heading"><h2>${NoraI18n.html("Что нового")}</h2>
      <button type="button" class="text-btn" data-home-news>${NoraI18n.html("Все новости →")}</button></div>
      <div class="home-updates home-carousel">${(data.home?.news || []).map(item =>
        `<button type="button" class="home-news-article" data-home-article="${item.number}"><b>${NoraI18n.html(item.title)}</b>
          <p>${NoraI18n.html(item.summary)}</p></button>`).join('')}</div>
    </section>
  </section>`;
  $('#complete-pre-profile').onclick = () => {
    if (profile) showCitySetup(profile);
    else if (application) showApplication(application, true);
  };
  renderNav('home', name);
}

let renderedProfile = null;
let unoInviteCode;
function render(swiped = false){if(!data)return;applyProfileTheme(data.profile);if(data.onboarding){showApplication(data.onboarding);return}if(data.preview){renderAppPreview();return}if (tab === 'dice') tab='games';if(tab==='uno' && data.uno_available!==true)tab='games';if(profileTabLocked(tab))tab='lk';window.NoraCabinet?.syncHistory();window.NoraShop?.preloadSeasonal();window.NoraPeople?.start();const u=data.user,name=u.profile_name||u.telegram_name||NoraI18n.t("Друг");let content=viewContent(tab);
if(tab==='barricade')content=("<section id=\"barricade-root\"><p class=\"sub\">" + NoraI18n.html("Открываем Баррикаду…") + "</p></section>");
if(tab==='dot')content=window.NoraDot?.screen()||("<p>" + NoraI18n.html("DOT не загрузилась. Открой Нору заново.") + "</p>");
if(tab==='uno')content='<section id="uno-root" aria-label="UNO"><p class="sub">UNO…</p></section>';
if(tab==='dice')content='<section id="dice-root"><p class="sub">DICE…</p></section>';
if(tab==='poker')content=("<section id=\"poker-root\"><p class=\"sub\">" + NoraI18n.html("Открываем стол…") + "</p></section>");
if(tab==='durak')content=("<section id=\"durak-root\"><p class=\"sub\">" + NoraI18n.html("Открываем карточный стол…") + "</p></section>");
const app=$('#app'), html=screenHTML(content);
const changedView = rememberViewScroll();
const openingPreview = changedView && !swiped ? captureOpeningPage(app) : null;
if(tab!=='pet'){window.NoraPetSendoff?.leave();window.NoraPetSendoff?.closeReunion();}
const winterFocus = document.activeElement?.closest('[data-winter-action]');
const sameProfile = tab === 'lk' && app.dataset.screen === 'lk' && renderedProfile === html;
renderedProfile = tab === 'lk' ? html : null;
const expanded=app.dataset.screen===tab
  ?new Set([...app.querySelectorAll('details[open][data-retain-open]')].map(el=>el.dataset.retainOpen))
  :null;
app.dataset.screen=tab;
if(tab==='dot'&&!expanded)window.scrollTo(0,0);
if(tab==='home'&&window.NoraHome)NoraHome.render(app,html);
else if (!sameProfile && !(tab === 'durak' && app.querySelector('#durak-root')) &&
         !(tab === 'barricade' && app.querySelector('#barricade-root')) &&
         !(tab === 'dot' && app.querySelector('#dot-root')) &&
         !(tab === 'poker' && app.querySelector('#poker-root')) &&
         !(tab === 'uno' && app.querySelector('#uno-root')) &&
         !(tab === 'dice' && app.querySelector('#dice-root'))) app.innerHTML=html;
window.NoraDesktop?.sync(name);
window.NoraWinter?.mount(app, tab);
if (winterFocus?.isConnected && document.activeElement !== winterFocus) winterFocus.focus({preventScroll:true});
mountPoker();
if (tab === 'uno') {
  window.NoraUno?.mount(app.querySelector('#uno-root'), {
    api, tg, user: u, inviteCode: unoInviteCode, onAccount: account => { data.user.cookies = account.cookies; },
  });
  unoInviteCode = undefined;
} else window.NoraUno?.unmount();
if(tab==='dice')window.NoraDice?.mount(app.querySelector('#dice-root'), {api,tg,exit:()=>goToTab('games')});else window.NoraDice?.unmount();
mountDurak();
mountBarricade();
if(tab==='dot')window.NoraDot?.mount(app.querySelector('#dot-root'));else window.NoraDot?.unmount();
if(expanded?.size)for(const el of app.querySelectorAll('details[data-retain-open]')){
  if(expanded.has(el.dataset.retainOpen))el.open=true;
}
if(tab==='admin')window.NoraAdmin?.mount();
const selected = navSection(tab);renderNav(selected,name);window.NoraShop?.syncBack();window.NoraInteractive?.mount();window.NoraSea?.mount?.();window.NoraCommunity?.mount();window.NoraStaffChat?.mount();window.NoraEvents?.mount();loadAvatar();animateRouteChange(app,selected,swiped === true,openingPreview);window.NoraPetRoam?.sync(tab,data.pet,()=>goToTab('pet',null,true),u.user_id)}


// Animate route changes only. Refreshes and game-internal renders should remain still.
const routeMotionExcluded = new Set(['durak', 'barricade', 'sea', 'mafia', 'rocket', 'dot', 'poker', 'dice', 'uno']);
const navTabs = [['home', 'Новости'], ['community', 'Коммьюнити'], ['lk', 'Профиль']];
const routeMotionOrder = navTabs.map(([id]) => id);
function navSection(view) {
  if (view === 'home') return 'home';
  return ['lk', 'wallet', 'history', 'notices', 'admin', 'pet'].includes(view) ? 'lk' : 'community';
}
let previousRouteKey = null, previousRouteSection = null, routeMotion = null;
function captureOpeningPage(app) {
  const from = app.dataset.screen;
  if (!from || app.inert || navReducedMotion.matches || typeof app.animate !== 'function' ||
      routeMotionExcluded.has(from) || routeMotionExcluded.has(tab) || $('dialog[open]')) return null;
  const fromIndex = routeMotionOrder.indexOf(from), toIndex = routeMotionOrder.indexOf(tab);
  const paging = fromIndex >= 0 && toIndex >= 0;
  if (!paging && toIndex >= 0) return null;
  const page = app.cloneNode(true);
  page.id = 'nora-swipe-preview';
  page.classList.remove('app-enter', 'nora-back-outgoing');
  page.style.transform = '';
  page.style.top = -window.scrollY + 'px';
  page.querySelectorAll('video[autoplay],audio[autoplay]').forEach(media => media.removeAttribute('autoplay'));
  return {page, paging, direction: paging && toIndex < fromIndex ? -1 : 1};
}
function playOpeningPage(app, {page, paging, direction}) {
  const layer = document.createElement('div');
  layer.className = 'nora-swipe-viewport';
  layer.dataset.back = '';
  layer.dataset.opening = '';
  layer.inert = true;
  layer.setAttribute('aria-hidden', 'true');
  layer.append(page);
  app.after(layer);
  app.classList.remove('app-enter');
  app.classList.add('nora-back-outgoing');
  const width = document.documentElement.clientWidth;
  const timing = {duration:290, easing:'cubic-bezier(.22,.72,.25,1)'};
  const slide = (element, start, end) => element.animate([
    {transform:`translate3d(${start}px,0,0)`}, {transform:`translate3d(${end}px,0,0)`}
  ], timing);
  const animations = [
    slide(app, direction * width, 0),
    slide(page, 0, -direction * width * (paging ? 1 : .22)),
  ];
  const motion = {opening:true, cancel() {
    if (routeMotion !== motion) return;
    routeMotion = null;
    animations.forEach(animation => animation.cancel());
    layer.remove();
    app.classList.remove('nora-back-outgoing');
  }};
  routeMotion = motion;
  Promise.all(animations.map(animation => animation.finished)).then(motion.cancel, motion.cancel);
}
function animateRouteChange(app, selected, swiped, openingPreview) {
  const key = renderedViewKey;
  if (key === previousRouteKey) return;
  cancelPageSwipe?.();
  const oldKey = previousRouteKey, oldSection = previousRouteSection;
  previousRouteKey = key;
  previousRouteSection = selected;
  routeMotion?.cancel();
  routeMotion = null;
  if (swiped || !oldKey || routeMotionExcluded.has(tab) || navReducedMotion.matches || typeof app.animate !== 'function') return;
  if (openingPreview) { playOpeningPage(app, openingPreview); return; }
  const from = routeMotionOrder.indexOf(oldSection), to = routeMotionOrder.indexOf(selected);
  const distance = from >= 0 && to >= 0 && from !== to ? (to > from ? 14 : -14) : 0;
  const rise = distance ? 2 : 10;
  const animation = app.animate([
    {opacity:.8, transform:'translate3d(' + distance + 'px,' + rise + 'px,0)'},
    {opacity:1, transform:'translate3d(0,0,0)'}
  ], {duration:270, easing:'cubic-bezier(.22,.72,.25,1)'});
  routeMotion = animation;
  animation.addEventListener('finish', () => {
    if (routeMotion === animation) routeMotion = null;
  }, {once: true});
}


// Keep the dock mounted across poll updates and route changes.
const navReducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let liquidNav;
function clearNav() {
  liquidNav?.destroy();
  liquidNav = null;
  $('#nav').replaceChildren();
}
function selectDockTab(next) {
  if (next !== tab) goToTab(next, undefined, true, {dock: true});
}
function renderNav(selected, name) {
  const nav = $('#nav');
  if (!nav.firstElementChild) {
    nav.innerHTML = '<canvas class="nav-optics" aria-hidden="true"></canvas><i class="nav-lens" aria-hidden="true"></i>' +
      navTabs.map(([id, title]) => `<button type="button" data-tab="${id}" aria-label="${NoraI18n.html(title)}" aria-current="false">${id === 'lk' ?
        '<span class="nav-profile-wrap"><span class="nav-profile-photo" data-own-avatar></span><i class="nav-unread-dot" aria-hidden="true"></i></span>' :
        navTabIcon(id)}</button>`).join('');
    liquidNav = window.NoraLiquidNav?.mount(nav, $('#app'), tg, selectDockTab);
  }
  const photo = nav.querySelector('[data-own-avatar]');
  if (!data.has_avatar || !photo.querySelector(NoraAvatars.selector)) {
    const initial = (name.match(/[\p{L}\p{N}]/u)?.[0] || '?').toUpperCase();
    if (photo.textContent !== initial || photo.firstElementChild) photo.textContent = initial;
  }
  nav.querySelector('.nav-profile-wrap').classList.toggle('has-unread', !!data.unread_notices);
  for (const button of nav.querySelectorAll('button')) {
    const active = button.dataset.tab === selected;
    button.classList.toggle('active', active);
    button.setAttribute('aria-current', active ? 'page' : 'false');
    const locked = profileTabLocked(button.dataset.tab);
    button.classList.toggle('nav-preview-locked', data.preview === true && locked);
    button.setAttribute('aria-disabled', String(locked && data.preview !== true));
  }
  liquidNav?.select(selected);
}

let sheetContentMotion = null;
function sheet(html, {animate = true} = {}) {
  const dialog = $('#sheet'), content = $('#sheet-content'), wasOpen = dialog.open;
  sheetContentMotion?.cancel();
  sheetContentMotion = null;
  content.innerHTML = html;
  if (!wasOpen) { dialog.showModal(); return; }
  // A confirmation inside the same drawer moves only its content.
  if (!animate || navReducedMotion.matches || typeof content.animate !== 'function') return;
  sheetContentMotion = content.animate([
    {offset: 0, opacity: .75, transform: 'translate3d(0,8px,0)'},
    {offset: .5, opacity: .95, transform: 'translate3d(0,2px,0)'},
    {offset: 1, opacity: 1, transform: 'translate3d(0,0,0)'}
  ], {duration: 220, easing: 'cubic-bezier(.2,.7,.3,1)'});
}
async function product(sku){await window.NoraShop?.product(sku)}
async function perform(path,payload,b=$('#pay'),onSuccess){
  if(busy)return;
  busy=true;if(b)b.disabled=true;
  try{
    const r=await api(path,payload);
    onSuccess?.(r);
    $('#sheet').close();toast(r.message||NoraI18n.t("Готово"));uiHaptic('success');
    try{data=await api('me');render();loadAvatar()}catch{toast((r.message||NoraI18n.t("Готово"))+NoraI18n.t(" Данные обновятся при следующем открытии."))}
    return r;
  }catch(e){toast(e.message);uiHaptic('error');if(b)b.disabled=false}
  finally{busy=false}
}
function bookEvent(button) {
  const event = data.events.find(item => item.id === button.dataset.event);
  if (!event) return;
  if (demo) { toast(NoraI18n.t("Это демонстрация. Запись доступна при входе через Telegram")); return; }
  const payload = {event_id: event.id, price: event.price};
  if (event.registration_only) {
    void perform('events/join', payload, button);
    return;
  }
  sheet(`<span class="eyebrow">${NoraI18n.html("Встретимся?")}</span><h2>${esc(event.title)}</h2><p class="sub">${event.price?NoraI18n.t("Стоимость билета"):NoraI18n.t("Участие бесплатное")}</p><div class="amount">${event.price?number(event.price)+' 🍪':'0 🍪'}</div><button class="primary" id="pay">${event.price?NoraI18n.t("Подтвердить оплату"):NoraI18n.t("Подтвердить участие")}</button>`);
  $('#pay').onclick = () => perform('events/join', payload);
}
function goToTab(next, prepare, refreshAfter = false, {swiped = false, dock = false, after, scrollY = 0} = {}) {
  if (data?.preview) {
    if (next === 'home') return;
    $('#complete-pre-profile')?.click();
    return;
  }
  if (next === 'uno' && data?.uno_available !== true) {toast('SOON');return;}
  if (next === 'dice') next = 'games';
  if (profileTabLocked(next)) {
    toast(NoraI18n.t("Заполни профиль на 100%, чтобы открыть этот раздел"));
    uiHaptic('warning');
    return;
  }
  if (['durak', 'uno', 'barricade', 'poker'].includes(next)) window.NoraCardGameAudio?.prime(next);
  NoraShop.leaveGameTo(next, () => {
    cancelPageSwipe?.();
    prepare?.();
    const from = tab;
    tab = next;
    NoraShop.tabChanged(tab, from);
    render(swiped);
    window.scrollTo({top: scrollY, behavior:'instant'});
    if (next === 'notices') window.NoraCabinet?.refreshCurrent();
    if ((dock || swiped) && navSection(from) !== navSection(tab)) {
      uiHaptic('selection');
    }
    after?.();
    if ((refreshAfter || from === 'uno') && tab !== 'admin') refresh();
  });
}

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.tab && b.closest('#nav')) { selectDockTab(b.dataset.tab); return; }
  if (b.dataset.tab) goToTab(b.dataset.tab, () => {
    if (b.dataset.barricadeInvite) barricadeEntry = {id:b.dataset.barricadeInvite};
    if (b.dataset.durakInvite) durakInboxRoom = b.dataset.durakInvite;
  }, true);
  if (b.dataset.filter) {filter=b.dataset.filter;render()}
  if (b.dataset.product) product(b.dataset.product);
  if (b.hasAttribute('data-reputation')) showReputation();
  if (b.dataset.event) bookEvent(b);
  if (b.hasAttribute('data-profile')) goToTab('lk');
  if (b.id==='edit-profile') editProfile();
  if (b.id==='change-avatar') $('#avatar-file').click();
});
$('#sheet').addEventListener('close',()=>{
  sheetContentMotion?.cancel();
  sheetContentMotion = null;
  const dialog=$('#sheet');
  if(dialog.open)return;
  $('#sheet-content').replaceChildren();
  const notice=$('#toast');
  if(notice.parentElement===dialog)document.body.append(notice);
});
$('#dismiss').onclick=()=>{if(!window.NoraProfileTrack?.back?.())$('#sheet').close()};$('#sheet').addEventListener('click',e=>{if(e.target===$('#sheet')){const r=e.target.getBoundingClientRect();if(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right){if(!window.NoraProfileTrack?.back?.())e.target.close()}}});
function openPokerTournament() {
  const title = '<span class="eyebrow">26 декабря</span><h2>Покерный турнир Норы</h2>';
  sheet(title + '<p class="sub" id="tournament-loading" role="status">Загружаем запись…</p>');
  const loading = $('#tournament-loading');
  function draw(info) {
    const status = info.enrolled ? 'Ты уже в списке. Повторно платить не нужно.'
      : !info.open ? 'Запись закрыта.'
      : 'Подтверждая запись, ты оплачиваешь вход печеньками Норы.';
    const allowed = info.open && !info.enrolled && info.balance >= info.price;
    const button = info.open && !info.enrolled
      ? '<button type="button" class="primary" id="tournament-confirm"' + (allowed ? '' : ' disabled') + '>'
        + (allowed ? 'Подтвердить за ' + number(info.price) + ' 🍪' : 'Недостаточно печенек') + '</button>'
      : '';
    sheet(title + '<p class="sub">Онлайн и офлайн · Участников: ' + number(info.participants) + '</p>'
      + '<p class="sub">Вход: ' + number(info.price) + ' 🍪 · Твой баланс: ' + number(info.balance) + ' 🍪</p>'
      + '<p role="status">' + status + '</p>' + button
      + (info.enrolled ? '<button type="button" class="secondary" id="tournament-enter">Открыть турнирный стол</button>' : '')
      + (info.organizer && info.table_day && info.open
        ? '<button type="button" class="secondary" id="tournament-start">Начать турнир</button>' : '')
      + '<p class="sub" id="tournament-error" role="alert"></p>');
    const start = $('#tournament-start');
    if (start) start.onclick = async () => {
      start.disabled = true;
      try {
        await api('poker/tournament/table/start', {});
        if (start.isConnected) draw({...info, open: false});
      } catch (error) {
        if (start.isConnected) {
          $('#tournament-error').textContent = error.message;
          start.disabled = false;
        }
      }
    };
    const enter = $('#tournament-enter');
    if (enter) enter.onclick = () => {
      $('#sheet').close();
      goToTab('poker', () => { pokerCode = 'dec26-tournament'; });
    };
    const confirm = $('#tournament-confirm');
    if (!confirm || !allowed) return;
    confirm.onclick = async () => {
      confirm.disabled = true;
      try {
        const updated = await api('poker/tournament', {confirm: true});
        data.user.cookies = updated.balance;
        if (confirm.isConnected && $('#sheet').open) draw(updated);
      } catch (error) {
        if (confirm.isConnected) {
          $('#tournament-error').textContent = error.message;
          confirm.disabled = false;
        }
      }
    };
  }
  return api('poker/tournament').then(info => {
    if (loading.isConnected && $('#sheet').open) draw(info);
  }).catch(error => {
    if (loading.isConnected) loading.textContent = error.message;
  });
}

let chessModule, chessLinkUsed;
async function openNoraChess(code) {
  window.NoraCardGameAudio?.prime('chess');
  try {
    chessModule ||= import('/chess-v1/game.mjs?v=clocks-1').catch(error => { chessModule = null; throw error; });
    const chess = await chessModule;
    chess.open({api, tg, code, noOnline: !auth || data?.needs_review === true});
  } catch (error) { toast(error.message); }
}

async function openNoraChessInvitation(token, recipient = Number(tg?.initDataUnsafe?.user?.id ?? data?.user?.user_id)) {
  window.NoraCardGameAudio?.prime('chess');
  try {
    const {room_id} = await api('games/invite', {game:'chess', recipient, room_id:token});
    if ($('#sheet')?.open) $('#sheet').close();
    await openNoraChess(room_id);
  } catch (error) { toast(error.message); }
}

function openNoraChessFromStart() {
  if (chessLinkUsed) return;
  const param = telegramStartParam();
  const target = /^nora_inv_chess_([1-9][0-9]{0,15})_([a-f0-9]{24})$/.exec(param);
  if (target) {
    chessLinkUsed = true;
    void openNoraChessInvitation(target[2], Number(target[1]));
    return;
  }
  const match = /^nora_chess_([a-f0-9]{24})$/.exec(param);
  if (!match && param !== 'nora_to_chess') return;
  chessLinkUsed = true;
  void openNoraChess(match?.[1]);
}

document.addEventListener('click', event => {
  if (!event.target.closest('button[data-open-chess]')) return;
  const sheet = $('#sheet');
  if (sheet?.open) sheet.close();
  void openNoraChess();
});

function telegramStartParam() {
  return tg?.initDataUnsafe?.start_param || new URLSearchParams(location.search).get('tgWebAppStartParam') || new URLSearchParams(location.search).get('nora_inline_route') || '';
}

function botReplyRoute() {
  if (history.state?.noraView) return null;
  const param = telegramStartParam();
  if (param === 'nora_poker_dec26_table') return {view: 'poker', pokerCode: 'dec26-tournament'};
  if (param === 'nora_poker_dec26') return {view: 'home', pokerTournament: true};
  const storyReward = /^nora_story1000_(share|submit)$/.exec(param);
  if (storyReward) return {view: 'home', storyReward: storyReward[1]};
  if (param === 'nora_to_music') return {view: 'community', showMusic: true};
  const incognito = /^nora_inc_([A-Za-z0-9_-]{24})$/.exec(param);
  if (incognito) return {view: 'community', incognitoToken: incognito[1]};
  const uno = /^nora_uno_([A-HJ-NP-Z2-9]{6})$/.exec(param);
  if (uno) return {view: 'uno', unoCode: uno[1]};
  const poker = /^nora_poker_([A-HJ-NP-Z2-9]{8})$/.exec(param);
  if (poker) return {view: 'poker', pokerCode: poker[1]};
  const quick = /^nora_q_(durak|barricade)_([a-f0-9]{16})$/.exec(param);
  if (quick) return {view: quick[1], quickRoom: quick[2]};
  const invite = /^nora_inv_(mafia|sea|durak|barricade|poker)_([1-9][0-9]{0,15})_([A-Za-z0-9_-]{8,22})$/.exec(param);
  if (invite) return {view: invite[1], invite: {game: invite[1], recipient: Number(invite[2]), room_id: invite[3]}};
  const barricade = /^nora_b_([A-Za-z0-9_-]{22})$/.exec(param);
  if (barricade) return {view: 'barricade', code: barricade[1]};
  if (/^nora_(?:d_[A-Za-z0-9_-]{22}|i_[a-f0-9]{16})$/.test(param)) return {view: 'durak'};
  const event = /^nora_event_([A-Za-z0-9_-]{1,64})$/.exec(param);
  if (event) return {view: 'events', eventId: event[1]};
  if (param === 'nora_to_anonymous') return {view: 'community', openAnonymous: true};
  const screen = /^nora_to_(home|wallet|lk|dice|uno|commands|cookies|shop|pet|notices|games|mafia|rocket|events|community|durak|barricade|dot|poker)$/.exec(param);
  if (screen?.[1] === 'cookies') return {view: 'shop', category: '__cookies'};
  if (screen) return {view: screen[1]};
  const shop = /^nora_(cat|item)_([a-zA-Z0-9_-]{1,64})$/.exec(param);
  if (!shop) return null;
  if (shop[1] === 'cat') return {view: 'shop', category: shop[2]};
  const item = data.products.find(product => product.sku === shop[2]);
  return {view: 'shop', category: item?.category, sku: shop[2]};
}

function openLobbyFromLink() {
  if (telegramStartParam() !== 'nora_lobby') return;
  if (profileTabLocked('community')) {toast(NoraI18n.t("Заполни профиль на 100%, чтобы открыть лобби"));return}
  window.NoraIntro?.finish(true);
  // The game script is deferred and may still be loading when /api/me returns.
  if (window.NoraGame) window.NoraGame.open();
  else document.addEventListener('DOMContentLoaded', () => window.NoraGame?.open(), {once: true});
}

async function openGameProfileFromLink() {
  const match = /^nora_card_([A-Za-z]{3,16}_[a-f0-9]{24})$/.exec(telegramStartParam());
  if (!match) return;
  window.NoraIntro?.finish(true);
  try {
    await api('nora-game/chat/profile', {card:match[1]});
    if (tg?.close) tg.close();
    else toast(NoraI18n.t("Профиль отправлен в группу Норы."));
  } catch (error) {
    toast(error.message);
  }
}

function openPersonFromLink() {
  const match = /^nora_profile_([1-9][0-9]{0,15})$/.exec(telegramStartParam());
  if (!match) return;
  const id = Number(match[1]);
  if (!Number.isSafeInteger(id)) return;
  window.NoraIntro?.finish(true);
  void window.NoraPeople?.visit(id);
}

async function openWidgetNoticeFromLink() {
  const match = /^nora_notice_([0-9a-f]{32})$/.exec(telegramStartParam());
  if (!match) return;

  try {
    const notice = await api('notices/widget/' + match[1]);
    const target = notice.target;
    const blocked = profileTabLocked(target);
    if (!blocked) {
      tab = target === 'reputation' ? 'lk' : target;
      window.NoraShop?.tabChanged(tab);
      render();
      window.scrollTo(0, 0);
    }
    const timestamp = new Date(notice.event_at).toLocaleString(NoraI18n.locale);
    const details = esc(notice.details || notice.preview).replace(/\r?\n/g, '<br>');
    sheet(`<span class="eyebrow">${NoraI18n.html("Уведомление от")} ${esc(notice.sender_label)}</span>
      <h2>${esc(notice.title)}</h2><p class="sub">${esc(timestamp)}${notice.context ? ' · ' + esc(notice.context) : ''}</p>
      <p>${details}</p>${blocked ? ("<p class=\"sub\">" + NoraI18n.html("Заполни профиль на 100% в ЛК, чтобы открыть раздел.") + "</p>") :
        `<button type="button" class="primary" id="notice-target">${esc(notice.target_label)}</button>`}`);
    const button = $('#notice-target');
    if (button) button.onclick = () => {
      if (target === 'reputation') showReputation();
      else $('#sheet').close();
    };
  } catch (error) {
    toast(error.message);
  }
}

const memberScreensReady = new Promise(resolve => {
  document.addEventListener('DOMContentLoaded', resolve, {once: true});
});

async function openApp(result, justRegistered = false, previewOnly = false) {
  if (result.onboarding) {
    showApplication(result.onboarding);
    window.NoraIntro?.finish(true);
    return;
  }
  if (result.preview) {
    if (!previewOnly && !result.needs_review && result.registration_required) {
      showCitySetup(result.registration_required);
      window.NoraIntro?.finish(true);
      openNoraChessFromStart();
      return;
    }
    await memberScreensReady;
    applicationScreen = null;
    data = result;
    tab = 'home';
    document.body.classList.remove('nora-desktop', 'nora-desktop-context');
    render();
    window.scrollTo(0, 0);
    window.NoraIntro?.finish(true);
    if (!result.needs_review) openNoraChessFromStart();
    return;
  }
  if (result.owner_welcome_preview && !previewOnly) {
    showCitySetup({ownerPreview: true, suggested_name: result.user.telegram_name || ''});
    window.NoraIntro?.finish(true);
    return;
  }
  if (result.registration_required || result.city_required) {
    showCitySetup(result.registration_required || {});
    window.NoraIntro?.finish(true);
    openNoraChessFromStart();
    return;
  }
  await memberScreensReady;
  applicationScreen = null;
  data = result;
  tab = memberStartTab;
  const requested = NoraI18n.switched ? null : botReplyRoute();
  const linked = justRegistered && requested?.view !== 'dot' && !requested?.storyReward && !requested?.pokerTournament && requested?.pokerCode !== 'dec26-tournament' ? null : requested;
  let view = linked?.view || (!justRegistered && window.NoraShop?.route()?.view) || memberStartTab;
  const blockedLink = linked && profileTabLocked(view);
  const topupClosed = linked?.category === '__cookies' && !data.cookie_shop?.enabled;
  let inviteError;
  if (linked?.invite && !blockedLink) {
    try {
      const {room_id} = await api('games/invite', linked.invite);
      if (view === 'durak') durakInboxRoom = room_id;
      if (view === 'barricade') barricadeEntry = {id: room_id};
      if (view === 'poker') pokerCode = room_id;
    } catch (error) {
      view = 'games';
      inviteError = error.message;
    }
  }
  if (linked?.quickRoom && !blockedLink) {
    if (view === 'durak') durakEntry = {quick: linked.quickRoom};
    if (view === 'barricade') barricadeEntry = {quick: linked.quickRoom};
  }
  if (linked?.pokerCode && !blockedLink) pokerCode = linked.pokerCode;
  if (linked?.code && !blockedLink) barricadeEntry = {code: linked.code};
  if (linked?.invite || linked?.code || linked?.pokerCode || linked?.quickRoom || linked?.view === 'dot') window.NoraIntro?.finish(true);
  if (view === 'uno' && data.uno_available !== true) tab = 'games';
  else if (view === 'dice') tab = 'games';
  else if (blockedLink) tab = 'lk';
  else if (view === 'admin' && data.admin_available) tab = 'admin';
  else if (['home','commands','pet','lk','wallet','history','notices','interactive','games','mafia','rocket','sea','durak','barricade','dot','poker','dice','uno','friends','community','events'].includes(view)) tab = view;
  else if (view === 'shop') {
    tab = 'shop';
    window.NoraShop?.resume(linked ? (topupClosed ? null : linked.category ?? null) : undefined);
  }
  if (tab === 'uno' && linked?.unoCode) {
    unoInviteCode = linked.unoCode;
    window.NoraIntro?.finish(true);
  }
  if (tab === 'pet' && !profileTabLocked(tab) && history.state?.noraView !== 'pet') {
    window.NoraShop?.tabChanged(tab, 'lk');
  } else if (linked && !blockedLink) {
    window.NoraShop?.tabChanged(tab);
  }
  if (linked?.eventId && !blockedLink) {
    window.NoraIntro?.finish(true);
    window.NoraEvents?.focusEvent(linked.eventId);
  }
  render();
  openNoraChessFromStart();
  loadAvatar();
  void window.NoraLiveNotices?.poll();
  if (NoraI18n.switched) {
    window.NoraIntro?.finish(true);
    return;
  }
  if (telegramStartParam() === 'nora_gift_launch_20261130') {
    window.NoraIntro?.finish(true);
    void window.NoraLaunchGift?.open();
    return;
  }
  if (justRegistered && !linked) { void window.NoraAppTour?.start(); return; }
  if (telegramStartParam() === 'nora_home_screen') {
    window.NoraIntro?.finish(true);
    window.NoraHomeScreen?.open();
  }
  if (blockedLink) toast(NoraI18n.t("Заполни профиль на 100%, чтобы открыть этот раздел"));
  else if (inviteError) toast(inviteError);
  else if (linked?.unoCode && tab !== 'uno') toast(NoraI18n.t("UNO пока доступна участникам закрытого теста"));
  else if (topupClosed) toast(NoraI18n.t("Пополнение временно недоступно"));
  else if (linked?.eventId && !data.events?.some(event => event.id === linked.eventId)) {
    toast(NoraI18n.t("Мероприятие больше недоступно"));
  }
  if (tab === 'shop' && linked?.sku) {
    if (data.products.some(product => product.sku === linked.sku)) void product(linked.sku);
    else toast(NoraI18n.t("Товар больше недоступен"));
  }
  if (linked?.incognitoToken && !blockedLink) {
    window.NoraIntro?.finish(true);
    window.NoraIncognito?.open(linked.incognitoToken);
  }
  if (linked?.openAnonymous && !blockedLink) {
    window.NoraIntro?.finish(true);
    window.NoraIncognito?.open();
  }
  if (linked?.showMusic) {
    window.NoraIntro?.finish(true);
    void window.NoraProfileTrack?.showLibrary();
  }
  if (linked?.pokerTournament && !blockedLink) {
    window.NoraIntro?.finish(true);
    void openPokerTournament();
  }
  if (linked?.storyReward && !blockedLink) {
    window.NoraIntro?.finish(true);
    window.NoraStories?.openReward(linked.storyReward);
  }
  openLobbyFromLink();
  openPersonFromLink();
  void openWidgetNoticeFromLink();
  void openGameProfileFromLink();
  if (!chessLinkUsed && !linked && !/^nora_(?:lobby|home_screen|notice_|person_|game_|card_|profile_)/.test(telegramStartParam()) && [memberStartTab,'home'].includes(tab)) void window.NoraAppTour?.start();
}

async function startApp() {
  try {
    if (!auth) {
      // Inline-mode WebViews intentionally have no signed initData.
      // Reopen the main app by its Telegram deep link; never bypass authentication.
      const inlineRoute = new URLSearchParams(location.search).get('nora_inline_route') || '';
      const safeRoute = /^nora_(?:lobby|chess_[a-f0-9]{24}|inv_chess_[1-9][0-9]{0,15}_[a-f0-9]{24}|uno_[A-HJ-NP-Z2-9]{6}|to_(?:home|wallet|lk|shop|community|games|durak|poker|barricade|dot|dice|uno|chess|anonymous|pet|events|notices|music|commands))$/.test(inlineRoute)
        ? inlineRoute : 'nora_to_home';
      const link = 'https://t.me/nora_community_bot?startapp=' + safeRoute;
      function openNative(url) {
        try {
          if (tg?.openTelegramLink) { tg.openTelegramLink(url); return; }
        } catch (_) {}
        location.href = url;
      }
      window.NoraIntro?.finish(true);
      $('#app').innerHTML = `<div class="empty"><h1>Нора</h1><p>Открываем приложение через Telegram</p>
        <button class="primary" id="inline-reopen">Открыть Нору</button></div>`;
      $('#inline-reopen').onclick = () => openNative(link);
      if (inlineRoute && tg?.openTelegramLink) {
        // Some clients require a second tap; the visible button remains a fallback.
        try { tg.openTelegramLink(link); } catch (_) {}
      }
      return;
    }
    await openApp(await api('me'));
  } catch (e) {
    window.NoraIntro?.finish(true);
    $('#app').innerHTML = `<div class="empty"><h1>${NoraI18n.html("Сейчас вернёмся.")}</h1><p>${esc(e.message)}</p><button class="primary" id="retry">${NoraI18n.html("Попробовать ещё раз")}</button></div>`;
    $('#retry').onclick = () => location.reload();
  } finally {
    window.NoraIntro?.ready();
  }
}
void startApp();

function profileScreen(u){return window.NoraCabinet?.profileScreen(u)||''}
function editProfile(){
  const u=data.user, revision=data.revision;
  sheet(`<span class="eyebrow">${NoraI18n.html("Твой профиль")}</span><h2>${NoraI18n.html("Расскажи о себе")}</h2>
    <form id="profile-form">
      <label>${NoraI18n.html("Имя")}<input name="profile_name" maxlength="50" required value="${esc(u.profile_name||u.telegram_name||'')}"></label>
      <label>${NoraI18n.html("Дата рождения")}<input name="birth_date" type="date" required value="${esc(u.birth_date||'')}"></label>
      <label>${NoraI18n.html("Город")}<input name="city" minlength="2" maxlength="100" required value="${esc(u.city||'')}"></label>
      <label>${NoraI18n.html("О себе")}<textarea name="profile_bio" maxlength="280" required rows="3">${esc(u.profile_bio||'')}</textarea></label>
      <p class="sub">${NoraI18n.html("Для изменения города выбери вариант из подсказок. Возраст — от 14 до 120.")}</p>
      <button class="primary" id="pay" type="submit">${NoraI18n.html("Сохранить профиль")}</button>
    </form>`);
  const form=$('#profile-form');
  window.NoraCity.mount(form,u.city||'');
  form.onsubmit=e=>{
    e.preventDefault();
    try{
      const fields=Object.fromEntries(new FormData(form));
      const city_id=window.NoraCity.choice(form,u.city||'');
      perform('profile',{fields,revision,...(city_id?{city_id}:{})});
    }catch(error){toast(error.message)}
  };
}
const AVATAR_MAX_MB = 64;
const AVATAR_ACCEPT = 'image/*,.heic,.heif';
async function uploadPhoto(file, endpoint, headers) {
  if (!file.size) throw Error(NoraI18n.t("Файл пустой. Выбери другое фото"));
  if (file.size > AVATAR_MAX_MB * 1024 * 1024) throw Error(`${NoraI18n.t("Фото должно быть не больше")} ${AVATAR_MAX_MB} ${NoraI18n.t("МБ")}`);
  const response = await fetch('/api/' + endpoint, {
    method: 'POST',
    headers: {Authorization: 'tma ' + auth, 'Content-Type': 'application/octet-stream', ...headers},
    body: file,
  }).catch(() => {
    throw Error(NoraI18n.t("Не удалось отправить фото. Проверь интернет и попробуй ещё раз"));
  });
  const result = await response.json().catch(() => ({}));
  if (response.status === 413) throw Error(NoraI18n.server(result.error) || `${NoraI18n.t("Фото должно быть не больше")} ${AVATAR_MAX_MB} ${NoraI18n.t("МБ")}`);
  if (!response.ok) throw Error(NoraI18n.server(result.error) || NoraI18n.t("Не удалось загрузить фото"));
  return result;
}
async function uploadProfileVideo(file, headers) {
  if (!data.can_edit_video_avatar) throw Error(NoraI18n.t("Сначала подключи видео-аватар в магазине"));
  if (!file.size || file.size > 20 * 1024 * 1024 ||
      (file.type !== 'video/mp4' && !/\.mp4$/i.test(file.name))) {
    throw Error(NoraI18n.t("Выбери видео MP4 до 20 МБ"));
  }
  const response = await fetch('/api/profile/avatar/video', {
    method: 'POST',
    headers: {Authorization: 'tma ' + auth, 'Content-Type': 'video/mp4', ...headers},
    body: file,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(NoraI18n.server(result.error) || NoraI18n.t("Не удалось загрузить файл"));
  return result;
}
let ownAvatar=null,avatarKey='',avatarLoading=false;
function paintOwnAvatar(root = document) {
  if (!ownAvatar || avatarKey !== data.revision) return;
  root.querySelectorAll('#profile-photo,[data-own-avatar]').forEach(node => {
    const scope = node.id === 'profile-photo' ? 'profile' : node.closest('#nav') ? 'dock' : 'desktop';
    NoraAvatars.paint(node, ownAvatar, scope, {alt: NoraI18n.t("Фото профиля")});
  });
}
async function loadAvatar(){
  if(!data?.has_avatar){
    if(ownAvatar)URL.revokeObjectURL(ownAvatar.url);
    ownAvatar=null;avatarKey='';return;
  }
  const key=data.revision;
  if(ownAvatar&&avatarKey===key){paintOwnAvatar();return}
  if(avatarLoading)return;
  avatarLoading=true;
  try{
    const headers={Authorization:'tma '+auth};
    if(ownAvatar?.etag)headers['If-None-Match']=ownAvatar.etag;
    const r=await fetch('/api/profile/avatar',{headers});
    const blob=r.ok?await r.blob():null;
    if(!data?.has_avatar||data.revision!==key)return;
    if(blob){
      if(ownAvatar)URL.revokeObjectURL(ownAvatar.url);
      ownAvatar=NoraAvatars.fromBlob(blob,r.headers.get('ETag'));
    }else if(r.status!==304)return;
    avatarKey=key;paintOwnAvatar();
  }catch{ /* A failed request leaves the initial in the circle. */ }
  finally{avatarLoading=false;if(data?.has_avatar&&data.revision!==key)queueMicrotask(loadAvatar)}
}
document.addEventListener('change', async e => {
  if (e.target.id !== 'avatar-file') return;
  const file = e.target.files?.[0];
  if (!file || busy) return;
  e.target.value = '';
  const button = $('#change-avatar');
  busy = true;
  if (button) button.disabled = true;
  try {
    const isVideo = file.type.startsWith('video/') || /\.mp4$/i.test(file.name);
    const headers = {'X-Profile-Revision': data.revision};
    toast(NoraI18n.t(isVideo ? "Загружаем видео…" : "Загружаем фото…"));
    const result = isVideo ? await uploadProfileVideo(file, headers) :
      await uploadPhoto(file, 'profile/avatar', headers);
    toast(result.message);
    data = await api('me');
    render();
  } catch (err) {
    toast(err.message);
  } finally {
    if (button) button.disabled = false;
    busy = false;
  }
});
async function refresh() {
  if (!auth || busy || document.hidden || pageTouchInProgress?.()) return;
  if (applicationScreen && applicationScreen.status !== 'form') {
    await refreshApplication();
    return;
  }
  if (!data || tab === 'admin' || tab === 'staffchat' || $('#sheet').open) return;
  if (window.NoraEvents?.editorOpen()) return;
  if (tab === 'durak' || tab === 'barricade' || tab === 'dot' || tab === 'poker' || tab === 'dice' || tab === 'uno') return;
  if (window.NoraSea?.refreshCurrent() || window.NoraInteractive?.refreshCurrent()) return;
  try {
    const current = data, theme = data.profile?.theme;
    const fresh = await api('me');
    if (busy || $('#sheet').open || data !== current || data.profile?.theme !== theme || pageTouchInProgress?.()) return;
    if (Boolean(fresh.preview) !== Boolean(current.preview) || fresh.onboarding) {
      await openApp(fresh);
      return;
    }
    if (fresh.preview && JSON.stringify(fresh) === JSON.stringify(current)) return;
    data = fresh;
    render();
    if (data && !data.preview) window.NoraCabinet?.refreshCurrent();
  } catch (e) {
    toast(e.message);
  }
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});setInterval(refresh,30000);

/* Live banners follow server unread state; only explicit actions mark read. */
window.NoraLiveNotices = (() => {
  let user = null, seen = new Set(), queue = [], active = null, timer = 0, polling = false, news = null;
  let host = null, nextTimer = 0;
  const gameNames = {durak:"Дурак",barricade:"Баррикада",poker:"Покер",chess:"Шахматы"};
  const titles = {gifts:"Новый подарок",games:"Игры",events:"Событие Норы",shop:"Магазин",pet:"Питомец",widget_nora:"Новости Норы",widget_events:"Событие Норы",widget_rewards:"Награда",widget_reputation:"Репутация",widget_shop:"Магазин",news:"Обновление Норы"};
  const symbols = {gifts:"🎁",games:"🎮",events:"✦",shop:"◈",pet:"🐾",widget_rewards:"✦",widget_reputation:"♡",news:"✦"};
  const translate = s => NoraI18n.server(s) || s;
  function persist() {
    try { localStorage.setItem("nora-live-notices:"+user, JSON.stringify({seen:[...seen].slice(-120),news})); } catch {}
  }
  function switchUser(uid) {
    if (user === uid) return;
    clearTimeout(timer);clearTimeout(nextTimer);
    if(host) {try{host.hidePopover?.()}catch{} host.remove();host=null;}
    user=uid;seen=new Set();queue=[];active=null;news=null;
    try {const old=JSON.parse(localStorage.getItem("nora-live-notices:"+uid)||"{}");seen=new Set(old.seen||[]);news=old.news??null;}catch{}
  }
  function remember(id) {
    seen.add(id);
    if(seen.size>160)seen=new Set([...seen].slice(-120));
    persist();
  }
  function ensureHost() {
    if(host)return host;
    host=document.createElement("aside");host.id="nora-live-banner";
    host.setAttribute("popover","manual");host.hidden=true;
    host.innerHTML='<div class="nora-live-top"><button class="nora-live-body" type="button"><span class="nora-live-icon" aria-hidden="true"></span><span class="nora-live-copy"><b></b><span></span></span></button><button class="nora-live-close" type="button" aria-label="Close">×</button></div><div class="nora-live-actions"><button type="button" class="nora-live-open"></button><button type="button" class="nora-live-read"></button></div>';
    const css=document.createElement("style");
    css.textContent=`
      #nora-live-banner{position:fixed;inset:calc(max(var(--safe-top,0px),calc(var(--device-top,0px) + 48px)) + 8px) max(12px,var(--safe-right,0px)) auto max(12px,var(--safe-left,0px));width:auto;max-width:400px;margin:0 auto;padding:0;box-sizing:border-box;z-index:100050;display:flex;align-items:center;gap:3px;border:1px solid #ffffff25;border-radius:19px;background:rgba(25,25,30,.94);color:#fff;box-shadow:0 10px 34px #0006,inset 0 1px #ffffff14;-webkit-backdrop-filter:blur(24px) saturate(145%);backdrop-filter:blur(24px) saturate(145%);overflow:hidden;animation:nora-live-in .3s cubic-bezier(.2,.8,.2,1);touch-action:pan-x}
      #nora-live-banner[hidden]{display:none!important}#nora-live-banner::backdrop{background:transparent;pointer-events:none}
      #nora-live-banner .nora-live-body,#nora-live-banner .nora-live-close{background:transparent;border:0;box-shadow:none;color:inherit;min-height:0;height:auto;margin:0;text-align:left;font-family:system-ui,sans-serif;touch-action:manipulation}
      #nora-live-banner .nora-live-body{display:flex;align-items:center;gap:11px;flex:1;min-width:0;padding:11px 0 11px 12px;border-radius:0}
      #nora-live-banner .nora-live-icon{flex:0 0 34px;height:34px;display:grid;place-items:center;border-radius:11px;color:#fff;background:#ffffff12;font-size:17px}
      #nora-live-banner .nora-live-copy{flex:1;min-width:0;display:grid;gap:3px;font-size:12px;line-height:1.3;color:#c9c9d0}
      #nora-live-banner .nora-live-copy b{font-size:13px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      #nora-live-banner .nora-live-copy>span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
      #nora-live-banner .nora-live-arrow{color:#a7a7b0;font-size:20px}
      #nora-live-banner .nora-live-close{padding:0 10px;width:34px;min-width:34px;height:38px;display:grid;place-items:center;font-size:20px;color:#b7b7bf;border-radius:0}
      #nora-live-banner{flex-direction:column;align-items:stretch;padding:2px 8px 8px;gap:0}#nora-live-banner .nora-live-top{display:flex;align-items:center}#nora-live-banner .nora-live-actions{display:flex;gap:6px;padding:0 4px}#nora-live-banner .nora-live-actions button{flex:1;border-radius:10px;padding:8px 6px;background:#ffffff12;color:#fff;font:600 12px system-ui;min-height:32px}#nora-live-banner .nora-live-actions .nora-live-open{background:var(--red,#ff0750);color:#fff}
      @keyframes nora-live-in{from{opacity:0;transform:translateY(-14px) scale(.98)}to{opacity:1;transform:none}}
      @media(prefers-reduced-motion:reduce){#nora-live-banner{animation:none}}
    `;
    document.head.append(css);document.body.append(host);
    host.querySelector(".nora-live-close").onclick=()=>void resolveActive(false);
    host.querySelector(".nora-live-read").onclick=()=>void resolveActive(false);
    host.querySelector(".nora-live-open").onclick=()=>void resolveActive(true);
    host.querySelector(".nora-live-body").onclick=()=>void resolveActive(true);
    let startY=null;
    host.addEventListener("touchstart",e=>{startY=e.touches[0]?.clientY??null;},{passive:true});
    host.addEventListener("touchend",e=>{if(startY!==null&&startY-(e.changedTouches[0]?.clientY??startY)>28)void resolveActive(false);startY=null;},{passive:true});
    return host;
  }
  function dismiss() {
    clearTimeout(timer);
    if(host){try{host.hidePopover?.()}catch{}host.hidden=true;}
    active=null;clearTimeout(nextTimer);nextTimer=setTimeout(showNext,450);
  }
  function showNext() {
    if(active||!queue.length||document.hidden||!data?.user||document.body.classList.contains("intro-playing"))return;
    const item=queue.shift();active=item;
    if(item.kind==="news")remember(item.id);
    const el=ensureHost(),modal=[...document.querySelectorAll("dialog[open]")].at(-1);
    (modal||document.body).append(el);
    el.querySelector(".nora-live-icon").textContent=symbols[item.kind]||"✦";
    const heading=item.game?NoraI18n.t("Приглашение в игру")+" · "+NoraI18n.t(gameNames[item.game]||item.game):translate(item.title||titles[item.kind]||"Нора");
    el.querySelector("b").textContent=heading;
    el.querySelector(".nora-live-copy>span").textContent=translate(item.text||"");
    el.querySelector(".nora-live-close").setAttribute("aria-label",NoraI18n.t("Закрыть"));
    el.hidden=false;
    try{el.showPopover?.()}catch{}
    el.querySelector(".nora-live-open").textContent=NoraI18n.t(item.game?"Перейти в игру":"Открыть");
    el.querySelector(".nora-live-read").textContent=NoraI18n.t("Прочитано");
    if(item.kind==="news")timer=setTimeout(dismiss,7000);
  }
  let resolving=false;
  async function resolveActive(open) {
    const item=active;if(!item||resolving)return;
    resolving=true;
    try {
      if(item.kind!=="news")await api("notices",{action:"read_item",id:item.id});
      if(active!==item)return;
      dismiss();if(open)openItem(item);
      void poll();window.NoraCabinet?.refreshCurrent();
    }catch(error){toast(error.message)}finally{resolving=false;}
  }
  function openItem(item) {
    const run=()=>{
      if(!data?.user||data.user.user_id!==user)return;
      const game=item.game;
      if(game==="chess"&&item.room){
        void openNoraChessInvitation(item.room, user);
      } else if(game&&item.room&&Object.hasOwn(gameNames,game)&&tab!==game&&!profileTabLocked(game)){
        goToTab(game,()=>{if(game==="durak")durakInboxRoom=item.room;if(game==="barricade")barricadeEntry={id:item.room};if(game==="poker")pokerCode=item.room;});
      } else if(item.kind==="news")goToTab("home",null,false,{after:()=>{void refresh().then(()=>document.querySelector("[data-home-news]")?.click());}});
      else {
        const target=item.target==="reputation"?"lk":(["notices","lk","shop","events","history"].includes(item.target)?item.target:({gifts:"lk",events:"events",shop:"shop",pet:"pet",games:"games",widget_events:"events",widget_shop:"shop",widget_reputation:"lk",widget_rewards:"notices",widget_nora:"notices"}[item.kind]||"notices"));
        goToTab(profileTabLocked(target)?"notices":target,null,true);
      }
    };
    const modal=[...document.querySelectorAll("dialog[open]")].at(-1);
    if(modal&&modal.id!=="sheet"){
      const expires=Date.now()+60000;
      modal.addEventListener("close",()=>{if(Date.now()<expires)run();},{once:true});
      return;
    }
    if(modal?.id==="sheet")modal.close();
    run();
  }
  async function poll() {
    if(!auth||!data?.user||data.preview||document.hidden||polling||applicationScreen)return;
    const uid=data.user.user_id;switchUser(uid);polling=true;
    try{
      const result=await api("notices/live");
      if(document.hidden||data?.user?.user_id!==uid)return;
      const items=result.items||[];
      if(active&&active.kind!=="news"&&!items.some(i=>i.id===active.id))dismiss();
      queue=[...items.filter(i=>i.id!==active?.id),...queue.filter(i=>i.kind==="news")];
      const pending=new Set(queue.map(i=>i.id));
      const previousUnread=data.unread_notices;
      data.unread_notices=result.unread??items.length;
      if(tab==="notices"&&previousUnread!==data.unread_notices)window.NoraCabinet?.refreshCurrent();
      document.querySelector(".nav-profile-wrap")?.classList.toggle("has-unread",!!data.unread_notices);
      const latest=result.news;
      if(latest){
        const previous=news??data.home?.news?.[0]?.number??latest.id;
        if(latest.id>previous){
          const id="news:"+latest.id;
          if(!seen.has(id)&&!pending.has(id))queue.push({id,kind:"news",title:latest.title,text:latest.text});
        }
        news=latest.id;persist();
      }
      showNext();
    }catch{}finally{polling=false;}
  }
  document.addEventListener("visibilitychange",()=>{if(document.hidden){if(active){if(active.kind!=="news")queue.unshift(active);dismiss();}}else{void poll();showNext();}});
  setInterval(poll,10000);
  return {poll};
})();


function showReputation(){const levels=data.levels||[];sheet(`<span class="eyebrow">${NoraI18n.html("Репутация в Норе")}</span><h2>${NoraI18n.html("Твой вклад —")}<br>${NoraI18n.html("твои возможности")}</h2><p class="sub">${NoraI18n.html("Сейчас у тебя")} ${number(data.user.reputation)} ${NoraI18n.html("/ 100. Поддержка участников даёт +5 репутации, отрицательная оценка — −5. Себе менять репутацию нельзя. Одного человека можно отметить до 10 раз в день в пределах общего лимита. Нора ИИ открывается со 2-го уровня питомца.")}</p>${levels.map(l=>`<section class="rep-level"><h3>${esc(NoraI18n.t(l.label))} · ${esc(NoraI18n.t(l.range))}</h3><p>${NoraI18n.html("Скидка")} ${number(l.discount)}% · ${number(l.daily_actions)} ${plural(l.daily_actions,NoraI18n.t("действие"),NoraI18n.t("действия"),NoraI18n.t("действий"))} ${NoraI18n.html("в день.")}<br>${NoraI18n.html("Нора ИИ · до")} ${number(l.ai_daily_requests)} ${NoraI18n.html("запросов в день.")}<br>${l.can_minus?NoraI18n.t("Можно поддерживать и понижать репутацию."):NoraI18n.t("Можно только поддерживать участников.")}</p></section>`).join('')}<p class="sub">${NoraI18n.html("Серебро — от 70, золото — от 90. Чтобы расти выше 69, заполни все четыре поля профиля. Автоматический рост за активность ограничен 89; до золота помогает поддержка участников. Ниже порога ограничений взаимодействия недоступны.")}</p><h2>${NoraI18n.html("Для твоей репутации")}</h2>${products(data.products.filter(p=>p.category==='reputation'))}`)}
// Floating scroll toggle: jumps to the very bottom of the page and back to the top.
(() => {
  const btn = $('#scroll-jump');
  if (!btn) return;
  const atBottom = () => window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 24;
  function update() {
    if ($('#app')?.dataset.screen === 'dot') { btn.classList.remove('visible','show-up'); return; }
    const scrollable = document.documentElement.scrollHeight - window.innerHeight > 24;
    const down = !atBottom();
    btn.classList.toggle('visible', scrollable);
    btn.classList.toggle('show-up', !down);
    btn.setAttribute('aria-label', down ? NoraI18n.t("В самый низ") : NoraI18n.t("В самый верх"));
  }
  btn.addEventListener('click', () => {
    if ($('#app')?.dataset.screen === 'dot') return;
    window.scrollTo({top: atBottom() ? 0 : document.documentElement.scrollHeight, behavior: 'smooth'});
  });
  window.addEventListener('scroll', update, {passive: true});
  window.addEventListener('resize', update);
  new MutationObserver(update).observe($('#app'), {childList: true, subtree: true, attributes: true, attributeFilter: ['data-screen']});
  update();
})();

// Monochrome symbols inherit the prefix color on every platform.
window.NoraPrefixSymbol = emoji => {
  const paths = {
    '🎉':'m4 20 4-13 9 9-13 4Z M7 11l6 6 M12 3v3 M17 3l-2 4 M21 8l-4 1 M19 13h2 M5 4l1 2',
    '🛡️':'M12 3 4 6v6c0 4 5 7 8 9 3-2 8-5 8-9V6l-8-3Z M9 12l2 2 4-4',
    '👑':'m3 6 5 5 4-7 4 7 5-5-2 12H5L3 6Z M6 21h12',
    '👮':'m4 7 8-4 8 4-3 4H7L4 7Z M7 11c-1 6 2 9 5 9s6-3 5-9 M10 7h4 M6 22l3-2 M18 22l-3-2',
    '♥':'M20 5c-3-3-6-1-8 1-2-2-5-4-8-1-5 5 2 11 8 16 6-5 13-11 8-16Z',
    '★':'m12 3 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1 3-6Z',
    '⭐':'m12 3 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1 3-6Z',
    '🔥':'M13 3c1 5 6 7 6 12a7 7 0 0 1-14 0c0-3 2-5 4-7 0 3 1 4 2 5 2-3 2-6 2-10Z',
    '🌙':'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z',
    '💎':'m3 9 4-5h10l4 5-9 12L3 9Z M3 9h18 M7 4l5 17 5-17',
    '🌿':'M5 21C5 10 10 4 20 3c0 10-5 17-15 14 M5 17l9-8'
  };
  if (emoji === '67') return '<span class="role-prefix-symbol role-prefix-number" aria-hidden="true">67</span>';
  const path = Object.hasOwn(paths, emoji) ? paths[emoji] : '';
  return path ? `<svg class="role-prefix-symbol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>` : '';
};
// Role colors and text are allowlisted/escaped before becoming markup.
window.NoraPrefix = p => {
  if (!p || !['red','orange','gold','green','blue','purple','pink'].includes(p.color)) return '';
  return `<span class="role-prefix role-prefix--${p.color}">${NoraPrefixSymbol(p.emoji)}${esc(p.text)}</span>`;
};

/* Touch navigation and the shared music drawer. Never intercept game controls. */
(() => {
  const app = $('#app'), player = $('#sheet'), mini = $('#nora-mini-player');
  const excluded = 'input,textarea,select,video,audio,canvas,[contenteditable]:not([contenteditable="false"]),[data-no-swipe]';
  const backExcluded = '#nora-mini-player,.staff-chat-bubble,.pc-item-turn';
  const curve = 'cubic-bezier(.22,.72,.25,1)';
  let touch = null, settling = false, suppressUntil = 0, pageSwipe = null, trackMotion = null;
  const full = () => player.open && !!player.querySelector('#nora-now-playing');
  const blocked = () => !data?.profile || app.inert || $('#nav').inert ||
    currentGame() || document.body.classList.contains('intro-playing');
  const miniReady = () => !mini.hidden && (player.open && player.classList.contains('music-mini-docked') && mini.parentElement === player
    || !blocked() && !document.querySelector('dialog[open]'));
  const pageReady = () => !blocked() && !document.querySelector('dialog[open]') &&
    routeMotionOrder.includes(tab) && !window.NoraEvents?.editorOpen();
  const neighbor = (dx) => {
    const index = routeMotionOrder.indexOf(tab) + (dx < 0 ? 1 : -1);
    const next = routeMotionOrder[index];
    return next && !profileTabLocked(next) ? next : null;
  };
  const horizontalScroller = (target) => {
    for (let el = target; el && el !== app; el = el.parentElement) {
      if (el.scrollWidth > el.clientWidth + 4 &&
          /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
    }
    return false;
  };
  const point = (list, id) => Array.from(list).find(t => t.identifier === id);
  const shift = (el, x, y) => {
    if (!navReducedMotion.matches) el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
  };
  // Build the neighbour from the same screen markup while keeping the active route mounted.
  const previewViewport = document.createElement('div');
  previewViewport.className = 'nora-swipe-viewport';
  previewViewport.inert = true;
  previewViewport.setAttribute('aria-hidden', 'true');
  const preview = document.createElement('main');
  preview.id = 'nora-swipe-preview';
  previewViewport.append(preview);

  const backReady = t => !blocked() && t.from === tab && t.href === location.href &&
    (!t.dialog || (t.dialog.open && t.dialog.contains(document.activeElement))) &&
    (!t.sheetContent || t.sheetContent === $('#sheet-content').firstElementChild) &&
    (!t.layers || t.layers.isActive()) &&
    window.NoraShop?.canSwipeBack(t.dialog);
  const backShift = (t, offset) => {
    const travel = t.layers ? Math.min(16, t.width * .04) : t.width * .22;
    return (offset / t.width - 1) * travel;
  };
  const backShade = (t, offset) => 1 - offset / t.width;
  const slideAcross = (el, from, to, timing) => el.animate([
    {transform: `translate3d(${from}px,0,0)`}, {transform: `translate3d(${to}px,0,0)`}
  ], timing);
  const backLayers = t => t.layers || {front:app, behind:preview};
  function prepareBack(t) {
    if (!t.dialog) {
      const {view, variant} = window.NoraShop.backRoute();
      t.scrollY = viewScroll.get(viewKey(view, variant)) || 0;
      if (!navReducedMotion.matches) {
        preview.dataset.screen = view;
        preview.innerHTML = screenHTML(viewContent(view, variant));
        preview.style.top = -t.scrollY + 'px';
        paintOwnAvatar(preview);
        previewViewport.dataset.back = '';
        previewViewport.hidden = false;
        app.after(previewViewport);
        app.classList.add('nora-back-outgoing');
      }
    } else if (!navReducedMotion.matches) {
      t.layers = t.sheetContent?.previewMusicBack?.();
      if (!t.layers) t.dialog.classList.add('nora-back-dialog');
    }
  }
  function drawBack(t) {
    t.offset = Math.max(0, Math.min(t.dx, t.width));
    if (navReducedMotion.matches) return;
    if (t.dialog && !t.layers) {
      t.dialog.style.setProperty('--back-offset', t.offset + 'px');
      t.dialog.style.setProperty('--back-shade', backShade(t, t.offset));
    } else {
      const {front, behind} = backLayers(t);
      shift(front, t.offset, 0);
      shift(behind, backShift(t, t.offset), 0);
    }
  }

  // Keep the content mounted through the touch and the WebView's scroll momentum.
  let lastPageScroll = -Infinity;
  window.addEventListener('scroll', () => { lastPageScroll = performance.now(); }, {passive:true});
  pageTouchInProgress = () => touch?.kind === 'page' || touch?.kind === 'back' || Boolean(pageSwipe) ||
    window.NoraPortrait?.isPanning() || performance.now() - lastPageScroll < 150;
  cancelPageSwipe = () => {
    if (touch?.kind === 'page' || touch?.kind === 'back') touch = null;
    if (!pageSwipe) return;
    cancelAnimationFrame(pageSwipe.frame);
    pageSwipe.animations?.forEach(animation => animation.cancel());
    if (pageSwipe.layers) {
      const {front, behind, clear} = pageSwipe.layers;
      front.style.removeProperty('transform');
      behind.style.removeProperty('transform');
      clear();
    }
    const dialog = pageSwipe.dialog;
    if (dialog) {
      dialog.classList.remove('nora-back-dialog', 'nora-back-dialog-settling');
      dialog.style.removeProperty('--back-offset');
      dialog.style.removeProperty('--back-shade');
    }
    pageSwipe = null;
    previewViewport.remove();
    delete previewViewport.dataset.back;
    preview.replaceChildren();
    preview.dataset.screen = '';
    preview.style.removeProperty('top');
    app.classList.remove('nora-back-outgoing');
    app.style.removeProperty('transform');
    document.documentElement.classList.remove('nora-page-swiping');
    settling = false;
  };
  function settleBack(t, cancelled) {
    const velocity = performance.now() - t.sampleAt < 90 ? t.velocity : 0;
    const distance = Math.min(112, t.width * .28);
    const commit = !cancelled && backReady(t) && t.dx > Math.abs(t.dy) * 1.25 &&
      (t.dx >= distance || (t.dx >= 38 && t.dx + velocity * 140 >= distance && velocity > .3));
    const end = commit ? t.width : 0;
    const complete = () => {
      if (pageSwipe !== t) return;
      if (commit && backReady(t)) {
        uiHaptic('soft');
        const options = {swiped:true, scrollY:t.scrollY};
        if (window.NoraShop.goBack(t.dialog, options)) return;
      }
      cancelPageSwipe();
    };
    if (navReducedMotion.matches || typeof app.animate !== 'function' || t.offset === end) {
      complete();
      return;
    }
    if (t.dialog && !t.layers) {
      t.dialog.classList.add('nora-back-dialog-settling');
      t.dialog.style.setProperty('--back-shade', backShade(t, end));
    }
    const duration = commit ? Math.max(165, Math.min(275, 160 + (end - t.offset) * .28)) : 220;
    const timing = {duration, easing: curve, fill:'forwards'};
    if (t.dialog && !t.layers) {
      t.animations = [t.dialog.animate([{translate: t.offset + 'px 0'}, {translate: end + 'px 0'}], timing)];
    } else {
      const {front, behind} = backLayers(t);
      t.animations = [
        slideAcross(front, t.offset, end, timing),
        slideAcross(behind, backShift(t, t.offset), backShift(t, end), timing),
      ];
    }
    Promise.all(t.animations.map(animation => animation.finished)).then(complete, complete);
  }

  function movePage(t, dx) {
    const direction = Math.sign(dx);
    const next = direction && neighbor(dx);
    t.offset = next ? direction * Math.min(t.width, Math.abs(dx))
      : direction * (t.width * .16) * (1 - Math.exp(-Math.abs(dx) / (t.width * .55)));
    if (navReducedMotion.matches) return;

    if (next && preview.dataset.screen !== next) {
      preview.dataset.screen = next;
      preview.innerHTML = screenHTML(mainTabScreens[next]() || '');
      paintOwnAvatar(preview);
      if (!previewViewport.isConnected) app.after(previewViewport);
    }
    previewViewport.hidden = !next;
    shift(preview, t.offset - direction * t.width, 0);
    shift(app, t.offset, 0);
  }

  function settlePage(t, cancelled) {
    // Give recent motion weight without letting an old flick count after a pause.
    const velocity = performance.now() - t.sampleAt < 85 ? t.velocity : 0;
    const distance = Math.abs(t.dx);
    const projected = (t.dx + velocity * 160) * Math.sign(t.dx);
    const commit = distance >= t.width * .42 ||
      (distance >= 24 && velocity * Math.sign(t.dx) > .25 && projected >= t.width * .28);
    const next = !cancelled && commit && pageReady() && t.from === tab ? neighbor(t.dx) : null;
    const direction = Math.sign(t.dx);
    const end = next ? direction * t.width : 0;
    const complete = () => {
      if (pageSwipe !== t) return;
      cancelPageSwipe();
      if (next && pageReady() && t.from === tab && neighbor(t.dx) === next) {
        goToTab(next, undefined, true, {swiped: true});
      }
    };
    if (navReducedMotion.matches || typeof app.animate !== 'function' || end === t.offset) {
      complete();
      return;
    }
    const remaining = Math.abs(end - t.offset);
    const duration = Math.min(340, Math.max(180, 160 + remaining * .45));
    const timing = {duration, easing:'cubic-bezier(.22,.72,.28,1)', fill:'forwards'};
    t.animations = [slideAcross(app, t.offset, end, timing)];
    if (!previewViewport.hidden && previewViewport.isConnected) {
      const base = -direction * t.width;
      t.animations.push(slideAcross(preview, base + t.offset, base + end, timing));
    }
    Promise.all(t.animations.map(animation => animation.finished)).then(complete, complete);
  }

  window.addEventListener('resize', () => {
    if (touch?.kind === 'back' || (pageSwipe && document.documentElement.clientWidth !== pageSwipe.width)) cancelPageSwipe();
  });
  navReducedMotion.addEventListener?.('change', () => cancelPageSwipe());

  const shade = (y, height) => {
    player.style.setProperty('--nora-drag-shade', String(.5 * (1 - Math.min(1, y / height))));
  };
  const resetPlayer = () => {
    player.style.removeProperty('transform');
    player.style.removeProperty('--nora-drag-shade');
    player.classList.remove('nora-player-dragging');
    mini.inert = full();
  };
  function animate(el, x, y, endX, endY, duration, done) {
    if (navReducedMotion.matches || typeof el.animate !== 'function') { done(); return; }
    const transform = (a,b) => 'translate3d(' + a + 'px,' + b + 'px,0)';
    let animation;
    try {
      animation = el.animate([{transform:transform(x,y)}, {transform:transform(endX,endY)}],
        {duration, easing:curve, fill:'forwards'});
    } catch { done(); return; }
    animation.finished.then(() => {
      try { done(); } finally { animation.cancel(); }
    }, () => { done(); });
    return animation;
  }
  function movePlayer(t, dy) {
    t.offset = Math.max(0, Math.min(t.height, t.kind === 'open' ? t.origin + dy : dy));
    shift(t.layers?.front || player, 0, t.offset);
    if (!t.layers) shade(t.offset, t.height);
  }
  function openFromMini(miniTop) {
    window.NoraProfileTrack?.openNowPlaying({animatePanel:false});
    if (!full()) return null;
    const rect = player.getBoundingClientRect();
    const height = Math.max(1, rect.height);
    return {height, origin:Math.max(0, Math.min(height, miniTop - rect.top))};
  }
  mini.querySelector('[data-mini-open]').addEventListener('click', () => {
    if (settling || full()) return;
    const opened = openFromMini(mini.getBoundingClientRect().top);
    if (!opened) return;
    settling = true;
    animate(player, 0, opened.origin, 0, 0, 340, () => { settling = false; });
  });
  function start(event) {
    if (touch && event.touches.length > 1) finish(null, true);
    if (event.touches.length === 1) suppressUntil = 0;
    if (settling || touch || event.touches.length !== 1) return;
    const p = event.touches[0], target = event.target;
    if (!(target instanceof Element) || target.closest(excluded)) return;
    if (routeMotion?.opening) routeMotion.cancel();
    let kind, surface;
    const inBounds = !atBackSwipeEdge(p.clientX) && p.clientX < innerWidth - 22;
    const dialog = target.closest('dialog[open]');
    const scrollsSideways = horizontalScroller(target);
    const back = p.clientX < innerWidth - 22 && !blocked() && !target.closest(backExcluded) &&
        (dialog?.id !== 'home-story-viewer' || atBackSwipeEdge(p.clientX)) &&
        (dialog || app.contains(target) || target === document.body || target === document.documentElement) &&
        !scrollsSideways && window.NoraShop?.canSwipeBack(dialog);
    if (back && !inBounds) {
      kind = 'back';
    } else if (full() && player.contains(target)) {
      surface = target.closest('.nora-now-playing-art');
      if (surface || target.closest('.nora-now-head')) kind = 'close';
      else if (back) kind = 'back';
      else return;
    } else if (miniReady() && mini.contains(target)) {
      surface = mini;
      kind = 'open';
    } else if (player.open && inBounds && !scrollsSideways && (surface = target.closest('.music-discovery'))?.musicSwipe) {
      kind = 'library';
    } else if (pageReady() && app.contains(target) && inBounds && !scrollsSideways) kind = 'page';
    else if (back) kind = 'back';
    else return;
    touch = {kind, surface, id:p.identifier, x:p.clientX, y:p.clientY, start:performance.now(),
      from:tab, locked:false, offset:0, dy:0, dx:0, frame:0};
    if (back && kind !== 'page') Object.assign(touch, {
      back, dialog, href: location.href,
      sheetContent: dialog === player && $('#sheet-content').firstElementChild,
    });
  }
  function move(event) {
    const t = touch;
    if (!t) return;
    if (event.touches.length !== 1) { finish(null, true); return; }
    const p = point(event.touches, t.id);
    if (!p) return;
    const dx = p.clientX - t.x, dy = p.clientY - t.y;
    t.dx = dx; t.dy = dy;
    // Keep the WebView from choosing native page scrolling before we have
    // enough movement to tell a tap from a swipe.
    if (t.kind === 'open' && (dx || dy) && event.cancelable) event.preventDefault();
    if (!t.locked) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 9) return;
      const horizontal = Math.abs(dx) > Math.abs(dy) * 1.25;
      const vertical = Math.abs(dy) > Math.abs(dx) * 1.25;
      if (!horizontal && !vertical) return;
      // Own horizontal gestures in music keep their leftward action. Rightward is Back.
      if (horizontal && dx > 0 && t.back && backReady(t)) t.kind = 'back';
      if (t.kind === 'back' && !(horizontal && dx > 0 && backReady(t))) { touch = null; return; }
      if (horizontal && t.surface && (t.kind === 'open' || t.kind === 'close')) t.kind = 'track';
      if ((t.kind === 'page' && (!horizontal || !pageReady())) ||
          (t.kind === 'library' && !horizontal) ||
          (t.kind === 'close' && (!vertical || dy <= 0 || player.scrollTop > 1 || !full())) ||
          (t.kind === 'open' && (!vertical || dy >= 0 || !miniReady()))) { touch = null; return; }
      if (!event.cancelable) { touch = null; return; }
      event.preventDefault();
      t.locked = true;
      trackMotion?.cancel();
      trackMotion = null;
      if (t.kind === 'page' || t.kind === 'back') {
        routeMotion?.cancel(); routeMotion = null;
        app.classList.remove('app-enter');
        pageSwipe = t;
        t.width = Math.max(1, document.documentElement.clientWidth);
        t.sampleX = t.x;
        t.sampleAt = t.start;
        t.velocity = 0;
        if (!t.dialog && !navReducedMotion.matches) document.documentElement.classList.add('nora-page-swiping');
        if (t.kind === 'back') prepareBack(t);
      } else if (t.kind === 'open' || t.kind === 'close') {
        if (t.kind === 'close') {
          t.height = Math.max(1, player.offsetHeight);
          if (!navReducedMotion.matches) t.layers = player.querySelector('#nora-now-playing')?.previewMusicBack?.();
        }
        if (!t.layers) player.classList.add('nora-player-dragging');
        if (t.kind === 'open') {
          const opened = openFromMini(mini.getBoundingClientRect().top);
          if (!opened) { resetPlayer(); touch = null; return; }
          Object.assign(t, opened);
          movePlayer(t, dy);
        }
      }
    }
    if (event.cancelable) event.preventDefault();
    if (t.kind === 'page' || t.kind === 'back') {
      const ready = t.kind === 'back' ? backReady(t) : pageReady() && t.from === tab;
      if (!ready) { finish(null, true); return; }
      const now = performance.now();
      if (now > t.sampleAt) {
        const speed = (p.clientX - t.sampleX) / (now - t.sampleAt);
        t.velocity = now - t.sampleAt > 85 ? speed : t.velocity * .25 + speed * .75;
        t.sampleAt = now;
        t.sampleX = p.clientX;
      }
    }
    if (!t.frame) t.frame = requestAnimationFrame(() => {
      t.frame = 0;
      if (touch === t) drawTouch(t);
    });
  }
  function drawTouch(t) {
    if (t.kind === 'back') drawBack(t);
    else if (t.kind === 'page') movePage(t, t.dx);
    else if (t.kind === 'track') {
      t.offset = Math.max(-64, Math.min(64, t.dx * .32));
      shift(t.surface, t.offset, 0);
    } else if ((t.kind === 'open' || t.kind === 'close') && full()) movePlayer(t, t.dy);
  }
  function finish(event, cancelled = false) {
    const t = touch;
    if (!t) return;
    const released = event && point(event.changedTouches, t.id);
    if (event && !released) return;
    if (released && !cancelled && Number.isFinite(released.clientX) && Number.isFinite(released.clientY)) {
      t.dx = released.clientX - t.x;
      t.dy = released.clientY - t.y;
    }
    touch = null;
    if (!t.locked) return;
    cancelAnimationFrame(t.frame);
    drawTouch(t);
    suppressUntil = performance.now() + 450;
    if (event?.cancelable) event.preventDefault();
    settling = true;
    const elapsed = Math.max(1, performance.now() - t.start);
    const passed = (distance, limit) => !cancelled &&
      (distance >= limit || (distance > 30 && distance / elapsed > .5));
    const done = () => { settling = false; };
    const direction = t.dx < 0 ? 1 : -1;
    if (t.kind === 'back') {
      settleBack(t, cancelled);
    } else if (t.kind === 'page') {
      settlePage(t, cancelled);
    } else if (t.kind === 'library') {
      if (passed(Math.abs(t.dx), 58)) t.surface.musicSwipe(direction);
      done();
    } else if (t.kind === 'track') {
      t.surface.style.removeProperty('transform');
      if (passed(Math.abs(t.dx), 55)) void window.NoraProfileTrack?.stepQueue(direction);
      trackMotion = animate(t.surface, t.offset, 0, 0, 0, 190, () => {});
      done();
    } else {
      const close = t.kind === 'close'
        ? passed(t.dy, Math.min(104,t.height * .18))
        : !passed(-t.dy, Math.min(105,t.height * .18));
      if (!full()) { t.layers?.clear(); resetPlayer(); done(); return; }
      const end = close ? t.height + 12 : 0;
      if (!t.layers) shade(end, t.height);
      // Vertical movement settles from the exact dragged position.
      const front = t.layers?.front || player;
      animate(front, 0, t.offset, 0, end, 300, () => {
        resetPlayer();
        if (close && full() && (!t.layers || t.layers.isActive()) &&
            !window.NoraProfileTrack?.closeNowPlaying?.()) player.close();
        if (t.layers) {
          front.style.removeProperty('transform');
          t.layers.clear();
        }
        done();
      });
    }
  }
  document.addEventListener('touchstart', start, {capture:true, passive:true});
  document.addEventListener('touchmove', move, {capture:true, passive:false});
  document.addEventListener('touchend', event => finish(event), {capture:true, passive:false});
  document.addEventListener('touchcancel', event => finish(event, true), {capture:true, passive:false});
  document.addEventListener('click', event => {
    const touchClick = event.detail > 0 && (!event.pointerType || event.pointerType === 'touch' ||
      event.sourceCapabilities?.firesTouchEvents);
    if (event.isTrusted && touchClick && performance.now() < suppressUntil) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
})();

// Capture the activation before its handler replaces the screen.
document.addEventListener('click', event => {
  if (!event.isTrusted) return;
  const control = event.target.closest?.('button, summary');
  if (!control || control.matches(':disabled, [aria-disabled="true"]') || control.closest('#nav, .nora-game-screen')) return;
  if (currentGame() || control.closest('.nch, .diorama')) {
    // Keep the existing tap feedback and leave the rest to the game.
    if (control.matches('button')) {
      try { tg?.HapticFeedback?.impactOccurred?.('light'); } catch {}
    }
    return;
  }
  if (control.matches('#profile-photo,[data-view-avatar]') && window.NoraPortrait?.isCompact(control)) return;
  if (control.matches('#pay, #shop-next, #seasonal-buy-confirm, #tournament-confirm')) uiHaptic('medium');
  else if (control.matches('#dismiss, [data-wave-like], [data-burrow-reaction], .pet-roam-sprite')) uiHaptic('soft');
  else if (control.matches('summary, [data-tab], [data-filter], [data-shop-category], [aria-pressed], [role="tab"]')) uiHaptic('selection');
  else uiHaptic('light');
}, {capture: true});


// Account-wide guided tour. Keep it separate from the logo and DOT intros.
window.NoraAppTour = (() => {
  let dialog, style, index = 0, busy = false, starting = false, steps = [], key, origin, touch;
  let observer, frame = 0, timer = 0;
  const en = () => NoraI18n.language === 'en';
  const tr = (ru, eng) => en() ? eng : ru;
  let manual, savedY, music, keyboardLaunch, requestedFullscreen, generation = 0;
  const makeSteps = () => [
    ['home','Добро пожаловать','Welcome','в НОРУ','to NORA'],
    ['lk','Твой профиль','Your profile','Открой «Профиль» в меню. Здесь можно изменить фото и настроить приватность.','Open Profile in the menu to change your photo and privacy settings.','[data-lk-settings]'],
    ['lk','Кошелёк','Wallet','Нажми на кошелёк в профиле, чтобы проверить баланс печенек и историю операций.','Tap Wallet in your profile to see cookies and transactions.','[data-tab="wallet"]'],
    ['community','Комьюнити','Community','Открой «Комьюнити» в меню. Отсюда можно перейти к играм, музыке и событиям.','Open Community in the menu for games, music and events.','.community-launches'],
    ['home','Твоя лента','Your feed','На главной выбирай фильтр над публикациями. Нажми на карточку, чтобы прочитать её целиком.','Choose a filter on Home. Tap a post to read it in full.','.home-feed-filters'],
    ['community','Где найти игры','Find games','В «Комьюнити» нажми «Игры», чтобы открыть каталог.','Tap Games in Community to open the catalog.','[data-tab="games"]'],
    ['games','Выбери игру','Pick a game','Нажми на значок игры. Например, в DOT можно сыграть одному.','Tap a game icon. Try DOT to play solo.','.game-shortcuts'],
    ['games','Сыграем вместе?','Play together','В лобби можно присоединиться к матчу. Чтобы создать свой, нажми плюс.','Join a match in the lobby or tap plus to create one.','#games-create'],
    ['lk','Питомец','Your pet','Открой «Профиль» и выбери строку «Питомец».','Open Profile and select Pet.','[data-tab="pet"]'],
    data.pet ? ['pet','Время заботы','Pet care','Коснись питомца, чтобы погладить его. Миски рядом нужны для еды и воды.','Tap your pet to stroke it. Use the bowls for food and water.','.pc-open-space'] :
      ['pet','Первый питомец','Your first pet','Нажми «Выбрать питомца», чтобы посмотреть варианты в магазине.','Tap Choose a pet to see the shop selection.','[data-open-pet-shop]'],
    ['community','Музыка','Music','Нажми «Музыка» в «Комьюнити», чтобы открыть плеер и подборки.','Tap Music in Community for the player and collections.','[data-music-library]'],
    ['community','Найди свой трек','Find a song','Введи название песни или имя исполнителя в строку поиска.','Enter a song or artist in the search bar.','#sheet [data-music-search]'],
    ['community','Моя волна','My wave','В обзоре музыки открой «Мою волну», чтобы настроить подборку под свой вкус.','Open My wave in the music overview to tune your recommendations.','#sheet [data-music-cards]'],
    ['home','Гайд всегда рядом','Come back anytime','На главной нажми «ГАЙД» рядом с историями, чтобы пройти знакомство ещё раз.','Tap GUIDE beside the stories on Home to start again.','[data-guide-launch]']
  ];
  function element() {
    const selector = steps[index][5];
    if (!selector || profileTabLocked(steps[index][0])) return null;
    return document.querySelector(selector.startsWith('#sheet') ? selector : '#app '+selector);
  }
  const visible = el => {
    if (!el || !el.getClientRects().length) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight &&
      r.right > 0 && r.left < innerWidth && getComputedStyle(el).visibility !== 'hidden';
  };
  function targetFor(route) {
    const parent = navSection(route);
    const selectors = ['.desktop-link[data-tab="'+route+'"]', '#nav [data-tab="'+parent+'"]'];
    if (['games','shop','events'].includes(route)) selectors.unshift('#app [data-tab="'+route+'"]');
    return selectors.flatMap(s => [...document.querySelectorAll(s)]).find(visible);
  }
  function position() {
    if (!dialog?.open || !index) return;
    const route = steps[index][0], item = element();
    const target = visible(item) ? item : music ? null : targetFor(route);
    const spot = dialog.querySelector('.tour-spot'), panel = dialog.querySelector('.tour-panel');
    const r = target?.getBoundingClientRect();
    const left = r ? Math.max(4, r.left-5) : 0;
    const top = r ? Math.max(4, r.top-5) : 0;
    const width = r ? Math.min(innerWidth-left-4, r.right+5-left) : 0;
    const height = r ? Math.min(innerHeight-top-4, r.bottom+5-top) : 0;
    spot.style.opacity = r ? '1' : '0';
    spot.style.pointerEvents = r ? 'auto' : 'none';
    spot.disabled = !r;
    spot.style.transform = 'translate3d('+left+'px,'+top+'px,0)';
    spot.style.width = width+'px'; spot.style.height = height+'px';
    dialog.classList.toggle('tour-no-spot', !r);
    const safe = Math.max(12, parseFloat(getComputedStyle(dialog).paddingTop)||0);
    const above = r && top > innerHeight - top - height;
    const edge = above ? top-14 : innerHeight-18;
    panel.style.bottom = Math.max(16,innerHeight-edge)+'px';
    panel.style.maxHeight = Math.max(110,edge-(above || !r ? safe : top+height+14))+'px';
  }
  function queuePosition() {
    if (!dialog || frame) return;
    frame = requestAnimationFrame(() => {frame = 0; position();});
  }
  function show(step) {
    if (!dialog || busy) return;
    index = Math.max(0, Math.min(steps.length-1, step));
    const [route, ru, eng, desc, english] = steps[index];
    const locked = profileTabLocked(route);
    const intro = index === 0;
    dialog.classList.toggle('tour-intro',intro);
    if (intro) dialog.querySelector('.tour-spot').disabled = true;
    const library = steps[index][5]?.startsWith('#sheet') && !locked;
    if (music && !library) { music.close(); music = null; }
    // Preview routes without pushing a pet visit into the user's back stack.
    if (!intro && !locked && tab !== route) {
      tab = route;
      render(true);
      window.scrollTo({top:0,behavior:'instant'});
    }
    if (library && !music) {
      music = document.querySelector('#sheet');
      dialog.close();
      void window.NoraProfileTrack.showLibrary();
      dialog.showModal();
    }
    const panel = dialog.querySelector('.tour-panel');
    const heading = dialog.querySelector('#nora-tour-title');
    heading.textContent = tr(ru,eng);
    dialog.querySelector('.tour-copy').textContent = tr(desc,english) +
      (locked ? ' '+tr('Раздел откроется после заполнения профиля на 100%.','Complete your profile to unlock this section.') : '');
    dialog.querySelector('.tour-hint').textContent = intro ?
      tr('Проведи влево, чтобы начать','Swipe left to begin') : '';
    dialog.querySelector('.tour-count').textContent = (index+1)+' / '+steps.length;
    dialog.querySelector('.tour-progress').style.width = ((index+1)/steps.length*100)+'%';
    dialog.querySelector('.tour-back').disabled = index === 0;
    dialog.querySelector('.tour-next').textContent = intro ? tr('Начать','Start') : index === steps.length-1 ? tr('В Нору','Explore Nora') : tr('Далее','Next');
    if (!intro && panel.animate && !navReducedMotion.matches) panel.animate(
      [{opacity:.65,transform:'translateY(7px)'},{opacity:1,transform:'translateY(0)'}],
      {duration:280,easing:'cubic-bezier(.22,.72,.25,1)'});
    try { tg?.HapticFeedback?.selectionChanged(); } catch {}
    element()?.scrollIntoView({block:'center',behavior:'instant'});
    panel.scrollTop = 0;
    queuePosition();
    clearTimeout(timer); timer = setTimeout(queuePosition, 330);
  }
  async function remember(storageKey) {
    try { localStorage.setItem(storageKey,'pending'); } catch {}
    try {
      await api('app-tour', {}, undefined, true);
      try { localStorage.setItem(storageKey,'1'); } catch {}
    } catch { /* Retry the acknowledgement on the next launch. */ }
  }
  function finish() {
    if (!dialog || busy) return;
    busy = true;
    const old = dialog;
    const storageKey = key;
    dialog = null;
    observer?.disconnect(); observer = null;
    window.removeEventListener('resize',queuePosition);
    window.visualViewport?.removeEventListener('resize',queuePosition);
    window.removeEventListener('scroll',queuePosition,true);
    cancelAnimationFrame(frame); frame = 0;
    clearTimeout(timer);
    old.close(); old.remove(); style?.remove(); style = null;
    music?.close(); music = null;
    if (tab !== origin && !profileTabLocked(origin)) { tab = origin; render(true); }
    window.scrollTo({top:savedY,behavior:'instant'});
    window.NoraShop?.syncBack();
    if (requestedFullscreen) {
      try { tg?.exitFullscreen?.(); } catch { /* The host may have already exited. */ }
      requestedFullscreen = false;
    }
    if (manual && keyboardLaunch) document.querySelector('#app [data-guide-launch]')?.focus({preventScroll:true});
    else if (document.activeElement?.matches('[data-guide-launch]')) document.activeElement.blur();
    busy = false;
    if (!manual) void remember(storageKey);
  }
  function advance() {
    if (index === steps.length-1) finish();
    else show(index+1);
  }
  function mount(replay = false, keyboard = false) {
    keyboardLaunch = keyboard;
    requestedFullscreen = false;
    if (replay) {
      try {
        tg?.expand?.();
        if (!tg?.isFullscreen && tg?.requestFullscreen && tg.isVersionAtLeast?.('8.0')) {
          tg.requestFullscreen();
          requestedFullscreen = true;
        }
      } catch { /* The dialog still fills the available viewport. */ }
    }
    manual = replay; savedY = window.scrollY; generation++;
    origin = tab; steps = makeSteps(); index = 0;
    style = document.createElement('style');
    style.textContent = [
      '#nora-app-tour{position:fixed!important;inset:0!important;width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;box-shadow:none!important;background:transparent!important;color:inherit;overflow:hidden!important;touch-action:none;overscroll-behavior:none}',
      '#nora-app-tour::backdrop{background:transparent!important;backdrop-filter:none!important}',
      '#nora-app-tour .tour-spot{position:absolute;left:0;top:0;pointer-events:none;border-radius:19px;border:1px solid rgba(255,255,255,.75);box-shadow:0 0 0 200vmax rgba(4,4,9,.67),0 0 25px rgba(255,255,255,.22);transition:transform .32s cubic-bezier(.22,.72,.25,1),width .32s,height .32s,opacity .2s}',
      '#nora-app-tour.tour-no-spot{background:rgba(4,4,9,.67)!important}',
      '#nora-app-tour .tour-panel{position:absolute;left:50%;translate:-50% 0;width:min(420px,calc(100% - 28px));max-height:calc(100% - 28px);overflow:auto;box-sizing:border-box;padding:20px;border-radius:28px;background:rgba(25,25,32,.91);color:#fff;border:1px solid rgba(255,255,255,.17);box-shadow:0 16px 60px rgba(0,0,0,.35);backdrop-filter:blur(24px);-webkit-backdrop-filter:blur(24px);font:inherit}',
      '#nora-app-tour{--guide-top:max(var(--safe-top,0px),calc(var(--device-top,0px) + var(--guide-header,0px)));padding-top:var(--guide-top)!important;box-sizing:border-box}',
      '#nora-app-tour .tour-panel{touch-action:pan-y;background:#111114;padding:16px 19px;border-radius:24px}',
      '#nora-app-tour .tour-hint:empty{display:none}',
      '#nora-app-tour.tour-intro{background:#000!important}',
      '#nora-app-tour.tour-intro .tour-spot,#nora-app-tour.tour-intro .tour-track,#nora-app-tour.tour-intro .tour-back{display:none}',
      '#nora-app-tour.tour-intro .tour-panel{inset:var(--guide-top) auto var(--safe-bottom,0px) 50%!important;max-height:none!important;background:#000;box-shadow:none;border:0;display:flex;flex-direction:column;text-align:center}',
      '#nora-app-tour.tour-intro :is(h2,.tour-copy){font:850 clamp(32px,9vw,54px)/1.04 system-ui;letter-spacing:-.055em;animation:noraGuideIn .9s cubic-bezier(.2,.72,.2,1) both}',
      '#nora-app-tour.tour-intro h2{margin:auto 0 6px}',
      '#nora-app-tour.tour-intro .tour-copy{color:#f32843;animation-delay:.38s;margin-bottom:auto}',
      '@keyframes noraGuideIn{from{opacity:0;transform:translateY(22px) scale(.94);filter:blur(8px)}to{opacity:1;transform:none;filter:none}}',
      '#nora-app-tour .tour-top,#nora-app-tour .tour-actions{display:flex;align-items:center;justify-content:space-between;gap:10px}',
      '#nora-app-tour #nora-tour-title:focus{outline:none}',
      '#nora-app-tour button:focus-visible{outline:2px solid #f32843;outline-offset:2px}',
      '#nora-app-tour .tour-brand{font-size:11px;letter-spacing:.18em;font-weight:800;color:#ff777c}',
      '#nora-app-tour .tour-count,#nora-app-tour .tour-hint{font-size:12px;color:#b5b5c0}',
      '#nora-app-tour .tour-track{height:3px;background:#ffffff24;border-radius:9px;margin:12px 0 17px;overflow:hidden}',
      '#nora-app-tour .tour-progress{display:block;height:100%;background:#ff6b72;border-radius:9px;transition:width .3s}',
      '#nora-app-tour h2{font-size:27px;letter-spacing:-.035em;line-height:1.1;margin:0 0 10px;color:#fff}',
      '#nora-app-tour .tour-copy{font-size:15px;line-height:1.48;margin:0 0 12px;color:#f4f4f6}',
      '#nora-app-tour .tour-hint{margin:0 0 17px;line-height:1.35}',
      '#nora-app-tour button{min-height:44px;padding:9px 13px;border:0;border-radius:16px;background:#ffffff13;color:white;font:inherit;font-size:14px;cursor:pointer}',
      '#nora-app-tour .tour-next{flex:1;background:#fff;color:#111;font-weight:700}',
      '#nora-app-tour .tour-skip{background:transparent;color:#c1c1cb;padding:5px;min-height:32px;font-size:12px}',
      '#nora-app-tour button:disabled{opacity:.3;cursor:default}',
      '#nora-app-tour button.tour-spot{min-height:0;padding:0;background:transparent;border:1px solid #ffffffbf;border-radius:19px}',
      '@media(max-height:450px){#nora-app-tour .tour-panel{padding:12px;max-height:76%;}#nora-app-tour h2{font-size:20px}#nora-app-tour .tour-hint{margin-bottom:5px}#nora-app-tour .tour-track{margin:5px 0}}',
      '@media(prefers-reduced-motion:reduce){#nora-app-tour *{transition:none!important;animation:none!important}}'
    ].join('\n');
    document.head.append(style);
    dialog = document.createElement('dialog');
    dialog.id = 'nora-app-tour';
    if (['ios','android','android_x'].includes(tg?.platform)) dialog.style.setProperty('--guide-header','48px');
    dialog.setAttribute('aria-labelledby','nora-tour-title');
    dialog.setAttribute('aria-describedby','nora-tour-copy');
    dialog.innerHTML = '<button type="button" class="tour-spot" tabindex="-1" aria-label="'+tr('Следующий экран','Next screen')+'"></button><section class="tour-panel">'+
      '<div class="tour-top"><span class="tour-brand">НОРА</span><span class="tour-count"></span><button type="button" class="tour-skip">'+tr('Пропустить гайд','Skip guide')+'</button></div>'+
      '<div class="tour-track" aria-hidden="true"><i class="tour-progress"></i></div><h2 id="nora-tour-title" tabindex="-1" autofocus aria-live="polite"></h2><p id="nora-tour-copy" class="tour-copy"></p><p class="tour-hint"></p>'+
      '<div class="tour-actions"><button type="button" class="tour-back" aria-label="'+tr('Назад','Back')+'">←</button><button type="button" class="tour-next"></button></div></section>';
    document.body.append(dialog);
    dialog.querySelector('.tour-next').addEventListener('click',advance);
    dialog.querySelector('.tour-spot').addEventListener('click',advance);
    dialog.querySelector('.tour-back').addEventListener('click',()=>show(index-1));
    dialog.querySelector('.tour-skip').addEventListener('click',finish);
    dialog.addEventListener('cancel',event=>{event.preventDefault();finish();});
    dialog.addEventListener('touchstart',event=>{
      const p=event.touches[0]; touch=p ? [p.clientX,p.clientY] : null;
    },{passive:true});
    dialog.addEventListener('touchend',event=>{
      const p=event.changedTouches[0], start=touch; touch=null;
      if (!p || !start) return;
      const dx=p.clientX-start[0],dy=p.clientY-start[1];
      if (Math.abs(dx)>60 && Math.abs(dx)>Math.abs(dy)*1.4) {
        if (event.cancelable) event.preventDefault();
        if (dx<0) advance(); else show(index-1);
      }
    },{passive:false});
    dialog.addEventListener('touchcancel',()=>{touch=null;});
    dialog.addEventListener('keydown',event=>{
      if (event.key === 'ArrowLeft') show(index-1);
      if (event.key === 'ArrowRight') advance();
    });
    dialog.showModal();
    observer = new MutationObserver(records => {
      if (music && records.some(record => music.contains(record.target))) {
        element()?.scrollIntoView({block:'center',behavior:'instant'});
      }
      queuePosition();
    });
    observer.observe(document.querySelector('#sheet-content'),{childList:true,subtree:true});
    observer.observe(document.querySelector('#nav'),{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
    window.addEventListener('resize',queuePosition,{passive:true});
    window.visualViewport?.addEventListener('resize',queuePosition,{passive:true});
    window.addEventListener('scroll',queuePosition,{capture:true,passive:true});
    show(0);
    dialog.querySelector('#nora-tour-title').focus({preventScroll:true});
  }
  async function start() {
    if (starting || dialog || !data?.user?.user_id || demo) return;
    starting = true;
    const attempt = generation, entryTab = tab;
    key = 'nora.app-tour.v1.'+data.user.user_id;
    const uid = data.user.user_id;
    try {
      let stored;
      try { stored=localStorage.getItem(key); } catch {}
      if (stored === 'pending') { await remember(key); return; }
      if (stored === '1') return;
      const status = await api('app-tour');
      if (status.seen) return;
      // Wait for the original opening animation; never cover city setup or a deep link.
      for (let i=0;i<80 && document.body.classList.contains('intro-playing');i++) {
        await new Promise(resolve=>setTimeout(resolve,100));
      }
      if (generation !== attempt || data?.user?.user_id !== uid || tab !== entryTab || document.hidden ||
          document.querySelector('dialog[open]') || document.body.classList.contains('intro-playing')) return;
      mount();
    } catch { /* A tour failure must never block access to the app. */ }
    finally { starting = false; }
  }
  return {start, replay(keyboard = false) {
    if (!dialog && tab === 'home' && !document.querySelector('dialog[open]')) mount(true, keyboard);
  }};
})();


/* Keep normal scrolling native. Only a gesture at the top of a profile
   can take over scrolling to reveal or collapse the cover. */
window.NoraPortrait = (() => {
  const mobile = matchMedia('(max-width:767px)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const portraitState=()=>({key:null,expanded:false,until:0,visual:0,motion:null,motionFrame:0});
  const own=portraitState(), other=portraitState();
  let gesture = null, frame = 0, scrollFrame = 0, suppressTapUntil = 0;
  const app = () => document.getElementById('app');
  const dialog = () => document.getElementById('sheet');
  const enabled = () => mobile.matches && !document.body.classList.contains('nora-desktop');
  const hostOf = s => s===own?app():dialog();
  const scrollOf = s => s===own?document.scrollingElement:dialog();
  const limit = s => {
    const el=scrollOf(s);
    return el?Math.max(0,el.scrollHeight-el.clientHeight):0;
  };
  const rawPos=s=>s===own?window.scrollY:dialog()?.scrollTop||0;
  function writeScroll(s,value) {
    const el=scrollOf(s);
    if(el&&Math.abs(rawPos(s)-value)>.5) el.scrollTop=value;
  }
  const clampScroll=(value,max)=>Math.min(max,Math.max(0,value));
  function stopScroll() {
    cancelAnimationFrame(scrollFrame);
    scrollFrame=0;
  }
  function coastScroll(g) {
    let last=performance.now(), speed=g.velocity, y=g.scrollY;
    if(reduced.matches||last-g.sampleAt>80||Math.abs(speed)<.08) return;
    function tick(now) {
      const dt=Math.min(32,now-last), max=limit(g.state);
      const next=clampScroll(y+speed*dt,max);
      writeScroll(g.state,next);
      speed*=Math.exp(-dt/145);
      y=next;last=now;
      scrollFrame=next>0&&next<max&&Math.abs(speed)>=.04?requestAnimationFrame(tick):0;
    }
    scrollFrame=requestAnimationFrame(tick);
  }
  function scrollAfterCover(g,step) {
    // The WebView cannot take over a touch already consumed by the cover.
    const next=clampScroll(g.scrollY-step,limit(g.state));
    const now=performance.now(), dt=now-g.sampleAt;
    if(next===g.scrollY) g.velocity=0;
    else if(dt>0) {
      const speed=Math.max(-3,Math.min(3,(next-g.scrollY)/dt));
      g.velocity=dt>80||speed*g.velocity<=0?speed:g.velocity*.35+speed*.65;
    }
    g.scrollY=next;g.sampleAt=now;
    writeScroll(g.state,next);
  }
  const revealDistance=200, collapseDistance=200;
  const clamp01=n=>Math.max(0,Math.min(1,n));
  const ease=n=>1-Math.pow(1-n,3);
  function paintReveal(s,value) {
    s.visual=clamp01(value);
    hostOf(s)?.style.setProperty('--nora-reveal',String(s.visual));
  }
  function stopReveal(s) {
    if(s.motionFrame) cancelAnimationFrame(s.motionFrame);
    s.motionFrame=0;s.motion=null;
  }
  function cancelReveal(s) {
    stopReveal(s);s.visual=s.expanded?1:0;
    hostOf(s)?.style.removeProperty('--nora-reveal');
  }
  function animateReveal(s,target) {
    target=clamp01(target);
    if(reduced.matches) {cancelReveal(s);return;}
    if(s.motion?.target===target) return;
    stopReveal(s);
    if(Math.abs(target-s.visual)<.0005) {paintReveal(s,target);return;}
    const m={target,from:s.visual,start:performance.now(),
      duration:Math.max(140,400*Math.sqrt(Math.abs(target-s.visual)))};
    s.motion=m;
    function tick(now) {
      if(s.motion!==m) return;
      const t=clamp01((now-m.start)/m.duration);
      paintReveal(s,m.from+(m.target-m.from)*ease(t));
      if(t>=1) {s.motionFrame=0;s.motion=null;}
      else s.motionFrame=requestAnimationFrame(tick);
    }
    s.motionFrame=requestAnimationFrame(tick);
  }
  function drawReveal(g,progress) {
    if (reduced.matches) return;
    stopReveal(g.state);
    // Touch position is the timeline: no easing, lag or competing transition while held.
    paintReveal(g.state,progress);
  }
  function endGesture() {
    if(!gesture) return;
    const {state,locked,edge}=gesture;
    gesture=null;
    if(locked&&edge!=='scroll') animateReveal(state,state.expanded?1:0);
  }
  function syncOne(s, host, key) {
    if (!host) return;
    if (s.key !== key) {
      s.key=key; s.expanded=false; s.until=0;
      if (gesture?.state === s) endGesture();
      cancelReveal(s);
    }
    if (!enabled()&&s.motion) cancelReveal(s);
    if (key && enabled()) host.dataset.noraPortrait=s.expanded?'expanded':'compact';
    else delete host.dataset.noraPortrait;
  }
  function sync() {
    const a=app(), d=dialog(), p=d?.querySelector('#person-profile');
    const ownKey=a?.dataset.screen==='lk'&&!a.inert?'lk':null;
    const otherKey=d?.open&&p?'person:'+p.dataset.personId:null;
    if((gesture||scrollFrame)&&(!enabled()||own.key!==ownKey||other.key!==otherKey||
        (!otherKey&&document.querySelector('dialog[open]')))) {
      endGesture();
      stopScroll();
    }
    syncOne(own,a,ownKey);
    syncOne(other,d,otherKey);
  }
  function photoOf(s) {
    return s===own?app()?.querySelector('#profile-photo'):dialog()?.querySelector('#person-profile .person-photo');
  }
  function active(target) {
    if (!enabled() || !(target instanceof Element)) return null;
    const d=dialog();
    if (d?.open) return other.key&&d.contains(target)?other:null;
    if (document.querySelector('dialog[open]')) return null;
    return own.key&&app()?.contains(target)?own:null;
  }
  function stateForPhoto(photo) {
    sync();
    const s=active(photo);
    return s&&photo===photoOf(s)&&photo.querySelector(NoraAvatars.selector)&&!photo.disabled?s:null;
  }
  function impact() {
    try {
      if (tg?.HapticFeedback?.impactOccurred && tg.isVersionAtLeast?.('6.1')!==false)
        tg.HapticFeedback.impactOccurred('soft');
      else navigator.vibrate?.(12);
    } catch {}
  }
  function setStage(s, expanded) {
    if (!s.key || s.expanded===expanded) return;
    s.expanded=expanded; s.until=performance.now()+(reduced.matches?80:420);
    animateReveal(s,expanded?1:0);
    if (expanded) {
      if (s===own) window.scrollTo({top:0,behavior:'instant'});
      else dialog()?.scrollTo({top:0,behavior:'instant'});
      impact();
    }
    sync();
    const photo=photoOf(s);
    photo?.setAttribute('aria-expanded',String(expanded));
  }
  function isCompact(photo) {
    const s=stateForPhoto(photo);
    return !!s&&!s.expanded;
  }
  function handleTap(photo) {
    const s=stateForPhoto(photo);
    if (!s) return false;
    if (performance.now()<suppressTapUntil) return true;
    if (s.expanded) return false; // a second tap still opens the existing photo viewer
    setStage(s,true);
    return true;
  }
  function check() {
    frame=0; sync();
    for(const s of [own,other]) {
      if(!s.key) continue;
      const photo=photoOf(s);
      if(photo?.querySelector(NoraAvatars.selector)) photo.setAttribute('aria-expanded',String(s.expanded));
      if(s.expanded&&gesture?.state!==s&&rawPos(s)>65) setStage(s,false);
    }
  }
  function queue() { if(!frame) frame=requestAnimationFrame(check); }
  function touchStart(e) {
    endGesture(); stopScroll();
    if(e.touches.length!==1||!e.target.closest('#app[data-screen="lk"], #sheet #person-profile')) return;
    sync();
    const s=active(e.target), p=e.touches[0];
    if(!s||rawPos(s)>2||!photoOf(s)?.querySelector(NoraAvatars.selector)||
        e.target.closest('input,textarea,select,video,audio,canvas,[contenteditable],[data-no-swipe],.profile-track,.profile-library-open,#nora-mini-player')) return;
    for(let el=e.target; el&&el!==hostOf(s); el=el.parentElement) {
      if(el.scrollHeight>el.clientHeight+1&&/auto|scroll/.test(getComputedStyle(el).overflowY)) return;
    }
    gesture={state:s,id:p.identifier,x:p.clientX,y:p.clientY,lastY:p.clientY,
      edge:null,locked:false,progress:0};
  }
  function touchMove(e) {
    const g=gesture;
    if(!g) return;
    const p=e.touches[0];
    if(e.touches.length!==1||p.identifier!==g.id) {endGesture();return;}
    const dy=p.clientY-g.y,dx=p.clientX-g.x,step=p.clientY-g.lastY;
    if(!g.locked) {
      if(Math.abs(dx)>Math.max(6,Math.abs(dy)*1.2)) {endGesture();return;}
      if(Math.abs(dy)<3||Math.abs(dy)<=Math.abs(dx)) return;
      if(!e.cancelable||e.defaultPrevented||rawPos(g.state)>2||(!g.state.expanded&&dy<0)) {
        endGesture();
        return;
      }
      g.edge=dy>0?'top':'collapse';
      g.locked=true;
      g.startVisual=reduced.matches?Number(g.state.expanded):g.state.visual;
      stopReveal(g.state);
      writeScroll(g.state,0);
    }
    g.lastY=p.clientY;
    if(e.cancelable) e.preventDefault();
    if(g.edge==='scroll') {
      scrollAfterCover(g,step);
      return;
    }
    const distance=Math.max(0,g.edge==='top'?dy:-dy);
    if(g.edge==='collapse') {
      const threshold=reduced.matches?46:collapseDistance;
      const travel=threshold*g.startVisual;
      g.progress=1-clamp01(g.startVisual-distance/threshold);
      drawReveal(g,1-g.progress);
      if(g.progress<1) return;
      setStage(g.state,false);
      // The remaining part of this swipe scrolls the now compact profile.
      g.edge='scroll';
      g.scrollY=0;g.velocity=0;g.sampleAt=performance.now();
      scrollAfterCover(g,travel-distance);
      return;
    }
    if(g.startVisual<1&&!g.revealed) {
      const threshold=reduced.matches?46:revealDistance;
      g.progress=clamp01(g.startVisual+distance/threshold);
      drawReveal(g,g.progress);
      if(g.progress<1) return;
      setStage(g.state,true);
      g.revealed=true;
    }
  }
  function touchEnd(e) {
    const g=gesture;
    if(g?.locked) {
      if(e.cancelable) e.preventDefault();
      suppressTapUntil=performance.now()+650;
      if(g.edge==='top'&&g.startVisual<1&&!g.revealed&&photoOf(g.state)?.querySelector(NoraAvatars.selector)) setStage(g.state,g.progress>=.55);
      if(g.edge==='collapse') setStage(g.state,g.progress<.45);
      if(g.edge==='scroll') coastScroll(g);
    }
    endGesture();
  }
  function init() {
    const a=app(), d=dialog(), content=document.getElementById('sheet-content');
    const observer=new MutationObserver(queue);
    if(a) observer.observe(a,{childList:true,subtree:true,attributes:true,attributeFilter:['data-screen','inert']});
    if(content) observer.observe(content,{childList:true,subtree:true});
    if(d) {
      observer.observe(d,{attributes:true,attributeFilter:['open']});
      d.addEventListener('scroll',()=>{if(other.expanded)queue();},{passive:true});
      d.addEventListener('close',()=>{stopScroll();if(gesture?.state===other)endGesture();other.key=null;other.expanded=false;other.until=0;cancelReveal(other);delete d.dataset.noraPortrait;});
    }
    window.addEventListener('scroll',()=>{if(own.expanded)queue();},{passive:true});
    window.addEventListener('resize',queue,{passive:true});
    document.addEventListener('touchstart',touchStart,{capture:true,passive:true});
    document.addEventListener('touchmove',touchMove,{capture:true,passive:false});
    document.addEventListener('touchend',touchEnd,{capture:true,passive:false});
    document.addEventListener('touchcancel',endGesture,{capture:true,passive:true});
    document.addEventListener('wheel',stopScroll,{passive:true});
    window.addEventListener('blur',()=>{endGesture();stopScroll();});
    queue();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
  return {isCompact,handleTap,isPanning:()=>gesture?.state===own&&gesture.locked};
})();
