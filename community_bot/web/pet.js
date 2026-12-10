'use strict';
window.NoraPet = (() => {
  let seenPet;
  let seenStage;
  let selectedTab = 'care';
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
        ['stroke', NoraI18n.t("Как погладить питомца?"), NoraI18n.t("Нажми «Погладить» в этой вкладке, чтобы попасть в Нору. В игре подойди к питомцу и погладь его. Поглаживание восстанавливает до 50 настроения раз в час. Во время похода и при настроении 100 действие недоступно. Только успешное поглаживание засчитывается в задании.")],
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
    home:'M3 11 12 4l9 7v9h-6v-6H9v6H3z', room:'M4 20V4h16v16H4zm5 0v-6h6v6',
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

  const artPath = name => '/pet-art/companion/' + name + '.webp';
  let previewItem = null;
  let refreshingTrip = false;
  let preparingRoom = false;
  let reaction = null;
  const closeToFull = (stat, units) => stat < 100 && units > 0;

  function lighting() {
    const hour = new Date().getHours();
    if (hour < 6 || hour >= 21) return ['night', L('Ночь', 'Night')];
    if (hour < 11) return ['morning', L('Утро', 'Morning')];
    if (hour < 18) return ['day', L('День', 'Day')];
    return ['evening', L('Вечер', 'Evening')];
  }

  function feeling(p) {
    if (p.expedition_until) return L('В походе', 'On a trip');
    if (p.sleeping) return L('Спит', 'Asleep');
    if (p.hunger < p.min_needs && p.thirst < p.min_needs) return L('Нужны еда и вода', 'Needs food and water');
    if (p.hunger < p.min_needs) return L('Хочет есть', 'Hungry');
    if (p.thirst < p.min_needs) return L('Хочет пить', 'Thirsty');
    if (p.mood >= 85) return L('В хорошем настроении', 'Feeling happy');
    if (p.mood < 45) return L('Скучает', 'Feeling lonely');
    return L('Отдыхает', 'Relaxing');
  }

  function backdrop(trip) {
    return trip ? `<svg class="pc-backdrop" viewBox="0 0 640 340" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path class="pc-sky" d="M0 0h640v340H0z"/>
      <circle class="pc-sun" cx="430" cy="79" r="29"/>
      <path fill="#455856" d="M0 176 91 103l66 50 85-65 118 92 105-53 175 66v147H0z"/>
      <path fill="#293d38" d="M0 190q89-43 174 8 103 44 227-15 131-52 239 12v145H0z"/>
      <path fill="#755e4a" d="M267 340q-10-63 116-102l-12-10q-173 27-198 112z"/>
      <path fill="#152824" d="m43 52 43 84H68l41 70H52v52H37v-52H-20l38-70H4zM584 90l39 76h-14l39 66h-52v41h-17v-41h-52l38-66h-16z"/>
    </svg>` : `<svg class="pc-backdrop" viewBox="0 0 640 340" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path class="pc-wall" d="M0 0h640v340H0z"/>
      <path class="pc-floor" d="M0 227h640v113H0z"/>
      <path class="pc-wood" d="M0 226h640M0 258h640M0 299h640M85 227l-31 31m117 0-23 41m390-72 38 31m-109 0 19 41m-123 0 8 41"/>
      <path fill="#20191c" d="M75 41h151v123H75z"/>
      <path class="pc-window" d="M83 48h135v108H83z"/>
      <circle class="pc-sun" cx="178" cy="74" r="14"/>
      <path class="pc-hills" d="M83 123l36-35 33 32 29-20 37 26v30H83z"/>
      <path class="pc-window-frame" d="M150 48v108M83 105h135"/>
      <path fill="#795c54" d="M69 155h163v8H69z"/>
      <path fill="#21191b" d="M438 81h68v78h-68z"/>
      <path fill="#b08b73" d="M442 85h60v70h-60z"/>
      <path fill="#775044" d="m451 116 21-14 21 14v24h-16v-14h-10v14h-16z"/>
      <ellipse fill="#241a1e" fill-opacity=".52" cx="319" cy="289" rx="131" ry="25"/>
      <ellipse fill="#805354" cx="319" cy="284" rx="131" ry="25"/>
      <ellipse fill="none" stroke="#ab7470" stroke-width="2" cx="319" cy="284" rx="113" ry="18"/>
    </svg>`;
  }

  function scene(p, {room = false, trip = false} = {}) {
    const [time, timeLabel] = lighting();
    const equipped = {...p.room?.equipped};
    if (room && previewItem) equipped[previewItem.slot] = previewItem.id;
    const pose = !trip && p.sleeping ? 'sleep' : !trip && (p.needs_care || p.mood < 45) ? 'sad' : 'happy';
    const showPet = !p.expedition_until || trip || (room && previewItem?.slot === 'accessory');
    const prop = slot => equipped[slot]
      ? '<img class="pc-prop pc-' + slot + '" src="' + artPath(esc(equipped[slot])) + '" alt="" aria-hidden="true">'
      : '';
    return `<div class="pc-scene ${trip ? 'pc-outdoors' : ''}" data-pet-light="${time}" data-pet-pose="${pose}" data-pet-away="${!showPet}">
      ${backdrop(trip)}
      <div class="pc-world" aria-hidden="true">
        ${trip ? '' : prop('decor') + prop('furniture')}
        ${showPet ? `<div class="pc-character"><div class="pc-body">
          ${species.has(p.species) ? `<img width="240" height="240" decoding="async" src="/pet-art/original/${p.species}.webp" alt="">` : `<span class="pc-pet-emoji">${esc(p.emoji)}</span>`}
          ${trip ? '' : prop('accessory')}
        </div></div>` : ''}
      </div>
      <span class="pc-scene-tag">${trip ? icon('trip') + L('Лесная тропа', 'Woodland trail') : icon('room') + timeLabel}</span>
      ${showPet && pose === 'sleep' ? '<span class="pc-sleep" aria-hidden="true">z Z</span>' : ''}
      ${showPet ? '' : `<div class="pc-scene-empty">${icon('trip')}<span>${L('Питомец в походе', 'Your pet is away')}</span></div>`}
    </div>`;
  }

  function quick(iconKey, attrs, label, detail, disabled = false) {
    return `<button type="button" class="pc-quick" ${attrs}${disabled ? ' disabled' : ''}>${icon(iconKey)}<strong>${label}</strong><small>${detail}</small></button>`;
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

  function carePanel(p) {
    const items = Object.fromEntries((data.products || []).map(item => [item.sku, item]));
    function supply(kind, stat, units, sku, label) {
      if (p.enabled && stat < 100 && !units && items[sku]?.buyable) {
        return quick(kind, 'data-product="' + sku + '"', label, icon('cookie') + ' ' + number(items[sku].price));
      }
      const detail = stat === 100 ? L('100% · полный запас', '100% · full')
        : units ? number(units) + L(' порц.', ' servings') : L('Нет припасов', 'Out of supplies');
      return quick(kind, 'data-pet-action="' + kind + '"', label, detail, !p.enabled || !closeToFull(stat, units));
    }
    const away = !!p.expedition_until;
    const bulk = p.enabled && (closeToFull(p.hunger, p.food_units) || closeToFull(p.thirst, p.water_units));
    return `<div class="pc-home">
      <section class="pc-main">
        <div class="pc-identity"><div><p>${esc(NoraI18n.t(p.species_label))} <span>·</span> ${L('Уровень', 'Level')} ${p.development.level}</p>
          <h1>${NoraPrefix(p.prefix)}${esc(p.name)}</h1></div>
          <button type="button" class="pc-rename text-btn" id="rename-pet" ${p.enabled && !p.needs_care ? '' : 'disabled'}>${L('Имя', 'Name')}</button></div>
        ${scene(p)}
        <div class="pc-needs">
          <div class="pc-feeling" role="status"><i></i>${!p.enabled ? L('Питомцы временно отключены', 'Pets are temporarily disabled') : feeling(p)}</div>
          <div class="pc-meters">${meter(L('Сытость', 'Food'), p.hunger, 'hunger')}${meter(L('Вода', 'Water'), p.thirst, 'thirst')}${meter(L('Настроение', 'Mood'), p.mood, 'mood')}</div>
        </div>
      </section>
      <section class="pc-card pc-care"><div class="pc-heading"><h2>${L('Уход', 'Care')}</h2><button class="text-btn" data-open-pet-shop>${L('Магазин', 'Shop')}</button></div>
        <div class="pc-actions">
          ${supply('food', p.hunger, p.food_units, 'pet_meal', L('Покормить', 'Feed'))}
          ${supply('water', p.thirst, p.water_units, 'pet_drink', L('Напоить', 'Give water'))}
          ${quick('heart', 'data-play-with-pet', L('Погладить', 'Pet'), p.mood >= 100 ? L('Счастлив', 'Happy') : L('В игре ↗', 'In game ↗'), !p.enabled || away || p.needs_care || p.mood >= 100)}
        </div>
        <button type="button" class="pc-cta pc-bulk" data-pet-action="all" ${bulk ? '' : 'disabled'}>${icon('heart')}${L('Позаботиться обо всём', 'Take care of everything')}</button>
        <p class="pc-hint">${L('Использует еду и воду из запасов. Погладить питомца можно в игре.', 'Uses food and water from your supplies. Pet your companion in the game.')}</p>
        ${bonus(p)}
      </section><section class="pc-card pc-links" aria-label="${L('Возможности питомца', 'Pet activities')}">
        ${quick('spark', 'data-pet-tab="abilities"', L('Способности', 'Abilities'), icon('arrow'))}
        ${quick('trip', 'data-pet-tab="trips"', L('Походы', 'Expeditions'), (away ? L('В пути', 'Away') : '') + icon('arrow'))}
      </section></div>`;
  }

  function roomPanel(p) {
    const room = p.room;
    if (!room) return '<p>' + L('Комната загружается…', 'Loading the room…') + '</p>';
    const slotNames = {furniture: L('Мебель', 'Furniture'), decor: L('Декор', 'Decor'), accessory: L('Аксессуары', 'Accessories')};
    const name = i => esc(NoraI18n.language === 'en' ? i.en : i.label);
    return `<div class="pc-room">
      <section class="pc-main"><div class="pc-identity"><div><p>${L('У питомца дома', 'At home')}</p><h1>${L('Комната', 'Room')}</h1></div></div>
        ${scene(p, {room: true})}
        ${previewItem ? `<div class="pc-preview"><div><small>${L('Предпросмотр', 'Preview')}</small><strong>${name(previewItem)}</strong></div>
          <button type="button" class="text-btn" data-pet-preview-clear>${L('Закрыть', 'Close')}</button>
          ${p.enabled ? previewButton(previewItem, room.equipped[previewItem.slot] === previewItem.id) : ''}</div>` : ''}
      </section>
      <section class="pc-card"><div class="pc-heading"><h2>${L('Обстановка', 'Furnishings')}</h2></div>
        ${Object.entries(slotNames).map(([slot, label]) => `<section class="pc-category"><h3>${label}</h3>
          <div class="pc-items">${room.catalog.filter(i => i.slot === slot).map(i => `<button type="button" class="pc-item" data-pet-preview="${esc(i.id)}"
              aria-pressed="${previewItem?.id === i.id}">
            <img width="104" height="74" src="${artPath(esc(i.id))}" alt="" loading="lazy" decoding="async">
            <strong>${name(i)}</strong><small>${room.equipped[slot] === i.id ? L('На месте', 'Equipped') : i.owned ? L('Куплено', 'Owned') : icon('cookie') + number(i.price)}</small>
          </button>`).join('')}</div></section>`).join('')}
      </section></div>`;
  }

  function previewButton(item, equipped) {
    if (equipped) return `<button type="button" class="pc-cta" data-pet-room="remove">${L('Убрать', 'Remove')}</button>`;
    if (item.owned) return `<button type="button" class="pc-cta" data-pet-room="equip">${L('Поставить', 'Equip')}</button>`;
    return `<button type="button" class="pc-cta" data-pet-room="prepare">${L('Купить', 'Buy')} · ${number(item.price)} ${icon('cookie')}</button>`;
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
    return `<div class="pc-stack"><section class="pc-card"><div class="pc-heading"><h1>${L('Способности', 'Abilities')}</h1></div>
      <div class="pc-abilities">${abilities.map(([glyph, code, label, detail, level]) => {
        const blocked = !p.enabled ? L('Питомцы временно отключены', 'Pets are temporarily disabled')
          : d.level < level ? L('Откроется на этапе ', 'Unlocks at stage ') + (level === 2 ? d.rules.ai_stage : d.rules.video_stage)
          : p.expedition_until ? L('Питомец в походе', 'Your pet is away')
          : p.needs_care ? L('Сытость и вода от ', 'Food and water at least ') + p.min_needs + '%' : (reasons[p.ability_status?.[code]] || '');
        return `<article class="pc-ability"><span class="pc-emblem">${icon(glyph)}</span><div><h2>${label}</h2><p>${detail}</p>
          <small data-open="${!blocked}">${blocked || L('Доступно', 'Available')}</small></div>
          <button type="button" class="text-btn" data-pet-${blocked ? 'help' : 'launch'}="${code}">${blocked ? L('Условия', 'Details') : L('Открыть', 'Open')}</button></article>`;
      }).join('')}</div></section><section class="pc-card"><div class="pc-heading">${section(L('Уровни питомца', 'Pet levels'), 'levels')}</div>${levelCards(d)}</section></div>`;
  }

  function developmentPanel(p) {
    const d = p.development;
    const next = d.stages[d.stage];
    const saved = d.stages.filter(s => s.status === 'available');
    const milestones = d.milestones.map(n => Math.min(n, d.messages) + '/' + n).join(' · ');
    return `<div class="pc-stack"><section class="pc-card"><div class="pc-heading"><h1>${L('Развитие', 'Progress')}</h1>${question('xp', 'XP')}</div>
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
    const away = !!p.expedition_until;
    const hours = p.development.rules.expedition_hours;
    const history = p.history || [];
    return `<div class="pc-room">
      <section class="pc-main"><div class="pc-identity"><div><p>${L('Путешествия', 'Travel')}</p><h1>${L('Походы', 'Expeditions')}</h1></div>${question('expedition', L('Правила похода', 'Expedition rules'))}</div>
        ${scene(p, {trip: true})}
        <div class="pc-trip-action"><div><strong>${feeling(p)}</strong><p>${away ? `<time data-pet-trip-until="${esc(p.expedition_until)}">${L('В пути', 'On the trail')}</time>`
          : hours + L(' ч · сытость и вода от ', ' h · food and water at least ') + p.min_needs + '%'}</p></div>
          <button type="button" class="pc-cta" ${away ? 'data-pet-early-return' : 'data-pet-action="expedition"'} ${away || (p.enabled && !p.needs_care) ? '' : 'disabled'}>${away ? L('Вернуть досрочно', 'Return early') : L('Отправить в поход', 'Start a trip')}</button></div>
      </section>
      <section class="pc-card"><div class="pc-heading"><h2>${L('Находки', 'Finds')}</h2></div>
        ${p.last_find && !history.length ? `<p class="pc-hint">${L('Последняя находка · ', 'Last find · ')}${esc(NoraI18n.server(p.last_find))}</p>` : ''}
        <p class="pc-hint">${L('За поход можно найти от 1 до 10 печенек. Настроение при отправлении влияет на находку.', 'Find 1–10 cookies on a trip. Your pet’s mood at departure affects the result.')}</p>
        <h3>${L('История походов', 'Expedition history')}</h3>
        ${history.length ? `<ul class="pc-history">${history.map(trip => `<li><span class="pc-emblem">${icon(trip.amount ? 'cookie' : 'trip')}</span><div><strong>
            ${trip.returned_early ? L('Вернулся досрочно', 'Returned early') : trip.amount ? '+' + number(trip.amount) + L(' печенек', ' cookies')
              : trip.label ? esc(NoraI18n.server(trip.label)) : L('Без находки', 'No find')}</strong>
            <time datetime="${esc(trip.finished_at)}">${esc(new Date(trip.finished_at).toLocaleString(NoraI18n.locale, {dateStyle:'medium',timeStyle:'short'}))}</time></div></li>`).join('')}</ul>`
          : `<p class="pc-hint">${L('История пока пуста.', 'No expeditions recorded yet.')}</p>`}
      </section></div>`;
  }

  const panels = {care: carePanel, room: roomPanel, abilities: abilitiesPanel, development: developmentPanel, trips: tripPanel};
  const tabs = [
    ['care', 'home', 'Питомец', 'Pet'], ['room', 'room', 'Комната', 'Room'], ['abilities', 'spark', 'Способности', 'Abilities'],
    ['development', 'progress', 'Развитие', 'Progress'], ['trips', 'trip', 'Походы', 'Trips'],
  ];

  const topTabs = tabs.filter(([key]) => !['abilities', 'trips'].includes(key));
  const topTab = () => ['abilities', 'trips'].includes(selectedTab) ? 'care' : selectedTab;

  function screen() {
    const p = data.pet;
    if (!p) return `<h1>${L('Питомец', 'Pet')}</h1><section class="pc-card pc-empty"><span class="pc-emblem">${icon('home')}</span><h2>
      ${L('Здесь будет жить твой питомец', 'Your pet will live here')}</h2><button class="primary" data-open-pet-shop>${L('Выбрать питомца', 'Choose a pet')}</button></section>`;
    if (!p.development) return '<h1>' + L('Питомец', 'Pet') + '</h1><p>' + L('Обновляем данные питомца…', 'Loading your pet…') + '</p>';
    previewItem = p.room?.catalog.find(item => item.id === previewItem?.id) || null;
    trackStage(p);
    queueMicrotask(() => { clock(); observeScene(); playReaction(); });
    return `<div class="pc">
      <div class="pc-tabs" role="group" aria-label="${L('Разделы питомца', 'Pet sections')}">${topTabs.map(([key, glyph, ru, en]) =>
        `<button type="button" data-pet-tab="${key}" aria-pressed="${topTab() === key}">${icon(glyph)}<span>${L(ru, en)}</span></button>`).join('')}</div>
      <div class="pc-panel">${panels[selectedTab](p)}</div>
      <button class="text-btn pc-guide" data-pet-help="all">${L('Справка о питомце', 'Pet handbook')}</button>
    </div>`;
  }

  function refreshPanel(p) {
    const panel = document.querySelector('.pc-panel');
    if (!panel) return;
    panel.innerHTML = panels[selectedTab](p);
    observeScene();
    clock();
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

  async function roomAction(action, button) {
    if (preparingRoom || busy || !previewItem) return;
    const item = previewItem;
    if (action !== 'prepare') {
      await perform('pet/room', {action, item: item.id, slot: item.slot}, button);
      return;
    }
    preparingRoom = true;
    button.disabled = true;
    try {
      const quote = await api('pet/room', {action, item: item.id});
      if (!button.isConnected || selectedTab !== 'room' || previewItem?.id !== item.id) return;
      sheet(`<div class="pc-confirm">${sheetHead(L('Подтвердить покупку', 'Confirm purchase'))}<img width="160" height="100" src="${artPath(esc(item.id))}" alt="">
        <p>${esc(NoraI18n.language === 'en' ? item.en : quote.label)}</p>
        <p class="pc-price">${icon('cookie')}${number(quote.price)}</p><button type="button" class="primary" id="pay">${L('Купить за печеньки', 'Pay with cookies')}</button></div>`);
      $('#pay').onclick = () => perform('pet/room', {action: 'buy', token: quote.token});
    } catch (e) {
      toast(e.message);
    } finally {
      button.disabled = false;
      preparingRoom = false;
    }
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
    const sceneEl = root.querySelector('[data-pet-light]');
    if (sceneEl) {
      const [time, label] = lighting();
      if (sceneEl.dataset.petLight !== time) {
        sceneEl.dataset.petLight = time;
        const bounds = sceneEl.getBoundingClientRect();
        if (bounds.bottom > 0 && bounds.top < innerHeight && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          sceneEl.animate([{opacity: .8}, {opacity: 1}], {duration: 380});
        }
        if (!sceneEl.classList.contains('pc-outdoors')) sceneEl.querySelector('.pc-scene-tag').innerHTML = icon('room') + label;
      }
    }
    const trip = root.querySelector('[data-pet-trip-until]');
    if (!trip) return;
    const until = Date.parse(trip.dataset.petTripUntil);
    const minutes = Math.max(0, Math.ceil((until - Date.now()) / 60000));
    trip.textContent = minutes
      ? L('Осталось ', 'Remaining ') + Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0')
      : L('Возвращается…', 'Returning…');
    if (!minutes && !refreshingTrip) {
      refreshingTrip = true;
      setTimeout(async () => {
        try {
          if (selectedTab === 'trips' && document.querySelector('#app [data-pet-trip-until]')) await refresh();
        } finally {
          refreshingTrip = false;
        }
      }, 1000);
    }
  }

  let sceneObserver;
  function observeScene() {
    sceneObserver?.disconnect();
    const scene = document.querySelector('#app[data-screen="pet"] .pc-scene');
    if (!scene || !window.IntersectionObserver) return;
    sceneObserver ||= new IntersectionObserver(entries => {
      for (const entry of entries) entry.target.dataset.petVisible = String(entry.isIntersecting);
    });
    sceneObserver.observe(scene);
  }

  function playReaction() {
    const character = document.querySelector('#app .pc-character');
    if (!character?.animate || document.hidden || !reaction || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const p = data.pet;
    if (reaction.pet !== p.created_at || Date.now() - reaction.at > 7000) {
      reaction = null;
      return;
    }
    if (!['hunger', 'thirst', 'mood'].some(stat => p[stat] > reaction[stat])) return;
    reaction = null;
    const rect = character.getBoundingClientRect();
    if (rect.bottom <= 0 || rect.top >= innerHeight) return;
    character.animate([
      {transform: 'translateY(0) scale(1)'},
      {transform: 'translateY(-15px) scale(.98,1.04)', offset: .37},
      {transform: 'translateY(0) scale(1.035,.96)', offset: .76},
      {transform: 'translateY(0) scale(1)'},
    ], {duration: 500, easing: 'ease-out'});
  }

  document.addEventListener('click', event => {
    const button = event.target.closest?.('button');
    const p = data?.pet;
    if (!button || !p?.development) return;
    if (tabs.some(([key]) => key === button.dataset.petTab)) {
      selectedTab = button.dataset.petTab;
      previewItem = null;
      const root = button.closest('.pc');
      if (!root) return;
      root.querySelectorAll('.pc-tabs [data-pet-tab]').forEach(el => {
        el.setAttribute('aria-pressed', String(el.dataset.petTab === topTab()));
      });
      refreshPanel(p);
      if (!button.closest('.pc-tabs')) {
        const heading = root.querySelector('.pc-panel h1');
        heading?.setAttribute('tabindex', '-1');
        heading?.focus();
      }
      return;
    }
    if (button.dataset.petPreview || button.hasAttribute('data-pet-preview-clear')) {
      const previous = previewItem?.id;
      previewItem = p.room?.catalog.find(item => item.id === button.dataset.petPreview) || null;
      refreshPanel(p);
      if (previewItem) {
        document.querySelector('#app .pc-room .pc-main')?.scrollIntoView({block: 'start'});
        document.querySelector('#app [data-pet-preview-clear]')?.focus({preventScroll: true});
      } else {
        const card = [...document.querySelectorAll('#app [data-pet-preview]')].find(el => el.dataset.petPreview === previous);
        card?.focus();
      }
      return;
    }
    if (button.dataset.petRoom) {
      void roomAction(button.dataset.petRoom, button);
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
    if (['all', 'food', 'water'].includes(button.dataset.petAction) || button.dataset.petAction?.startsWith('reward:')) {
      const {created_at, hunger, thirst, mood} = p;
      reaction = {pet: created_at, at: Date.now(), hunger, thirst, mood};
    }
  });
  document.addEventListener('visibilitychange', () => {
    document.documentElement.classList.toggle('pc-page-hidden', document.hidden);
    clock();
  });
  setInterval(clock, 15000);
  return {screen};
})();
