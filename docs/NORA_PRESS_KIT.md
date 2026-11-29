# НОРА · NORA

Telegram Mini App для игр и общения.

- [Значок 512×512](nora-press/nora-icon.png) · [Обложка RU](nora-press/nora-cover-ru.jpg) · [Cover EN](nora-press/nora-cover-en.jpg)
- Скриншоты RU · [Главная](nora-press/nora-home-ru.png) · [Редактор персонажа](nora-press/nora-avatar-ru.png) · [Игровое пространство](nora-press/nora-world-ru.png)
- Screenshots EN · [Home](nora-press/nora-home-en.png) · [Avatar editor](nora-press/nora-avatar-en.png) · [Game world](nora-press/nora-world-en.png)

На скриншотах настоящего интерфейса показаны тестовые профили.

## Карточки для каталогов

- **Название на русском** — НОРА
- **Название на английском** — NORA
- **Бот** — `@nora_community_bot`
- **Категории** — игры, общение / Games, Social
- **Короткий текст** — Играй с друзьями, заботься о питомце и находи своих прямо в Telegram.
- **Short description** — Games, virtual pets and friends inside Telegram.

### Описание на русском

НОРА — Telegram Mini App для игр и общения. Сыграй в Дурака или Морской бой, заведи виртуального питомца и добавляй друзей. Открой Нору через бота и заполни профиль, чтобы играть и общаться. Английский доступен в Mini App.

### English description

NORA is a Telegram Mini App for games and friends. Play Durak or Battleship, care for a virtual pet, create a profile, and discover community events. Open the bot, tap Start and complete your profile to unlock games and social features. You can switch the Mini App to English. A separate application is required to join the private community chat.

### Полное описание на русском

В Норе есть чем заняться вместе. Собери друзей на партию в Дурака или Морской бой, а между играми позаботься о виртуальном питомце. В Mini App можно оформить свой профиль, добавлять друзей и смотреть события сообщества, оставаясь в Telegram.

Чтобы начать, открой бота, нажми «Старт», затем «Открыть Нору». Заполни профиль, чтобы стали доступны игры и общение. У закрытого чата сообщества свой вход по заявке. В Mini App можно переключить язык на английский.

### Full English description

NORA is a place to hang out in Telegram. Get your friends together for a round of Durak or Battleship, then check in on your virtual pet. Create a profile, add friends, and see what's coming up in your community, all inside the Mini App.

Open the NORA bot, tap Start, then open the Mini App. Complete your profile to unlock games and social features. You can choose English in the Mini App. If you'd also like to join the private community chat, there's a separate application for that.

## Product Hunt

**Tagline** — Games, pets and friends inside Telegram

**Description**

Play Durak or Battleship, care for a virtual pet, and find community events in a Telegram Mini App. Start the bot and complete your profile to unlock games and social features. English is available in the Mini App.

**First comment**

Hi Product Hunt! We built NORA to give a Telegram group a place to do things together. You can bring a friend to the game lobby for Durak or Battleship, or drop in later to check on your virtual pet. Profiles, friends, and events all live in the same Mini App.

You can open the app as soon as you tap Start in the bot. Complete your profile to unlock games and social features, and switch to English inside the app if you prefer. There's a separate application for the private community chat.

If you try it with a friend, we'd love to know where you expected to find the invite button and how easy it was to get into the same game. [Open NORA in Telegram](https://t.me/nora_community_bot?start=src_producthunt).

## VC.ru · Разработка

### Как устроена Нора — мини-приложение для Telegram-сообщества с играми и питомцами

В Telegram легко позвать друзей на игру. Дальше разговор распадается на несколько сообщений: во что играем, кто уже зашёл, где ссылка и кто создаёт комнату. В Норе мы собрали этот путь в одном приложении. Из списка игр можно открыть лобби Дурака или Морского боя, а после партии вернуться к друзьям, питомцу или событиям сообщества.

У бота и Mini App общий сервер и общие профили. Бот ведёт диалог и открывает приложение, а интерфейс Mini App показывает те же данные через API. Это позволяет, например, держать игровое приглашение в Telegram и в уведомлениях приложения. Если человек пропустил Telegram-сообщение, он всё ещё может найти приглашение в Норе.

У игровых комнат своя задача. В Дураке ход проверяется на сервере, и каждый игрок получает только те карты и действия, которые может видеть. Когда кто-то ходит, сервер отправляет остальным обновлённое состояние стола. После сворачивания Telegram приложение подхватывает актуальное состояние при возвращении. Для карточной игры это заметнее любой анимации: можно отвлечься на входящее сообщение и вернуться за стол.

У Норы тёмный интерфейс, пиксельные заголовки и отдельные обложки разделов. Для тех, кто хочет сменить оформление, есть темы. Игры и питомец вынесены в отдельные плитки, чтобы после входа было видно, куда можно пойти с друзьями и чем заняться самому.

Открыть Mini App можно сразу через бота. Игры и социальные функции доступны после заполнения профиля. В закрытый чат сообщества можно подать отдельную заявку. Хочется узнать, на каком шаге теряется больше всего ясности у нового человека: при заполнении профиля, выборе игры или входе в комнату друга? Если попробуете, расскажите, где пришлось остановиться и искать следующую кнопку. [Открыть Нору в Telegram](https://t.me/nora_community_bot?start=src_vc).

## DTF · Инди

### Дурак и Морской бой в Норе — ищем пары для короткого плейтеста

Всем привет! Делаем Нору, мини-приложение в Telegram, где можно сыграть с друзьями и завести виртуального питомца. Сейчас хотим посмотреть, как два человека впервые находят одну комнату и начинают партию в Морской бой.

Если есть друг, с которым вы иногда играете в настолки, попробуйте вдвоём. Откройте бота, нажмите «Старт» и заполните профиль в Mini App. Дальше один из вас создаёт комнату в Морском бое, а второй пытается найти её через список или приглашение. Если вы пришли один, в Морском бое есть партия против бота.

Полезнее всего один конкретный момент, где что-то пошло не по плану. По названию и значку комнаты было понятно, куда нажимать? Приглашение открыло нужное место? После второго хода уже разобрались, чей сейчас ход? Если что-то пришлось объяснять голосом второму игроку, напишите именно это в комментариях. [Открыть Нору в Telegram](https://t.me/nora_community_bot?start=src_dtf).

## Product Radar · #мойпродукт

**НОРА**

Telegram Mini App для небольших сообществ. В Норе можно собраться на игру, добавить друзей, ухаживать за питомцем и смотреть события сообщества.

Для компаний друзей и участников Telegram-сообществ, которым хочется вместе проводить время в мессенджере.

- Дурак и Морской бой с комнатами для друзей.
- Свой профиль, друзья и события сообщества.
- Виртуальный питомец, за которым можно ухаживать.

После «Старта» в боте появится кнопка Mini App, а игры станут доступны после заполнения профиля. Если вы запускаете сообщества, что в Норе первым стало бы поводом позвать друга? [Попробовать Нору](https://t.me/nora_community_bot?start=src_productradar_chat).

#мойпродукт

## Короткие сообщения для тематических сообществ

### GameDev с Гришаковым · запрос на плейтест

Привет! Делаем Нору, Telegram Mini App с играми для друзей. Ищем пару человек для короткого плейтеста Морского боя. Хотим проверить путь от запуска бота до первого хода: понятно ли, как заполнить профиль, найти приглашение и попасть в комнату друга. Если застрянете, напишите, что видели на экране и куда хотели нажать. [Попробовать Нору](https://t.me/nora_community_bot?start=src_gamedevvplus).

### BotList Chat · bot feedback

Hi! We're building NORA, a Telegram Mini App for playing Durak or Battleship with friends, taking care of a virtual pet, and keeping up with community events. Tap Start in the bot, open the Mini App, and complete your profile to play. You can switch to English in the app. If you try it, we'd love to hear whether the path from the bot to the first game makes sense. [Try NORA](https://t.me/nora_community_bot?start=src_botlistchat).

## Ссылки для карточек

| Площадка | Ссылка на запуск |
| --- | --- |
| TG.app | [Открыть Нору](https://t.me/nora_community_bot?start=src_tgapp) |
| FindMini.app | [Открыть Нору](https://t.me/nora_community_bot?start=src_findmini) |
| AllTelegram | [Открыть Нору](https://t.me/nora_community_bot?start=src_alltelegram) |
| TGHOT | [Открыть Нору](https://t.me/nora_community_bot?start=src_tghot) |
| TG.bot | [Открыть Нору](https://t.me/nora_community_bot?start=src_tgbot) |
| Product Radar | [Открыть Нору](https://t.me/nora_community_bot?start=src_productradar) |
| Product Hunt | [Открыть Нору](https://t.me/nora_community_bot?start=src_producthunt) |
| VC.ru | [Открыть Нору](https://t.me/nora_community_bot?start=src_vc) |
| DTF | [Открыть Нору](https://t.me/nora_community_bot?start=src_dtf) |
