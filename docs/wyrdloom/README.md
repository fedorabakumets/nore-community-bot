# Wyrdloom в Норе

Оригинал: https://github.com/Ryvos/wyrdloom, ревизия `6f8b1f47675f68d7e79c1446ff31bd19b3009261`, MIT.
Исходная адаптация: `nora-adaptation.patch`. Для воспроизводимой сборки
из Node 24 применить этот патч к указанному коммиту, скопировать
`package-lock.json` в корень Wyrdloom и запустить:

    npm ci --no-audit --no-fund
    VITE_DEPLOY_BASE=/wyrdloom-v1/ npm run build

Копировать только содержимое dist в community_bot/web/wyrdloom-v1;
сохранять NOTICE.txt, LICENSE.txt и DEPENDENCIES.txt. Без исходных карт.
Движок загружается только с открытием игры. Данные Wyrdloom остаются в
браузерной IndexedDB, без синхронизации, выплат и доступа к кошельку Норы.
Управление: тап по клетке / противнику / добыче, экранное меню и панель навыков.
