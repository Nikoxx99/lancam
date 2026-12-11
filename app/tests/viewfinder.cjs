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
    await page.screenshot({
      path: resolve(process.argv[3] ?? 'screenshots', n + '.png'),
      animations: 'disabled',
    });
  };
  page.setDefaultTimeout(15000);
  const shot = async (n) => {
    // React Native Web mounts the modal before its fade becomes visible in Chromium.
    if (['stats-en', 'stats', 'quality', 'mic', 'help', 'help-en'].includes(n)) {
      const close = await btn(/^(Close|Cerrar)$/).elementHandle();
      await page.waitForFunction((button) => {
        for (let el = button; el; el = el.parentElement) {
          if (Number(getComputedStyle(el).opacity) < 1) return false;
        }
        return button.isConnected;
      }, close);
    }
    await page.evaluate(() => document.fonts.ready);
    await snap(n);
  };
  const click = async (name) => btn(name).click();
  await size(390, 844);
  // New installations start in English even on a Spanish-language PC.
  const language = (name) => page.getByRole('radio', { name, exact: true }).click();
  await go('live');
  await btn(/Live. View connection/).waitFor();
  await page.getByText(/9\.2 Mbps/).waitFor();
  await shot('live-en');
  await click(/Quality:/);
  await page.getByText('1080p · 60 fps').click();
  await click(/Microphone:/);
  await page.getByText('Bottom', { exact: true }).click();
  await click(/View connection/);
  await page.getByText(/Dropped frames/).waitFor();
  await shot('stats-en');
  await language('Español');
  await page.getByText(/Descartes/).waitFor();
  await click('Cerrar');
  await btn(/Micrófono: Inferior/).waitFor();
  await page.getByText(/60 fps.*14,7 Mbps/).waitFor();
  await page.reload();
  await btn(/En vivo/).waitFor();
  await btn(/Micrófono: Inferior/).waitFor();
  await page.evaluate(() => localStorage.removeItem('lancam.settings.v1'));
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
  await page.evaluate(() => localStorage.removeItem('lancam.settings.v1'));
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
  await language('English');
  await page.getByText('No camera available.').waitFor();
  await go('denied');
  await btn('Open Settings').waitFor();
  await shot('permissions-en');
  await size(568, 320);
  await language('Español');
  await btn('Abrir Ajustes').waitFor();
  await shot('permissions-land');
  await language('English');
  await size(320, 568);
  await go('fail&live');
  await page.getByText(/Couldn’t open the camera/).waitFor();
  await page.getByText(/Tap to retry/).click();
  await btn(/Live. View connection/).waitFor();
  await size(844, 390);
  await go('waiting');
  await click(/View connection/);
  await shot('help-en');
  await click('Close');
  await go('live');
  await shot('land-en');
  await size(1920, 1080);
  await go('live');
  await shot('wide');
  assert.deepEqual(errors, []);
  console.log('Viewfinder checks passed');
}

(async () => {
  const browser = await chromium.launch();
  try {
    await run(await browser.newPage({ locale: 'es-CO' }));
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
