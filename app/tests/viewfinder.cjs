// Run after expo export --platform web. Only the browser stand-in is bundled.
const { chromium } = require('playwright');
const { resolve, sep } = require('node:path');
const assert = require('node:assert/strict');

async function run(page) {
  const base = 'http://localhost/';
  const root = resolve(process.argv[2] ?? 'dist');
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    const path = resolve(root, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1)));
    if (url.origin !== 'http://localhost' || !path.startsWith(root + sep)) return route.abort();
    return route.fulfill({ path });
  });
  const btn = (name) => page.getByRole('button', { name });
  const size = (width, height) => page.setViewportSize({ width, height });
  const go = async (query) => {
    await page.goto(base + '?' + query);
    await page.getByRole('button').first().waitFor();
  };
  const snap = async (n) => {
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: resolve(process.argv[3] ?? 'screenshots', n + '.png') });
  };
  page.setDefaultTimeout(5000);
  const shot = async (n) => {
    await page.evaluate(async () => {
      await Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect.getTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => {})),
      );
      await document.fonts.ready;
    });
    await snap(n);
  };
  const click = async (name) => btn(name).click();
  await size(390, 844);
  await go('live&long');
  await page.getByText(/Mbps/).waitFor();
  await shot('live');
  await click(/Ver conexión/);
  await page.getByText(/Descartes/).waitFor();
  await shot('stats');
  await click('Cerrar');
  await click(/Calidad/);
  await shot('quality');
  await page.getByText('1080p · 60 fps').click();
  await page.getByText(/60 fps.*Mbps/).waitFor();
  await page.getByRole('radio', { name: 'Teleobjetivo' }).click();
  await page.getByText(/30 fps.*Mbps/).waitFor();
  await click(/Micrófono:/);
  await shot('mic');
  await page.getByText(/Micrófono de estudio/).click();
  await shot('long');
  await click('Cámara frontal');
  await click('Cámara trasera');
  await click('Cuadrícula');
  await click(/^Bloquear controles/);
  assert.equal(await btn(/Pausar/).count(), 0);
  await shot('locked');
  await btn('Desbloquear controles').click({ delay: 800 });
  await click('Atenuar pantalla');
  await shot('dim');
  await click('Restaurar brillo');
  await click(/Pausar/);
  await shot('pause');
  await click(/Reanudar/);
  await page.getByText(/Mbps/).waitFor();
  await page.evaluate(() => localStorage.clear());
  await size(844, 390);
  await go('live');
  await shot('land');
  await go('waiting');
  await click(/Ver conexión/);
  await shot('help');
  await click('Cerrar');
  await size(568, 320);
  await go('live&hot');
  await page.getByText(/Temperatura alta/).waitFor();
  await shot('hot');
  await size(320, 568);
  await go('live&slow');
  await page.getByText(/Red lenta/).waitFor();
  await shot('slow');
  await go('hd&live');
  await btn(/Calidad: 720p/).waitFor();
  await go('fail&live');
  await page.getByText(/reintentar/i).waitFor();
  await shot('fail');
  await page.getByText(/reintentar/i).click();
  await page.getByText(/Mbps/).waitFor();
  await go('offline');
  await btn(/Sin Wi-Fi/).waitFor();
  await shot('offline');
  await go('denied');
  await btn('Abrir Ajustes').waitFor();
  await shot('denied');
  await go('empty');
  await btn('Reintentar').waitFor();
  await shot('empty');
  await size(1920, 1080);
  await go('live');
  await shot('wide');
  assert.deepEqual(errors, []);
  console.log('Viewfinder checks passed');
}

(async () => {
  const browser = await chromium.launch();
  try {
    await run(await browser.newPage());
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
