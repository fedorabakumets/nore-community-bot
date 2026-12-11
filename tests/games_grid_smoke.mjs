import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const web = new URL('../community_bot/web/', import.meta.url);
const styles = ['style.css', 'dice.css', 'desktop.css', 'winter.css']
  .map(file => readFileSync(new URL(file, web), 'utf8')).join('\n');
const interactive = readFileSync(new URL('interactive.js', web), 'utf8');
const browser = await chromium.launch({
  headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE || undefined,
  args: ['--disable-dev-shm-usage', '--no-sandbox'],
});
try {
  const cases = [
    [320, 568, ''], [320, 568, 'mini'], [375, 667, ''], [390, 844, 'mini'],
    [430, 932, ''], [844, 390, 'mini'], [1440, 900, 'desktop'],
  ];
  for (const [width, height, mode] of cases) {
    const page = await browser.newPage({
      viewport: { width, height }, isMobile: mode !== 'desktop', hasTouch: mode !== 'desktop',
      reducedMotion: width === 390 ? 'no-preference' : 'reduce', deviceScaleFactor: 1,
    });
    try {
      await page.route('https://games.test/nora-diorama.js*', route => route.fulfill({
        contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': '*' },
        body: 'export function openDiorama() { window.meadowOpened = true; }',
      }));
      await page.setContent(`<!doctype html><html lang="ru" data-app-theme="black">
        <base href="https://games.test/"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <body class="${mode === 'desktop' ? 'nora-desktop' : mode === 'mini' ? 'nora-mini-player-active' : ''}">
          <main id="app" data-screen="games"></main><nav id="nav"></nav>
          <div id="nora-mini-player" ${mode === 'mini' ? '' : 'hidden'}></div>
        </body></html>`);
      await page.addStyleTag({ content: styles + `
        :root { --safe-bottom:${mode === 'mini' ? '28' : '0'}px; --safe-top:0px; --device-top:0px; }
      ` });
      await page.addScriptTag({ content: `
        const NoraI18n={t:x=>x,html:x=>x,language:'ru'},esc=x=>x,data={},tab='games',$=x=>document.querySelector(x);
        ${interactive}
        $('#app').innerHTML=NoraInteractive.screen('games');
        window.routes=[];
        $('#app').addEventListener('click', event => {
          const button=event.target.closest('button');
          if (button) window.routes.push(button.dataset.tab||button.dataset.openChess||button.id);
        });
      ` });
      assert.equal(await page.locator('.game-dice, .game-soon').count(), 0);
      assert.equal(await page.locator('.game-shortcut:nth-child(5)#games-diorama').count(), 1);
      assert.equal(await page.locator('.game-chess svg path').first().isVisible(), true);
      const animated = await page.locator('.games-catalog .game-shortcut').evaluateAll(
        buttons => buttons.every(button => button.getAnimations({ subtree: true }).length > 0)
      );
      assert.equal(animated, width === 390);
      const snapshot = await page.evaluate(() => {
        const rect = element => element.getBoundingClientRect().toJSON();
        const grid = document.querySelector('.games-catalog .game-shortcuts');
        const banner = document.querySelector('#nora-game-open');
        return {
          grid: rect(grid), banner: rect(banner),
          hasOriginalArt: !!banner.querySelector('.nora-game-card-art'),
          lobby: rect(document.querySelector('.game-lobbies')),
          hasDecorativeCounts: !!grid.querySelector('[data-nora-decorative-activity]'),
          tiles: [...grid.querySelectorAll('.game-shortcut')].map(button => {
            const name = button.querySelector('.game-shortcut-name');
            const svg = button.querySelector('svg');
            return { box: rect(button), svg: rect(svg), name: rect(name), clipped: name.scrollWidth > name.clientWidth + 1 };
          }),
        };
      });
      const { grid, banner, lobby, tiles } = snapshot;
      assert.equal(tiles.length, 8);
      assert.equal(snapshot.hasOriginalArt, true);
      assert.equal(snapshot.hasDecorativeCounts, false);
      assert.equal(banner.height, mode === 'desktop' ? 132 : height <= 570 ? 62 : 76);
      const rows = new Map();
      for (const { box, svg, name, clipped } of tiles) {
        assert(box.height >= 44 && box.height <= (height <= 570 ? 44 : 90));
        assert(Math.abs(tiles[0].box.width - box.width) < 1);
        assert.equal(tiles[0].box.height, box.height);
        assert(svg.bottom <= name.top + 1 && !clipped);
        assert(box.bottom <= banner.top + 1);
        const row = rows.get(box.top) || [];
        row.push(box);
        rows.set(box.top, row);
      }
      assert.deepEqual([...rows.values()].map(row => row.length), width >= 540 && height <= 570 ? [8] : [4, 4]);
      for (const row of rows.values()) {
        assert(Math.abs(row[0].left - grid.left) < 1 && Math.abs(row.at(-1).right - grid.right) < 1);
      }
      if (mode !== 'desktop') assert(banner.bottom <= lobby.top + 1);
      for (const selector of ['[data-tab="uno"]', '[data-tab="durak"]', '[data-open-chess]', '#nora-game-open']) {
        await page.locator(selector).click({ timeout: 5000 });
      }
      assert.deepEqual(await page.evaluate(() => window.routes), ['uno', 'durak', 'chess', 'nora-game-open']);
      await page.locator('#games-diorama').click();
      await page.waitForFunction(() => window.meadowOpened, null, { timeout: 2500 });
      console.log(`PASS ${width}×${height} ${mode}`);
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
