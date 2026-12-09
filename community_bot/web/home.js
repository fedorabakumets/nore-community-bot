'use strict';
window.NoraHome=(()=>{
  const arrow='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 19 19 5M5 5h14v14"/></svg>';
  function icon(kind){const paths={chat:'M20 15a8 8 0 1 0-7 5l7 1-1-5 M16 4a8 8 0 0 1 5 14l1 4-5-1',idea:'M9 19h6 M10 22h4 M8 15a7 7 0 1 1 8 0l-1 2H9z',news:'M5 3h14v18H5z M8 7h8 M8 11h8 M8 15h5',megaphone:'M4 9v6h4l10 5V4L8 9z M8 15l2 7 M21 10v4',pin:'M12 22s8-8 8-14a8 8 0 1 0-16 0c0 6 8 14 8 14z M12 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6'};return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[kind]||paths.news}"/></svg>`}
  function title(text){const parts=String(text||'').match(/^(.*?)(\S+)(\s*)$/s);return parts?`${esc(parts[1])}<em>${esc(parts[2])}</em>${esc(parts[3])}`:''}
  function carouselDots(count,label){return count>1?`<div class="home-carousel-dots" aria-label="${NoraI18n.html("Выбор:")} ${label}">${Array.from({length:count},(_,i)=>`<button type="button" data-carousel-dot="${i}" aria-label="${label} ${i+1}" ${i===0?'aria-current="true"':''}></button>`).join('')}</div>`:''}
  function communityLinks() {
    return `<section class="home-community"><h2>${NoraI18n.html("Включайся")}</h2><div class="home-community-grid"><button data-home-chat>${icon('chat')}<span><b>${NoraI18n.html("Чат сообщества")}</b><small>${NoraI18n.html("Вход по заявке")}</small></span>${arrow}</button><button class="home-idea-tile" data-home-idea>${icon('idea')}<span><b>${NoraI18n.html("Есть идея для Норы?")}</b><small>${NoraI18n.html("Предложить команде")}</small></span>${arrow}</button><button class="home-commands-link" data-tab="commands">${icon('news')}<span><b>${NoraI18n.html("Гайд по командам")}</b></span>${arrow}</button></div></section>`;
  }
  function articleButton(item, featured = false) {
    return `<button type="button" class="home-news-article${featured ? ' home-news-featured' : ''}" data-home-article="${item.number}">
      <small>${NoraI18n.html("Обновление №")}${item.number}</small>
      <b>${title(NoraI18n.t(item.title))}</b><p>${esc(NoraI18n.t(item.summary))}</p>
      ${featured ? '<img class="home-news-art" src="/art/update.webp" alt="" width="512" height="512">' : ''}
      <small>${NoraI18n.html("Читать →")}</small>
    </button>`;
  }
  let feedFilter = 'all';
  const feedFilters = [['all','Все'],['news','Обновления'],['events','События'],['burrow','Нора']];
  const reactionIcon = {
    like: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 5.8a5 5 0 0 0-7.1 0L12 7.5l-1.7-1.7a5 5 0 0 0-7.1 7.1l1.7 1.7L12 21l7.1-6.4 1.7-1.7a5 5 0 0 0 0-7.1Z"/></svg>',
    dislike: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 5.8a5 5 0 0 0-7.1 0L12 7.5l-1.7-1.7a5 5 0 0 0-7.1 7.1l1.7 1.7L12 21l7.1-6.4 1.7-1.7a5 5 0 0 0 0-7.1Z"/><path d="m12 7.5-2.2 4.3 4.4 1.4-2.4 4.1"/></svg>'
  };
  const reactionLabels = {like: 'Лайк', dislike: 'Дизлайк'};
  const reactionLabel = (kind, count) => `${NoraI18n.t(reactionLabels[kind])} · ${count}`;
  let feedWrite = false;
  let draft = '';
  let lastSubmission;

  function burrowPost(post, fresh = false) {
    const own = post.author_id === data.user.user_id;
    const date = new Intl.DateTimeFormat(NoraI18n.language, {dateStyle:'medium', timeStyle:'short'});
    const reactions = [
      ['like', post.likes, post.liked],
      ['dislike', post.dislikes, post.disliked]
    ];
    return `<article class="burrow-post" data-burrow-id="${post.id}" ${fresh ? 'data-burrow-fresh' : ''}>
      <div class="home-feed-author">
        <span class="home-feed-avatar person-avatar" data-person-avatar="${esc(post.author_id)}" aria-hidden="true">${esc([...post.author][0]?.toLocaleUpperCase() || '•')}</span>
        <span class="home-feed-byline"><strong>${esc(post.author)}</strong><small><time datetime="${esc(post.created_at)}">${esc(date.format(new Date(post.created_at)))}</time></small></span>
      </div>
      <p class="burrow-post-text">${esc(post.body)}</p>
      <div class="burrow-reactions">${reactions.map(([kind, count, selected]) =>
        `<button type="button" class="burrow-reaction" data-burrow-reaction="${kind}" aria-pressed="${Boolean(selected)}" aria-label="${esc(reactionLabel(kind, count))}" ${own || selected ? 'disabled' : ''}>${reactionIcon[kind]}<span>${count}</span></button>`
      ).join('')}</div>
    </article>`;
  }

  function burrowContent(feed) {
    return `<div class="burrow-posts">${feed.posts.map(post => burrowPost(post)).join('') || `<p class="sub burrow-empty">${NoraI18n.html("Здесь ещё тихо. Напиши первый пост.")}</p>`}</div>
      <button type="button" class="text-btn burrow-more" data-burrow-more ${feed.next ? '' : 'hidden'}>${NoraI18n.html("Показать ещё")}</button>`;
  }

  function burrowBlock(feed) {
    return `<section class="burrow-feed" data-avatar-surface="burrow-feed" data-feed-kind="burrow" ${feedFilter === 'all' || feedFilter === 'burrow' ? '' : 'hidden'}>
      <header class="burrow-head">
        <div><h2>${NoraI18n.html("Нора")}</h2><p>${NoraI18n.html("Посты от участников")}</p></div>
        <button type="button" class="burrow-compose" data-burrow-compose>
          <span>${NoraI18n.html("Написать")}</span><small>${feed.price} 🍪</small>
        </button>
      </header>
      ${burrowContent(feed)}
    </section>`;
  }

  function composeBurrow() {
    const feed = data.home.burrow;
    const label = NoraI18n.html("Опубликовать за");
    sheet(`<h2>${NoraI18n.html("Пост в Норе")}</h2>
      <form class="burrow-form">
        <label>${NoraI18n.html("Сообщение")}<textarea name="body" maxlength="${feed.max_length}" required rows="5">${esc(draft)}</textarea></label>
        <p class="sub">${NoraI18n.html("Пост увидят участники Норы.")} ${NoraI18n.html("На балансе")} ${data.user.cookies} 🍪</p>
        <p class="burrow-error" role="status"></p>
        <button class="primary" type="submit">${label} ${feed.price} 🍪</button>
      </form>`);
    const form = $('.burrow-form');
    const input = form.elements.body;
    const button = form.querySelector('button');
    const status = form.querySelector('[role="status"]');
    input.addEventListener('input', () => { draft = input.value; status.textContent = ''; });
    form.onsubmit = async event => {
      event.preventDefault();
      const body = input.value.trim();
      if (feedWrite || !body) return;
      if (lastSubmission?.body !== body) lastSubmission = {body, request_id: crypto.randomUUID()};
      feedWrite = button.disabled = input.readOnly = true;
      status.textContent = '';
      try {
        const result = await api('burrow', lastSubmission);
        draft = '';
        lastSubmission = null;
        data.user.cookies = result.cookies;
        const current = data.home.burrow;
        current.posts = [result.post, ...current.posts.filter(post => post.id !== result.post.id)]
          .sort((a, b) => b.id - a.id);
        const posts = $('#app .burrow-posts');
        if (posts) posts.innerHTML = current.posts.map(post => burrowPost(post, post.id === result.post.id)).join('');
        if (form.isConnected) $('#sheet').close();
        toast(NoraI18n.t("Пост опубликован"));
        tg?.HapticFeedback?.notificationOccurred('success');
      } catch (error) {
        status.textContent = error.message;
      } finally {
        feedWrite = button.disabled = input.readOnly = false;
      }
    };
  }

  async function reactToBurrowPost(button) {
    const post = button.closest('[data-burrow-id]');
    const id = Number(post.dataset.burrowId);
    const kind = button.dataset.burrowReaction;
    feedWrite = button.disabled = true;
    try {
      const result = await api(`burrow/${id}/reaction`, {kind});
      const posts = data.home.burrow.posts;
      const index = posts.findIndex(item => item.id === id);
      if (index >= 0) posts[index] = result.post;
      const current = $(`#app [data-burrow-id="${id}"]`);
      for (const reaction of current?.querySelectorAll('[data-burrow-reaction]') || []) {
        const reactionKind = reaction.dataset.burrowReaction;
        const isLike = reactionKind === 'like';
        const count = isLike ? result.post.likes : result.post.dislikes;
        const pressed = Boolean(isLike ? result.post.liked : result.post.disliked);
        reaction.setAttribute('aria-pressed', String(pressed));
        reaction.setAttribute('aria-label', reactionLabel(reactionKind, count));
        reaction.querySelector('span').textContent = count;
        reaction.disabled = pressed;
      }
      const selected = current?.querySelector(`[data-burrow-reaction="${kind}"]`);
      if (selected && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        selected.animate([{transform:'scale(.88)'},{transform:'scale(1.09)'},{transform:'scale(1)'}], {duration:260});
      }
    } catch (error) {
      button.disabled = false;
      toast(error.message);
    } finally {
      feedWrite = false;
    }
  }

  async function loadMoreBurrow(button) {
    const cursor = data.home.burrow.next;
    if (!cursor) return;
    feedWrite = button.disabled = true;
    try {
      const result = await api(`burrow?before=${cursor}`);
      const feed = data.home.burrow;
      if (feed.next !== cursor) return;
      const known = new Set(feed.posts.map(post => post.id));
      const added = result.posts.filter(post => !known.has(post.id));
      feed.posts.push(...added);
      feed.next = result.next;
      $('#app .burrow-posts')?.insertAdjacentHTML('beforeend', added.map(post => burrowPost(post, true)).join(''));
      const more = $('#app [data-burrow-more]');
      if (more) more.hidden = !feed.next;
    } catch (error) {
      toast(error.message);
    } finally {
      feedWrite = button.disabled = false;
    }
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('#app .burrow-feed button');
    if (!button || feedWrite) return;
    if (button.hasAttribute('data-burrow-compose')) composeBurrow();
    if (button.hasAttribute('data-burrow-reaction')) reactToBurrowPost(button);
    if (button.hasAttribute('data-burrow-more')) loadMoreBurrow(button);
  });
  function feedPost(item, featured = false) {
    return `<button type="button" class="home-feed-post" data-feed-kind="news" data-home-article="${esc(item.number)}" ${!['all','news'].includes(feedFilter)?'hidden':''}>
      <span class="home-feed-author"><span class="home-feed-avatar" aria-hidden="true">О</span><span class="home-feed-byline"><strong>${NoraI18n.html("Нора")}</strong><small>${NoraI18n.html("Обновление №")}${esc(item.number)}</small></span><span class="home-feed-arrow" aria-hidden="true">›</span></span>
      ${featured ? '<span class="home-feed-cover"><img src="/art/update.webp" alt="" width="512" height="512"></span>' : ''}
      <span class="home-feed-copy"><strong>${esc(NoraI18n.t(item.title))}</strong><span>${esc(NoraI18n.t(item.summary))}</span><small>${NoraI18n.html("Подробнее")} ›</small></span>
    </button>`;
  }
  function pokerMeetingDate(meeting) {
    return new Intl.DateTimeFormat(NoraI18n.locale, {day:'numeric', month:'long', timeZone:'UTC'})
      .format(new Date(meeting.date + 'T12:00:00Z'));
  }
  function pokerMeeting() {
    const meeting = data.home?.poker_meeting;
    if (!meeting) return '';
    return `<button type="button" class="home-feed-post" data-feed-kind="events" data-poker-meeting ${!['all','events'].includes(feedFilter)?'hidden':''}>
      <span class="home-feed-author"><span class="home-feed-avatar home-feed-event-avatar" aria-hidden="true">${icon('pin')}</span><span class="home-feed-byline"><strong>${NoraI18n.html("События Норы")}</strong><small>${esc(pokerMeetingDate(meeting))}</small></span><span class="home-feed-arrow" aria-hidden="true">›</span></span>
      <span class="home-feed-cover"><img src="/story/poker-dec26.jpg" alt="" width="512" height="512" loading="lazy"></span>
      <span class="home-feed-copy"><strong>${NoraI18n.html(meeting.title)}</strong><span>${NoraI18n.html("Онлайн и офлайн")} · ${number(meeting.price)} 🍪</span><small>${NoraI18n.html("Открыть регистрацию")} ›</small></span>
    </button>`;
  }
  document.addEventListener('click', event => {
    if (event.target.closest('button[data-poker-meeting]')) void openPokerTournament();
  });
  function screen() {
    const [latest, ...earlier] = data.home?.news || [];
    const hasEvents = !!data.events?.length;
    const tournament = pokerMeeting();
    const burrow = data.home?.burrow;
    const hasVisibleItems = (['all','news'].includes(feedFilter) && (latest || data.seasonal))
      || (['all','events'].includes(feedFilter) && (hasEvents || tournament))
      || (['all','burrow'].includes(feedFilter) && burrow);
    return `<section class="community-home home-feed-v2">
      <div class="home-intro">${NoraLogo.markup(true)}<div class="home-intro-copy"></div></div>
      ${NoraStories.triggers()}
      <h1 class="home-feed-title">${NoraI18n.html("Лента")}</h1>
      <div class="home-feed-filters" role="group" aria-label="${NoraI18n.html("Лента")}">${feedFilters.filter(([id]) => id !== 'burrow' || burrow).map(([id,label])=>`<button type="button" data-home-filter="${id}" aria-pressed="${feedFilter===id}">${NoraI18n.html(label)}</button>`).join('')}</div>
      <div class="home-news-feed">
        ${latest ? feedPost(latest, true) : ''}
        ${tournament}
        ${hasEvents ? `<section class="home-feed-events" data-feed-kind="events" ${!['all','events'].includes(feedFilter)?'hidden':''}><div class="home-feed-author"><span class="home-feed-avatar home-feed-event-avatar">${icon('pin')}</span><span class="home-feed-byline"><strong>${NoraI18n.html("События Норы")}</strong><small>${NoraI18n.html("Ближайшие встречи")}</small></span></div><div id="home-event-carousel">${window.NoraEvents?.hero() || ''}</div></section>` : ''}
        ${burrow ? burrowBlock(burrow) : ''}
        ${earlier.map(item => feedPost(item)).join('')}
        ${latest || data.seasonal ? `<button type="button" class="text-btn home-feed-more" data-feed-kind="news" data-home-news ${!['all','news'].includes(feedFilter)?'hidden':''}>${NoraI18n.html("Все новости →")}</button>` : ''}
        <p class="home-feed-empty" data-feed-empty ${hasVisibleItems?'hidden':''}>${NoraI18n.html("Здесь пока нет публикаций.")}</p>
      </div>
    </section>`;
  }
  function applyFeedFilter(filter, root) {
    if (!feedFilters.some(([id])=>id===filter) || !root) return;
    feedFilter=filter;
    root.querySelectorAll('[data-home-filter]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.homeFilter===filter)));
    const items=[...root.querySelectorAll('[data-feed-kind]')];
    items.forEach(item=>{item.hidden=filter!=='all'&&item.dataset.feedKind!==filter});
    const empty=root.querySelector('[data-feed-empty]');
    if(empty)empty.hidden=items.some(item=>!item.hidden);
  }
  document.addEventListener('click', event=>{
    const button=event.target.closest('[data-home-filter]');
    if(button)applyFeedFilter(button.dataset.homeFilter,button.closest('.home-feed-v2'));
  });
  function news(){const list=data.home?.news||[];sheet(`<span class="eyebrow">${NoraI18n.html("Жизнь сообщества")}</span><h2>${NoraI18n.html("Новости Норы")}</h2>${data.seasonal?`<button class="home-news-article" data-home-season><span class="eyebrow">${NoraI18n.html("Сезон 1 · розыгрыш")}</span><b>${esc(data.seasonal.title)}</b><p>${NoraI18n.html("Приз от")} ${esc(data.seasonal.author)}. ${data.seasonal.status==='open'?NoraI18n.t("Участие бесплатное, одна заявка — один шанс."):NoraI18n.t("Итоги уже подведены.")}</p><small>${NoraI18n.html("Открыть в магазине →")}</small></button>`:''}${list.map(item => articleButton(item)).join('')||("<p class=\"sub\">" + NoraI18n.html("Новые статьи появятся здесь.") + "</p>")}`)}
  function article(id){const n=data.home?.news?.find(n=>n.number===id);if(!n)return;sheet(`<button class="text-btn" data-home-news>${NoraI18n.html("← Все новости")}</button><article class="home-article"><span class="eyebrow">${NoraI18n.html("Обновление №")}${n.number}</span><h2>${title(NoraI18n.t(n.title))}</h2><p>${esc(NoraI18n.t(n.intro))}</p>${n.sections.map(s=>`<section>${s.heading?`<h3>${esc(NoraI18n.t(s.heading))}</h3>`:''}<p>${esc(NoraI18n.t(s.body))}</p>${s.example?`<p class="sub">${NoraI18n.html("Пример:")} ${esc(NoraI18n.t(s.example))}</p>`:''}</section>`).join('')}${n.details.length?`<ul>${n.details.map(t=>`<li>${esc(NoraI18n.t(t))}</li>`).join('')}</ul>`:''}</article>`)}
  function idea(){sheet(`<span class="eyebrow">${NoraI18n.html("Делаем Нору вместе")}</span><h2>${NoraI18n.html("Есть идея?")}</h2><p class="sub">${NoraI18n.html("Расскажи, что стоит добавить в Нору или где собраться в следующий раз. Кнопка откроет диалог с ботом: нажми «Начать» и отправь идею. Она попадёт команде в существующий журнал обращений.")}</p><button class="primary" data-home-send-idea>${NoraI18n.html("Написать команде ↗")}</button>`)}
  function telegram(url){if(!/^https:\/\/t\.me\//.test(url))return;if(tg?.openTelegramLink)tg.openTelegramLink(url);else window.open(url,'_blank','noopener,noreferrer')}
  function event(id) {
    if (!data.events.some(event => event.id === id)) return;
    goToTab('events', () => window.NoraEvents?.focusEvent(id));
  }

  document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.hasAttribute('data-home-news'))news();if(b.dataset.homeArticle)article(Number(b.dataset.homeArticle));if(b.hasAttribute('data-home-idea'))idea();if(b.hasAttribute('data-home-send-idea'))telegram('https://t.me/nora_community_bot?start=idea');if(b.hasAttribute('data-home-chat')){if(data.home?.onboarding)showApplication(data.home.onboarding,true);else if(data.home?.community_url)telegram(data.home.community_url);else sheet(("<h2>" + NoraI18n.html("Чат сообщества") + "</h2><p class=\"sub\">" + NoraI18n.html("Ссылка на чат сейчас не настроена. Напиши команде Норы — поможем попасть к своим.") + "</p><button class=\"primary\" data-home-idea>" + NoraI18n.html("Связаться с командой") + "</button>"))}if(b.dataset.homeEvent)event(b.dataset.homeEvent);if(b.hasAttribute('data-home-season')){$('#sheet').close();tab='shop';NoraShop.tabChanged(tab);render();document.querySelector('.seasonal-drop')?.scrollIntoView({block:'start'})}});

  function render(app, html) {
    const logo = app.querySelector('.home-wordmark');
    if (!logo) {
      app.innerHTML = html;
      app.querySelector('.home-wordmark')?.addEventListener('animationstart', event => {
        if (event.animationName === 'nora-layer-out' || event.animationName === 'nora-layer-in') {
          NoraLogo.impact('light');
        }
      });
      return;
    }
    // Keep the logo connected so a data refresh cannot replay the animation.
    const template = document.createElement('template');
    template.innerHTML = html;
    const nextHome = template.content.querySelector('.community-home');
    const nextIntro = nextHome.firstElementChild;
    const intro = logo.parentElement;
    for (const child of [...intro.children]) {
      if (child !== logo) child.remove();
    }
    intro.append(...[...nextIntro.children].slice(1));
    while (intro.nextElementSibling) intro.nextElementSibling.remove();
    intro.parentElement.append(...[...nextHome.children].slice(1));
  }
  return {screen,render,carouselDots,communityLinks,pokerMeetingDate};
})();

function profileWizard(index){
  const steps=[['profile_name',NoraI18n.t("Имя"),50],['birth_date',NoraI18n.t("Дата рождения"),0],['city',NoraI18n.t("Город"),100],['profile_bio',NoraI18n.t("О себе"),280]];
  if(index===undefined)index=Math.max(0,data.profile.blocks.findIndex(b=>!b.filled));
  if(index>=steps.length){if(data.profile.fill_percent!==100){profileWizard();return}sheet(("<h2>" + NoraI18n.html("Профиль заполнен!") + "</h2><p>" + NoraI18n.html("Комьюнити, магазин, события и игры доступны. Добро пожаловать в Нору.") + "</p><button class=\"primary\" data-wizard-done>" + NoraI18n.html("Готово") + "</button>"));return}
  const [key,label,max]=steps[index],revision=data.revision;
  const value=esc(data.user[key]||'');
  const input=key==='profile_bio'
    ? `<textarea required name="profile_bio" maxlength="${max}" rows="4">${value}</textarea>`
    : `<input name="${key}" required ${key==='birth_date'?'type="date"':`maxlength="${max}"`} value="${value}">`;
  sheet(`<span class="eyebrow">${NoraI18n.html("Шаг")} ${index+1} ${NoraI18n.html("из 4")}</span><h2>${label}</h2><progress max="${steps.length}" value="${index}" aria-label="${NoraI18n.html("Прогресс заполнения")}"></progress><form id="wizard-form"><label>${label}${input}</label><p class="sub">${NoraI18n.html("Каждый шаг сохраняется отдельно. Если закроешь окно, продолжишь с незаполненного поля.")}</p><button class="primary" type="submit">${NoraI18n.html("Сохранить и продолжить")}</button>${index?("<button class=\"secondary\" type=\"button\" data-wizard-back>" + NoraI18n.html("Назад") + "</button>"):''}</form>`);
  const form=$('#wizard-form');form.querySelector('[data-wizard-back]')?.addEventListener('click',()=>profileWizard(index-1));
  if(key==='city')window.NoraCity.mount(form,data.user.city||'');
  form.onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;const button=form.querySelector('[type=submit]');button.disabled=true;
    try{
      const fields={[key]:form.elements[key].value.trim()};
      const city_id=key==='city'?window.NoraCity.choice(form,data.user.city||''):null;
      await api('profile',{fields,revision,...(city_id?{city_id}:{})});
      data=await api('me');render();if($('#sheet').open&&$('#wizard-form')===form)profileWizard(index+1);
    }catch(err){toast(err.message);button.disabled=false}finally{busy=false}
  };
}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.hasAttribute('data-profile-wizard'))profileWizard();if(b.hasAttribute('data-wizard-done'))$('#sheet').close()});

// Both home carousels pause after interaction and follow the visible card.
(()=>{
  const states=new WeakMap();
  function state(strip){if(!states.has(strip))states.set(strip,{last:Date.now(),touching:false});return states.get(strip)}
  function cards(strip){return [...strip.children].filter(el=>el.matches('.home-news-article,.home-meetup'))}
  function current(strip,list){const left=strip.getBoundingClientRect().left;return list.reduce((best,card,i)=>Math.abs(card.getBoundingClientRect().left-left)<Math.abs(list[best].getBoundingClientRect().left-left)?i:best,0)}
  function sync(strip){const list=cards(strip);if(!list.length)return;const active=current(strip,list);strip.parentElement.querySelectorAll('.home-carousel-dots button').forEach((dot,i)=>{if(i===active)dot.setAttribute('aria-current','true');else dot.removeAttribute('aria-current')})}
  function go(strip,index){const list=cards(strip),card=list[index];if(card)strip.scrollTo({left:strip.scrollLeft+card.getBoundingClientRect().left-strip.getBoundingClientRect().left,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}
  document.addEventListener('scroll',e=>{if(e.target.matches?.('.home-carousel'))sync(e.target)},true);
  document.addEventListener('click',e=>{const dot=e.target.closest('[data-carousel-dot]');if(!dot)return;const strip=dot.parentElement.parentElement.querySelector('.home-carousel');if(strip){state(strip).last=Date.now();go(strip,Number(dot.dataset.carouselDot))}});
  document.addEventListener('pointerdown',e=>{const strip=e.target.closest('.home-carousel');if(strip){state(strip).touching=true;state(strip).last=Date.now()}},{passive:true});
  function release(){document.querySelectorAll('.home-carousel').forEach(strip=>{if(state(strip).touching){state(strip).touching=false;state(strip).last=Date.now()}})}
  document.addEventListener('pointerup',release,{passive:true});document.addEventListener('pointercancel',release,{passive:true});
  for(const type of ['wheel','keydown'])document.addEventListener(type,e=>{const strip=e.target.closest('.home-carousel');if(strip)state(strip).last=Date.now()},{passive:true});
  setInterval(()=>{document.querySelectorAll('.home-carousel').forEach(strip=>{const s=state(strip),list=cards(strip),rect=strip.getBoundingClientRect();if(document.hidden||s.touching||Date.now()-s.last<6500||matchMedia('(prefers-reduced-motion: reduce)').matches||strip.parentElement.contains(document.activeElement)||rect.bottom<=0||rect.top>=innerHeight||list.length<2)return;go(strip,(current(strip,list)+1)%list.length);s.last=Date.now()})},1000);
})();
