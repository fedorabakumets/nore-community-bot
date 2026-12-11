'use strict';
window.NoraPeople = (() => {
  const session=crypto.randomUUID();
  let seq=0,started=false,heartbeatTimer=null,person=null,avatarMedia=null,generation=0,loading=false,privacyRequest=0, petProfileScroll=0;
  function presenceLine(p) {
    if(!p?.visible)return NoraI18n.t("Активность скрыта");
    if(p.online)return NoraI18n.t("В сети");
    if(!Number.isFinite(p.last_seen)||p.last_seen<=0)return NoraI18n.t("Ещё не был в сети");
    // User-visible status deliberately does not distinguish exact exit from
    // last heartbeat: that distinction describes telemetry, not a person's intent.
    const at=new Date(p.last_seen*1000);
    if(Number.isNaN(at.getTime()))return NoraI18n.t("Время активности недоступно");
    const now=new Date();
    const minutes=Math.max(0,Math.floor((now-at)/60000));
    if(minutes<1)return NoraI18n.t("Был только что");
    if(minutes<60)return NoraI18n.t("Был ")+minutes+' '+plural(minutes,NoraI18n.t("минуту"),NoraI18n.t("минуты"),NoraI18n.t("минут"))+NoraI18n.t(" назад");
    if(at.toDateString()===now.toDateString())return NoraI18n.t("Был в ")+at.toLocaleTimeString(NoraI18n.locale,{hour:'2-digit',minute:'2-digit'});
    const yesterday=new Date(now);
    yesterday.setDate(yesterday.getDate()-1);
    if(at.toDateString()===yesterday.toDateString())return NoraI18n.t("Был в сети вчера");
    const days=Math.round((Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())-
      Date.UTC(at.getFullYear(),at.getMonth(),at.getDate()))/86400000);
    if(days<=7)return NoraI18n.t("Был в сети ")+days+' '+plural(days,NoraI18n.t("день"),NoraI18n.t("дня"),NoraI18n.t("дней"))+NoraI18n.t(" назад");
    return NoraI18n.t("Был в сети давно");
  }
  function beat(active) {
    if(!started||!auth||!data?.user)return;
    fetch('/api/presence',{method:'POST',keepalive:!active,headers:{Authorization:'tma '+auth,'Content-Type':'application/json'},
      body:JSON.stringify({session,seq:++seq,active})}).catch(()=>{});
  }
  function start() {
    if(started)return;
    started=true;beat(!document.hidden);
    heartbeatTimer=setInterval(()=>{if(!document.hidden)beat(true)},20000);
  }
  document.addEventListener('visibilitychange',()=>beat(!document.hidden));
  window.addEventListener('pagehide',()=>beat(false));
  window.addEventListener('pageshow',()=>{if(started&&!document.hidden)beat(true)});
  function discardAvatar(){if(avatarMedia){URL.revokeObjectURL(avatarMedia.url);avatarMedia=null}}
  function profileHTML(p) {
    const initials=(p.name.match(/[\p{L}\p{N}]/u)?.[0]||'?').toUpperCase();
    const field=(label,value)=>`<div class="tg-profile-field"><span>${label}</span><div>${value}</div></div>`;
    const reputation = p.reputation == null ? '' :
      field(NoraI18n.t("репутация"), number(p.reputation) + ' / 100 · ' + esc(NoraI18n.t(p.tier)));
    const cookies = p.cookies == null ? '' : field(NoraI18n.t("печеньки"), number(p.cookies) + ' 🍪');
    const stats = reputation || cookies ? `<div class="tg-profile-fields person-stats">${reputation}${cookies}</div>` : '';
    return `<div id="person-profile" data-person-id="${p.id}" data-profile-theme="${profileTheme(p)}" data-gifts-visible="${Boolean(p.gifts_visible)}" tabindex="-1" autofocus><div class="profile-heading"><button type="button" class="profile-photo person-photo" data-view-avatar aria-label="${NoraI18n.html("Открыть фото профиля")}" disabled>${esc(initials)}</button><div><div class="person-name-line"><h2>${esc(p.name)}</h2>${profileSocialLinks(p)}</div>${p.hidden?'':`<p class="person-presence ${p.presence?.online?'online':''}" title="${NoraI18n.html("Это активность в миниапке, не статус Telegram")}">${esc(presenceLine(p.presence))}</p>`}<div class="person-profile-meta">${p.prefix?NoraPrefix(p.prefix):p.role?esc(p.role):NoraI18n.t("Участник Норы")}${p.likes==null?'':`<span class="social-like-count" data-person-likes aria-label="${NoraI18n.html("Лайки:")} ${number(p.likes)}">${profileLikeText(p.likes)}</span>`}${!p.hidden ? window.NoraPetStyle?.profileBadge(p.pet) || '' : ''}</div></div></div>${p.hidden?("<section class=\"card person-locked\"><h3>" + NoraI18n.html("Профиль скрыт") + "</h3><p class=\"sub\">" + NoraI18n.html("Владелец ограничил просмотр профиля.") + "</p></section>"):`${NoraProfileTrack.html(p.track, '/api/people/'+p.id+'/track')}${p.music_library_public?NoraProfileTrack.libraryButton(p.id):''}<div class="tg-profile-fields person-details">${p.username?field(NoraI18n.t("имя пользователя"),'@'+esc(p.username)):''}${Object.hasOwn(p,"bio")?field(NoraI18n.t("о себе"),esc(p.bio||NoraI18n.t("Пока без описания."))):''}${Object.hasOwn(p,"age")?field(NoraI18n.t("возраст"),p.age?number(p.age):NoraI18n.t("Не указан")):''}${Object.hasOwn(p,"city")?field(NoraI18n.t("город"),esc(p.city||NoraI18n.t("Не указан"))):''}${p.private?field(NoraI18n.t("приватность"),NoraI18n.t("Закрытый профиль")):''}</div>`}${p.hidden&&p.username?`<div class="tg-profile-fields person-details">${field(NoraI18n.t("имя пользователя"),'@'+esc(p.username))}</div>`:''}${stats}<div class="person-actions tg-profile-actions">${p.friend?`<button type="button" class="primary" data-friend-transfer="${p.id}" data-friend-name="${esc(p.name)}">${NoraI18n.html("перевести")}</button><button type="button" class="secondary" data-friend-play="${p.id}">${NoraI18n.html("Позвать в игру")}</button>`:`<button type="button" class="secondary" data-person-add="${p.id}">${NoraI18n.html("в друзья")}</button>`}</div></div>`;
  }
  async function avatar(p,version) {
    if(!p.has_avatar||p.hidden){discardAvatar();return}
    const el=document.querySelector('.person-photo');
    try {
      const headers={Authorization:'tma '+auth};
      if(avatarMedia?.etag)headers['If-None-Match']=avatarMedia.etag;
      const r=await fetch('/api/people/'+p.id+'/avatar',{headers});
      const blob=r.ok?await r.blob():null;
      if(version!==generation||person?.id!==p.id||!el?.isConnected||!$('#sheet').open)return;
      if(blob){discardAvatar();avatarMedia=NoraAvatars.fromBlob(blob,r.headers.get('ETag'))}
      else if(r.status!==304){discardAvatar();return}
      if(avatarMedia){
        NoraAvatars.paint(el,avatarMedia,'profile',{alt:NoraI18n.t("Фото профиля")});
        el.disabled=false;
      }
    } catch {}
  }
  async function visit(idOrRecipient, {beforeOpen} = {}) {
    if(loading||busy)return;
    if(idOrRecipient===data.user.user_id){$('#sheet').close();tab='lk';NoraShop.tabChanged(tab);render();return}
    loading=true;const version=++generation;discardAvatar();
    try {
      const path=typeof idOrRecipient==='number'?'people/'+idOrRecipient:'people?recipient='+encodeURIComponent(idOrRecipient);
      const p=await api(path);if(version!==generation)return;
      if(p.id===data.user.user_id){$('#sheet').close();tab='lk';NoraShop.tabChanged(tab);render();return}
      if (beforeOpen?.() === false) return;
      person=p;sheet(profileHTML(p));
      // Keep dialog autofocus on the profile, not on the first action button.
      $('#person-profile')?.focus({preventScroll:true});avatar(p,version);
    } catch(e){toast(e.message)}finally{loading=false}
  }
  function showPublicPet() {
    if (!person?.pet || !$('#person-profile')) return;
    const dialog = $('#sheet');
    petProfileScroll = dialog.scrollTop;
    sheet(window.NoraPetStyle.publicView(person.pet, person.name));
    dialog.scrollTop = 0;
    $('#person-pet')?.focus({preventScroll:true});
  }
  function returnFromPet() {
    if (!person || !$('#person-pet')) return false;
    sheet(profileHTML(person));
    avatar(person,generation);
    $('#sheet').scrollTop = petProfileScroll;
    $('#person-profile [data-profile-pet]')?.focus({preventScroll:true});
    return true;
  }
  $('#sheet').addEventListener('cancel',e=>{
    if (returnFromPet()) e.preventDefault();
  });
  document.addEventListener('click',e=>{
    if (e.target.closest('#person-profile [data-profile-pet]')) showPublicPet();
    if (e.target.closest('#person-pet [data-profile-pet-back]')) returnFromPet();
  });
  setInterval(async()=>{
    if(document.hidden||!$('#sheet').open||(!$('#person-profile')&&!$('#person-pet'))||loading||!person)return;
    const version=generation;
    try {
      const p=await api('people/'+person.id);
      const profile=$('#person-profile'), petView=$('#person-pet');
      if(version!==generation||!$('#sheet').open||(!profile&&!petView))return;
      const petChanged=JSON.stringify(p.pet)!==JSON.stringify(person.pet);
      if(petView){
        const ownerChanged=p.name!==person.name;
        person=p;
        if(!p.pet||p.hidden) returnFromPet();
        else if(petChanged||ownerChanged) sheet(window.NoraPetStyle.publicView(p.pet,p.name),{animate:false});
        return;
      }
      const changed = ['tg_channel_url', 'twitch_url', 'age', 'bio', 'city', 'role', 'hidden', 'private',
        'friend', 'has_avatar', 'avatar_revision', 'gifts_visible', 'theme', 'music_library_public', 'cookies', 'reputation', 'tier'].some(field => p[field] !== person[field]);
      if(changed||petChanged||p.track?.revision!==person.track?.revision||JSON.stringify(p.prefix)!==JSON.stringify(person.prefix)){
        person=p;$('#sheet-content').innerHTML=profileHTML(p);avatar(p,version);
      } else {
        person=p;
        const theme = profileTheme(p);
        if (profile.dataset.profileTheme !== theme) {
          profile.dataset.profileTheme = theme;
          window.NoraGiftAppearance?.syncForeign(profile);
          syncTelegramPalette();
        }
        const likes=document.querySelector('[data-person-likes]');
        if(likes&&p.likes!=null){
          likes.textContent=profileLikeText(p.likes);
          likes.setAttribute('aria-label',NoraI18n.t("Лайки: ")+number(p.likes));
        }
        const el=document.querySelector('.person-presence');
        if(el){el.textContent=presenceLine(p.presence);el.classList.toggle('online',!!p.presence?.online)}
      }
    }catch{
      if(version!==generation||!$('#sheet').open||(!$('#person-profile')&&!$('#person-pet')))return;
      discardAvatar();person=null;$('#sheet-content').innerHTML=("<h2>" + NoraI18n.html("Профиль недоступен") + "</h2><p class=\"sub\">" + NoraI18n.html("Доступ или настройки приватности изменились.") + "</p>")}
  },15000);
  document.addEventListener('close',e=>{if(e.target!==$('#sheet'))return;generation++;privacyRequest++;person=null;discardAvatar()},true);
  document.addEventListener('click',e=>{
    const photo=e.target.closest('[data-view-avatar],#profile-photo');
    const media=photo?.querySelector(NoraAvatars.selector);
    if(!media)return;
    if(window.NoraPortrait?.handleTap(photo))return;
    const viewer=document.createElement('dialog');viewer.className='avatar-viewer';
    const full=NoraAvatars.element({url:media.src,video:media.tagName==='VIDEO'},'profile-viewer',NoraI18n.t("Фото профиля"));
    const close=document.createElement('button');close.type='button';close.textContent=NoraI18n.t("Закрыть");close.className='secondary';
    close.addEventListener('click',()=>viewer.close());
    viewer.addEventListener('click',event=>{if(event.target===viewer)viewer.close()});
    viewer.addEventListener('close',()=>viewer.remove(),{once:true});
    viewer.append(full,close);document.body.append(viewer);viewer.showModal();
  });
  const privacyLabels = {
    age: "Возраст",
    bio: "О себе",
    avatar: "Фото профиля",
    gifts: "Подарки",
    city: "Город",
    cookies: "Баланс печенек",
    reputation: "Репутация",
    channel: "Телеграм-канал",
    twitch: "Twitch",
    presence: "Активность в Норе",
    track: "Трек профиля",
    library: "Коллекция музыки",
    music_activity: "Музыкальная активность",
  };

  async function openPrivacy() {
    const request = ++privacyRequest;
    try {
      const settings = await api('profile/privacy');
      if (request !== privacyRequest) return;
      NoraProfileTrack.setActivityPublic(settings.fields.music_activity);
      const heading = settings.hidden ? "Закрытый профиль" : "Профиль открыт";
      const description = settings.hidden ? "Отметь, что смогут видеть другие участники." :
        "Профиль, активность и музыка видны всем участникам.";
      const action = settings.hidden ? "Открыть профиль" : "Скрыть профиль";
      const button = settings.owned
        ? `<button type="button" class="secondary" data-privacy-toggle="${settings.hidden}">${NoraI18n.html(action)}</button>`
        : `<button type="button" class="secondary" data-product="private_profile">${NoraI18n.html("Купить закрытый профиль")}</button>`;
      const fields = settings.hidden ? Object.entries(privacyLabels).map(([field, label]) =>
        `<label class="presence-choice"><span>${NoraI18n.html(label)}</span>
          <input type="checkbox" data-privacy-field="${field}" ${settings.fields[field] ? 'checked' : ''}>
        </label>`).join('') : '';
      sheet(`<h2>${NoraI18n.html("Приватность")}</h2><div class="card">
        <h3>${NoraI18n.html(heading)}</h3><p class="sub">${NoraI18n.html(description)}</p>${button}
      </div>${fields ? `<div class="profile-visibility-fields">${fields}</div>` : ''}`);
    } catch (error) {
      if (request === privacyRequest) toast(error.message);
    }
  }

  document.addEventListener('click',async e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.personView)visit(Number(b.dataset.personView));
    if(b.dataset.personAdd){b.disabled=true;try{const r=await api('friends/action',{action:'request',recipient:b.dataset.personAdd});toast(r.message);b.textContent=NoraI18n.t("Заявка отправлена")}catch(err){toast(err.message);b.disabled=false}}
    if(b.id==='profile-lookup'){const recipient=document.querySelector('#friend-recipient')?.value.trim();if(recipient)visit(recipient);else toast(NoraI18n.t("Укажи точный @username или ID"))}
    if (b.hasAttribute('data-privacy-toggle')) {
      const request = privacyRequest;
      const hidden = b.dataset.privacyToggle === 'false';
      b.disabled = true;
      try {
        await api('profile/privacy', {hidden});
        data.user.profile_private = Number(hidden);
        if (request === privacyRequest && b.isConnected) await openPrivacy();
      } catch (error) {
        toast(error.message);
      } finally {
        b.disabled = false;
      }
      return;
    }
    if (b.hasAttribute('data-presence-settings') || b.hasAttribute('data-lk-privacy')) void openPrivacy();
  });
  document.addEventListener('change', async event => {
    const input = event.target;
    const field = input.dataset?.privacyField;
    if (!field) return;
    const visible = input.checked;
    input.disabled = true;
    try {
      const result = await api('profile/privacy', {fields: {[field]: visible}});
      if (field === 'music_activity' && input.isConnected) NoraProfileTrack.setActivityPublic(visible);
      toast(result.message);
    } catch (error) {
      input.checked = !visible;
      toast(error.message);
    } finally {
      input.disabled = false;
    }
  });
  queueMicrotask(()=>{if(typeof data!=='undefined'&&data?.user)start()});
  return {start,visit,presenceLine,returnFromPet};
})();

/* Profile gifts: mount only into real profiles, not the swipe preview. */
(() => {
  const t = s => NoraI18n.t(s);
  function node(tag, cls, label) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (label != null) n.textContent = label;
    if (tag === 'button') n.type = 'button';
    return n;
  }
  // Start a local Lottie player only when its gift is in view.
  const giftPlayers = new Map();
  const giftVisibility = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const el = entry.target, state = giftPlayers.get(el);
      if (!state || !el.isConnected) continue;
      if (!entry.isIntersecting) { state.player?.pause(); state.video?.pause(); continue; }
      if (state.video) { state.video.play().catch(()=>{}); continue; }
      if (state.item.video) {
        const video=node('video','nora-gift-media');
        video.muted=true;video.loop=true;video.playsInline=true;video.preload='none';
        video.src=state.item.video;
        el.append(video);state.video=video;video.play().catch(()=>{});
        continue;
      }
      if (state.player) { state.player.play(); continue; }
      if (!window.lottie || !state.item.animation) continue;
      try {
        const container = node('span','nora-gift-render');
        el.append(container);
        state.player = window.lottie.loadAnimation({
          container, renderer:'svg', loop:true, autoplay:true, path:state.item.animation,
          rendererSettings:{preserveAspectRatio:'xMidYMid meet', progressiveLoad:true}
        });
        state.player.addEventListener('DOMLoaded', () => { if(el.isConnected) el.classList.add('is-animated'); });
        state.player.addEventListener('data_failed', () => { el.classList.remove('is-animated'); });
      } catch { el.classList.remove('is-animated'); }
    }
  });
  let giftCleanupPending = false;
  new MutationObserver(() => {
    if(giftCleanupPending || !giftPlayers.size) return;
    giftCleanupPending = true;
    queueMicrotask(() => {
      giftCleanupPending = false;
      for(const [el,state] of giftPlayers) if(!el.isConnected) {
        giftVisibility.unobserve(el); state.player?.destroy();
        if(state.video){state.video.pause();state.video.removeAttribute('src');state.video.load();}
        giftPlayers.delete(el);
      }
    });
  }).observe(document.body,{childList:true,subtree:true});
  function giftArt(item,large=false) {
    const el = node('span',large?'nora-gift-large':'nora-gift-art');
    // Animated gifts must never expose an emoji placeholder before or during loading.
    if(item.image){const img=node('img','nora-gift-media');img.src=item.image;img.loading='lazy';img.alt='';el.append(img);}
    else if(item.video){
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
        giftPlayers.set(el,{item,player:null});giftVisibility.observe(el);
      }else{
        const video=node('video','nora-gift-media');video.muted=true;video.playsInline=true;video.preload='metadata';video.src=item.video;el.append(video);
      }
    }
    else if (!item.animation) el.append(node('span','nora-gift-fallback',item.emoji));
    el.setAttribute('aria-hidden','true');
    if(item.animation && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      giftPlayers.set(el,{item,player:null});
      giftVisibility.observe(el);
    } else if(item.animation && window.lottie) {
      const container=node('span','nora-gift-render'); el.append(container);
      const player=window.lottie.loadAnimation({container,renderer:'svg',loop:false,autoplay:false,path:item.animation});
      giftPlayers.set(el,{item,player});
      player.addEventListener('DOMLoaded',()=>{el.classList.add('is-animated');player.goToAndStop(0,true);});
    }
    return el;
  }
  function sourceBadge(source) {
    const badge=node('span','nora-gift-source '+(source==='telegram'?'is-telegram':'is-nora'));
    badge.title=source==='telegram'?'Telegram':'Нора';
    if(source==='telegram'){
      badge.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21.8 3.9 18.5 20c-.2 1.1-.9 1.4-1.8.8l-5-3.7-2.4 2.3c-.3.3-.5.5-1 .5l.4-5.1L18 6.4c.4-.4-.1-.6-.6-.2L5.9 13.5.9 12c-1.1-.3-1.1-1.1.2-1.6l19.5-7.5c.9-.3 1.5.2 1.2 1z"/></svg>';
    }else{
      const img=node('img');img.src='/intro/nora-home-icon.svg';img.alt='';badge.append(img);
    }
    return badge;
  }
  function backdrop(el,item){
    if(item.collectible)el.classList.add('nora-gift-collectible');
    if(item.center&&item.edge)el.style.background='radial-gradient(circle,'+item.center+','+item.edge+')';
    if(item.pattern){const pattern=node('span','nora-gift-pattern');pattern.style.backgroundImage='url("'+item.pattern+'")';el.prepend(pattern);}
  }
  function dialog(title) {
    const d = node('dialog','nora-gift-dialog');
    const header = node('div','nora-gift-dialog-header');
    const close = node('button','nora-gift-dialog-close','×');
    close.setAttribute('aria-label',t('Закрыть'));
    header.append(node('h2','',title),close);
    const body = node('div','nora-gift-dialog-body');
    d.append(header,body);
    document.body.append(d);
    close.onclick = () => {if (!d.dataset.pending) d.close()};
    d.addEventListener('cancel',e=>{if(d.dataset.pending)e.preventDefault()});
    d.addEventListener('close',()=>d.remove(),{once:true});
    d.showModal();
    return {d,body,close};
  }
  const endpoint = id => 'people/'+id+'/gifts';
  window.NoraLaunchGift = {async open() {
    if (document.querySelector('dialog[data-launch-gift]')) return;
    const {d,body,close} = dialog(t('Подарок от Норы'));
    d.dataset.launchGift = '1';
    const item = {title:'Доширак', animation:'/gift-art/noodles.json', emoji:'🍜'};
    const art = giftArt(item,true);
    const title = node('h3','',t(item.title));
    title.style.margin='0';
    const caption = node('p','nora-gift-date',t('Бесплатный подарок от Норы'));
    const action = node('button','primary',t('Загрузка…'));
    action.disabled=true;
    body.append(art,title,caption,action);
    const already = () => {
      caption.textContent=t('Этот подарок уже в твоём профиле');
      action.textContent=t('Закрыть');
      action.disabled=false;
      action.onclick=()=>d.close();
    };
    const prepare = async () => {
      action.disabled=true;
      action.textContent=t('Загрузка…');
      try {
        const state=await api('gifts/launch');
        if(!d.isConnected)return;
        if(state.claimed){already();return;}
        caption.textContent=t('От Норы · бесплатно');
        action.textContent=t('Получить');
        action.disabled=false;
        action.onclick=async()=>{
          if(d.dataset.pending)return;
          d.dataset.pending='1';action.disabled=close.disabled=true;
          try {
            const result=await api('gifts/launch',{});
            if(!result.claimed)throw Error(t('Не удалось получить подарок'));
            delete d.dataset.pending;
            d.close();
            document.querySelectorAll('.nora-profile-gifts').forEach(section=>{
              if(Number(section.dataset.giftTarget)===data?.user?.user_id)void load(section);
            });
            if(result.awarded){
              toast(t('Подарок получен!'));
              try{tg?.HapticFeedback?.notificationOccurred('success')}catch{}
            }else toast(t('Этот подарок уже в твоём профиле'));
            void window.NoraLiveNotices?.poll();
          }catch(error){caption.textContent=error.message;}
          finally{delete d.dataset.pending;action.disabled=close.disabled=false;}
        };
      }catch(error){
        if(!d.isConnected)return;
        caption.textContent=error.message;
        action.textContent=t('Повторить');
        action.disabled=false;
        action.onclick=prepare;
      }
    };
    await prepare();
  }};


  // Only pinned, genuinely collectible gifts with real backdrop data.
  const hexColor=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
  function giftTheme(result) {
    const patternURL=value=>(/^\/telegram-gift-art\/[0-9a-f]{64}$/.test(value||'')||value==='/gift-art/toilet-pattern.svg')?'url("'+value+'")':'none';
    if(result.theme_only){
      const item=result.theme_backdrop;
      return hexColor(item?.center)&&hexColor(item?.edge)?{center:item.center,edge:item.edge,pattern:patternURL(item.pattern)}:null;
    }
    for(const gift of result.items||[]){
      if(gift.hidden||!gift.pinned)continue;
      const item=gift.source==='nora'?result.catalog?.[gift.sku]:gift.item;
      const unique=gift.source==='telegram' ? Boolean(item?.slug&&item?.number) : gift.source==='nora'&&item?.collectible===true;
      if(!unique||!hexColor(item.center)||!hexColor(item.edge))continue;
      const pattern=patternURL(item.pattern);
      return {center:item.center,edge:item.edge,pattern,source:gift.source};
    }
    return null;
  }
  function shade(hex,limit) {
    const rgb=hex.slice(1).match(/../g).map(part=>parseInt(part,16));
    // Keep white body text legible even with very light collectibles.
    const luminance=rgb.map(c=>{const x=c/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4});
    const y=luminance[0]*.2126+luminance[1]*.7152+luminance[2]*.0722;
    const factor=y>limit?Math.sqrt(limit/y):1;
    return '#'+rgb.map(c=>Math.round(c*factor).toString(16).padStart(2,'0')).join('');
  }
  const themeKeys=['--gift-center','--gift-edge','--gift-pattern'];
  function paintGiftTheme(target,theme){
    if(!target)return;
    const signature=theme?JSON.stringify([theme.center,theme.edge,theme.pattern]):'';
    if((target.dataset.giftTheme||'')===signature)return;
    if(theme){
      target.style.setProperty(themeKeys[0],shade(theme.center,.20));
      target.style.setProperty(themeKeys[1],shade(theme.edge,.13));
      target.style.setProperty(themeKeys[2],theme.pattern);
      target.dataset.giftTheme=signature;
    }else{
      delete target.dataset.giftTheme;
      themeKeys.forEach(key=>target.style.removeProperty(key));
    }
    syncTelegramPalette();
  }
  const giftRequests=new Map();
  function fetchGifts(id,refresh=false){
    if(refresh)return api(endpoint(id)+'?refresh=1');
    if(giftRequests.has(id))return giftRequests.get(id);
    const task=api(endpoint(id)).finally(()=>giftRequests.delete(id));
    giftRequests.set(id,task);
    return task;
  }
  let ownThemeId=null,ownThemeAt=0,ownThemeResult=null;
  function ownGiftTheme(result,id){
    if(data?.user?.user_id!==id)return;
    ownThemeAt=Date.now();
    if(result.telegram_available!==false||giftTheme(result)||giftTheme(ownThemeResult||{})?.source==='nora')ownThemeResult=result;
    if(data.profile?.theme==='nft')paintGiftTheme(document.documentElement,giftTheme(ownThemeResult||result));
  }
  function refreshOwnGiftTheme(){
    const id=data?.user?.user_id;
    if(id!==ownThemeId){
      ownThemeId=id;ownThemeAt=0;ownThemeResult=null;
      paintGiftTheme(document.documentElement,null);
    }
    if(data?.profile?.theme!=='nft'){
      paintGiftTheme(document.documentElement,null);
      return;
    }
    if(ownThemeResult)paintGiftTheme(document.documentElement,giftTheme(ownThemeResult));
    if(!id||document.hidden||Date.now()-ownThemeAt<120000)return;
    ownThemeAt=Date.now();
    fetchGifts(id).then(result=>ownGiftTheme(result,id)).catch(()=>{});
  }
  function syncForeignGiftTheme(profile){
    if(!profile||profile.dataset.profileTheme!=='nft'){paintGiftTheme($('#sheet'),null);return;}
    const section=profile.querySelector('.nora-profile-gifts');
    const result=section&&giftResults.get(section);
    if(result)paintGiftTheme($('#sheet'),giftTheme(result));
    else paintGiftTheme($('#sheet'),null);
  }
  window.NoraGiftAppearance={refresh:refreshOwnGiftTheme,syncForeign:syncForeignGiftTheme};
  document.addEventListener('visibilitychange',refreshOwnGiftTheme);
  setInterval(refreshOwnGiftTheme,120000);

  const giftResults = new WeakMap();
  function giftCard(section,gift,result,fromCollection=false) {
    const imported=gift.source==='telegram';
    const item=imported?gift.item:result.catalog[gift.sku];
    if(!item)return null;
    const card=node('button','nora-gift-card'+(gift.hidden?' is-hidden':''));
    card.setAttribute('aria-label',t(item.title)+(item.number?' #'+item.number:'')+' · '+(imported?'Telegram':gift.sender));
    if(imported||item.collectible)backdrop(card,item);
    if(!imported)card.append(node('span','nora-gift-sender',Array.from(gift.sender||'?')[0].toUpperCase()));
    card.append(giftArt(item),sourceBadge(gift.source));
    if(gift.hidden)card.append(node('span','nora-gift-hidden','◉'));
    if(fromCollection&&gift.pinned)card.append(node('span','nora-gift-hidden','📌'));
    card.onclick=()=>{
      if(fromCollection)card.closest('dialog')?.close();
      details(section,gift,item,result.own,fromCollection);
    };
    return card;
  }
  function collection(section) {
    const result=giftResults.get(section);
    if(!result)return;
    const {body}=dialog(t('Подарки')+' · '+number(result.count));
    if(result.own)body.append(node('p','nora-gift-date',t('В профиле можно закрепить 3 подарка Telegram и 3 подарка Норы.')));
    for(const source of ['telegram','nora']){
      const items=result.items.filter(gift=>gift.source===source);
      if(!items.length)continue;
      body.append(node('h3','',source==='telegram'?'Telegram':'Нора'));
      const grid=node('div','nora-gift-grid');
      body.append(grid);
      let offset=0;
      const more=node('button','secondary',t('Показать ещё'));
      const append=()=>{
        for(const gift of items.slice(offset,offset+12)){
          const card=giftCard(section,gift,result,true);
          if(card)grid.append(card);
        }
        offset+=12;more.hidden=offset>=items.length;
      };
      append();more.onclick=append;body.append(more);
    }
    if(!result.items.length)body.append(node('p','nora-gift-empty',t('Пока нет подарков')));
    if(result.count>result.items.length)body.append(node('p','nora-gift-date',t('Показаны доступные подарки')));
  }
  function giftVisibilityHints(result) {
    const hints=[];
    if(result.public_gifts===false)hints.push('В Норе выключена видимость «Подарки». Включи её в настройках приватности профиля.');
    if(result.public_avatar===false&&data?.profile?.theme==='nft')hints.push('В Норе выключена видимость «Фото профиля». Включи её, чтобы другие видели NFT-оформление.');
    const telegram=result.items.filter(gift=>gift.source==='telegram');
    const collectibles=telegram.filter(gift=>gift.item?.slug);
    if(!result.telegram_available)hints.push('Не удалось проверить подарки в Telegram. Попробуй обновить ещё раз.');
    else if(!telegram.length)hints.push('Telegram не показал подарки. Проверь видимость подарков и включи показ нужного NFT в профиле Telegram.');
    else if(!collectibles.length)hints.push('В списке Telegram нет NFT. Проверь, что нужный подарок отображается в профиле Telegram.');
    else if(!collectibles.some(gift=>gift.pinned))hints.push('NFT из Telegram найден. Открой «Подарки» и закрепи его в профиле Норы.');
    return hints;
  }
  async function load(section,reopen=false,refresh=false) {
    if (!section.isConnected || section.dataset.loading) return;
    section.dataset.loading='1';
    const id=Number(section.dataset.giftTarget);
    const button=section.querySelector('.nora-gift-refresh');
    const status=section.querySelector('.nora-gift-status');
    if(button)button.disabled=true;
    if(refresh){
      button.textContent=t('Проверяем…');
      status.replaceChildren();
    }
    try {
      const result=await fetchGifts(id,refresh);
      if(!section.isConnected)return;
      if(result.own)ownGiftTheme(result,id);
      else if(section.closest('#sheet[open] #person-profile[data-profile-theme="nft"]'))paintGiftTheme($('#sheet'),giftTheme(result));
      giftResults.set(section,result);
      if(result.theme_only){section.hidden=true;return;}
      section.hidden=false;
      section.querySelector('.nora-gift-count').textContent=number(result.count);
      const grid=section.querySelector('.nora-gift-grid');
      grid.replaceChildren();
      const pinned=['telegram','nora'].flatMap(source=>result.items.filter(gift=>gift.source===source&&gift.pinned&&!gift.hidden).slice(0,3));
      for(const gift of pinned){
        const card=giftCard(section,gift,result);
        if(card)grid.append(card);
      }
      if(!pinned.length)grid.append(node('div','nora-gift-empty',t(result.count?'Нет закреплённых подарков':'Пока нет подарков')));
      if(reopen)collection(section);
      if(result.own) {
        const hints=giftVisibilityHints(result);
        if(refresh&&!hints.length)hints.push('Подарки обновлены');
        status.replaceChildren(...hints.map(hint=>node('p','nora-gift-date',t(hint))));
        const send=section.querySelector('.nora-gift-send');
        send.hidden=false;
        send.textContent='+';
        send.classList.add('nora-gift-self');
        send.setAttribute('aria-label',t('Купить подарок себе'));
        send.title=t('Купить подарок себе');
        send.onclick=()=>choose(section,result.catalog,true);
      } else {
        const actions=section.parentElement.querySelector('.person-actions');
        if(actions&&!actions.querySelector('[data-profile-gift-action]')){
          const button=node('button','secondary');
          button.dataset.profileGiftAction='1';
          button.setAttribute('aria-label',t('Подарить подарок'));
          button.title=t('Подарить подарок');
          button.textContent=t('Подарить');
          button.onclick=()=>choose(section,result.catalog);
          actions.append(button);
        }
        const send=section.querySelector('.nora-gift-send');
        send.hidden=false;
        send.onclick=()=>choose(section,result.catalog);
      }
    } catch(e) {
      if(!section.isConnected)return;
      if(e.status===404||e.status===403){section.hidden=true;if(section.closest('#sheet[open] #person-profile'))paintGiftTheme($('#sheet'),null);return}
      if(section.closest('#person-profile[data-gifts-visible="false"]')){section.hidden=true;return;}
      section.hidden=false;
      if(refresh&&giftResults.has(section)){
        status.replaceChildren(node('p','nora-gift-date',t('Не удалось обновить подарки. Попробуй ещё раз.')));
        return;
      }
      const grid=section.querySelector('.nora-gift-grid');
      const retry=node('button','nora-gift-retry',t('Не удалось загрузить. Повторить'));
      retry.onclick=()=>load(section);grid.replaceChildren(retry);
    } finally {
      delete section.dataset.loading;
      if(button){
        button.disabled=false;
        if(refresh)button.textContent=t('Обновить');
      }
    }
  }
  function details(section,gift,item,own,fromCollection=false) {
    const {d,body,close}=dialog(t(item.title));
    const imported=gift.source==='telegram';
    const art=giftArt(item,true);
    if(imported){
      art.classList.add('nora-gift-imported-large');backdrop(art,item);
      body.append(art,node('p','nora-gift-date','Telegram'+(item.number?' · #'+item.number:'')));
      for(const [label,value,rarity] of [['Модель',item.model,item.model_rarity],['Узор',item.symbol,item.symbol_rarity],['Фон',item.backdrop,item.backdrop_rarity]]){
        if(value)body.append(node('p','nora-gift-date',t(label)+': '+value+(rarity>0?' · '+(rarity/10)+'%':'')));
      }
      if(item.slug&&/^[A-Za-z0-9_-]+$/.test(item.slug)){
        const link=node('button','primary',t('Открыть в Telegram'));
        link.onclick=()=>{const url='https://t.me/nft/'+item.slug;if(tg?.openTelegramLink)tg.openTelegramLink(url);else window.open(url,'_blank','noopener');};
        body.append(link);
      }
    }else {
      if(item.collectible){art.classList.add('nora-gift-imported-large');backdrop(art,item);}
      body.append(art,node('p','',t('От')+' '+gift.sender));
      if(item.collectible){
        body.append(node('p','nora-gift-date',t('Коллекционный подарок Норы')+' · '+t(item.backdrop)));
        if(own)body.append(node('p','nora-gift-date',t('Закрепи подарок и выбери NFT-подарок в настройках оформления.')));
      }
    }
    const date=new Date(gift.created_at);
    if(!Number.isNaN(date.getTime()))body.append(node('p','nora-gift-date',date.toLocaleDateString(NoraI18n.locale)));
    if(own&&!gift.hidden&&gift.pin_id){
      const pin=node('button','secondary',t(gift.pinned?'Открепить от профиля':'Закрепить в профиле'));
      body.append(pin);
      pin.onclick=async()=>{
        if(d.dataset.pending)return;
        d.dataset.pending='1';pin.disabled=close.disabled=true;
        try{
          await api('people/gifts/pins',{source:gift.source,key:gift.pin_id,pinned:!gift.pinned});
          d.close();load(section,fromCollection);
        }catch(e){toast(e.message)}
        finally{delete d.dataset.pending;pin.disabled=close.disabled=false}
      };
    }
    if(own&&!imported) {
      const b=node('button','primary',gift.hidden?t('Показывать в профиле'):t('Скрыть из профиля'));
      body.append(b);
      b.onclick=async()=>{
        b.disabled=close.disabled=true;d.dataset.pending='1';
        try{
          await api('people/gifts/'+gift.id+'/visibility',{hidden:!gift.hidden});
          d.close();load(section,fromCollection);
        }catch(e){toast(e.message)}
        finally{b.disabled=close.disabled=false;delete d.dataset.pending}
      };
    }
    if(fromCollection){
      const back=node('button','secondary',t('Назад'));
      body.append(back);
      back.onclick=()=>{if(!d.dataset.pending){d.close();collection(section)}};
    }
  }
  function choose(section,catalog,own=false) {
    const id=Number(section.dataset.giftTarget);
    const {d,body,close}=dialog(t(own?'Купить подарок себе':'Подарить подарок'));
    const grid=node('div','nora-gift-grid');
    body.append(grid);
    for(const [sku,item] of Object.entries(catalog)){
      const b=node('button','nora-gift-card nora-gift-choice');
      if(item.collectible)backdrop(b,item);
      b.append(giftArt(item),node('span','nora-gift-price',number(item.price)+' 🍪'));
      b.setAttribute('aria-label',t(item.title)+' · '+number(item.price)+' 🍪');
      grid.append(b);
      b.onclick=()=>{
        const preview=giftArt(item,true);
        if(item.collectible){preview.classList.add('nora-gift-imported-large');backdrop(preview,item);}
        body.replaceChildren(preview,node('p','',t(item.title)),node('p','nora-gift-price',number(item.price)+' 🍪'));
        if(item.collectible)body.append(node('p','nora-gift-date',t('Включает эксклюзивное оформление профиля')));
        const balance=node('p','nora-gift-date',t('Твой баланс')+': '+number(data.user.cookies)+' 🍪');
        const confirm=node('button','primary',t(own?'Купить подарок':'Отправить подарок'));
        const back=node('button','secondary',t('Назад'));
        body.append(balance,confirm,back);
        confirm.disabled=Number(data.user.cookies)<item.price;
        back.onclick=()=>{d.close();choose(section,catalog,own)};
        const request_id=crypto.randomUUID();
        confirm.onclick=async()=>{
          if(d.dataset.pending)return;
          d.dataset.pending='1';confirm.disabled=back.disabled=close.disabled=true;
          try{
            const r=await api(endpoint(id),{sku,request_id});
            if(data?.user)data.user.cookies=r.balance;
            d.close();toast(t(own?'Подарок куплен!':'Подарок отправлен!'));load(section);
            try{tg?.HapticFeedback?.notificationOccurred('success')}catch{}
          }catch(e){toast(e.message)}
          finally{delete d.dataset.pending;confirm.disabled=back.disabled=close.disabled=false}
        };
      };
    }
  }
  function mount(profile,own,id) {
    if(!profile||!id||profile.querySelector('.nora-profile-gifts')||profile.querySelector('.person-locked'))return;
    if(!own&&profile.dataset.giftsVisible!=='true'&&profile.dataset.profileTheme!=='nft')return;
    const details=profile.querySelector(own?'.lk-profile-details':'.person-details');
    if(!details)return;
    const section=node('section','nora-profile-gifts');
    section.dataset.giftTarget=String(id);section.hidden=true;
    const header=node('div','nora-gift-header');
    const pill=node('button','nora-gift-tab');
    pill.append(node('span','',t('Подарки')),node('span','nora-gift-count',''));
    pill.setAttribute('aria-haspopup','dialog');
    const grid=node('div','nora-gift-grid');
    grid.append(node('p','nora-gift-empty',t('Загрузка…')));
    const send=node('button','nora-gift-send',t('Подарить подарок'));send.hidden=true;
    header.append(pill,send);
    section.append(header,grid);
    if(own){
      const refresh=node('button','nora-gift-refresh',t('Обновить'));
      refresh.type='button';
      refresh.onclick=()=>load(section,false,true);
      header.append(refresh);
      const status=node('div','nora-gift-status');
      status.setAttribute('role','status');
      section.append(status);
    }
    pill.onclick=()=>collection(section);
    details.after(section);
    load(section);
  }
  function sync() {
    refreshOwnGiftTheme();
    const own=document.querySelector('#app[data-screen="lk"] .lk-screen');
    if(own&&data?.user)mount(own,true,data.user.user_id);
    const other=document.querySelector('#sheet[open] #person-profile');
    if(!other||other.dataset.profileTheme!=='nft'||!other.querySelector('.nora-profile-gifts'))paintGiftTheme($('#sheet'),null);
    if(other) {
      other.querySelectorAll('.person-actions button:not([aria-label])').forEach(button=>{
        button.setAttribute('aria-label',button.textContent.trim());
        button.title=button.textContent.trim();
      });
      mount(other,false,Number(other.dataset.personId));
    }
  }
  let scheduled=false;
  const observer=new MutationObserver(()=>{
    if(scheduled)return;scheduled=true;
    queueMicrotask(()=>{scheduled=false;sync()});
  });
  for(const root of [document.querySelector('#app'),document.querySelector('#sheet')])if(root)
    observer.observe(root,{childList:true,subtree:true,...(root.id==='sheet'?{attributes:true,attributeFilter:['open']}: {})});
  sync();
})();
