'use strict';
// Workspace design informed by Unslop by Damir Sokolovsky, CC BY 4.0.
// https://github.com/heydamir/unslop
window.NoraAdmin = (() => {
  let panel = null, loading = false, working = false, error = '', mediaURLs = [];
  let draft = emptyDraft(), directoryQuery = '', lastSearch = '', menuOpen = false, focusAfter = '';
  let memberEditorCard = null, auditTrail = [], auditSearch = '', rsvpDraft = null;
  const expandedPeople = new Set();
  const expanded = new Set(['profile', 'wallet', 'roles', 'actions', 'settings', 'permissions', 'directory', 'community', 'protection', 'automation', 'perm_people', 'reports', 'tools', 'catalog', 'storefront', 'prefix_color', 'prefix_emoji']);
  const groups = {profile:NoraI18n.t("Профиль"), wallet:NoraI18n.t("Печеньки и баланс"), moderation:NoraI18n.t("Модерация чата"),
    roles:NoraI18n.t("Роль и права"), permissions:NoraI18n.t("Разрешения роли"), settings:NoraI18n.t("Настройки"),
    prefix_color:NoraI18n.t("Цвет префикса"), prefix_emoji:NoraI18n.t("Символ префикса"), directory:NoraI18n.t("Участники"), actions:NoraI18n.t("Действия"), danger:NoraI18n.t("Опасные действия"),
    community:NoraI18n.t("Возможности сообщества"), protection:NoraI18n.t("Защита чата"), automation:NoraI18n.t("Автоматизация"),
    perm_people:NoraI18n.t("Участники и модерация"), perm_content:NoraI18n.t("Чат и публикации"), perm_system:NoraI18n.t("Инструменты и доступ"),
    reports:NoraI18n.t("Отчёты и история"), tools:NoraI18n.t("Инструменты Норы"), catalog:NoraI18n.t("Каталог"), storefront:NoraI18n.t("Витрина и оформление")};
  const formLabels = {role_name:[NoraI18n.t("Новая роль"),NoraI18n.t("Название роли"),NoraI18n.t("Настроить префикс")], search:[NoraI18n.t("Найти участника"),NoraI18n.t("Имя, @username или Telegram ID"),NoraI18n.t("Найти")],
    cookies:[NoraI18n.t("Установить баланс"),NoraI18n.t("Новый баланс"),NoraI18n.t("Сохранить баланс")],
    add_cookies:[NoraI18n.t("Начислить печеньки"),NoraI18n.t("Количество печенек"),NoraI18n.t("Начислить")],
    remove_cookies:[NoraI18n.t("Списать печеньки"),NoraI18n.t("Количество печенек"),NoraI18n.t("Списать")],
    rep:[NoraI18n.t("Изменить репутацию"),NoraI18n.t("Новое значение репутации"),NoraI18n.t("Сохранить")],
    name:[NoraI18n.t("Имя участника"),NoraI18n.t("Новое имя"),NoraI18n.t("Сохранить имя")], age:[NoraI18n.t("Дата рождения"),NoraI18n.t("Дата рождения (ДД.ММ.ГГГГ)"),NoraI18n.t("Сохранить")],
    warnings:[NoraI18n.t("Предупреждения"),NoraI18n.t("Количество предупреждений"),NoraI18n.t("Сохранить")],
    note:[NoraI18n.t("Заметка модератора"),NoraI18n.t("Заметка"),NoraI18n.t("Сохранить заметку")], avatar:[NoraI18n.t("Аватар"),NoraI18n.t("Подпись к вложению"),NoraI18n.t("Загрузить")],
    clear_name:[NoraI18n.t("Очистить имя"),NoraI18n.t("Введи ОЧИСТИТЬ для подтверждения"),NoraI18n.t("Очистить имя")],
    clear_bio:[NoraI18n.t("Очистить описание"),NoraI18n.t("Введи ОЧИСТИТЬ для подтверждения"),NoraI18n.t("Очистить описание")]};
  const moderationLabels = {mute:"Выдать мут", unmute:"Снять мут", kick:"Исключить из чата", ban:"Забанить", unban:"Разбанить"};
  const memberAmounts = ['cookies', 'add_cookies', 'remove_cookies', 'rep', 'warnings'];
  const durationOptions = [
    ['10m', "10 минут"], ['1h', "1 час"], ['12h', "12 часов"],
    ['1d', "1 день"], ['7d', "7 дней"], ['30d', "30 дней"], ['forever', "Навсегда"],
  ];
  const paths = {overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    people:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M17 4a4 4 0 0 1 0 7 M22 21v-2a4 4 0 0 0-3-4',
    queue:'M4 4h16v16H4z M4 14h5l2 3h2l2-3h5', content:'M4 21V4h16v17l-4-3-4 3-4-3z M8 8h8 M8 12h6',
    events:'M4 5h16v16H4z M4 10h16 M8 2v5 M16 2v5', shop:'M4 8h16v13H4z M8 8V5a4 4 0 0 1 8 0v3',
    settings:'M4 6h16 M4 12h16 M4 18h16 M8 3v6 M16 9v6 M10 15v6',
    audit:'M4 4h16v16H4z M8 8h8 M8 12h8 M8 16h5',
    system:'M3 5h18v14H3z M8 23h8 M12 19v4 M6 9l3 3-3 3 M12 15h5',
    arrow:'m9 5 7 7-7 7', search:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M15 15l6 6',
    refresh:'M20 7A9 9 0 1 0 21 14 M20 2v6h-6', back:'m14 5-7 7 7 7', check:'m5 12 4 4 10-10'};
  function icon(key) { return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[key] || paths.arrow}"/></svg>`; }
  function emptyDraft() { return {text:null, format:'plain', kind:'auto', file:null, duration:'', confirmed:false, feedback:false}; }
  function redraw() { if (tab === 'admin') render(); }
  function clearMedia() { for (const url of mediaURLs) URL.revokeObjectURL(url); mediaURLs = []; }
  function show(next, keepDraft = false) {
    const previousAudit = panel?.workspace?.audit, nextAudit = next.workspace?.audit;
    if (!nextAudit || ((!previousAudit || previousAudit.before) && !nextAudit.before)) auditTrail = [];
    auditSearch = nextAudit?.query || '';
    clearMedia(); if (!keepDraft) draft = emptyDraft(); panel = next; error = '';
    if (!next.form) { memberEditorCard = null; rsvpDraft = null; }
    if (next.workspace?.screen === 'admin:users') lastSearch = '';
    for (const notice of next.notices || []) toast(NoraI18n.server(notice));
    if (next.exit) { tab = 'lk'; render(); } else redraw();
  }
  async function load(reset = false) {
    if (working || loading) return;
    loading = true; error = ''; redraw();
    try { show(await api(reset ? 'admin/reset' : 'admin', reset ? {} : undefined), !reset); }
    catch (e) { error = e.message; } finally { loading = false; redraw(); }
  }
  function canLeave() {
    return !(panel?.draft || draft.text || draft.file) || confirm(NoraI18n.t("Закрыть текущую форму и перейти в другой раздел? Несохранённые данные будут потеряны."));
  }
  async function act(action, navigation = false) {
    if (working || loading || !panel || (navigation && !canLeave())) return;
    working = true; error = ''; menuOpen = false;
    focusAfter = navigation ? 'heading' : focusAfter; redraw();
    try {
      const next = await api('admin/action', {action, version:panel.version});
      if (next.form && next.workspace?.form_target) memberEditorCard = panel.cards.find(c => c.member);
      if (next.form) focusAfter = 'input';
      else if (next.cards.some(c => c.member)) focusAfter = 'member';
      else if (next.workspace?.audit?.person) focusAfter = 'audit-person';
      else if (next.workspace?.audit) focusAfter = 'audit';
      show(next);
    }
    catch (e) { error = e.message; toast(e.message); } finally { working = false; redraw(); }
  }
  function disabled() { return working || loading ? 'disabled' : ''; }
  function navButton(item, active = false) {
    return `<button class="adm-nav-item ${active ? 'is-active' : ''}" data-adm-go="${esc(item.action)}" ${active ? 'aria-current="page"' : ''} ${disabled()}>${icon(item.id)}<span>${esc(NoraI18n.t(item.title))}</span>${icon('arrow')}</button>`;
  }
  function toolButton(item, count) {
    return `<button class="adm-tool" data-adm-go="${esc(item.action)}" ${disabled()}><span><b>${esc(NoraI18n.t(item.title))}</b><small>${esc(NoraI18n.t(item.description))}</small></span>${count === undefined ? '' : `<strong class="adm-count">${number(count)}</strong>`}${icon('arrow')}</button>`;
  }
  function overview(workspace) {
    const queue = workspace.tools.filter(t => t.section === 'queue');
    return `<div class="adm-overview"><section class="adm-priority"><div class="adm-section-title"><h2>${NoraI18n.html("Требуют внимания")}</h2><span>${NoraI18n.html("Сейчас")}</span></div><p class="adm-muted">${NoraI18n.html("Новые обращения и незавершённые задачи сообщества")}</p><div class="adm-tool-list">${queue.map(t => toolButton(t, workspace.counts[t.id])).join('')}</div></section><section class="adm-section-list"><h2>${NoraI18n.html("Рабочие разделы")}</h2>${workspace.navigation.filter(n => !['overview','queue'].includes(n.id)).map(n => toolButton(n)).join('')}${workspace.tools.filter(t => t.section === 'overview').map(t => toolButton(t)).join('')}</section></div>`;
  }
  function searchForm() {
    return `<form id="adm-search" class="adm-search" role="search"><label for="adm-search-query">${NoraI18n.html("Найти участника")}</label><div>${icon('search')}<input id="adm-search-query" type="search" maxlength="80" autocomplete="off" placeholder="${NoraI18n.html("Имя, @username или ID")}" value="${esc(directoryQuery)}" ${disabled()}><button type="submit" ${disabled()}>${NoraI18n.html("Найти")}</button></div><small>${NoraI18n.html("Поиск по всему сообществу")}</small></form>`;
  }
  function hub(workspace) {
    const section = workspace.section;
    const tools = workspace.tools.filter(t => t.section === section);
    // These screens are rendered as purpose-built workspaces, rather than Telegram keyboard rows.
    if (section === 'people') return `${tools.some(t => t.id === 'search') ? searchForm() : ''}<div class="adm-tool-list">${tools.filter(t => t.id !== 'search').map(t => toolButton(t)).join('')}</div>`;
    if (section === 'queue') return `<div class="adm-tool-list">${tools.map(t => toolButton(t, workspace.counts[t.id])).join('')}</div>`;
    if (section === 'content') return `<div class="adm-section-title"><h2>${NoraI18n.html("Сообщения и публикации")}</h2></div><div class="adm-tool-list">${tools.map(t => toolButton(t)).join('')}</div>`;
    return null;
  }
  function button(b) {
    const label = b.kind === 'user' ? b.label || b.text :
      NoraI18n.server(b.group === 'reputation' ? "Изменить репутацию" : b.label || b.text);
    const classes = `adm-control ${b.group === 'danger' || b.style === 'danger' ? 'is-danger' : ''}`;
    if (b.tab) return `<button class="${classes}" data-tab="${esc(b.tab)}">${esc(label)}</button>`;
    if (b.url) return `<a class="${classes}" href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;
    if (b.kind === 'choice') {
      const color=['red','orange','gold','green','blue','purple','pink'].includes(b.prefix_color)?b.prefix_color:'';
      return `<button type="button" class="adm-prefix-choice ${b.checked?'is-selected':''}" aria-pressed="${Boolean(b.checked)}" data-admin-action="${esc(b.action)}" data-control-label="${esc(label)}" ${disabled()}>${color?`<i class="role-prefix--${color}" aria-hidden="true"></i>`:''}${NoraPrefixSymbol(b.prefix_emoji)}<span>${esc(label)}</span>${b.checked?'<b aria-hidden="true">✓</b>':''}</button>`;
    }
    if (b.kind === 'toggle') return `<button type="button" class="adm-toggle" role="switch" aria-checked="${Boolean(b.checked)}" aria-label="${esc(label)}" data-admin-action="${esc(b.action)}" data-control-label="${esc(label)}" ${disabled()}><span><span>${esc(label)}</span>${b.description ? `<small>${esc(b.description)}</small>` : ''}</span><small>${b.checked ? NoraI18n.t("Включено") : NoraI18n.t("Выключено")}</small><i aria-hidden="true"></i></button>`;
    if (b.kind === 'user') {
      const person = b.person, name = person?.name || label;
      const open = person && expandedPeople.has(String(person.id)), infoId = `adm-identity-${b.action}`;
      return `<div class="adm-person-row" ${person ? `data-adm-person-row="${esc(person.id)}"` : ''}><button class="adm-person" data-admin-action="${esc(b.action)}" data-control-label="${esc(name)}" ${disabled()}>${avatar(person, name)}<span><strong>${NoraPrefix(person?.prefix)}${esc(name)}</strong>${person?.username ? `<small>@${esc(person.username)}</small>` : ''}</span>${icon('arrow')}</button>${person ? `<button type="button" class="adm-person-info" data-adm-identity="${esc(person.id)}" aria-label="${NoraI18n.html("Контакты")} ${esc(name)}${NoraI18n.html(": username и Telegram ID")}" aria-expanded="${Boolean(open)}" aria-controls="${esc(infoId)}">@ / ID${icon('arrow')}</button><div class="adm-person-contact" id="${esc(infoId)}" ${open ? '' : 'hidden'}><span>${person.username ? `@${esc(person.username)}` : NoraI18n.t("Без @username")}</span><span>Telegram ID: <b>${esc(person.id)}</b></span></div>` : ''}</div>`;
    }
    return `<button class="${classes}" data-admin-action="${esc(b.action)}" data-control-label="${esc(label)}" ${disabled()}>${esc(label)}${b.kind === 'link' ? icon('arrow') : ''}</button>`;
  }
  function avatar(person, name, large = false) {
    return `<span class="${large ? 'adm-member-avatar' : 'adm-avatar'} person-avatar" ${person ? `data-person-avatar="${esc(person.id)}" ${person.has_avatar ? '' : 'data-avatar-unavailable'}` : ''} aria-hidden="true">${esc(Array.from(name)[0] || NoraI18n.t("Н"))}</span>`;
  }
  function controls(buttons) {
    const flat = buttons.flat(), back = flat.filter(b => b.kind === 'back');
    const buckets = new Map();
    for (const b of flat.filter(b => b.kind !== 'back')) {
      const key = b.group || 'actions'; if (!buckets.has(key)) buckets.set(key, []); buckets.get(key).push(b);
    }
    const order = ['profile','wallet','roles','moderation','directory','community','protection','automation','perm_people','perm_content','perm_system','permissions','catalog','storefront','reports','tools','settings','prefix_color','prefix_emoji','actions','danger'];
    return Array.from(buckets).sort((a,b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([key, list]) => `<details class="adm-group ${key === 'danger' ? 'adm-danger-group' : ''}" data-adm-group="${key}" ${expanded.has(key) ? 'open' : ''}><summary><span>${groups[key] || NoraI18n.t("Действия")}</span><small>${list.length}</small>${icon('arrow')}</summary><div class="adm-group-body ${key === 'directory' ? 'adm-directory' : ''}">${list.map(button).join('')}</div></details>`).join('') + (back.length ? `<div class="adm-back-actions">${back.map(button).join('')}</div>` : '');
  }
  function media(m) {
    if (!m) return '';
    if (m.url) return `<a class="adm-file" href="${esc(m.url)}" target="_blank" rel="noopener noreferrer">${NoraI18n.html("Открыть вложение ↗")}</a>`;
    return `<div class="adm-media" data-admin-media="${esc(m.id)}" data-kind="${esc(m.kind)}"><span class="adm-muted">${NoraI18n.html("Загружаем вложение…")}</span></div>`;
  }
  function memberCard(member, buttons, editing = false) {
    const actions = group => buttons.flat().filter(b => b.group === group);
    const wallet = actions('wallet'), reputation = actions('reputation'), moderation = actions('moderation');
    const kind = editing ? panel.workspace.form_kind : '';
    const editor = kind ? memberComposer(kind, panel.workspace.form_target, true) : '';
    const tools = buttons.map(row => row.filter(b => !['wallet', 'reputation', 'moderation'].includes(b.group)));
    const status = member.banned ? `<span class="adm-member-ban">${NoraI18n.html("Бан активен")} · ${member.ban_until
      ? esc(new Intl.DateTimeFormat(NoraI18n.locale, {dateStyle:'medium', timeStyle:'short'}).format(member.ban_until * 1000))
      : NoraI18n.html("Навсегда")}</span>` : '';
    return `<section class="adm-member"><div class="adm-member-title">${avatar(member, member.name, true)}
      <div><h2 id="adm-member-heading" tabindex="-1">${esc(member.name)}</h2>
        <p>${NoraPrefix(member.prefix)||esc(NoraI18n.t(member.role))}${member.username ? ` · @${esc(member.username)}` : ''}</p>
        <small>ID ${esc(member.id)}${member.age ? ` · ${number(member.age)} ${plural(member.age,NoraI18n.t("год"),NoraI18n.t("года"),NoraI18n.t("лет"))}` : ''}</small>${status}
      </div></div>
      <div class="adm-member-metrics">
        ${member.cookies != null || wallet.length || member.wallet_view ? `<section>
          <h3>${NoraI18n.html("Печеньки")}</h3>
          ${member.cookies != null ? `<strong>${number(member.cookies)}</strong>` : ''}
          ${['cookies', 'add_cookies', 'remove_cookies'].includes(kind) ? editor :
            !editing && (wallet.length || member.wallet_view) ? `<div class="adm-member-buttons">
              ${member.wallet_view ? `<button type="button" class="adm-quiet" data-adm-wallet="${esc(member.id)}" ${disabled()}>
                ${NoraI18n.html("Открыть кошелёк")}</button>` : ''}
              ${wallet.map(button).join('')}</div>` : ''}
        </section>` : ''}
        <section><h3>${NoraI18n.html("Репутация")}</h3><strong>${number(member.reputation)}</strong>
          <small>${NoraI18n.html("Щиты:")} ${number(member.hate_shields)}</small>
          ${kind === 'rep' ? editor :
            !editing && reputation.length ? `<div class="adm-member-buttons">${reputation.map(button).join('')}</div>` : ''}
        </section>
      </div>
      <section class="adm-member-moderation"><div class="adm-section-title"><h3>${NoraI18n.html("Модерация чата")}</h3>
        <span>${NoraI18n.html("Предупреждения")} · ${number(member.warnings)}</span></div>
        ${(kind === 'warnings' || Object.hasOwn(moderationLabels, kind)) ? editor :
          !editing && moderation.length ? `<div class="adm-member-buttons">${moderation.map(button).join('')}</div>` : ''}
        ${member.moderator_note ? `<p class="adm-member-note"><b>${NoraI18n.html("Заметка модератора")}</b>${esc(member.moderator_note)}</p>` : ''}
      </section></section>${editing ? '' : controls(tools)}`;
  }
  function openMemberWallet(id) {
    if (tab !== 'admin' || !/^\d+$/.test(id)) return;
    sheet(`<div class="nora-bank" data-adm-wallet-sheet><span class="eyebrow">${NoraI18n.html("Только просмотр")}</span>
      <h2>${NoraI18n.html("Кошелёк")}</h2><p class="nora-bank-note" role="status">${NoraI18n.html("Загружаем операции…")}</p></div>`);
    const host = $('[data-adm-wallet-sheet]'), dialog = $('#sheet');
    const active = () => dialog.open && host.isConnected && tab === 'admin';
    dialog.addEventListener('close', () => { if (!dialog.open) host.remove(); }, {once:true});
    const rows = [];
    async function read(before) {
      try {
        const {name, balance, debt, items, next_before: next} = await api('admin/wallet/' + id + (before ? '?before=' + before : ''));
        if (!active()) return;
        rows.push(...items);
        host.innerHTML = `<span class="eyebrow">${NoraI18n.html("Только просмотр")}</span>
          <h2>${NoraI18n.html("Кошелёк")} · ${esc(name)}</h2>
          <div class="nora-bank-balance"><span>${NoraI18n.html("Доступно")}</span><strong>${number(balance)} 🍪</strong></div>
          ${debt ? `<p class="nora-bank-debt">${NoraI18n.html("Просроченный долг ·")} ${number(debt)} 🍪</p>` : ''}
          <div class="nora-bank-panel nora-bank-ledger" aria-label="${NoraI18n.html("Операции кошелька")}">
            ${rows.length ? NoraCabinet.walletTransactions(rows) : `<p class="nora-bank-empty">${NoraI18n.html("Операций пока нет.")}</p>`}
          </div>${next ? `<button type="button" class="secondary nora-bank-more" data-adm-wallet-more>
            ${NoraI18n.html("Показать ещё")}</button>` : ''}`;
        const more = host.querySelector('[data-adm-wallet-more]');
        if (more) more.onclick = () => { more.disabled = true; void read(next); };
      } catch (e) {
        if (!active()) return;
        // Don't leave previously fetched private data visible if access has been revoked.
        if ([401,403,404].includes(e.status) || !before) {
          rows.length = 0;
          host.replaceChildren();
        }
        const warning = document.createElement('p');
        warning.className = 'nora-bank-note';
        warning.setAttribute('role','alert');
        warning.textContent = e.message;
        host.querySelector('[role="alert"]')?.remove();
        host.append(warning);
        const more = host.querySelector('[data-adm-wallet-more]');
        if (more) more.disabled = false;
      }
    }
    void read(null);
  }
  function card(c) {
    if (c.member) return `<div class="adm-card">${memberCard(c.member, c.buttons)}</div>`;
    const summary = c.html && c.layout !== 'features' && !panel?.workspace?.prefix_preview ? `<div class="admin-copy adm-copy">${c.html}</div>` : '';
    return `<section class="adm-card">${media(c.media)}${summary}${controls(c.buttons)}</section>`;
  }
  function memberComposer(kind, target, inline = false) {
    const moderation = Object.hasOwn(moderationLabels, kind);
    const timed = kind === 'mute' || kind === 'ban';
    const labels = moderation ? [NoraI18n.t(moderationLabels[kind]), NoraI18n.t("Причина"),
      NoraI18n.t(kind === 'ban' ? "Подтвердить бан" : moderationLabels[kind])] : formLabels[kind];
    const balance = ['cookies', 'add_cookies', 'remove_cookies'].includes(kind);
    const current = balance ? `${NoraI18n.html("Текущий баланс")} · ${number(target.cookies)} 🍪` :
      kind === 'rep' ? `${NoraI18n.html("Текущая репутация")} · ${number(target.reputation)}` : '';
    const limits = {cookies:'min="0" max="1000000"', add_cookies:'min="1" max="1000000"',
      remove_cookies:`min="1" max="${Math.min(1000000, target.cookies)}"`, rep:'min="-20" max="100"', warnings:'min="0"'};
    const value = draft.text ?? (kind === 'cookies' ? target.cookies : kind === 'rep' ? target.reputation : kind === 'warnings' ? target.warnings : '');
    const options = durationOptions.filter(([key]) => kind === 'ban' || key !== 'forever');
    const durationIndex = Math.max(0, options.findIndex(([key]) => key === draft.duration));
    const feedback = draft.feedback ? panel.cards.map(c => c.html).filter(Boolean).join('<br>') : '';
    return `<section class="adm-composer adm-member-composer ${inline ? 'adm-inline-editor' : ''}">
      <div class="adm-section-title"><h2>${esc(labels[0])}</h2></div>
      ${inline ? '' : `<p class="adm-form-target">${esc(target.name)} <small>· ID ${esc(target.id)}</small></p>`}
      ${current && !inline ? `<p class="adm-muted">${current}</p>` : ''}
      ${kind === 'ban' ? `<p class="adm-ban-warning" id="adm-ban-warning">${NoraI18n.html("Бан сбросит профиль, баланс, репутацию и игровой прогресс. Для возвращения нужна новая анкета.")}</p>` : ''}
      <form id="admin-input">
        ${timed ? `<label for="adm-duration">${NoraI18n.html("Срок ограничения")}</label>
          <output id="adm-duration-value" for="adm-duration">${NoraI18n.html(options[durationIndex][1])}</output>
          <input id="adm-duration" type="range" min="0" max="${options.length - 1}" step="1"
            value="${durationIndex}" aria-valuetext="${NoraI18n.html(options[durationIndex][1])}" ${disabled()}>
          <div class="adm-range-endpoints"><span>${NoraI18n.html(options[0][1])}</span><span>${NoraI18n.html(options.at(-1)[1])}</span></div>` : ''}
        ${kind === 'rep' ? `<input id="adm-rep-slider" type="range" min="-20" max="100" step="1" value="${esc(value)}"
          aria-label="${NoraI18n.html("Репутация")}" ${disabled()}><div class="adm-range-endpoints"><span>−20</span><span>100</span></div>` : ''}
        <label for="admin-text">${esc(labels[1])}</label>
        ${moderation ? `<textarea id="admin-text" rows="3" required minlength="2" maxlength="400" ${disabled()}>${esc(draft.text)}</textarea>` :
          `<input id="admin-text" type="number" required step="1" ${limits[kind]} value="${esc(value)}" ${disabled()}>`}
        ${kind === 'ban' ? `<label class="adm-confirm-ban"><input id="adm-confirm-ban" type="checkbox" required
          aria-describedby="adm-ban-warning" ${draft.confirmed ? 'checked' : ''} ${disabled()}>${NoraI18n.html("Подтверждаю сброс данных участника")}</label>` : ''}
        ${feedback ? `<div class="adm-error" role="alert">${feedback}</div>` : ''}
        <div class="adm-form-actions"><button class="adm-primary ${kind === 'ban' ? 'is-danger' : ''}" type="submit" ${disabled()}>${esc(labels[2])}</button>
          <button class="adm-quiet" type="button" data-adm-cancel ${disabled()}>${NoraI18n.html("Отменить")}</button></div>
      </form></section>`;
  }
  function composer() {
    const kind = panel.workspace?.form_kind || '', labels = formLabels[kind] || [NoraI18n.t("Заполнить форму"),NoraI18n.t("Текст или подпись к вложению"),NoraI18n.t("Продолжить")];
    const numeric = memberAmounts.includes(kind);
    return `<section class="adm-composer"><div class="adm-section-title"><h2>${labels[0]}</h2><span>${NoraI18n.html("Не сохранено")}</span></div><form id="admin-input"><label for="admin-text">${labels[1]}</label>${numeric ? `<input id="admin-text" type="number" step="1" ${kind === 'rep' ? 'min="-20" max="100"' : kind === 'warnings' ? 'min="0"' : `min="${kind === 'cookies' ? 0 : 1}" max="1000000"`} value="${esc(draft.text)}" ${disabled()}>` : `<textarea id="admin-text" rows="${kind === 'search' ? 2 : 5}" maxlength="4096" placeholder="${labels[1]}" ${disabled()}>${esc(draft.text)}</textarea>`}${numeric || kind === 'age' || kind === 'role_name' || kind === 'search' || kind.startsWith('clear_') ? '' : `<details class="adm-attachments"><summary>${NoraI18n.html("Форматирование и вложения")}${draft.file ? NoraI18n.t(" · файл выбран") : ''}</summary><div class="adm-formatting"><label><input type="checkbox" id="admin-html" ${draft.format === 'html' ? 'checked' : ''}> ${NoraI18n.html("HTML-форматирование")}</label><button type="button" data-admin-format="b" aria-label="${NoraI18n.html("Жирный текст")}">${NoraI18n.html("Ж")}</button><button type="button" data-admin-format="i" aria-label="${NoraI18n.html("Курсив")}">${NoraI18n.html("К")}</button><button type="button" data-admin-format="blockquote">${NoraI18n.html("Цитата")}</button></div><label for="admin-file">${NoraI18n.html("Вложение")}</label><input type="file" id="admin-file" ${disabled()}>${draft.file ? `<p class="adm-muted">${NoraI18n.html("Выбран файл:")} ${esc(draft.file.name)} <button type="button" data-adm-remove-file>${NoraI18n.html("Убрать")}</button></p>` : ''}<label for="admin-kind">${NoraI18n.html("Тип вложения")}</label><select id="admin-kind" ${disabled()}>${[['auto',NoraI18n.t("Определить по файлу")],['photo',NoraI18n.t("Фотография")],['video',NoraI18n.t("Видео")],['animation',NoraI18n.t("GIF / анимация")],['document',NoraI18n.t("Документ")],['audio',NoraI18n.t("Аудио")],['voice',NoraI18n.t("Голосовое OGG")]].map(([value,title]) => `<option value="${value}" ${draft.kind === value ? 'selected' : ''}>${title}</option>`).join('')}</select><p class="adm-muted">${NoraI18n.html("До 20 МБ. Файл сохранится в личном диалоге с Норой. Публикация выполняется отдельным действием.")}</p></details>`}<div class="adm-form-actions"><button class="adm-primary" type="submit" ${disabled()}>${working ? NoraI18n.t("Сохраняем…") : labels[2]}</button><button class="adm-quiet" type="button" data-adm-cancel ${disabled()}>${NoraI18n.html("Отменить")}</button></div></form></section>`;
  }
  const auditCategories = {all:'Все действия', moderation:'Модерация', other:'Остальные действия'};
  const auditStatuses = {member:'В основном чате', left:'Вне основного чата', muted:'Мут активен',
    banned:'Бан активен', protected:'Администратор Telegram', unknown:'Не удалось проверить статус в Telegram'};
  function auditTime(value, short = false) {
    const date = new Date(value);
    if (Number.isNaN(date.valueOf())) return '';
    return new Intl.DateTimeFormat(NoraI18n.locale, {timeZone:'Europe/Moscow',
      ...(short ? {timeStyle:'short'} : {dateStyle:'medium', timeStyle:'short'})}).format(date);
  }
  function auditIdentity(person, title, selected) {
    const name = person.username ? `@${person.username}` : person.name;
    const label = `<strong>${esc(name)}</strong>${person.username && person.name !== person.username
      ? `<span>${esc(person.name)}</span>` : ''}`;
    return `<div class="adm-audit-identity"><small>${NoraI18n.html(title)} · ${esc(NoraI18n.t(person.role))}</small>
      ${person.action ? `<button type="button" class="adm-audit-nick" data-admin-action="${esc(person.action)}"
        aria-controls="adm-audit-person" aria-expanded="${selected === person.id}" ${disabled()}>${label}</button>` : label}</div>`;
  }
  function auditPerson(person) {
    const telegram = /^[A-Za-z0-9_]{1,32}$/.test(person.username || '') ? `https://t.me/${person.username}?profile` : '';
    const status = auditStatuses[person.status];
    const editing = panel.form && panel.workspace.form_target?.id === person.id;
    return `<section class="adm-audit-person" aria-labelledby="adm-audit-person-title">
      <div class="adm-audit-person-head"><div><h3 id="adm-audit-person-title" tabindex="-1">${esc(person.name)}</h3>
        <p>${esc(NoraI18n.t(person.role))}${person.username ? ` · @${esc(person.username)}` : ''} · ID ${esc(person.id)}</p></div>
        ${editing ? '' : `<button type="button" class="adm-quiet" data-audit-close ${disabled()}>${NoraI18n.html('Закрыть')}</button>`}</div>
      ${status ? `<p class="adm-audit-state" data-state="${esc(person.status)}">${NoraI18n.html(status)}
        ${person.until ? ` · ${NoraI18n.html('до')} ${esc(auditTime(person.until * 1000))} МСК` : ''}</p>` : ''}
      <div class="adm-audit-actions">
        ${person.known ? `<button type="button" class="adm-control" data-person-view="${esc(person.id)}" ${disabled()}>${NoraI18n.html('Профиль в Норе')}</button>` : ''}
        ${telegram ? `<a class="adm-control" href="${esc(telegram)}" data-tgk target="_blank" rel="noopener noreferrer">Telegram ↗</a>`
          : `<button type="button" class="adm-control" data-audit-copy="${esc(person.id)}" ${disabled()}>${NoraI18n.html('Скопировать Telegram ID')}</button>`}
      </div>
      ${person.actions.length ? `<div class="adm-audit-actions adm-audit-moderation" aria-label="${NoraI18n.html('Модерация чата')}">
        ${person.actions.map(({action, label, kind}) => `<button type="button" class="adm-control ${['ban','kick'].includes(kind) ? 'is-danger' : ''}"
          data-admin-action="${esc(action)}" ${disabled()}>${NoraI18n.html(label)}</button>`).join('')}</div>` : ''}
      ${editing ? memberComposer(panel.workspace.form_kind, panel.workspace.form_target, true) : ''}</section>`;
  }
  function journal(audit) {
    const day = new Intl.DateTimeFormat(NoraI18n.locale, {timeZone:'Europe/Moscow', dateStyle:'full'});
    let group = '';
    const entries = audit.entries.map(entry => {
      const date = new Date(entry.created_at), label = Number.isNaN(date.valueOf()) ? '' : day.format(date);
      const heading = label && label !== group ? `<li class="adm-audit-day">${esc(label)}</li>` : '';
      group = label;
      const tone = ['ban','kick'].includes(entry.action) ? 'danger' : ['unban','unmute','unwarn'].includes(entry.action)
        ? 'release' : entry.moderation ? 'moderation' : 'other';
      return `${heading}<li class="adm-audit-entry"><div class="adm-audit-event"><span class="adm-audit-tag" data-tone="${tone}">${esc(NoraI18n.t(entry.label))}</span>
        <time datetime="${esc(entry.created_at)}" title="${esc(auditTime(entry.created_at))} МСК">${esc(auditTime(entry.created_at, true))}</time></div>
        <div class="adm-audit-people">${auditIdentity(entry.actor, 'Кто', audit.person?.id)}
          ${entry.target ? auditIdentity(entry.target, 'Кого', audit.person?.id) :
            entry.target_label ? `<div class="adm-audit-identity"><small>${NoraI18n.html('Объект')}</small><strong>${esc(entry.target_label)}</strong></div>` : ''}</div>
        ${entry.reason || entry.details || entry.status === 'red' ? `<div class="adm-audit-note">
          ${entry.reason ? `<p>${esc(entry.reason)}</p>` : entry.status === 'red' ? `<p class="adm-audit-no-reason">${NoraI18n.html('Причина не указана')}</p>` : ''}
          ${entry.details && entry.details !== entry.reason ? `<p>${esc(entry.details)}</p>` : ''}</div>` : ''}</li>`;
    }).join('');
    const locked = panel.form ? 'disabled' : disabled();
    return `<section class="adm-audit" aria-labelledby="adm-audit-title">
      <div class="adm-audit-filter-head"><h2 id="adm-audit-title" tabindex="-1">${NoraI18n.html('Лента событий')}</h2><small>${NoraI18n.html('Время по Москве')}</small></div>
      <form id="adm-audit-search" role="search" class="adm-audit-filters">
        <div class="adm-audit-search-box">${icon('search')}<input type="search" id="adm-audit-query" maxlength="100" autocomplete="off"
          aria-label="${NoraI18n.html('Поиск по журналу')}" placeholder="${NoraI18n.html('Ник, ID или причина')}" value="${esc(auditSearch)}" ${locked}>
          <button type="submit" ${locked}>${NoraI18n.html('Найти')}</button></div>
        <select id="adm-audit-category" aria-label="${NoraI18n.html('Тип действия')}" ${locked}>
          ${Object.entries(auditCategories).map(([key, label]) => `<option value="${key}" ${audit.category === key ? 'selected' : ''}>${NoraI18n.html(label)}</option>`).join('')}</select>
      </form>
      <div id="adm-audit-person" ${audit.person ? '' : 'hidden'}>${audit.person ? auditPerson(audit.person) : ''}</div>
      ${entries ? `<ol class="adm-audit-list">${entries}</ol>` : `<p class="adm-audit-empty">${NoraI18n.html(audit.query || audit.category !== 'all' ? 'По этим фильтрам ничего не найдено.' : 'В журнале пока пусто.')}</p>`}
      ${audit.before || audit.next ? `<div class="adm-audit-pages">
        ${audit.before ? `<button class="adm-quiet" type="button" data-audit-page="newer" ${locked}>← ${NoraI18n.html(auditTrail.length > 1 ? 'Новее' : 'К последним')}</button>` : ''}
        ${audit.next ? `<button class="adm-quiet" type="button" data-audit-page="older" ${locked}>${NoraI18n.html('Старее')} →</button>` : ''}</div>` : ''}</section>`;
  }
  async function changeAudit({query = auditSearch, category = panel.workspace.audit.category, before = null,
    trail = before ? auditTrail : []} = {}) {
    if (working || loading || panel.form) return;
    working = true; error = ''; redraw();
    try {
      show(await api('admin/audit/view', {query, category, before, version:panel.version}));
      auditTrail = trail;
      focusAfter = 'audit';
    } catch (e) { error = e.message; focusAfter = 'audit-search'; }
    finally { working = false; redraw(); }
  }
  async function copyAuditId(id) {
    try {
      await navigator.clipboard.writeText(id);
      toast(NoraI18n.t('Telegram ID скопирован'));
    } catch { toast(NoraI18n.t('Не удалось скопировать ID')); }
  }
  function pageAudit(direction) {
    const {before, next, query} = panel.workspace.audit;
    if (direction === 'older' && next) changeAudit({query, before:next, trail:[...auditTrail, before]});
    else if (direction === 'newer' && before) changeAudit({query, before:auditTrail.at(-1) ?? null,
      trail:auditTrail.slice(0, -1)});
  }
  function rsvpSetting(setting) {
    return `<form id="adm-rsvp" class="adm-inline-setting"><label for="adm-rsvp-value"><strong>${NoraI18n.html('Залог RSVP')}</strong>
      <small>${NoraI18n.html('Печеньки за запись на событие. 0 — бесплатно.')}</small></label>
      <div><input name="stake" id="adm-rsvp-value" type="number" min="0" step="1" required value="${esc(setting.value)}" ${disabled()}>
      <button class="adm-primary" type="submit" ${disabled()}>${NoraI18n.html('Сохранить')}</button></div></form>`;
  }
  async function saveRsvp(value) {
    if (working || loading) return;
    let next = panel;
    const setting = panel.workspace.rsvp_stake;
    if (!setting && panel.workspace.form_kind !== 'rsvpstake') return;
    rsvpDraft = value;
    working = true; error = ''; redraw();
    try {
      if (!next.form) next = await api('admin/action', {action:setting.action, version:panel.version});
      if (!next.form) throw Error(NoraI18n.t('Настройка недоступна'));
      const saved = await api('admin/input', {form:next.form, version:next.version, text:value});
      show(saved);
      if (saved.form) error = NoraI18n.t('Введите целое число. 0 — бесплатно.');
    } catch (e) {
      if (next !== panel && next.form) show(next);
      error = e.message;
    } finally { working = false; focusAfter = 'rsvp'; redraw(); }
  }
  function renderPanel() {
    if (!panel && !loading && !error) queueMicrotask(() => load());
    const w = panel?.workspace, section = w?.navigation.find(n => n.id === w.section);
    const quickForm = panel?.form && w?.form_target && (memberAmounts.includes(w.form_kind) ||
      Object.hasOwn(moderationLabels, w.form_kind));
    const directory = w?.tools.find(t => t.id === 'directory');
    const inlineMember = quickForm && memberEditorCard?.member.id === w.form_target.id;
    const member = panel?.cards.some(c => c.member);
    const returnToList = member && directory ? (lastSearch
      ? `<button type="button" class="adm-directory-back" data-adm-search-back ${disabled()}>${icon('back')}${NoraI18n.html("К результатам поиска")}</button>`
      : `<button type="button" class="adm-directory-back" data-adm-go="${esc(directory.action)}" ${disabled()}>${icon('back')}${NoraI18n.html("К списку участников")}</button>`) : '';
    let content = '';
    if (w?.audit) content = journal(w.audit);
    else if (inlineMember) content = memberCard(memberEditorCard.member, memberEditorCard.buttons, true);
    else if (quickForm) content = memberComposer(w.form_kind, w.form_target);
    else if (w) {
      if (w.screen === 'admin:panel') content = overview(w);
      else if (['admin:people','admin:queue','admin:chatroom'].includes(w.screen) && !panel.form && !(w.section === 'settings')) content = hub(w) ?? panel.cards.map(card).join('');
      else content = `${w.section === 'people' && !panel.form && (w.screen === 'admin:search' || panel.cards.some(c => c.buttons.flat().some(b => b.kind === 'user'))) ? searchForm() : ''}${panel.cards.map(card).join('')}`;
    } else if (panel) content = panel.cards.map(card).join('');
    const rsvpEditing = panel?.form && w?.form_kind === 'rsvpstake';
    if (rsvpEditing) content = rsvpSetting({value:rsvpDraft ?? ''});
    else if (w?.rsvp_stake && !panel.form) content = rsvpSetting({value:rsvpDraft ?? w.rsvp_stake.value}) + content;
    const sectionTools = w?.tools.filter(t => t.section === w.section && t.id !== 'search') || [];
    const shortcuts = w && w.section !== 'overview' && w.screen !== 'admin:people' && !member && !w.form_target && sectionTools.length > 1 ? `<div class="adm-section-tools" aria-label="${NoraI18n.html("Инструменты раздела")}">${sectionTools.map(t => `<button class="${t.current ? 'is-active' : ''}" data-adm-go="${esc(t.action)}" ${t.current ? 'aria-current="page"' : ''} ${disabled()}>${esc(NoraI18n.t(t.title))}</button>`).join('')}</div>` : '';
    return `<div class="adm-workspace" aria-busy="${working || loading}"><aside class="adm-sidebar"><div class="adm-brand"><span>${NoraI18n.html("Нора")}<span class="adm-brand-dot">.</span></span><small>${NoraI18n.html("Панель команды")}</small></div><button class="adm-menu-button" aria-expanded="${menuOpen}" aria-controls="adm-navigation" data-adm-menu>${icon(w?.section || 'overview')}<span>${esc(NoraI18n.t(section?.title) || NoraI18n.t("Разделы панели"))}</span>${icon('arrow')}</button><nav id="adm-navigation" class="adm-navigation ${menuOpen ? 'is-open' : ''}" aria-label="${NoraI18n.html("Управление Норой")}">${(w?.navigation || []).map(n => navButton(n, n.id === w.section)).join('')}</nav><button class="adm-return" data-tab="lk">${icon('back')}<span>${NoraI18n.html("Личный кабинет")}</span></button></aside><div class="adm-main"><header class="adm-header"><div><p>${NoraI18n.html("Управление сообществом")}</p><h1 id="adm-heading" tabindex="-1">${esc(NoraI18n.t(section?.title) || NoraI18n.t("Админ-панель"))}</h1><span>${esc(NoraI18n.t(section?.description) || NoraI18n.t("Рабочее пространство команды Норы"))}</span></div><button class="adm-refresh" data-admin-refresh aria-label="${NoraI18n.html("Обновить текущий экран")}" title="${NoraI18n.html("Обновить")}" ${disabled()}>${icon('refresh')}</button></header>${error ? `<div class="adm-error" role="alert">${esc(error)}<button data-admin-refresh ${disabled()}>${NoraI18n.html("Обновить экран")}</button></div>` : ''}${loading && !panel ? ("<div class=\"adm-loading\" role=\"status\">" + NoraI18n.html("Открываем панель команды…") + "</div>") : ''}<div class="adm-content">${shortcuts}${w?.prefix_preview?`<div class="adm-prefix-preview"><small>${NoraI18n.html("Так будет выглядеть префикс")}</small><p>${NoraPrefix(w.prefix_preview)||("<span class=\"sub\">" + NoraI18n.html("Без плашки") + "</span>")} ${NoraI18n.html("Имя участника")}</p></div>`:''}${returnToList}${content}${panel?.form && !quickForm && !rsvpEditing ? composer() : ''}</div>${working ? ("<p class=\"adm-progress\" role=\"status\">" + NoraI18n.html("Выполняем действие…") + "</p>") : ''}</div></div>`;
  }
  async function search(query) {
    if (working || loading) return;
    const normalized = query.replace(/^@/, '');
    if ((normalized.length < 2 && !/^\d+$/.test(normalized)) || /^\d{19,}$/.test(normalized)) {
      toast(NoraI18n.t("Введи имя, @username или Telegram ID")); return;
    }
    directoryQuery = query;
    const target = panel.workspace.tools.find(t => t.id === 'search'); if (!target) return;
    working = true; error = ''; redraw();
    try {
      const form = await api('admin/action', {action:target.action, version:panel.version});
      show(form);
      if (!form.form) throw Error(NoraI18n.t("Поиск недоступен. Обнови панель"));
      show(await api('admin/input', {form:form.form, version:form.version, text:query}));
      lastSearch = query; focusAfter = 'heading';
    } catch (e) { error = e.message; } finally { working = false; redraw(); }
  }
  async function submit(e) {
    e.preventDefault(); if (working || loading || !panel?.form) return;
    draft.text = $('#admin-text').value;
    const duration = $('#adm-duration');
    if (duration) draft.duration = durationOptions[Number(duration.value)][0];
    const {text, file, format} = draft;
    if (!text.trim() && !file) { toast(NoraI18n.t("Заполни поле или выбери файл")); return; }
    if (file && file.size > 20 * 1024 * 1024) { toast(NoraI18n.t("Файл должен быть не больше 20 МБ")); return; }
    let kind = draft.kind;
    if (kind === 'auto' && file) kind = file.type.startsWith('image/') ? (file.type === 'image/gif' ? 'animation' : 'photo') : file.type.startsWith('video/') ? 'video' : file.type.startsWith('audio/') ? 'audio' : 'document';
    const formText = draft.duration ? `${draft.duration} ${text}` : text;
    const body = {form:panel.form, version:panel.version, text:formText, format};
    if (panel.workspace?.form_kind === 'ban') body.confirmed = draft.confirmed;
    working = true; error = ''; redraw();
    try {
      let next;
      if (file) {
        const r = await fetch('/api/admin/upload', {method:'POST', headers:{Authorization:'tma ' + auth,
          'Content-Type':'application/octet-stream', 'X-Admin-Form':body.form, 'X-Admin-Version':body.version,
          'X-Admin-Caption':encodeURIComponent(text), 'X-Admin-Format':format, 'X-Admin-Media':kind}, body:file});
        next = await r.json(); if (!r.ok) throw Error(NoraI18n.server(next.error) || NoraI18n.t("Не удалось загрузить вложение"));
      } else next = await api('admin/input', body);
      // Validation errors from existing handlers keep the same form open and retain the input.
      const retry = Boolean(next.form && next.state === panel.state && next.workspace?.form_kind === panel.workspace?.form_kind);
      draft.feedback = retry;
      focusAfter = next.form ? 'input' : next.workspace?.audit?.person ? 'audit-person' :
        next.cards.some(c => c.member) ? 'member' : 'heading';
      show(next, retry);
    } catch (e) { error = e.message; toast(e.message); } finally { working = false; redraw(); }
  }
  function mount() {
    const form = $('#admin-input'); if (form) form.onsubmit = submit;
    const auditForm = $('#adm-audit-search');
    if (auditForm) auditForm.onsubmit = e => { e.preventDefault(); changeAudit(); };
    const rsvp = $('#adm-rsvp');
    if (rsvp) rsvp.onsubmit = e => { e.preventDefault(); saveRsvp(rsvp.elements.stake.value); };
    const find = $('#adm-search');
    if (find) find.onsubmit = e => { e.preventDefault(); search($('#adm-search-query').value.trim()); };
    for (const details of document.querySelectorAll('[data-adm-group]')) details.ontoggle = () => {
      if (!details.isConnected) return;
      if (details.open) expanded.add(details.dataset.admGroup); else expanded.delete(details.dataset.admGroup);
    };
    for (const holder of document.querySelectorAll('[data-admin-media]')) loadMedia(holder);
    if (!working && !loading && focusAfter) {
      const target = focusAfter === 'input' ? ($('#adm-duration') || $('#admin-text')) :
        focusAfter === 'heading' ? $('#adm-heading') : focusAfter === 'member' ? $('#adm-member-heading') :
        focusAfter === 'audit-person' ? $('#adm-audit-person-title') : focusAfter === 'audit' ? $('#adm-audit-title') :
        focusAfter === 'audit-search' ? $('#adm-audit-query') : focusAfter === 'rsvp' ? $('#adm-rsvp-value') :
        Array.from(document.querySelectorAll('[data-control-label]')).find(el => el.dataset.controlLabel === focusAfter);
      target?.focus({preventScroll:['heading','audit-search'].includes(focusAfter)}); focusAfter = '';
    }
  }
  async function loadMedia(holder) {
    if (holder.dataset.started) return; holder.dataset.started = '1';
    try {
      const r = await fetch('/api/admin/media/' + encodeURIComponent(holder.dataset.adminMedia), {headers:{Authorization:'tma ' + auth}});
      if (!r.ok) throw Error(NoraI18n.t("Вложение недоступно"));
      const blob = await r.blob(), url = URL.createObjectURL(blob), kind = holder.dataset.kind;
      if (!holder.isConnected) { URL.revokeObjectURL(url); return; } mediaURLs.push(url);
      let child;
      if (['photo','sticker'].includes(kind)) { child = document.createElement('img'); child.alt = NoraI18n.t("Вложение"); }
      else if (['video','video_note','animation','audio','voice'].includes(kind)) {
        child = document.createElement(['video','video_note','animation'].includes(kind) ? 'video' : 'audio'); child.controls = true; child.preload = 'metadata';
      } else { child = document.createElement('a'); child.href = url; child.download = 'nora-attachment'; child.textContent = NoraI18n.t("Скачать вложение"); child.className = 'adm-file'; }
      if (child.tagName !== 'A') child.src = url; holder.replaceChildren(child);
    } catch { holder.textContent = NoraI18n.t("Не удалось открыть вложение. Обнови панель."); }
  }
  document.addEventListener('input', e => {
    if (e.target.id === 'admin-text') {
      draft.text = e.target.value;
      if ($('#adm-rep-slider') && e.target.value !== '') $('#adm-rep-slider').value = e.target.value;
    }
    if (e.target.id === 'adm-rep-slider') draft.text = $('#admin-text').value = e.target.value;
    if (e.target.id === 'adm-duration') {
      const [key, label] = durationOptions[Number(e.target.value)];
      draft.duration = key;
      e.target.setAttribute('aria-valuetext', NoraI18n.t(label));
      $('#adm-duration-value').value = NoraI18n.t(label);
    }
    if (e.target.id === 'adm-audit-query') auditSearch = e.target.value;
    if (e.target.id === 'adm-search-query') directoryQuery = e.target.value;
  });
  document.addEventListener('change', e => {
    if (e.target.id === 'adm-audit-category') changeAudit({category:e.target.value});
    if (e.target.id === 'adm-confirm-ban') draft.confirmed = e.target.checked;
    if (e.target.id === 'admin-html') draft.format = e.target.checked ? 'html' : 'plain';
    if (e.target.id === 'admin-kind') draft.kind = e.target.value;
    if (e.target.id === 'admin-file') {
      const file = e.target.files[0] || null;
      if (file && file.size > 20 * 1024 * 1024) { toast(NoraI18n.t("Файл должен быть не больше 20 МБ")); e.target.value = ''; return; }
      draft.file = file;
    }
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.admWallet) { openMemberWallet(b.dataset.admWallet); return; }
    if (b.dataset.admIdentity) {
      const id = b.dataset.admIdentity, open = !expandedPeople.has(id);
      if (open) expandedPeople.add(id); else expandedPeople.delete(id);
      for (const row of document.querySelectorAll(`[data-adm-person-row="${id}"]`)) {
        row.querySelector('.adm-person-info').setAttribute('aria-expanded', String(open));
        row.querySelector('.adm-person-contact').hidden = !open;
      }
    }
    if (b.dataset.auditPage) pageAudit(b.dataset.auditPage);
    if (b.dataset.auditCopy) void copyAuditId(b.dataset.auditCopy);
    if (b.hasAttribute('data-audit-close')) {
      const audit = panel.workspace.audit;
      changeAudit({query:audit.query, before:audit.before});
    }
    if (b.dataset.adminAction) { focusAfter = b.dataset.controlLabel || 'heading'; act(b.dataset.adminAction); }
    if (b.dataset.admGo) act(b.dataset.admGo, true);
    if (b.hasAttribute('data-adm-search-back')) search(lastSearch);
    if (b.hasAttribute('data-admin-refresh')) load();
    if (b.hasAttribute('data-adm-menu')) { menuOpen = !menuOpen; redraw(); }
    if (b.hasAttribute('data-adm-cancel')) {
      if ((draft.text || draft.file || draft.duration) && !canLeave()) return;
      const item = panel.workspace.navigation.find(n => n.id === panel.workspace.section);
      if (panel.workspace.form_return) act(panel.workspace.form_return);
      else if (item) act(item.action); else load(true);
    }
    if (b.hasAttribute('data-adm-remove-file')) { draft.file = null; redraw(); }
    if (b.dataset.adminFormat) {
      const input = $('#admin-text'), tag = b.dataset.adminFormat; if (!input) return;
      const a = input.selectionStart, z = input.selectionEnd;
      input.setRangeText(`<${tag}>${input.value.slice(a,z)}</${tag}>`, a, z, 'select');
      draft.text = input.value; draft.format = 'html'; $('#admin-html').checked = true; input.focus();
    }
  });
  return {render:renderPanel, mount};
})();
