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
  const backLayer = page.locator('.nora-swipe-viewport[data-back], .nora-back-dialog, .music-wave-back-active, .nora-player-back-preview');
  async function swipe({x=8, y=240, dx=155, dy=0, cancel=false, slow=false, reveal, modal, wavePreview=false, playerPreview, communityPreview=false, tabPreview} = {}) {
    await page.locator('.nora-swipe-viewport[data-opening]').waitFor({state:'detached'});
    const send = (type, touchPoints) => touch.send('Input.dispatchTouchEvent', {type, touchPoints});
    await send('touchStart', [{x, y}]);
    for (let step=1; step<=5; step++) {
      await send('touchMove', [{x: x+dx*step/5, y: y+dy*step/5}]);
      if (slow) await page.waitForTimeout(80);
    }
    if (reveal) {
      const destination = page.locator('.nora-swipe-viewport[data-back] > main[data-screen="' + reveal + '"]');
      await destination.waitFor();
      assert.equal(await destination.locator('xpath=..').evaluate(el => el.inert), true);
      assert.ok(await destination.locator(':scope > *').count(), 'A real destination is drawn during the drag');
      assert.equal(await page.locator('#app').evaluate(el => el.classList.contains('nora-back-outgoing')), true);
      assert.ok(await page.locator('#app').evaluate(el => new DOMMatrix(getComputedStyle(el).transform).m41 > 0));
    }
    if (modal) {
      await page.locator(modal + '.nora-back-dialog').waitFor();
      assert.equal(await page.locator(modal).evaluate(el => el.open), true, 'Keep the dialog alive until release');
    }
    if (wavePreview) {
      const overview = page.locator('.music-wave-back-active > .music-library-overview');
      await overview.locator('[data-music-tab=home][aria-pressed=true]').waitFor();
      assert.equal(await overview.evaluate(el => el.inert), true);
      assert.equal(await page.locator('.nora-back-dialog').count(), 0, 'Swipe within the music dialog');
      await page.waitForFunction(() => {
        const front = document.querySelector('.music-wave-back-active > .music-wave-page');
        return front && new DOMMatrix(getComputedStyle(front).transform).m41 > 0;
      });
    }
    if (playerPreview) {
      const behind = page.locator('.nora-player-back-preview');
      await behind.locator(playerPreview).waitFor();
      assert.equal(await behind.evaluate(el=>el.inert), true);
      assert.equal(await page.locator('#nora-now-playing').isVisible(), true);
    }
    if (tabPreview) {
      await page.locator('.nora-swipe-viewport:not([data-back]) > main[data-screen="' + tabPreview + '"]').waitFor();
      assert.equal(await backLayer.count(), 0, 'Main tabs use the pager in both directions');
    }
    if (communityPreview) {
      const community = page.locator('#nora-swipe-preview[data-screen=community]');
      await community.locator('.community-launches').waitFor();
      assert.equal(await community.locator('.community-actions details.community-friends').count(), 1);
      assert.equal(await community.locator('h1').count(), 1);
    }
    await send(cancel ? 'touchCancel' : 'touchEnd', []);
    if (reveal || modal || wavePreview || playerPreview) await backLayer.waitFor({state:'detached'});
  }
  async function screen(view) {
    await page.locator('#app[data-screen="'+view+'"]').waitFor({state:'visible'});
  }
  await page.goto(new URL('/?player=2&view=lk', base).href);
  await screen('lk');
  await page.locator('#nora-intro').waitFor({state:'hidden'});

  const profileScroll = await page.evaluate(() => {
    window.scrollTo({top:120, behavior:'instant'});
    const position = scrollY;
    goToTab('wallet');
    return position;
  });
  await screen('wallet');
  const opening = page.locator('.nora-swipe-viewport[data-opening]');
  await opening.locator('[data-screen=lk]').waitFor();
  assert.equal(await opening.evaluate(el => el.inert), true);
  assert.ok(await page.locator('#app').evaluate(el => new DOMMatrix(getComputedStyle(el).transform).m41 > 0));
  await swipe({x: 180, dx: 36, slow: true, reveal: 'lk'});
  assert.equal(await page.locator('#app').getAttribute('data-screen'), 'wallet');
  await swipe({x: 180, dx: 24, dy: 110});
  await page.waitForTimeout(380); // Let Chromium release native scroll latching.
  assert.equal(await page.locator('#app').getAttribute('data-screen'), 'wallet');
  await swipe({cancel: true, reveal: 'lk'});
  assert.equal(await page.locator('#app').getAttribute('data-screen'), 'wallet');
  await swipe({x: 180, reveal: 'lk'});
  await screen('lk');
  assert.equal(await page.evaluate(() => scrollY), profileScroll);
  assert.equal(await page.evaluate(() => haptics.at(-1)), 'soft');

  await page.emulateMedia({reducedMotion:'reduce'});
  await page.evaluate(() => goToTab('wallet'));
  await swipe({x: 180});
  await screen('lk');
  assert.equal(await backLayer.count(), 0, 'Reduced motion still navigates without a moving layer');
  await page.emulateMedia({reducedMotion:'no-preference'});

  await page.evaluate(() => goToTab('pet'));
  await screen('pet');
  await swipe({x: 160, reveal:'lk'});
  await screen('lk');

  await page.evaluate(() => goToTab('shop'));
  await page.evaluate(() => NoraShop.openCategory(data.categories[0].id));
  await swipe({x: 170, reveal:'shop'});
  assert.equal(new URL(page.url()).searchParams.has('category'), false);
  await swipe({x: 170, reveal:'community'});
  await screen('community');
  await swipe({x: 120, y: 85, dx:185, tabPreview:'home'});
  await screen('home');
  await swipe({x: 310, y: 240, dx:-185, tabPreview:'community', communityPreview:true});
  await screen('community');
  await page.evaluate(() => goToTab('lk'));
  await swipe({x: 160, y: 240, dx:185, tabPreview:'community', communityPreview:true});
  await screen('community');
  await page.evaluate(() => goToTab('lk'));
  await swipe({x: 8, y: 210, reveal:'home'});
  await screen('home');
  await page.evaluate(() => goToTab('community'));

  await page.evaluate(() => {
    sheet('<h2>Проверка</h2><button>Готово</button>');
    const extra = document.body.appendChild(document.createElement('dialog'));
    extra.id = 'test-extra';
    extra.innerHTML = '<button>Закрыть</button>';
    extra.showModal();
  });
  await swipe({x: 185, modal:'#test-extra'});
  assert.equal(await page.locator('#test-extra').evaluate(el => el.open), false);
  assert.equal(await page.locator('#sheet').evaluate(el => el.open), true);
  await swipe({x: 175, modal:'#sheet'});
  assert.equal(await page.locator('#sheet').evaluate(el => el.open), false);

  const musicTracks = ['fixture-first', 'fixture-second'].map(id => ({
    id, revision:'one', title:id, artist:'Fixture', duration:30,
  }));
  // Silent PCM keeps the gesture test independent of streaming or catalog services.
  const silence = Buffer.alloc(44 + 30 * 8000);
  silence.write('RIFF', 0);
  silence.writeUInt32LE(silence.length - 8, 4);
  silence.write('WAVEfmt ', 8);
  silence.writeUInt32LE(16, 16);
  silence.writeUInt16LE(1, 20);
  silence.writeUInt16LE(1, 22);
  silence.writeUInt32LE(8000, 24);
  silence.writeUInt32LE(8000, 28);
  silence.writeUInt16LE(1, 32);
  silence.writeUInt16LE(8, 34);
  silence.write('data', 36);
  silence.writeUInt32LE(silence.length - 44, 40);
  silence.fill(128, 44);
  await page.route('**/api/music-library', route => route.fulfill({json:{tracks:musicTracks}}));
  await page.route('**/api/music-library/wave*', route => route.fulfill({json:{tracks:[],artists:[]}}));
  await page.route('**/api/music-library/fixture-*', route => route.fulfill(
    new URL(route.request().url()).searchParams.has('check') ? {status:204} : {body:silence,contentType:'audio/wav'},
  ));
  const library = page.locator('#music-library-profile');
  const wave = page.locator('[data-music-wave]');
  const fromCenter = async locator => locator.evaluate(el => {
    const r = el.getBoundingClientRect();
    return {x:r.x+r.width/2,y:r.y+r.height/2};
  });
  await page.evaluate(() => NoraProfileTrack.showLibrary());
  const libraryCenter = await fromCenter(library.locator('.profile-library-header h2'));
  await swipe({...libraryCenter, dx:-145});
  await library.locator('[data-music-tab=mine][aria-pressed=true]').waitFor();
  await swipe({...libraryCenter, modal:'#sheet'});
  await library.locator('[data-music-tab=home][aria-pressed=true]').waitFor();

  await library.locator('[data-track-toggle]').first().tap();
  await page.locator('#nora-mini-player [data-mini-open]').tap();
  const art = page.locator('.nora-now-playing-art');
  await art.waitFor();
  await page.waitForFunction(() => !document.querySelector('#sheet').getAnimations().length);
  await swipe({...await fromCenter(art), dx:-145});
  await page.locator('#nora-now-playing h2').getByText('fixture-second', {exact:true}).waitFor();
  await swipe({...await fromCenter(art), playerPreview:'[data-music-cards]', cancel:true});
  await swipe({...await fromCenter(art), dx:0, dy:28, slow:true, playerPreview:'[data-music-cards]'});
  assert.equal(await art.isVisible(), true);
  await swipe({...await fromCenter(art), dx:0, dy:150, playerPreview:'[data-music-cards]'});
  await library.waitFor();
  await page.locator('#nora-now-playing').waitFor({state:'detached'});

  const waveCard = library.locator('[data-music-go=wave]');
  await page.setViewportSize({width:390,height:630});
  await waveCard.tap();
  await wave.waitFor();
  await page.evaluate(() => NoraProfileTrack.openNowPlaying({animatePanel:false}));
  await swipe({...await fromCenter(art), dx:0, dy:120, playerPreview:'[data-music-wave]'});
  await wave.waitFor();
  assert.equal(await wave.locator('[data-wave-like]').isDisabled(), true);
  const waveScroll = await page.locator('#sheet-content').evaluate(el => {
    el.scrollTop = 90;
    return el.scrollTop;
  });
  assert.ok(waveScroll > 0, 'Exercise cancellation after scrolling the Wave');
  const orb = wave.locator('[data-wave-like]');
  await swipe({...await fromCenter(orb), dx:32, slow:true, wavePreview:true});
  assert.equal(await wave.isVisible(), true);
  assert.equal(await waveCard.isVisible(), false);
  assert.equal(await page.locator('#sheet-content').evaluate(el => el.scrollTop), waveScroll);
  await swipe({...await fromCenter(orb), wavePreview:true});
  await wave.waitFor({state:'hidden'});
  assert.equal(await page.locator('#sheet-content').evaluate(el => el.scrollTop), 0);
  await waveCard.tap();
  await page.locator('#sheet.native-profile-back [data-wave-back]').tap();
  await wave.waitFor({state:'hidden'});
  assert.equal(await library.isVisible(), true);
  await swipe({...libraryCenter, modal:'#sheet'});
  assert.equal(await page.locator('#sheet').evaluate(el => el.open), false);
  await page.setViewportSize({width:390,height:844});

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
  await swipe({x: 180});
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
  await swipe({x: 180});
  assert.equal(await page.locator('dialog.nch[open]').count(), 1);
  assert.equal(await backLayer.count(), 0);
  await page.locator('.nch [data-do="local"]').tap();
  const square = name => page.locator('.nch-board [data-square="' + name + '"]').first();
  await square('e2').waitFor();
  const from = await square('e2').boundingBox(), to = await square('e4').boundingBox();
  await swipe({x: from.x + from.width/2, y: from.y + from.height/2, dx: to.x - from.x, dy: to.y - from.y});
  await page.locator('.nch-history').getByText('e4', {exact: false}).first().waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS center and edge swipes, previews, scroll restoration, dialogs, music, Wave, haptics and games');
} finally {
  await browser.close();
}
