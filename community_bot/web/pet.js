'use strict';
window.NoraPet = (() => {
  let seenPet;
  let seenStage;
  const petLabel = (ru, en) => esc(NoraI18n.language === 'en' ? en : ru);
  const status = {locked: 'Заблокировано', open: 'Открыто', available: 'Доступно', received: 'Получено'};
  const species = new Set(['cat', 'dog', 'dragon', 'fox', 'raccoon']);

  function handbook(p) {
    const d = p.development;
    const r = d.rules;
    return [
      [NoraI18n.t("Питомец и его характеристики"), [
        ['hunger', NoraI18n.t("Что означает сытость?"), NoraI18n.t("Сытость убывает на 4 за каждый полный час вне похода. При значении ниже 50 у сытости или воды возможности питомца отключаются до восстановления обоих показателей. При нуле питомец засыпает. Чтобы уйти в поход, сытость и вода должны быть не ниже 50. Сытость сама по себе не даёт XP.")],
        ['thirst', NoraI18n.t("Что означает вода?"), NoraI18n.t("Вода убывает на 6 за каждый полный час вне похода. При нуле питомец засыпает. Еду и воду можно восстановить припасами, через магазин или наградой.")],
        ['mood', NoraI18n.t("Как меняется настроение?"), NoraI18n.t("Вне похода настроение меняется до 1 за полный час в сторону среднего сытости и воды. Сон понижает это целевое значение на 20. Поглаживание прибавляет до 50, награда восьмого этапа поднимает настроение до 100. Высокое настроение улучшает шансы и размер находки в походе и шанс защиты от −реп.")],
        ['guard', NoraI18n.t("Когда питомец защищает от −реп?"), NoraI18n.t("Бодрствующий питомец с сытостью от 70 может перехватить −реп после проверок иммунитета и щита. Шанс от 5% до 30% зависит от настроения. После успешной защиты она недоступна до следующего дня сообщества.")],
      ]],
      [NoraI18n.t("Уход и взаимодействия"), [
        ['care', NoraI18n.t("Чем кормить и поить?"), NoraI18n.t("Порция из запасов даёт +20 к выбранному показателю. При включённых наградах за активность каждые 120 сообщений пополняют запас еды и воды. В магазине обед даёт +") + r.meal_gain + NoraI18n.t(", поилка +") + r.drink_gain + NoraI18n.t(". Цена с учётом скидки показывается перед покупкой. У порций нет отдельного таймера. При 100 порция или награда не расходуется.")],
        ['stroke', NoraI18n.t("Как погладить питомца?"), NoraI18n.t("Тапни по питомцу здесь или подойди к нему в игре Нора. Настроение восстанавливается до 50 за поглаживание, не чаще раза в час. Тапни по питомцу или удерживай, чтобы приласкать его. При полном настроении или ожидании следующего поглаживания остаётся реакция без начислений. Во время похода питомца дома нет. В задании засчитывается успешное поглаживание с прибавкой настроения.")],
        ['expedition', NoraI18n.t("Что происходит в походе?"), NoraI18n.t("Поход длится ") + r.expedition_hours + NoraI18n.t(" ч. и начинается при сытости и воде от 50. При отправке расходуется 60 сытости, 60 воды и 40 настроения (не ниже нуля). В пути новый поход, поглаживание и Нора ИИ недоступны. Нажми «Вернуть из похода», чтобы досрочно вернуть питомца и восстановить доступ. Находки при этом нет, потраченный уход не возвращается. Возможный результат — 1–10 печенек или пустые лапы. Настроение при отправке влияет на результат. Находка начисляется при возвращении.")],
        ['name', NoraI18n.t("Где ещё можно увидеть питомца?"), NoraI18n.t("В Telegram есть карточка /pet, а в 3D-лобби питомец ходит рядом и прячется на время похода. Кнопка «Имя» меняет имя в боте и Mini App. Имя может содержать от 1 до 24 символов.")],
      ]],
      [NoraI18n.t("Развитие и опыт"), [
        ['stage', NoraI18n.t("Чем этап отличается от уровня?"), NoraI18n.t("Этап — одна из ") + d.stages.length + NoraI18n.t(" ступеней «Пути развития». Основной уровень открывает функции. Сейчас у тебя этап ") + d.stage + NoraI18n.t(" и уровень ") + d.level + NoraI18n.t(". Ступени открываются по порядку. Нажми номер на шкале, чтобы увидеть условия и награду.")],
        ['xp', NoraI18n.t("Как начисляется и переносится XP?"), NoraI18n.t("Завершённое задание даёт ") + r.quest_xp + NoraI18n.t(" XP в пределах ") + r.daily_xp + NoraI18n.t(" XP в сутки. Для следующего этапа нужно ") + r.stage_xp + NoraI18n.t(" XP. Повыситься можно один раз за сутки, поэтому путь занимает минимум ") + (d.stages.length - 1) + NoraI18n.t(" активных дней. Уже начисленный XP до следующего этапа сохраняется. Опыт сверх дневного лимита не переносится.")],
        ['max', NoraI18n.t("Что происходит после последнего этапа?"), NoraI18n.t("Все функции и неиспользованные награды остаются. Ежедневные задания исчезают. Уход за питомцем остаётся доступен.")],
      ]],
      [NoraI18n.t("Ежедневные задания"), [
        ['quests', NoraI18n.t("Почему достаточно двух заданий?"), NoraI18n.t("Каждый день доступны три задания: погладить питомца и два задания из игр, лайков и редкого текстового задания. Два выполненных задания дают полный дневной XP, третье можно выполнить для отметки.")],
        ['messages', NoraI18n.t("Какие сообщения засчитываются?"), NoraI18n.t("Только обычные текстовые сообщения в основном чате. Кружки, голосовые, медиа, команды и реакции не засчитываются. Текстовое задание выдаётся по одному разу на этапах 1, 4 и 7.")],
        ['social', NoraI18n.t("Как считаются игры и лайки?"), NoraI18n.t("Засчитываются три завершённые партии в Дурака или Баррикаду, победа не обязательна. Сдача, тайм-аут и отмена не считаются. Задание на лайки требует пяти успешных лайков другим участникам.")],
        ['reset', NoraI18n.t("Когда обновляется набор?"), NoraI18n.t("В ") + r.reset_hour + ' ' + r.timezone + NoraI18n.t(" начинается новый набор. Незавершённые вчерашние задания закрываются. Отметки за ") + d.milestones.join(NoraI18n.t(" и ")) + NoraI18n.t(" сообщений копятся несколько дней и не добавляют XP.")],
      ]],
      [NoraI18n.t("Уровни и награды"), [
        ['levels', NoraI18n.t("Какие функции открывает каждый уровень?"), NoraI18n.t("Компаньон доступен сразу: уход, походы и питомец в игре. На этапе ") + r.ai_stage + NoraI18n.t(" открывается Собеседник с Норой ИИ и переводом голосовых и кружков. На этапе ") + r.video_stage + NoraI18n.t(" — Помощник со скачиванием видео. Прежние функции остаются доступны.")],
        ['rewards', NoraI18n.t("Где получить награду?"), NoraI18n.t("Печеньки сразу поступают на общий баланс. Репутация начисляется автоматически с учётом потолка профиля. Результат операции виден в деталях этапа. Обед, поилка и восстановление настроения хранятся до применения. Их можно использовать прямо с карточки наград или из подробностей этапа.")],
      ]],
      [NoraI18n.t("ИИ Нора"), [
        ['ai', NoraI18n.t("Как поговорить с Норой?"), NoraI18n.t("Со 2-го уровня питомца напиши «Нора, …» в основном чате или в личке. В основном чате можно спросить о переписке за последние 48 часов. Ответь на сообщение Норы, чтобы продолжить разговор. Запросов в день по репутации: ") + r.ai_limits + NoraI18n.t(". Лимит обновляется в полночь по времени сообщества.")],
        ['speech', NoraI18n.t("Как перевести голосовое или кружок?"), NoraI18n.t("Ответь прямо на запись: «Нора, что здесь сказали?» или задай свой вопрос. Нора ответит под записью. Раскрой карточку, чтобы прочитать текст на русском. Карточку можно закрыть по ❌, через две минуты она исчезнет сама. Подходят записи до 3 минут и 12 МБ. Запрос входит в дневной лимит ИИ.")],
      ]],
      [NoraI18n.t("Загрузка видео"), [
        ['video', NoraI18n.t("Как получить ролик?"), NoraI18n.t("С 3-го уровня питомца отправь «Нора https://vm.tiktok.com/…», «Нора https://instagram.com/reel/…» или «Нора https://youtube.com/shorts/…». Бот пришлёт видео ответом в личке или в основном чате. Пока питомец в походе, скачивание недоступно. Доступно ") + r.video_daily_limit + NoraI18n.t(" успешных отправок за сутки по Москве, включая повторную отправку из кеша.")],
        ['video_limits', NoraI18n.t("Почему ролик может быть недоступен?"), NoraI18n.t("Подходят публичные ролики в доступном MP4 до ") + r.video_max_mb + NoraI18n.t(" МБ. Приватные и удалённые публикации, ограничения источника и отсутствие подходящего файла могут помешать. Если источник отдаёт ролик с водяным знаком, он сохраняется. Ошибки не расходуют дневной лимит.")],
      ]],
    ];
  }

  const question = (key, label) => '<button type="button" class="pet-question" data-pet-help="' + key
    + '" aria-label="' + esc(label) + '">?</button>';

  function section(title, key) {
    return '<h2>' + title + question(key, NoraI18n.t("Подробнее: ") + title) + '</h2>';
  }

  function meter(label, value, key) {
    return '<div class="pet2-meter" data-pet-meter="' + key + '" data-low="' + (key !== 'mood' && value < (data.pet.min_needs || 50)) + '"><div><span>' + label + '</span>' + question(key, label)
      + '<b>' + number(value) + '%</b></div><progress max="100" value="' + value + '" aria-label="' + label
      + '"></progress></div>';
  }

  function rewardButton(s, p) {
    const values = {meal: p.hunger, drink: p.thirst, mood: p.mood};
    return '<button class="secondary" data-pet-action="reward:' + esc(s.kind) + '"'
      + (!p.enabled || values[s.kind] >= 100 ? ' disabled' : '') + '>'
      + (values[s.kind] >= 100 ? NoraI18n.t("Показатель уже на 100") : NoraI18n.t("Применить")) + '</button>';
  }

  function path(d) {
    return d.stages.map(s => {
      const major = s.stage === 1 || s.stage === d.rules.ai_stage || s.stage === d.rules.video_stage;
      const current = s.stage === d.stage;
      return '<li><button type="button" class="pet2-step' + (major ? ' major' : '') + '" data-pet-stage="' + s.stage
        + '" data-state="' + s.status + '"' + (current ? ' aria-current="step"' : '')
        + ' aria-label="' + esc(NoraI18n.t("Этап ") + s.stage + ' · ' + NoraI18n.t(s.label) + ' · ' + NoraI18n.t(status[s.status])) + '">'
        + s.stage + '</button></li>';
    }).join('');
  }

  function petGameButton(label, disabled = false) {
    return '<button type="button" class="nora-pixel-button pet2-play" data-play-with-pet'
      + (disabled ? ' disabled' : '') + '><span>'
      + esc(label) + '</span><span aria-hidden="true">↗</span></button>';
  }

  function levelCards(d) {
    const levels = [
      [1, NoraI18n.t("Уход, походы и питомец в игре")],
      [d.rules.ai_stage, NoraI18n.t("Нора ИИ, перевод голосовых и кружков")],
      [d.rules.video_stage, NoraI18n.t("Скачивание видео по ссылке")],
    ];
    return ("<ul class=\"pet2-levels\" aria-label=\"" + NoraI18n.html("Уровни питомца") + "\">") + levels.map(([stage, benefit], index) => {
      const level = index + 1;
      const state = level === d.level ? NoraI18n.t("Твой уровень") : level < d.level ? NoraI18n.t("Открыт") : NoraI18n.t("С этапа ") + stage;
      return '<li><button type="button" class="pet2-level" data-pet-stage="' + stage + '"'
        + (level === d.level ? ' aria-current="true"' : '') + '>'
        + '<span class="pc-emblem">' + icon(['heart', 'spark', 'download'][index]) + '</span>'
        + ("<span class=\"pet2-level-copy\"><small>" + NoraI18n.html("Уровень") + " ") + level + ' · ' + state + '</small><strong>'
        + esc(NoraI18n.t(d.stages[stage - 1].level_name)) + '</strong><span>' + benefit + '</span></span>'
        + '<span class="pet2-level-arrow" aria-hidden="true">›</span></button></li>';
    }).join('') + '</ul>';
  }

  function quests(d) {
    return d.quests.map(q => {
      const complete = q.progress >= q.target;
      const xp = complete ? (q.xp ? '+' + q.xp + ' XP' : '✓')
        : d.stage === d.stages.length || d.daily_xp >= d.rules.daily_xp ? NoraI18n.t("Без XP") : '+' + d.rules.quest_xp + ' XP';
      const label = q.play_with_pet ? petGameButton(NoraI18n.t(q.label), !data.pet.enabled || data.pet.needs_care || !!data.pet.expedition_until) : '<span>' + esc(NoraI18n.t(q.label)) + '</span>';
      return '<li><div>' + label + '<progress max="' + q.target + '" value="' + q.progress
        + '" aria-label="' + esc(NoraI18n.t(q.label)) + '"></progress></div><span class="pet2-quest-score"><b>'
        + q.progress + '/' + q.target + '</b><small>' + xp + '</small></span></li>';
    }).join('');
  }

  function trackStage(p) {
    const identity = p.created_at;
    const stage = p.development.stage;
    const key = 'nora-pet-stage:' + identity;
    let previous = seenPet === identity ? seenStage : undefined;
    try {
      previous = Math.max(previous || 0, Number(sessionStorage.getItem(key))) || undefined;
      sessionStorage.setItem(key, String(stage));
    } catch { /* Storage can be unavailable inside a WebView. */ }
    if (previous && previous < stage) {
      const reward = p.development.stages[stage - 1];
      queueMicrotask(() => toast(NoraI18n.t("Этап ") + stage + ' · ' + NoraI18n.t(reward.label)));
    }
    seenPet = identity;
    seenStage = stage;
  }

  const L = petLabel;
  const paths = {
    home:'M3 11 12 4l9 7v9h-6v-6H9v6H3z',
    spark:'M12 2c1 6 4 9 10 10-6 1-9 4-10 10-1-6-4-9-10-10 6-1 9-4 10-10z',
    progress:'M4 20v-4h5v-4h5V8h6M16 4h4v4', trip:'m3 19 6-10 3 4 4-8 5 14z',
    food:'M3 12h18l-3 7H6zm9-4V4m-5 5L5 6m12 3 2-3',
    water:'M12 3c-3 5-7 9-7 13a7 7 0 0 0 14 0c0-4-4-8-7-13z',
    heart:'M12 20 4 12C-1 6 7 2 12 8c5-6 13-2 8 4z',
    mic:'M9 10V6a3 3 0 0 1 6 0v4a3 3 0 0 1-6 0zm-4 0a7 7 0 0 0 14 0m-7 7v4',
    download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
    cookie:'M20 13a8 8 0 1 1-9-9 4 4 0 0 0 5 5 4 4 0 0 0 4 4zM8 11h.01M10 16h.01m5-2h.01',
    arrow:'m9 6 6 6-6 6', gift:'M4 10h16v10H4zm8 0v10M3 7h18v3H3zm9 0c-6 0-5-6-2-4l2 4c6 0 5-6 2-4z',
  };
  function icon(key) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + paths[key] + '"/></svg>';
  }

  let refreshingTrip = false;
  let reaction = null;
  const closeToFull = (stat, units) => stat < 100 && units > 0;

  function careStatus(p) {
    if (!p.enabled) return {text:L('Уход временно отключён', 'Care is temporarily disabled')};
    if (p.expedition_until) return {text:L('В походе', 'On a trip')};
    if (p.sleeping) return {text:L('Спит', 'Asleep')};
    const limit = p.min_needs ?? 50;
    if (p.thirst < limit && p.thirst <= p.hunger) return {text:L('Хочет пить', 'Thirsty'), attention:true};
    if (p.hunger < limit) return {text:L('Хочет есть', 'Hungry'), attention:true};
    if (p.mood < 45) return {text:L('Хочет внимания', 'Wants attention'), attention:true};
    return {text:L('Всё хорошо', 'Doing well')};
  }

  function portrait(p) {
    const pose = p.sleeping ? 'sleep' : p.needs_care || p.mood < 45 ? 'sad' : 'happy';
    const kind = species.has(p.species) ? p.species : '';
    const image = window.NoraPetSticker?.(kind) || `<span class="pc-pet-emoji">${esc(p.emoji)}</span>`;
    return `<button type="button" class="pc-sticker pc-pet-touch" data-pet-touch data-species="${kind}" data-pet-pose="${pose}" aria-label="${L('Погладить питомца. Удерживай, чтобы приласкать.', 'Pet your companion. Hold to cuddle.')}" ${p.enabled ? '' : 'disabled'}>${image}</button>`;
  }

  function bonus(p) {
    const b = p.daily_bonus;
    if (!b) return '';
    const description = b.eligible
      ? L('Награда лидеру чата за сутки. При настроении 100% — ', 'Daily reward for the chat leader. At 100% mood — ') + b.full_mood_amount + '.'
      : L('Награда доступна участникам, которые могут стать лидером суток.', 'The reward is available to members eligible for the daily leaderboard.');
    return `<div class="pc-bonus"><span class="pc-emblem">${icon('cookie')}</span><div><h3>${L('Бонус за активность', 'Activity bonus')}</h3>
      <p>${b.received != null ? L('За вчера начислено ', 'Awarded yesterday: ') + b.received + ' · ' : ''}${description}</p></div>
      ${b.eligible ? `<strong aria-label="${b.amount} ${L('печенек', 'cookies')}">+${b.amount}</strong>` : ''}</div>`;
  }

  function strokeInfo(p) {
    const canStroke = p.enabled && !p.expedition_until && !p.needs_care && p.mood < 100;
    const left = Date.parse(p.stroke_ready_at) - Date.now();
    const waiting = canStroke && left > 0;
    const detail = waiting
      ? (left < 60000 ? L('Меньше минуты', 'Under a minute') : L('Через ', 'In ') + Math.ceil(left / 60000) + L(' мин', ' min'))
      : p.mood >= 100 ? L('Счастлив', 'Happy') : canStroke ? '+' + Math.min(50,100-p.mood) + '%' : '';
    return {detail, blocked:!canStroke || waiting, waiting, left};
  }

  function carePanel(p) {
    const items = Object.fromEntries((data.products || []).map(item => [item.sku, item]));
    const away = !!p.expedition_until;
    function bowl(kind, stat, units, sku, label) {
      const product = p.enabled && stat < 100 && !units && items[sku]?.buyable;
      const attrs = product ? 'data-product="' + sku + '"' : 'data-pet-action="' + kind + '"';
      const disabled = !p.enabled || stat >= 100 || (!units && !product);
      const detail = stat >= 100 ? L('Полная', 'Full') : product
        ? number(items[sku].price) + ' 🍪' : units ? number(units) + L(' порц.', ' servings') : L('Нет припасов', 'No supplies');
      const art = kind === 'food'
        ? '<ellipse cx="36" cy="30" rx="27" ry="8" fill="#b78e73"/><path d="M9 29h54l-7 19H16z" fill="#d3a68a"/><ellipse cx="36" cy="29" rx="23" ry="5" fill="#684c3d"/><g fill="#d9ad6f"><circle cx="25" cy="27" r="3"/><circle cx="35" cy="29" r="3"/><circle cx="45" cy="27" r="3"/></g>'
        : '<ellipse cx="36" cy="30" rx="27" ry="8" fill="#7197aa"/><path d="M9 29h54l-7 19H16z" fill="#9abac9"/><ellipse cx="36" cy="29" rx="23" ry="5" fill="#5b9eb6"/><path d="M23 27q9-3 19 0" fill="none" stroke="#d5e9ed" stroke-width="2" stroke-linecap="round"/>';
      return `<button type="button" class="pc-bowl pc-bowl-${kind}" ${attrs} ${disabled ? 'disabled' : ''} aria-label="${label} · ${detail}">
        <svg viewBox="0 0 72 56" aria-hidden="true"><ellipse cx="36" cy="49" rx="25" ry="3" fill="#000" opacity=".18"/>${art}</svg>
        <strong>${label}</strong><small>${detail}</small></button>`;
    }
    const reunion = !away && window.NoraPetSendoff?.reunion(p,data.user?.user_id);
    const bulk = p.enabled && (closeToFull(p.hunger, p.food_units) || closeToFull(p.thirst, p.water_units));
    const status = careStatus(p);
    const stroke = strokeInfo(p);
    const canTrip = p.enabled && !p.needs_care && !p.sleeping && p.hunger >= (p.min_needs ?? 50) && p.thirst >= (p.min_needs ?? 50);
    const forestMarks = p.forest_marks || [];
    const lastMark = forestMarks.includes(p.forest_return?.mark) ? p.forest_return.mark : forestMarks.at(-1);
    const toy = !away && !reunion && ['leaf','cone','stone'].includes(lastMark)
      ? `<button type="button" class="pc-found-toy" data-pet-toy ${p.enabled ? '' : 'disabled'} aria-label="${L('Поиграть с находкой из леса', 'Play with a forest find')}"><svg viewBox="0 0 48 48" aria-hidden="true">${lastMark === 'leaf'
        ? '<path d="M24 7c17 7 15 28 0 29C9 35 7 17 24 7Z" fill="#b88755"/><path d="m20 41 7-25" stroke="#6e5138" stroke-width="2"/>'
        : lastMark === 'cone' ? '<path d="M24 7c8 7 14 15 14 23a14 14 0 0 1-28 0c0-8 6-16 14-23Z" fill="#ac8065"/><path d="m17 20 7 4 7-4m-15 9 8 4 8-4" fill="none" stroke="#714f3e" stroke-width="2"/>'
        : '<path d="M8 32c0-9 11-17 19-17s14 8 14 16c0 12-33 12-33 1Z" fill="#87a9ac"/>'}</svg></button>` : '';
    return `<section class="pc-sticker-home">
      <div class="pc-sticker-identity">
        <div class="pc-open-space" data-pet-scene><div data-pet-sendoff-slot>${(away && window.NoraPetSendoff?.wait(p)) || reunion || portrait(p)}</div>
          ${!away && !reunion ? `<div class="pc-scene-bowls">${bowl('food',p.hunger,p.food_units,'pet_meal',L('Покормить','Feed'))}${bowl('water',p.thirst,p.water_units,'pet_drink',L('Напоить','Water'))}</div>${toy}` : ''}
        </div>
        <h1 tabindex="-1">${NoraPrefix(p.prefix)}${esc(p.name)}</h1>
        <p class="pc-sticker-feeling" role="status" data-care-attention="${!!status.attention}">${status.text}</p>
        ${!away && !reunion && p.enabled ? `<p class="pc-touch-hint">${L('Тапни или удерживай, чтобы приласкать','Tap or hold to cuddle')}<span data-pet-stroke-detail>${stroke.waiting ? L('Настроение: ', 'Mood: ') + stroke.detail : ''}</span></p>` : ''}
      </div>
      <div class="pc-meters pc-sticker-meters">${meter(L('Сытость', 'Food'), p.hunger, 'hunger')}${meter(L('Вода', 'Water'), p.thirst, 'thirst')}${meter(L('Настроение', 'Mood'), p.mood, 'mood')}</div>
      ${!reunion ? `<div class="pc-main-trip"><button type="button" class="pc-cta" ${away ? 'data-pet-early-return' : 'data-pet-action="expedition"'} ${away || canTrip ? '' : 'disabled'}>${icon('trip')}${away ? L('Вернуть досрочно','Return early') : L('В поход','Go exploring')}</button>
        <small>${away ? L('Можно заняться своими делами — питомец вернётся сам.','Your pet will return on its own.') : canTrip ? p.development.rules.expedition_hours + L(' ч · находка и сувенир из леса',' h · loot and a forest souvenir') : L('Для похода восстанови сытость и воду до ', 'For a trip, restore food and water to ') + (p.min_needs ?? 50) + '%'}</small></div>` : ''}
      <details class="pc-care-more" data-retain-open="pet-care-more"><summary>${L('Ещё об уходе', 'More care options')}</summary>
        <div class="pc-more-list">
          <button type="button" class="text-btn" data-open-pet-shop>${L('Магазин', 'Shop')}</button>
          <button type="button" class="text-btn" id="rename-pet" ${p.enabled && !p.needs_care ? '' : 'disabled'}>${L('Переименовать', 'Rename')}</button>
          <button type="button" class="pc-cta" data-pet-action="all" ${bulk ? '' : 'disabled'}>${L('Пополнить еду и воду', 'Refill food and water')}</button>
        </div>${bonus(p)}
      </details></section>`;
  }

  let previewItem, preparingRoom = false;
  const roomArt = id => '/pet-art/companion/' + encodeURIComponent(id) + '.webp';

  function roomPanel(p) {
    const room = p.room;
    if (!room?.catalog) return '';
    previewItem = room.catalog.find(i => i.id === previewItem?.id) || null;
    const name = i => esc(NoraI18n.language === 'en' ? i.en : i.label);
    const slots = {furniture:L('Мебель','Furniture'),decor:L('Декор','Decor'),accessory:L('Аксессуары','Accessories')};
    const equipped = previewItem && room.equipped[previewItem.slot] === previewItem.id;
    const next = equipped ? ['remove',L('Убрать','Remove')]
      : previewItem?.owned ? ['equip',L('Поставить','Equip')]
      : ['prepare',L('Купить','Buy') + ' · ' + number(previewItem?.price || 0) + ' 🍪'];
    return `<section class="pc-card">
      ${window.NoraPetSendoff?.shelf(p) || ''}
      ${previewItem ? `<div class="pc-preview">
        <img src="${roomArt(previewItem.id)}" width="72" height="52" alt="">
        <div><small>${L('Предпросмотр','Preview')}</small><strong>${name(previewItem)}</strong></div>
        <button type="button" class="text-btn" data-pet-preview-clear>${L('Закрыть','Close')}</button>
        ${p.enabled ? `<button type="button" class="pc-cta" data-pet-room="${next[0]}">${next[1]}</button>` : ''}
      </div>` : ''}
      ${Object.entries(slots).map(([slot, title]) => `<section class="pc-category"><h3>${title}</h3>
        <div class="pc-items">${room.catalog.filter(i => i.slot === slot).map(i => `<button type="button" class="pc-item" data-pet-preview="${esc(i.id)}"
          aria-pressed="${previewItem?.id === i.id}"><img width="48" height="42" src="${roomArt(i.id)}" alt="" loading="lazy">
          <strong>${name(i)}</strong><small>${room.equipped[slot] === i.id ? L('На месте','Equipped') : i.owned ? L('Куплено','Owned') : icon('cookie') + number(i.price)}</small></button>`).join('')}</div>
      </section>`).join('')}</section>`;
  }

  async function roomAction(action, button) {
    if (busy || preparingRoom || !previewItem) return;
    const item = previewItem;
    if (action !== 'prepare') {
      await perform('pet/room', {action, item:item.id, slot:item.slot}, button);
      return;
    }
    preparingRoom = true;
    button.disabled = true;
    try {
      const quote = await api('pet/room', {action, item:item.id});
      if (!button.isConnected || previewItem?.id !== item.id) return;
      sheet(`<div class="pc-confirm">${sheetHead(L('Подтвердить покупку','Confirm purchase'))}<img width="120" height="85" src="${roomArt(item.id)}" alt="">
        <p>${esc(NoraI18n.language === 'en' ? item.en : quote.label)}</p><p class="pc-price">${number(quote.price)} 🍪</p>
        <button type="button" id="pay" class="primary">${L('Купить за печеньки','Pay with cookies')}</button></div>`);
      $('#pay').onclick = () => perform('pet/room', {action:'buy', token:quote.token});
    } catch (e) { toast(e.message); }
    finally { preparingRoom = false; if (button.isConnected) button.disabled = false; }
  }

  function abilitiesPanel(p) {
    const d = p.development;
    const reasons = {
      admission: L('Нужен доступ к чату Норы', 'Requires admission to Nora'),
      unavailable: L('Сервис временно недоступен', 'Service temporarily unavailable'),
      reputation: L('Доступ с уровня репутации «Бронза»', 'Requires Bronze reputation'),
      quota: L('Дневной лимит исчерпан', 'Daily limit reached'),
    };
    const abilities = [
      ['spark', 'ai', L('Нора ИИ', 'Nora AI'), L('Диалог с Норой и ответы в чате', 'Chat with Nora and ask questions'), 2],
      ['mic', 'speech', L('Голосовые и кружки', 'Voice and video messages'), L('Распознавание и перевод', 'Transcription and translation'), 2],
      ['download', 'video', L('Загрузчик видео', 'Video downloader'), L('Видео по ссылке из соцсетей', 'Download videos by link'), 3],
    ];
    return `<div class="pc-stack"><section class="pc-card"><div class="pc-heading"><h2>${L('Способности', 'Abilities')}</h2></div>
      <div class="pc-abilities">${abilities.map(([glyph, code, label, detail, level]) => {
        const blocked = !p.enabled ? L('Питомцы временно отключены', 'Pets are temporarily disabled')
          : d.level < level ? L('Откроется на этапе ', 'Unlocks at stage ') + (level === 2 ? d.rules.ai_stage : d.rules.video_stage)
          : p.expedition_until ? L('Питомец в походе', 'Your pet is away')
          : p.needs_care ? L('Сытость и вода от ', 'Food and water at least ') + p.min_needs + '%' : (reasons[p.ability_status?.[code]] || '');
        return `<article class="pc-ability"><span class="pc-emblem">${icon(glyph)}</span><div><h2>${label}</h2><p>${detail}</p>
          <small data-open="${!blocked}">${blocked || L('Доступно', 'Available')}</small></div>
          <button type="button" class="text-btn" data-pet-${blocked ? 'help' : 'launch'}="${code}">${blocked ? L('Условия', 'Details') : L('Открыть', 'Open')}</button></article>`;
      }).join('')}</div></section></div>`;
  }

  function developmentPanel(p) {
    const d = p.development;
    const next = d.stages[d.stage];
    const saved = d.stages.filter(s => s.status === 'available');
    const milestones = d.milestones.map(n => Math.min(n, d.messages) + '/' + n).join(' · ');
    return `<div class="pc-stack"><section class="pc-card"><div class="pc-heading"><h2>${L('Развитие', 'Progress')}</h2>${question('xp', 'XP')}</div>
      <div class="pc-next"><span class="pc-emblem">${icon('gift')}</span><div><small>${next ? L('Ближайшая награда', 'Next reward') : L('Путь пройден', 'Journey complete')}</small>
      <h2>${next ? esc(NoraI18n.t(next.label)) : L('Все уровни открыты', 'All levels unlocked')}</h2>
      ${next ? `<p>${L('Этап', 'Stage')} ${next.stage} · ${L('Осталось', 'Remaining')} ${Math.max(0, d.rules.stage_xp - d.xp)} XP</p>` : ''}</div></div>
      ${next ? `<progress max="${d.rules.stage_xp}" value="${d.xp}" aria-label="XP"></progress>` : ''}
      <ol class="pet2-route" aria-label="${NoraI18n.html('Этапы развития')}">${path(d)}</ol>
      ${saved.length ? `<div class="pet2-rewards">${saved.map(s => '<div><span>' + esc(NoraI18n.t(s.label)) + '</span>' + rewardButton(s, p) + '</div>').join('')}</div>` : ''}
      </section>
      ${next ? `<section class="pc-card"><div class="pc-heading">${section(L('Задания на сегодня', 'Today’s tasks'), 'quests')}</div>
        <ul class="pet2-quests">${quests(d)}</ul><div class="pet2-daily"><strong>${d.daily_xp}/${d.rules.daily_xp} XP</strong><span data-pet-reset="${esc(d.reset_at)}"></span></div>
        <details class="pet2-milestones"><summary>${NoraI18n.html('Многодневная активность')}</summary><p>${NoraI18n.html('Сообщения ·')} ${milestones}</p></details></section>` : ''}
      <section class="pc-card"><div class="pc-heading">${section(L('Уровни питомца', 'Pet levels'), 'levels')}</div>${levelCards(d)}</section></div>`;
  }

  function tripPanel(p) {
    const history = p.history || [];
    return `<div class="pc-room">
      <section class="pc-card pc-trip-history"><div class="pc-heading"><h2>${L('История походов', 'Expedition history')}</h2>${question('expedition',L('Правила похода','Expedition rules'))}</div>
        ${p.last_find && !history.length ? `<p class="pc-hint">${L('Последняя находка · ', 'Last find · ')}${esc(NoraI18n.server(p.last_find))}</p>` : ''}
        <p class="pc-hint">${L('За поход можно найти от 1 до 10 печенек. Настроение при отправлении влияет на находку.', 'Find 1–10 cookies on a trip. Your pet’s mood at departure affects the result.')}</p>
        ${history.length ? `<ul class="pc-history">${history.map(trip => `<li><span class="pc-emblem">${icon(trip.amount ? 'cookie' : 'trip')}</span><div><strong>
            ${trip.returned_early ? L('Вернулся досрочно', 'Returned early') : trip.amount ? '+' + number(trip.amount) + L(' печенек', ' cookies')
              : trip.label ? esc(NoraI18n.server(trip.label)) : L('Без находки', 'No find')}</strong>
            <time datetime="${esc(trip.finished_at)}">${esc(new Date(trip.finished_at).toLocaleString(NoraI18n.locale, {dateStyle:'medium',timeStyle:'short'}))}</time></div></li>`).join('')}</ul>`
          : `<p class="pc-hint">${L('История пока пуста.', 'No expeditions recorded yet.')}</p>`}
      </section></div>`;
  }

  function screen() {
    const p = data.pet;
    if (!p) return `<h1>${L('Питомец', 'Pet')}</h1><section class="pc-card pc-empty"><span class="pc-emblem">${icon('home')}</span><h2>
      ${L('Здесь будет жить твой питомец', 'Your pet will live here')}</h2><button class="primary" data-open-pet-shop>${L('Выбрать питомца', 'Choose a pet')}</button></section>`;
    if (!p.development) return '<h1>' + L('Питомец', 'Pet') + '</h1><p>' + L('Обновляем данные питомца…', 'Loading your pet…') + '</p>';
    trackStage(p);
    queueMicrotask(() => { window.NoraPetSendoff?.sync(data.pet); clock(); updateStrokeClock(); observeScene(); playReaction(); });
    const entering = !document.querySelector('#app[data-screen="pet"] .pc-profile');
    const fold = (id, label, content) => `<details class="pc-fold" data-retain-open="pet-${id}"><summary>${label}</summary>${content}</details>`;
    return `<div class="pc pc-profile pc-sticker-profile${entering ? ' pc-enter' : ''}">
      <div class="pc-profile-care">${carePanel(p)}</div>
      <section class="pc-sticker-more" aria-label="${L('Разделы питомца','Pet sections')}">
        ${fold('progress',L('Развитие','Progress'),developmentPanel(p))}
        ${fold('abilities',L('Способности','Abilities'),abilitiesPanel(p))}
        ${fold('trips',L('История походов','Expedition history'),tripPanel(p))}
        ${p.room?.catalog ? fold('room',L('Обстановка','Furnishings'),roomPanel(p)) : ''}
      </section>
      <button class="text-btn pc-guide" data-pet-help="all">${L('Справка о питомце', 'Pet handbook')}</button>
    </div>`;
  }

  function openBot(text = '') {
    const url = 'https://t.me/nora_community_bot' + (text ? '?text=' + encodeURIComponent(text) : '');
    if (tg?.openTelegramLink) tg.openTelegramLink(url);
    else window.open(url, '_blank', 'noopener');
  }

  function launchAbility(p, key) {
    if (key === 'speech') {
      const help = handbook(p).flatMap(([, topics]) => topics).find(([id]) => id === key);
      sheet(sheetHead(help[1]) + '<p>' + esc(help[2]) + '</p><button class="primary" data-pet-open-bot>' + L('Открыть чат с Норой', 'Open Nora in Telegram') + '</button>');
      return;
    }
    openBot(key === 'video' ? 'Нора https://' : 'Нора, ');
  }

  function sheetHead(title) {
    return '<div class="pet2-heading"><h2 tabindex="-1" autofocus style="outline:none">' + esc(title) + '</h2></div>';
  }

  function showHelp(p, key) {
    const groups = handbook(p);
    if (key === 'all') {
      sheet('<div class="pet2-handbook">' + sheetHead(NoraI18n.t("Справка о питомце")) + groups.map(([title, topics]) =>
        '<h3>' + esc(title) + '</h3>' + topics.map(([, question, answer]) =>
          '<details><summary>' + esc(question) + '</summary><p>' + esc(answer) + '</p></details>').join('')
      ).join('') + '</div>');
      return;
    }
    const item = groups.flatMap(([, topics]) => topics).find(([id]) => id === key);
    if (item) sheet('<div class="pet2-handbook">' + sheetHead(item[1]) + '<p>' + esc(item[2])
      + ("</p><button class=\"secondary\" data-pet-help=\"all\">" + NoraI18n.html("Открыть справочник") + "</button></div>"));
  }

  function showStage(p, stage) {
    const d = p.development;
    const s = d.stages[stage - 1];
    if (!s) return;
    const detail = s.status === 'locked'
      ? NoraI18n.t("Откроется автоматически после предыдущего этапа. На каждый переход нужно ") + d.rules.stage_xp + ' XP.'
      : s.kind === 'reputation' ? NoraI18n.t("Начислено: ") + s.amount + NoraI18n.t(" репутации с учётом потолка профиля.")
      : s.kind === 'cookies' ? NoraI18n.t("В кошелёк начислено ") + s.amount + ' 🍪.'
      : s.status === 'available' ? NoraI18n.t("Награда сохранится, пока ты её не применишь.")
      : s.kind === 'unlock' ? NoraI18n.t("Возможность открыта.") : NoraI18n.t("Награда использована.");
    const topic = stage === d.rules.video_stage ? 'video' : stage === d.rules.ai_stage ? 'ai' : 'rewards';
    sheet('<div class="pet2-handbook">' + sheetHead(NoraI18n.t("Этап ") + stage) + '<p class="sub">'
      + esc(NoraI18n.t(s.level_name)) + NoraI18n.t(" · ур. ") + s.level + ' · ' + NoraI18n.t(status[s.status]) + '</p><h3>'
      + esc(NoraI18n.t(s.label)) + '</h3><p>' + esc(detail) + '</p>'
      + (s.status === 'available' ? rewardButton(s, p) : '') + '<button class="text-btn" data-pet-help="'
      + topic + (NoraI18n.html("\">Как это работает") + "</button>") + (stage === d.rules.ai_stage
        ? ("<button class=\"text-btn\" data-pet-help=\"speech\">" + NoraI18n.html("Перевод голосовых и кружков") + "</button>") : '') + '</div>');
  }

  function clock() {
    const root = document.querySelector('#app .pc');
    if (!root || document.hidden) return;
    const reset = root.querySelector('[data-pet-reset]');
    if (reset) {
      const minutes = Math.max(0, Math.ceil((Date.parse(reset.dataset.petReset) - Date.now()) / 60000));
      reset.textContent = minutes ? NoraI18n.t('Новые через ') + Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0')
        : NoraI18n.t('Обновляем задания…');
    }
    const trips = [...root.querySelectorAll('[data-pet-trip-until]')];
    const trip = trips[0];
    if (!trip) return;
    const until = Date.parse(trip.dataset.petTripUntil);
    const minutes = Math.max(0, Math.ceil((until - Date.now()) / 60000));
    const label = minutes
      ? L('Осталось ', 'Remaining ') + Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0')
      : L('Возвращается…', 'Returning…');
    trips.forEach(time => {time.textContent = label;});
    if (!minutes && !refreshingTrip) {
      refreshingTrip = true;
      setTimeout(async () => {
        try {
          if (document.querySelector('#app[data-screen="pet"] [data-pet-trip-until]')) await refresh();
        } finally {
          refreshingTrip = false;
        }
      }, 1000);
    }
  }

  let sceneObserver;
  function observeScene() {
    sceneObserver?.disconnect();
    const scene = document.querySelector('#app[data-screen="pet"] .pc-sticker');
    if (!scene || !window.IntersectionObserver) return;
    sceneObserver ||= new IntersectionObserver(entries => {
      for (const entry of entries) entry.target.dataset.petVisible = String(entry.isIntersecting);
    });
    sceneObserver.observe(scene);
  }

  let strokeClock;
  function updateStrokeClock() {
    clearTimeout(strokeClock);
    const button = document.querySelector('#app[data-screen="pet"] [data-pet-touch]');
    const p = data?.pet;
    if (!button || !p || document.hidden) return;
    if (busy) {
      strokeClock = setTimeout(updateStrokeClock, 250);
      return;
    }
    const stroke = strokeInfo(p);
    button.disabled = !p.enabled;
    const detail = document.querySelector('#app[data-screen="pet"] [data-pet-stroke-detail]');
    if (detail) detail.textContent = stroke.waiting ? L('Настроение: ', 'Mood: ') + stroke.detail : '';
    if (stroke.waiting) {
      const next = stroke.left <= 60000 ? stroke.left : stroke.left % 60000 || 60000;
      strokeClock = setTimeout(updateStrokeClock, next + 25);
    }
  }

  const statReaction = {hunger:'feed', thirst:'water', mood:'pet'};
  function recordCare(identity, gains) {
    if (tab !== 'pet' || !identity || !gains) return;
    const stats = Object.keys(statReaction).filter(stat => Number.isInteger(gains[stat]) && gains[stat] > 0 && gains[stat] <= 100);
    if (stats.length) reaction = {pet:identity, at:Date.now(), gains, stats};
  }

  function playReaction() {
    const stage = document.querySelector('#app[data-screen="pet"] .pc-sticker');
    if (!stage || document.hidden || !reaction) return;
    const result = reaction;
    reaction = null;
    if (result.pet !== data.pet?.created_at || Date.now() - result.at > 7000) return;
    const actions = {hunger:['food','pet_meal'],thirst:['water','pet_drink']};
    const badges = result.stats.map(stat => {
      const meter = document.querySelector('#app [data-pet-meter="' + stat + '"]');
      if (!meter) return null;
      const badge = document.createElement('span');
      badge.className = 'pc-meter-gain';
      badge.setAttribute('role','status');
      badge.textContent = '+' + number(result.gains[stat]);
      badge.setAttribute('aria-label', [meter.querySelector('progress')?.getAttribute('aria-label'), badge.textContent].filter(Boolean).join(' '));
      meter.append(badge);
      return badge;
    });
    const quickButtons = result.stats.map(stat => {
      const pair = actions[stat];
      return pair && document.querySelector('#app :is(.pc-quick,.pc-bowl):is([data-pet-action="' + pair[0] + '"],[data-product="' + pair[1] + '"])');
    }).filter(Boolean);
    quickButtons.forEach(button => {button.dataset.careConfirmed = 'true';});
    // Each stat gets its own reaction, including both halves of a combined refill.
    for (const [i, stat] of result.stats.entries()) {
      const react = () => {
        if (stage.isConnected && !document.hidden) stage.dataset.reaction = statReaction[stat];
      };
      if (i === 0) react();
      else setTimeout(react, i * 1220);
    }
    setTimeout(() => {
      if (result.stats.length === 1) delete stage.dataset.reaction;
      badges.forEach(badge => badge?.remove());
      quickButtons.forEach(button => {delete button.dataset.careConfirmed;});
    }, 1350);
    if (result.stats.length > 1) setTimeout(() => {delete stage.dataset.reaction;}, result.stats.length * 1220 + 100);
  }

  let affectionTimer;
  let lastAffection = 0;
  let affectionIndex = 0;
  function affection(kind = 'pet') {
    const stage = document.querySelector('#app[data-screen="pet"] .pc-pet-touch');
    if (!stage || document.hidden || !data.pet?.enabled || data.pet.expedition_until || busy || Date.now() - lastAffection < 450) return;
    lastAffection = Date.now();
    clearTimeout(affectionTimer);
    stage.dataset.reaction = kind;
    tg?.HapticFeedback?.impactOccurred?.('soft');
    affectionTimer = setTimeout(() => { if (stage.isConnected) delete stage.dataset.reaction; }, 1250);
  }
  async function interact(button, cuddle = false) {
    if (busy || tab !== 'pet' || button.disabled || !data.pet?.enabled || data.pet.expedition_until) return;
    if (!strokeInfo(data.pet).blocked) { await strokeOnProfile(button); return; }
    affection(cuddle ? 'pet' : ['peek','hop','pet'][affectionIndex++ % 3]);
  }
  let touch = null;
  let suppressedClick = null;
  function cancelTouch() {
    if (touch) clearTimeout(touch.timer);
    touch = null;
  }
  document.addEventListener('pointerdown', event => {
    const button = event.target.closest?.('[data-pet-touch]');
    if (!button || button.disabled || tab !== 'pet' || !event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    cancelTouch();
    touch = {button, x:event.clientX, y:event.clientY, id:event.pointerId, timer:setTimeout(() => {
      if (!touch || !button.isConnected || document.hidden || tab !== 'pet') return;
      suppressedClick = {button,until:Date.now()+1500};
      cancelTouch();
      void interact(button,true);
    },480)};
  });
  document.addEventListener('pointermove',event => {
    if (touch && event.pointerId === touch.id && Math.hypot(event.clientX-touch.x,event.clientY-touch.y)>12) {
      suppressedClick = {button:touch.button,until:Date.now()+1000};
      cancelTouch();
    }
  },{passive:true});
  document.addEventListener('pointerup',cancelTouch);
  document.addEventListener('pointercancel',cancelTouch);
  document.addEventListener('contextmenu',event => { if (event.target.closest?.('[data-pet-touch]')) event.preventDefault(); });
  document.addEventListener('visibilitychange',() => { if(document.hidden) cancelTouch(); });

  async function strokeOnProfile(button) {
    if (busy || button.disabled || tab !== 'pet') return;
    const p = data.pet;
    busy = true;
    button.disabled = true;
    let committed = false;
    try {
      const r = await api('nora-game/pet/stroke', {});
      if (r.stroke_ready_at) p.stroke_ready_at = r.stroke_ready_at;
      if (!r.ok) { toast(r.message); return; }
      committed = true;
      toast(r.message);
      tg?.HapticFeedback?.notificationOccurred?.('success');
      const fresh = await api('me');
      if (fresh.pet?.created_at === p.created_at) recordCare(p.created_at,r.care_gain);
      data = fresh;
      render();
      loadAvatar();
    } catch (e) {
      toast(committed ? L('Поглаживание сохранено. Данные обновятся при следующем открытии.', 'Petting was saved. Your stats will refresh next time.') : e.message);
    } finally { busy = false; if(button.isConnected && button.hasAttribute('data-pet-touch')) button.disabled = !data.pet?.enabled; updateStrokeClock(); }
  }

  document.addEventListener('click', event => {
    const button = event.target.closest?.('button');
    const p = data?.pet;
    if (!button || !p?.development) return;
    if (tab === 'pet' && button.hasAttribute('data-pet-reunion-open')) {
      window.NoraPetSendoff?.greet(p,data.user?.user_id,button);
      return;
    }
    if (tab === 'pet' && button.hasAttribute('data-pet-reunion-close')) {
      window.NoraPetSendoff?.closeReunion();
      render();
      document.querySelector('#app[data-screen="pet"] .pc-sticker-identity h1')?.focus({preventScroll:true});
      return;
    }
    if (tab === 'pet' && button.hasAttribute('data-pet-touch')) {
      if (suppressedClick?.button === button && Date.now() < suppressedClick.until) { suppressedClick=null; return; }
      void interact(button); return;
    }
    if (tab === 'pet' && button.hasAttribute('data-pet-toy')) {
      affection('hop');
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) button.animate?.([{transform:'rotate(0)'},{transform:'translateX(12px) rotate(35deg)'},{transform:'rotate(0)'}],{duration:650});
      return;
    }
    if (button.hasAttribute('data-stroke-on-profile')) { void strokeOnProfile(button); return; }
    if (button.dataset.petRoom) { void roomAction(button.dataset.petRoom, button); return; }
    if (button.dataset.petPreview || button.hasAttribute('data-pet-preview-clear')) {
      const room = button.closest('[data-retain-open="pet-room"]');
      if (!room) return;
      const previous = previewItem?.id;
      previewItem = p.room?.catalog.find(i => i.id === button.dataset.petPreview) || null;
      room.querySelector('.pc-card')?.remove();
      room.insertAdjacentHTML('beforeend', roomPanel(p));
      if (previewItem) room.querySelector('[data-pet-preview-clear]')?.focus();
      else [...room.querySelectorAll('[data-pet-preview]')].find(el => el.dataset.petPreview === previous)?.focus();
      return;
    }
    if (button.dataset.petLaunch) launchAbility(p, button.dataset.petLaunch);
    if (button.hasAttribute('data-pet-open-bot')) openBot();
    if (button.hasAttribute('data-pet-early-return')) {
      sheet(sheetHead(L('Вернуть питомца досрочно?', 'Bring your pet home early?'))
        + '<p>' + L('За этот поход находки не будет. Сытость, вода и настроение, потраченные на отправление, не восстановятся.',
          'There will be no find on this trip. Food, water and mood spent on departure will stay spent.') + '</p>'
        + '<button type="button" class="primary" data-pet-action="return">' + L('Вернуть питомца', 'Bring home') + '</button>');
    }
    if (button.dataset.petHelp) showHelp(p, button.dataset.petHelp);
    if (button.dataset.petStage) showStage(p, Number(button.dataset.petStage));
  });
  document.addEventListener('visibilitychange', () => {
    document.documentElement.classList.toggle('pc-page-hidden', document.hidden);
    clock();
    updateStrokeClock();
  });
  setInterval(clock, 15000);
  return {screen,recordCare};
})();
