import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const base = new URL(process.env.DURAK_TEST_URL || 'http://127.0.0.1:18761');
assert.equal(base.hostname, '127.0.0.1', 'Run against the isolated Mini App fixture');
const browser = await chromium.launch({executablePath: process.env.CHROMIUM_EXECUTABLE || undefined});
try {
  const page = await browser.newPage({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});
  await page.route('**/fixture-telegram.js?*', async route => {
    const response = await route.fetch();
    const bridge = `window.haptics = [];
      window.Telegram.WebApp.isVersionAtLeast = () => true;
      window.Telegram.WebApp.HapticFeedback = {
        selectionChanged: () => haptics.push('selection'),
        impactOccurred: kind => haptics.push(kind),
        notificationOccurred: kind => haptics.push(kind),
      };`;
    await route.fulfill({response, body: await response.text() + bridge});
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  const touch = await page.context().newCDPSession(page);
  async function swipe({x=8, y=240, dx=155, dy=0, cancel=false, slow=false, cue=false} = {}) {
    const send = (type, touchPoints) => touch.send('Input.dispatchTouchEvent', {type, touchPoints});
    await send('touchStart', [{x, y}]);
    for (let step=1; step<=5; step++) {
      await send('touchMove', [{x: x+dx*step/5, y: y+dy*step/5}]);
      if (slow) await page.waitForTimeout(80);
    }
    if (cue) assert.equal(await page.locator('.nora-edge-back-cue').count(), 1);
    await send(cancel ? 'touchCancel' : 'touchEnd', []);
    if (cue) assert.equal(await page.locator('.nora-edge-back-cue').count(), 0);
  }
  async function screen(view) {
    await page.locator('#app[data-screen="'+view+'"]').waitFor({state:'visible'});
  }
  await page.goto(new URL('/?player=2&view=lk', base).href);
  await screen('lk');
  await page.locator('#nora-intro').waitFor({state:'hidden'});

  await page.evaluate(() => goToTab('wallet'));
  await screen('wallet');
  await swipe({dx: 36, slow: true, cue: true});
  assert.equal(await page.locator('#app').getAttribute('data-screen'), 'wallet');
  await swipe({dx: 24, dy: 110});
  await page.waitForTimeout(380); // Let Chromium release native scroll latching.
  assert.equal(await page.locator('#app').getAttribute('data-screen'), 'wallet');
  await swipe({cancel: true, cue: true});
  assert.equal(await page.locator('#app').getAttribute('data-screen'), 'wallet');
  await swipe({cue: true});
  await screen('lk');
  assert.equal(await page.evaluate(() => haptics.at(-1)), 'soft');

  await page.evaluate(() => goToTab('pet'));
  await screen('pet');
  await swipe();
  await screen('lk');

  await page.evaluate(() => goToTab('shop'));
  await page.evaluate(() => NoraShop.openCategory(data.categories[0].id));
  await swipe();
  assert.equal(new URL(page.url()).searchParams.has('category'), false);
  await swipe();
  await screen('community');

  await page.evaluate(() => {
    sheet('<h2>Проверка</h2><button>Готово</button>');
    const extra = document.body.appendChild(document.createElement('dialog'));
    extra.id = 'test-extra';
    extra.innerHTML = '<button>Закрыть</button>';
    extra.showModal();
  });
  await swipe({cue: true});
  assert.equal(await page.locator('#test-extra').evaluate(el => el.open), false);
  assert.equal(await page.locator('#sheet').evaluate(el => el.open), true);
  await swipe({cue: true});
  assert.equal(await page.locator('#sheet').evaluate(el => el.open), false);

  await page.evaluate(() => {
    sheet('<details><summary>Выбор</summary></details><button id="pay">Подтвердить</button>');
    $('#pay').onclick = () => perform('fixture-confirm', {});
  });
  let purchaseAllowed = false;
  await page.route('**/api/fixture-confirm', route => route.fulfill(purchaseAllowed
    ? {json: {message: 'Готово'}} : {status: 400, json: {error: 'Не удалось'}}));
  await page.locator('#sheet summary').tap();
  assert.equal(await page.evaluate(() => haptics.at(-1)), 'selection');
  await page.waitForTimeout(70);
  await page.locator('#pay').tap();
  await page.waitForFunction(() => haptics.at(-1) === 'error');
  assert.deepEqual(await page.evaluate(() => haptics.slice(-2)), ['medium', 'error']);
  purchaseAllowed = true;
  await page.waitForTimeout(70);
  await page.locator('#pay').tap();
  await page.waitForFunction(() => haptics.at(-1) === 'success');
  assert.deepEqual(await page.evaluate(() => haptics.slice(-2)), ['medium', 'success']);

  await page.evaluate(() => goToTab('durak'));
  await screen('durak');
  await swipe();
  assert.equal(await page.locator('#game-exit').evaluate(el => el.open), false);
  assert.equal(await page.locator('#app').getAttribute('data-screen'), 'durak');
  await page.evaluate(() => tg.BackButton.click());
  await page.locator('#game-exit[open]').waitFor();
  await page.locator('#game-exit-stay').click();
  assert.equal(await page.locator('#app').getAttribute('data-screen'), 'durak');

  await page.goto(new URL('/?player=2&view=games', base).href);
  await screen('games');
  await page.locator('#nora-intro').waitFor({state:'hidden'});
  await page.locator('[data-open-chess]').first().click();
  await page.locator('dialog.nch[open]').waitFor();
  await swipe();
  assert.equal(await page.locator('dialog.nch[open]').count(), 1);
  assert.equal(await page.locator('.nora-edge-back-cue').count(), 0);
  await page.locator('.nch [data-do="local"]').tap();
  const square = name => page.locator('.nch-board [data-square="' + name + '"]').first();
  await square('e2').waitFor();
  const from = await square('e2').boundingBox(), to = await square('e4').boundingBox();
  await swipe({x: from.x + from.width/2, y: from.y + from.height/2, dx: to.x - from.x, dy: to.y - from.y});
  await page.locator('.nch-history').getByText('e4', {exact: false}).first().waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS edge back, cancellation, nested dialogs, Telegram haptic and game protection');
} finally {
  await browser.close();
}
