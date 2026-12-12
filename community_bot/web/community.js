'use strict';
window.NoraCommunity = (() => {
  let board=null, loading=false, lastTab='', query='', generation=0, debounce=null, lastBoardUpdate=0, searchLimit=50;
  let metric='messages', boardFailed=false;
  const metrics={
    likes:{icon:'❤️',label:NoraI18n.t("Лайки"),title:NoraI18n.t("Топ по лайкам"),empty:NoraI18n.t("Пока никто не получил лайков.")},
    messages:{icon:'💬',label:NoraI18n.t("Сообщения"),title:NoraI18n.t("Топ сообщений сегодня"),empty:NoraI18n.t("Сегодня сообщений пока нет.")},
    cookies:{icon:'🍪',label:NoraI18n.t("Печеньки"),title:NoraI18n.t("Топ по печенькам"),empty:NoraI18n.t("Пока нет данных по печенькам.")},
    invites:{icon:'🏆',label:NoraI18n.t("Конкурс"),title:NoraI18n.t("Топ конкурса приглашений"),empty:NoraI18n.t("Пока никто не пригласил новых участников.")},
  };
  const day=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const avatar=p=>`<span class="person-avatar" data-person-avatar="${p.id}" ${p.has_avatar===false?'data-avatar-unavailable':''}>${esc((p.name.match(/[\p{L}\p{N}]/u)?.[0]||'?').toUpperCase())}</span>`;
  function row(p,kind,index){return `<div data-staff-rank="${p.rank||0}" class="community-person ${kind==='leader'&&index<3?'community-place-'+(index+1):''}"><button class="person-visit" data-person-view="${p.id}">${kind==='leader'?`<span class="community-rank">${index+1}</span>`:''}${avatar(p)}<span><b>${NoraPrefix(p.prefix)}${esc(p.name)}</b>${kind==='staff'?`<small class="person-presence" data-staff-presence-label="${p.id}">${NoraI18n.html("Загружаем активность…")}</small>`:''}</span></button>${kind==='leader'?`<strong>${number(p[metric])} <span aria-hidden="true">${metrics[metric].icon}</span></strong>`:`<span class="community-online" data-staff-online="${p.id}" role="img" aria-label="${NoraI18n.html("Не в сети")}"></span>`}</div>`}
  function updatedLabel(){if(!board?.updated_at)return NoraI18n.t("Обновление рейтинга…");const at=new Date(board.updated_at);if(isNaN(at))return NoraI18n.t("Время обновления недоступно");const s=Math.max(0,Math.floor((Date.now()-at.getTime())/1000));let rel;if(s<60)rel=NoraI18n.t("обновлено только что");else if(s<3600)rel=`${NoraI18n.t("обновлено")} ${plural(Math.floor(s/60),NoraI18n.t("минуту"),NoraI18n.t("минуты"),NoraI18n.t("минут"))} ${NoraI18n.t("назад")}`;else if(s<86400)rel=`${NoraI18n.t("обновлено")} ${plural(Math.floor(s/3600),NoraI18n.t("час"),NoraI18n.t("часа"),NoraI18n.t("часов"))} ${NoraI18n.t("назад")}`;else rel=`${NoraI18n.t("обновлено")} ${plural(Math.floor(s/86400),NoraI18n.t("день"),NoraI18n.t("дня"),NoraI18n.t("дней"))} ${NoraI18n.t("назад")}`;const abs=at.toLocaleString(NoraI18n.locale,{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'});return `${rel} · ${abs}`}
  function updateClock(){const el=document.getElementById('community-updated');if(el)el.textContent=updatedLabel()}
  function leaders(){
    const buttons=Object.entries(metrics).map(([id,item])=>`<button type="button" data-community-metric="${id}" aria-label="${item.label}" aria-pressed="${metric===id}" title="${item.label}">${item.icon}</button>`).join('');
    return `<div class="community-table community-leaders"><h2 id="community-top-title">${NoraI18n.html("ТОП")}</h2><div class="community-table-body"><div class="community-top-filters" role="group" aria-label="${NoraI18n.html("Фильтр рейтинга")}">${buttons}</div><div id="community-top-results">${leaderResults()}</div></div></div>`;
  }
  function leaderResults(){
    if(!board)return boardFailed?("<p class=\"sub\">" + NoraI18n.html("Таблица не загрузилась.") + "</p><button type=\"button\" class=\"text-btn\" data-community-retry>" + NoraI18n.html("Повторить") + "</button>"):("<p class=\"sub\" role=\"status\">" + NoraI18n.html("Загружаем рейтинг…") + "</p>");
    if(metric==='invites'&&board.referral_contest?.board_available===false)
      return `<h3 class="community-top-heading">${metrics.invites.title}</h3><p class="sub" role="status">${NoraI18n.html("Загружаем рейтинг…")}</p><button type="button" class="text-btn" data-community-retry>${NoraI18n.html("Повторить")}</button>`;
    const rows=(board.boards?.[metric]||(metric==='messages'?board.leaders:[])).slice(0,3);
    const winner=board.winner?`${NoraI18n.html("Вчера награду получил(а)")} <button class="text-btn" data-person-view="${board.winner.id}">${NoraPrefix(board.winner.prefix)}${esc(board.winner.name)}</button> · +${number(board.winner.amount||1)} 🍪`:board.awarded?NoraI18n.t("Вчера награда начислена участнику со скрытым доступом."):NoraI18n.t("За вчера награда не начислена.");
    const bonus=board.winner?.full_mood_reward
      ? `<br><small>${NoraI18n.html("При 100% настроения питомца награда была бы")} ${number(board.winner.full_mood_reward)} 🍪.</small>` : '';
    return `<h3 class="community-top-heading">${metrics[metric].title}</h3>${rows.length?rows.map((p,i)=>row(p,'leader',i)).join(''):`<p class="sub">${metrics[metric].empty}</p>`}${metric==='messages'?`<p class="community-winner">${winner}${bonus}</p>`:''}`;
  }
  function staff(){
    return `<details class="community-table community-staff" data-board="staff" data-retain-open="staff"><summary>${NoraI18n.html("Команда Норы")} <span class="community-chevron" aria-hidden="true">⌄</span></summary><div class="community-table-body">${!board?("<p class=\"sub\">" + NoraI18n.html("Загружаем команду…") + "</p>"):board.staff.length?board.staff.map(p=>row(p,'staff')).join(''):("<p class=\"sub\">" + NoraI18n.html("Список команды пока пуст.") + "</p>")}<p class="footer-note">${NoraI18n.html("Зелёный — сейчас в Норе. Для остальных показаны время выхода или последней активности, если она открыта.")}</p></div></details>`;
  }
  let musicUntil=0, musicSending=false, musicTimer=0;
  const socialIcon=kind=>kind==='telegram'?'<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m21 3-4 18-6-5-3 3 1-6 9-7-11 6-5-2z"/></svg>':'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>';
  function musicCard(){return `<article class="card community-music"><div class="community-music-top"><span class="eyebrow">${NoraI18n.html("Сезон 1 · Bloody Nora")}</span></div><div class="community-music-art">${window.NoraRecords.art()}</div><h2>${NoraI18n.html("Музыкальная пластинка «?» (S1) — dedzytwo")}</h2><p class="community-music-motto">${NoraI18n.html("Старое ≠ бесполезное")}</p><p class="community-music-copy">${NoraI18n.html("Привычные краски в особой палитре — невероятные мэшапы от dedzytwo, начинающего автора из Санкт-Петербурга, теперь в Норе.")}</p><div class="community-music-socials"><a href="https://t.me/thededzzyDJ" target="_blank" rel="noopener noreferrer">${socialIcon('telegram')}<span>${NoraI18n.html("ТГК")}</span></a><a href="https://www.instagram.com/dedzytwo?exln=MWZ3aXJjcGlvbDlmNg==" target="_blank" rel="noopener noreferrer">${socialIcon('instagram')}<span>${NoraI18n.html("ИНСТ")}</span></a></div><div class="community-music-actions"><button type="button" class="community-music-play" data-music-send aria-label="${NoraI18n.html("Отправить песню в чат и в личку")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m8 4 13 8-13 8z"/></svg><span data-music-cooldown></span></button><button type="button" class="community-music-gift" data-record-gift aria-label="${NoraI18n.html("Забрать пластинку в игре НОРА")}">${window.NoraRecords.giftIcon}</button><small>${NoraI18n.html("Отправь плейлист в чат или забери пластинку в игру.")}</small></div></article>`}
  function musicClock(){clearTimeout(musicTimer);const button=document.querySelector('[data-music-send]');if(!button||document.hidden)return;const seconds=Math.max(0,Math.ceil((musicUntil-Date.now())/1000));button.disabled=musicSending||seconds>0;button.querySelector('[data-music-cooldown]').textContent=musicSending?'…':seconds?`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`:'';button.setAttribute('aria-label',seconds?`${NoraI18n.t("Повторить отправку через")} ${seconds} ${NoraI18n.t("секунд")}`:NoraI18n.t("Отправить песню в чат и в личку"));if(seconds)musicTimer=setTimeout(musicClock,1000)}
  async function musicStatus(){try{const result=await api('community/music');musicUntil=Math.max(musicUntil,Date.now()+result.retry_after*1000);musicClock()}catch{}}
  async function sendMusic(){if(musicSending||musicUntil>Date.now())return;musicSending=true;musicClock();try{const result=await api('community/music',{});musicUntil=Date.now()+result.retry_after*1000;sheet(`<div class="community-music-sent">${window.NoraProfileTrack.icon('note')}<h2>${esc(result.message)}</h2></div>`)}catch(error){toast(error.message)}finally{musicSending=false;musicClock()}}
  document.addEventListener('visibilitychange', musicClock);
  function launchTiles() {
    const pad='<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 11c-5 0-8 4-10 11L3.7 29c-1.6 6 1.8 11 6.7 10 4.3-.8 6.5-5.2 10-5.2h7.2c3.5 0 5.7 4.4 10 5.2 4.9 1 8.3-4 6.7-10L43 22c-2-7-5-11-10-11-4 0-5.5 2.5-9 2.5S19 11 15 11Z"/><path d="M14 19v10m-5-5h10" stroke-width="2.7"/><g fill="currentColor" stroke="none"><circle cx="33" cy="18.5" r="1.8"/><circle cx="38" cy="23.5" r="1.8"/><circle cx="33" cy="28.5" r="1.8"/><circle cx="28" cy="23.5" r="1.8"/></g></svg>';
    const outline=paths=>`<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
    const music=outline('<path d="M18 35V12l21-5v23M18 18l21-5"/><ellipse cx="12" cy="35" rx="6" ry="4.5"/><ellipse cx="33" cy="30" rx="6" ry="4.5"/>');
    const mask=outline('<path d="M6 20c4-9 10-11 18-6 8-5 14-3 18 6l-4 10c-3 7-10 5-14-1-4 6-11 8-14 1zM12 23q5-5 10 0m4 0q5-5 10 0"/>');
    const chat=outline('<path d="M24 8C13.5 8 6 14.8 6 23c0 4 1.9 7.5 5.1 10.2L9 40l8-3.4c2.2.9 4.5 1.4 7 1.4 10.5 0 18-6.8 18-15S34.5 8 24 8Z"/><path d="M17 23h.1m6.9 0h.1m6.9 0h.1" stroke-width="4"/>');
    const activity=key=>window.NoraInteractive?.activityBadge(key)||'';
    const tile=(kind,label,glyph,action,details='')=>`<button type="button" class="community-launch-tile" data-launch="${kind}" ${action}>
      <span class="community-launch-icon" aria-hidden="true">${glyph}</span>
      <span class="community-launch-title">${label}</span>
      ${details ? `<span class="community-launch-details">${details}</span>` : ''}
    </button>`;
    return `<div class="community-launches">
      ${tile('games',NoraI18n.html("Игры"),pad,'data-tab="games"',activity('games'))}
      ${tile('music',NoraI18n.html("Музыка"),music,'data-music-library=""')}
      ${tile('shop',NoraI18n.html("Магазин"),navIcon('shop'),'data-tab="shop"')}
      ${tile('events',NoraI18n.html("События"),navIcon('events'),'data-tab="events"')}
      ${tile('anonymous',NoraI18n.html("Анонимный чат"),mask,'data-incognito-open',`<span>18+</span>${activity('incognito')}`)}
      ${tile('chat',NoraI18n.html("Чат Норы"),chat,'data-tab="staffchat"')}
    </div>`;
  }
  function nowMarkup() {
    const live = window.NoraInteractive?.communityNow?.() || '';
    const poker = data.home?.poker_meeting;
    const dates = new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Moscow'});
    const today = dates.format(new Date());
    const dateOf = event => Number.isFinite(Date.parse(event?.starts_at)) ? dates.format(new Date(event.starts_at)) : null;
    const nextMeeting = poker ? data.events?.find(event => (dateOf(event) || '') >= today) : data.events?.[0];
    const nextDate = dateOf(nextMeeting);
    const pokerFirst = poker && (!nextDate || poker.date < nextDate);
    const card = (action, label, title) => `<button type="button" class="secondary community-next-meeting" ${action}>
      ${navIcon('events')}<span><small>${NoraI18n.html(label)}</small><b>${esc(title)}</b></span><i aria-hidden="true">›</i>
    </button>`;
    const other = !live && nextMeeting && !pokerFirst
      ? card(`data-home-event="${esc(nextMeeting.id)}"`, "Ближайшая встреча", nextMeeting.title) : '';
    const tournament = poker
      ? card('data-poker-meeting', pokerFirst ? "Ближайшая встреча" : "Скоро в Норе",
          NoraI18n.t(poker.title) + ' · ' + window.NoraHome.pokerMeetingDate(poker)) : '';
    return live + other + tournament;
  }
  let nowRefreshTimer;
  function refreshNow() {
    clearTimeout(nowRefreshTimer);
    if (tab !== 'community') return;
    if (pageTouchInProgress?.()) {
      nowRefreshTimer = setTimeout(refreshNow, 180);
      return;
    }
    const slot = $('#app #community-now');
    if (!slot) return;
    const html = nowMarkup();
    if (slot.noraMarkup === html) return;
    const focused = slot.contains(document.activeElement) && document.activeElement.id;
    slot.noraMarkup = html;
    slot.innerHTML = html;
    if (focused) (document.getElementById(focused) || $('#community-friends-summary'))?.focus({preventScroll:true});
  }
  function screen() {
    return `<div class="community-heading nora-page-heading"><h1>${NoraI18n.html("Коммьюнити")}</h1>${NoraI18n.button()}</div>
      <div id="community-now">${nowMarkup()}</div>
      <div class="community-actions">${window.NoraInteractive?.screen('friends', {embeddedFriends:true}) || ''}<section id="community-staff">${staff()}</section></div>
      ${launchTiles()}
      <section id="community-leaders" tabindex="-1" aria-labelledby="community-top-title">${leaders()}</section>
      <p class="footer-note" id="community-updated">${updatedLabel()}</p>
      ${window.NoraHome?.communityLinks() || ''}
      ${musicCard()}`;
  }
  async function load(){
    if(loading)return;
    loading=true;
    try{
      board=await api('community');lastBoardUpdate=Date.now();boardFailed=false;
      for(const [id,render] of [['community-leaders',leaders],['community-staff',staff]]){
        const el=$('#'+id);if(!el)continue;
        const open=[...el.querySelectorAll('details[open]')].map(n=>n.dataset.board);
        const focused=el.contains(document.activeElement)?document.activeElement.dataset.communityMetric:null;
        el.innerHTML=render();
        open.forEach(k=>{const d=el.querySelector(`[data-board="${k}"]`);if(d)d.open=true});
        if(focused)el.querySelector(`[data-community-metric="${focused}"]`)?.focus({preventScroll:true});
      }
      updateClock();
      await online();
    }catch{boardFailed=true;const results=$('#community-top-results');if(!board&&results)results.innerHTML=leaderResults()}
    finally{loading=false}
  }
  async function online(){if(tab!=='community'||document.hidden)return;try{const s=await api('community/presence');document.querySelectorAll('[data-staff-online]').forEach(n=>{const presence=s[n.dataset.staffOnline];const on=!!presence?.online;const status=window.NoraPeople?.presenceLine(presence)||NoraI18n.t("Статус недоступен");n.classList.toggle('online',on);n.setAttribute('aria-label',status);const label=n.parentElement.querySelector('[data-staff-presence-label]');if(label){label.textContent=status;label.classList.toggle('online',on)}});}catch{document.querySelectorAll('[data-staff-online]').forEach(n=>{n.classList.remove('online');n.setAttribute('aria-label',NoraI18n.t("Статус недоступен"));const label=n.parentElement.querySelector('[data-staff-presence-label]');if(label){label.textContent=NoraI18n.t("Статус недоступен");label.classList.remove('online')}})}}
  function mount(){
    if(tab==='community'){
      musicClock();
      if(lastTab!==tab)musicStatus();
    }
    if(tab==='community'&&(!board||board.revision_day!==day()||lastTab!==tab))load();
    if(tab!=='community')clearTimeout(musicTimer);
    lastTab=tab;
  }
  setInterval(()=>{
    if(document.hidden||tab!=='community')return;
    if(!board||board.revision_day!==day()||Date.now()-lastBoardUpdate>=(metric==='invites'?15000:60000))load();
    else online();
  },15000);
  setInterval(()=>{if(tab==='community'&&!document.hidden)updateClock()},30000);
  async function searchPage(version,offset=0,limit=50){const target=$('#community-search-results');if(!target)return;try{const r=await api('community/people?q='+encodeURIComponent(query)+'&offset='+offset+'&limit='+limit);if(version!==generation||!$('#community-search-results'))return;searchLimit=Math.min(500,Math.max(50,offset+r.items.length));const html=r.items.map(p=>`<button class="invite-person directory-person" data-person-view="${p.id}">${avatar(p)}<span><b>${NoraPrefix(p.prefix)}${esc(p.name)}</b><small>${p.username?'@'+esc(p.username):NoraI18n.t("Участник Норы")}</small><small class="person-presence ${p.presence?.online?'online':''}">${esc(window.NoraPeople?.presenceLine(p.presence)||NoraI18n.t("Статус недоступен"))}</small></span><span class="community-online ${p.presence?.online?'online':''}" role="img" aria-label="${esc(window.NoraPeople?.presenceLine(p.presence)||NoraI18n.t("Статус недоступен"))}"></span><span aria-hidden="true">›</span></button>`).join('');const el=$('#community-search-results');if(offset===0)el.innerHTML=html||("<p class=\"empty\">" + NoraI18n.html("Никого не нашли. Попробуй другое имя.") + "</p>");else el.insertAdjacentHTML('beforeend',html);const userCount=Number.isInteger(r.user_total)?NoraI18n.t("Пользователей Норы: ")+number(r.user_total):'';const matchedCount=NoraI18n.t("Найдено: ")+number(r.total);$('#community-search-count').textContent=query.trim()?[matchedCount,userCount].filter(Boolean).join(' · '):(userCount||matchedCount);$('#community-search-more')?.remove();if(r.next_offset!==null){el.insertAdjacentHTML('beforeend',`<button class="secondary" id="community-search-more">${NoraI18n.html("Показать ещё")}</button>`);$('#community-search-more').onclick=()=>{$('#community-search-more').remove();searchPage(version,r.next_offset)}}}catch(e){if(version===generation&&$('#community-search-results')){target.innerHTML=`<p class="sub">${esc(e.message)}</p><button class="secondary" id="community-search-retry">${NoraI18n.html("Повторить")}</button>`;$('#community-search-retry').onclick=()=>searchPage(version,offset)}}}
  setInterval(()=>{if(!document.hidden&&$('#community-search-results'))searchPage(generation,0,searchLimit)},15000);
  function search(){query='';searchLimit=50;const v=++generation;sheet(`<h2>${NoraI18n.html("Найти своих")}</h2><label for="community-search">${NoraI18n.html("Имя в Норе, Telegram или @username")}</label><input id="community-search" type="search" maxlength="80" autocomplete="off" placeholder="${NoraI18n.html("Начни вводить имя…")}"><p class="footer-note" id="community-search-count">${NoraI18n.html("Все участники сообщества")}</p><div id="community-search-results"><p class="sub">${NoraI18n.html("Загружаем участников…")}</p></div>`);searchPage(v);$('#community-search').oninput=e=>{query=e.target.value;const next=++generation;clearTimeout(debounce);$('#community-search-results').innerHTML=("<p class=\"sub\">" + NoraI18n.html("Ищем…") + "</p>");debounce=setTimeout(()=>searchPage(next),180)}}
  document.addEventListener('click',e=>{
    if(e.target.closest('[data-music-send]'))sendMusic();
    if(e.target.closest('[data-community-search]'))search();
    if(e.target.closest('[data-community-retry]'))load();
    const filter=e.target.closest('[data-community-metric]');
    if(!filter||filter.dataset.communityMetric===metric)return;
    metric=filter.dataset.communityMetric;
    document.querySelectorAll('[data-community-metric]').forEach(b=>b.setAttribute('aria-pressed',b===filter));
    $('#community-top-results').innerHTML=leaderResults();
  });
  document.addEventListener('close',()=>{generation++;clearTimeout(debounce)},true);
  return {screen,mount,refreshNow,search};
})();
