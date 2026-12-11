import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const base = new URL(process.env.DURAK_TEST_URL || 'http://127.0.0.1:18761');
assert.equal(base.hostname, '127.0.0.1', 'Run the isolated fixture with --profile-pets');
const browser = await chromium.launch({executablePath: process.env.CHROMIUM_EXECUTABLE || undefined});
try {
  const page = await browser.newPage({viewport: {width: 320, height: 730}, hasTouch:true, isMobile:true});
  await page.route('**/fixture-telegram.js?*', async route => {
    const response = await route.fetch();
    await route.fulfill({response,body:await response.text()+
      'window.Telegram.WebApp.isVersionAtLeast=()=>true;'});
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  await page.goto(new URL('/?player=2&view=lk', base).href);
  await page.locator('#nora-intro').waitFor({state:'hidden'});
  const own = page.locator('#app[data-screen=lk] .pc-profile-pet-badge');
  assert.match(await own.getAttribute('aria-label'), /Кот Марка/);
  const animation = () => own.locator('.ps-fig').evaluate(el => getComputedStyle(el).animationName);
  assert.match(await animation(), /petSticker-idle/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await animation(), 'none');
  await own.click();
  await page.locator('#app[data-screen=pet] h1').filter({hasText:'Кот Марка'}).waitFor();
  await page.evaluate(() => window.Telegram.WebApp.BackButton.click());
  await own.waitFor();
  await page.evaluate(() => window.NoraPeople.visit(1));
  const other = page.locator('#person-profile .pc-profile-pet-badge');
  assert.match(await other.getAttribute('aria-label'), /Лис Аси/);
  assert.equal(await other.locator('.pc-worn-scarf').count(), 1);
  await other.click();
  const pet = page.locator('#person-pet');
  assert.equal(await pet.locator('h2').textContent(), 'Лис Аси');
  assert.equal(await pet.locator('button').count(), 1, 'Only back, no care actions');
  await pet.locator('[data-profile-pet-back]').click();
  await other.click();
  await page.evaluate(() => window.Telegram.WebApp.BackButton.click());
  await other.waitFor();
  await page.evaluate(() => window.NoraPeople.visit(3));
  await page.locator('#person-profile[data-person-id="3"]').waitFor();
  assert.equal(await other.count(), 0, 'Private avatar means no visible pet');
  await page.evaluate(() => window.NoraPeople.visit(4));
  await page.locator('#person-profile[data-person-id="4"]').waitFor();
  assert.equal(await other.count(), 0, 'No pet means no button');
  assert.deepEqual(errors, []);
  console.log('Profile pet: own, foreign, back, privacy, no pet, narrow layout, reduced motion');
} finally { await browser.close(); }
