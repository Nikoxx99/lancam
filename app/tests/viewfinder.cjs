// Run after expo export --platform web. Only the browser stand-in is bundled.
const { chromium } = require('playwright');
const { resolve, sep } = require('node:path');
const assert = require('node:assert/strict');

async function run(page) {
  const base = 'http://localhost/';
  const root = resolve(process.argv[2] ?? 'dist');
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Verify the URL opened by the app without depending on GitHub Pages.
  await page.context().route('https://**', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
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
    if (['stats-en', 'stats', 'quality', 'mic', 'help', 'help-en', 'paused', 'paused-en'].includes(n)) {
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
  const privacy = async (lang, panel = false) => {
    const es = lang === 'es';
    const name = es ? 'Política de privacidad' : 'Privacy policy';
    const link = page.getByRole('link', { name, exact: true });
    assert.equal(await link.innerText(), name);
    const box = await link.boundingBox();
    const viewport = page.viewportSize();
    assert(box && box.height >= 44 && box.y >= 0 && box.y + box.height <= viewport.height);
    assert(box.x >= 0 && box.x + box.width <= viewport.width);
    if (panel) {
      const warning = es ? /redes de confianza.*sin cifrar.*otros equipos/ : /trusted networks.*Other devices.*unencrypted/;
      assert(await page.getByText(warning).isVisible());
    }
    const [tab] = await Promise.all([page.context().waitForEvent('page'), link.click()]);
    assert.equal(tab.url(), es
      ? 'https://nikoxx99.github.io/lancam/es/privacy/'
      : 'https://nikoxx99.github.io/lancam/privacy/');
    await tab.close();
  };
  const click = async (name) => btn(name).click();
  const checkLensLayout = async (width, height) => {
    await size(width, height);
    const bar = page.getByRole('radiogroup');
    const pause = btn('Pause streaming');
    // The shutter remounts when it moves from the bottom to the side rail.
    await page.waitForFunction(() => {
      const rect = document.querySelector('[aria-label="Pause streaming"]')?.getBoundingClientRect();
      return rect && (innerWidth > innerHeight ? rect.x > innerWidth / 2 : rect.y > innerHeight / 2);
    });
    const bounds = await bar.boundingBox();
    assert.equal(bounds.height, 46, 'Lens selector must stay one 44-point row plus borders');
    const lenses = await bar.getByRole('radio').all();
    assert.equal(lenses.length, 4);
    const rects = [];
    const controls = [pause, btn(/Quality:/), btn(/Microphone:/), btn('Front camera'), btn('Dim screen')];
    for (const control of [...lenses, ...controls]) {
      const rect = await control.boundingBox();
      assert(rect && rect.width >= 44 && rect.height >= 44);
      assert(rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= width && rect.y + rect.height <= height);
      for (const other of rects) {
        assert(
          rect.x >= other.x + other.width || rect.y >= other.y + other.height ||
          other.x >= rect.x + rect.width || other.y >= rect.y + rect.height,
          'Viewfinder controls overlap',
        );
      }
      rects.push(rect);
    }
  };
  await size(390, 844);
  // New installations start in English even on a Spanish-language PC.
  const language = (name) => page.getByRole('radio', { name, exact: true }).click();
  // Rotate in place so the native-style scroll container keeps its previous layout.
  await go('waiting');
  await btn(/Waiting for PC/).waitFor();
  await checkLensLayout(393, 852);
  await checkLensLayout(852, 393);
  await shot('rotate-landscape');
  await checkLensLayout(393, 852);
  await shot('rotate-portrait');
  await checkLensLayout(568, 320);
  await checkLensLayout(390, 844);
  await go('live');
  await btn(/Live. View connection/).waitFor();
  await page.getByText(/9\.2 Mbps/).waitFor();
  await page.getByLabel('Battery: 80%', { exact: true }).waitFor();
  await shot('live-en');
  await click(/Quality:/);
  await page.getByText('1080p · 60 fps').click();
  await click(/Microphone:/);
  await page.getByText('Bottom', { exact: true }).click();
  await click(/View connection/);
  await page.getByText(/Dropped frames/).waitFor();
  await shot('stats-en');
  await privacy('en', true);
  await language('Español');
  await page.getByText(/Descartes/).waitFor();
  await privacy('es', true);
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
  await btn('Restaurar brillo').getByText('80\u00A0%').waitFor();
  await shot('dim');
  await click('Restaurar brillo');
  await click(/Pausar/);
  await page.waitForFunction(() => !document.querySelector('[aria-label^="Batería"]'));
  await shot('pause');
  await click(/En pausa. Ver conexión/);
  await shot('paused');
  await privacy('es', true);
  await click('Cerrar');
  await click(/Reanudar/);
  await page.getByText(/Mbps/).waitFor();
  await page.evaluate(() => localStorage.removeItem('lancam.settings.v1'));
  await size(844, 390);
  await go('live');
  await shot('land');
  await go('waiting&battery=20');
  await page.getByLabel(/^Batería: 20\s%$/).waitFor();
  await shot('waiting');
  await click(/Ver conexión/);
  await shot('help');
  await privacy('es', true);
  await page.getByText('8547', { exact: true }).click({ trial: true });
  await shot('help-port');
  await click('Cerrar');
  await size(568, 320);
  await go('live&hot&battery=100&charging');
  await page.getByText(/Temperatura alta/).waitFor();
  await page.getByLabel(/^Batería: 100\s%, cargando$/).waitFor();
  await shot('hot');
  await size(320, 568);
  await go('live&battery=100&charging');
  await page.getByText(/Mbps/).waitFor();
  await shot('charging');
  await go('live&slow&battery=10');
  await page.getByText(/Red lenta/).waitFor();
  await page.getByLabel(/^Batería: 10\s%$/).waitFor();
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
  await privacy('es');
  await go('empty');
  await btn('Reintentar').waitFor();
  await shot('empty');
  await privacy('es');
  await language('English');
  await page.getByText('No camera available.').waitFor();
  await shot('empty-en');
  await privacy('en');
  await go('denied');
  await btn('Open Settings').waitFor();
  await shot('permissions-en');
  await privacy('en');
  await size(568, 320);
  await language('Español');
  await btn('Abrir Ajustes').waitFor();
  await shot('permissions-land');
  await privacy('es');
  await language('English');
  await size(320, 568);
  await go('fail&live');
  await page.getByText(/Couldn’t open the camera/).waitFor();
  await page.getByText(/Tap to retry/).click();
  await btn(/Live. View connection/).waitFor();
  await click('Pause streaming');
  await click(/Paused. View connection/);
  await shot('paused-en');
  await privacy('en', true);
  await page.getByText('8547', { exact: true }).click({ trial: true });
  await shot('paused-port-en');
  await click('Close');
  await size(844, 390);
  await go('waiting');
  await click(/View connection/);
  await shot('help-en');
  await privacy('en', true);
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
