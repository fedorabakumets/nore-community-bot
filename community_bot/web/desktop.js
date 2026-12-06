'use strict';

window.NoraDesktop = (() => {
  const compact = matchMedia('(min-width: 380px)');
  const wide = matchMedia('(min-width: 760px) and (pointer: fine)');
  const contextWidth = matchMedia('(min-width: 1000px)');
  const platform = tg?.platform;
  const nativeDesktop = ['tdesktop', 'macos', 'unigram'].includes(platform);
  const mobile = ['ios', 'android', 'android_x'].includes(platform) ||
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const sidebar = document.createElement('aside');
  const header = document.createElement('div');
  const context = document.createElement('aside');
  sidebar.id = 'desktop-sidebar';
  header.id = 'desktop-header';
  context.id = 'desktop-context';
  $('#app').before(sidebar, header);
  $('#app').after(context);

  const labels = {
    home:'Новости', community:'Коммьюнити', events:'События', games:'Игры', music:'Музыка',
    world:'Войти в Нору', friends:'Друзья', pet:'Питомец', shop:'Магазин', wallet:'Кошелёк',
    lk:'Профиль', notices:'Уведомления', commands:'Гайд по командам', admin:'Админ-панель',
    staffchat:'Чат Норы', history:'История операций', durak:'Дурак', barricade:'Баррикада',
    rocket:'Ракетка', dot:'DOT', poker:'Покер', dice:'DICE', uno:'UNO', sea:'Морской бой', mafia:'Мафия'
  };
  const sectionRoots = {
    commands:'community', interactive:'community', events:'community', shop:'community', durak:'games', barricade:'games', rocket:'games',
    dot:'games', poker:'games', dice:'games', uno:'games', sea:'games', mafia:'games', history:'wallet'
  };
  const glyphs = {
    friends:'M9 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M2 22v-3a7 7 0 0 1 14 0v3 M17 3a4 4 0 0 1 0 8 M19 14a6 6 0 0 1 3 5v3',
    admin:'M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z M8 11l3 3 5-5',
    staffchat:'M3 4h18v13H9l-6 5z M7 9h10 M7 12h7'
  };
  let viewKey = '';
  let chromeScreen;
  let identity;
  const label = id => NoraI18n.html(labels[id]);
  const glyph = id => {
    if (id === 'world') return '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 2h8v2h4v4h2v14H2V8h2V4h4zm2 4v2H8v2H6v8h2V9h8v9h2v-8h-2V8h-2V6z" fill-rule="evenodd"/><path d="M12 13h2v2h-2z" fill="var(--red)"/></svg>';
    if (id === 'music') return window.NoraProfileTrack.icon('note');
    return glyphs[id]
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + glyphs[id] + '"/></svg>'
      : navIcon(id === 'games' ? 'interactive' : id);
  };
  const replace = (target, html) => {
    if (target.noraMarkup === html) return;
    target.noraMarkup = html;
    const focused = target.contains(document.activeElement) && document.activeElement.dataset.desktopKey;
    target.innerHTML = html;
    if (focused) [...target.querySelectorAll('[data-desktop-key]')]
      .find(element => element.dataset.desktopKey === focused)?.focus({preventScroll:true});
  };

  function link(id, current) {
    const target = id === 'world' ? 'games' : id;
    const locked = id !== 'music' && profileTabLocked(target);
    const action = id === 'music' ? 'data-desktop-music aria-haspopup="dialog" aria-controls="sheet"' :
      id === 'world' && !locked ? 'data-desktop-world' : 'data-tab="' + target + '"';
    const style = id === 'world' ? ' desktop-link-world' : '';
    return '<button type="button" class="desktop-link'+style+'" '+action+' data-desktop-key="'+id+
      '" aria-label="'+label(id)+'" title="'+label(id)+'" aria-current="'+(id===current?'page':'false')+
      '" aria-disabled="'+locked+'">'+glyph(id)+'<span>'+label(id)+'</span></button>';
  }

  function renderContext() {
    if (!document.body.classList.contains('nora-desktop') || !data || !contextWidth.matches ||
        profileTabLocked('friends') || !['home','community','events','games','friends'].includes(tab)) {
      replace(context, '');
      document.body.classList.remove('nora-desktop-context');
      return;
    }
    document.body.classList.add('nora-desktop-context');
    const pet = data.pet;
    const petKind = ['cat','dog','dragon','fox','raccoon'].includes(pet?.species) ? pet.species : '';
    const meter = (name, value) => '<div class="desktop-meter"><span>'+NoraI18n.html(name)+
      '</span><meter min="0" max="100" value="'+Number(value)+'" aria-label="'+NoraI18n.html(name)+
      '"></meter><small>'+number(value)+'%</small></div>';
    const unread = Number(data.unread_notices);
    replace(context,
      (unread ? '<section class="desktop-card"><h2>'+label('notices')+'</h2><button class="desktop-action" data-tab="notices">'+
        NoraI18n.html('Непрочитанных:')+' '+number(unread)+'</button></section>' : '')+
      '<section class="desktop-card"><h2>'+label('friends')+'</h2>'+
        (window.NoraInteractive?.desktopFriends() || '')+
        '<button class="desktop-action" data-tab="friends">'+NoraI18n.html('К друзьям')+'</button></section>'+
      '<section class="desktop-card"><h2>'+label('pet')+'</h2>'+
        (pet ? '<div class="desktop-pet">'+(petKind?'<img width="48" height="48" src="/pet-art/'+petKind+'.webp" alt="">':'')+
          '<div><b>'+esc(pet.name)+'</b><small>'+esc(NoraI18n.t(pet.expedition_until?'В походе':pet.species_label))+'</small></div></div>'+
          meter('Сытость',pet.hunger)+meter('Настроение',pet.mood) : '')+
        '<button class="desktop-action" data-tab="pet">'+NoraI18n.html(pet?'К питомцу':'Знакомиться')+'</button></section>');
  }

  function update(name) {
    if (!data || mobile || !(nativeDesktop ? compact.matches : wide.matches)) {
      document.body.classList.remove('nora-desktop', 'nora-desktop-context');
      if (chromeScreen !== undefined) {
        chromeScreen = undefined;
        syncTelegramPalette();
      }
      return;
    }
    document.body.classList.add('nora-desktop');
    if (chromeScreen !== tab) {
      chromeScreen = tab;
      syncTelegramPalette();
    }
    const roles = [data.staff_chat_available && 'staffchat', data.admin_available && 'admin'].filter(Boolean);
    const current = sectionRoots[tab] || tab;
    const groups = [['home','community','music'],['games','world'],['friends','pet','wallet','lk'],roles];
    const navKey = [NoraI18n.language, current, data.profile.fill_percent, !!data.events_admin, ...roles].join('|');
    if (viewKey !== navKey) {
      viewKey = navKey;
      replace(sidebar, '<button class="desktop-brand" type="button" data-tab="community" data-desktop-key="brand">'+NoraLogo.markup()+
        '</button><div role="navigation" aria-label="'+NoraI18n.html('Разделы')+'">'+
        groups.filter(group=>group.length).map(group=>'<div class="desktop-nav-group">'+group.map(id=>link(id,current)).join('')+'</div>').join('')+
        '</div>');
    }
    const initial = (name.match(/[\p{L}\p{N}]/u)?.[0] || '?').toUpperCase();
    replace(header,'<div class="desktop-location">'+(tab===current?'':'<span>'+label(current)+'</span>')+
      '<b>'+(labels[tab] ? label(tab) : label(current))+'</b></div>'+
      '<div class="desktop-tools">'+
      (!profileTabLocked('community') ? '<button class="desktop-search" data-community-search data-desktop-key="search">'+NoraI18n.html('Найти участников')+'</button>' : '')+
      (!profileTabLocked('wallet') ? '<button class="desktop-balance" data-tab="wallet" data-desktop-key="wallet" aria-label="'+label('wallet')+'">'+number(data.user.cookies)+' 🍪</button>' : '')+
      (window.NoraCabinet?.header() || '')+
      '<button class="desktop-avatar" data-tab="lk" data-desktop-key="profile" aria-label="'+label('lk')+'"><span data-own-avatar>'+esc(initial)+'</span></button></div>');
    renderContext();
    if (document.body.classList.contains('nora-desktop-context') && !document.hidden) window.NoraInteractive?.loadDesktopFriends();
    if (data.has_avatar && avatarKey === data.revision) paintOwnAvatar(header);
  }

  function sync(name) {
    identity = name;
    update(name);
  }
  for (const query of [wide, compact, contextWidth]) query.addEventListener('change', () => {
    if (identity) update(identity);
  });
  tg?.onEvent?.('fullscreenChanged', () => {
    if (document.body.classList.contains('nora-desktop')) syncTelegramPalette();
  });
  document.addEventListener('click', event => {
    const world = event.target.closest('[data-desktop-world]');
    if (world && data && !profileTabLocked('games')) {
      NoraShop.leaveGameTo('games', () => window.NoraGame?.open(null, world));
    }
    if (event.target.closest('[data-desktop-music]') && data) {
      const open = () => window.NoraProfileTrack?.showLibrary();
      if (currentGame()) goToTab('games', null, false, {after: open});
      else open();
    }
  });
  return {sync, renderContext};
})();
