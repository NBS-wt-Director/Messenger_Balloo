// check-bug-modal-center.cjs — окно «Сообщить о баге» строго по центру экрана.
// Тик. 1796900310: кнопка 🐞 живёт в единой шапке (@balloo/ui Topbar), форма
// рендерится порталом в body. Проверяем в реальном браузере на СОБРАННЫХ узлах:
//   • оверлей занимает весь вьюпорт (а не полоску шапки 56px);
//   • центр формы совпадает с центром экрана (±2px).
//
// Запуск: node scripts/check-bug-modal-center.cjs
// Требует: собранные dist (pnpm --filter @balloo/web-history build и т.п.).

const { spawn } = require('child_process');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PUPPETEER = path.join(ROOT, 'scripts', 'node_modules', 'puppeteer');

// Узел → порт предпросмотра собранного dist
const NODES = [
  { pkg: '@balloo/web', port: 4176 },
  { pkg: '@balloo/web-history', port: 4173 },
  { pkg: '@balloo/web-download', port: 4174 },
  { pkg: '@balloo/web-features', port: 4175 },
];

function startPreview(pkg, port) {
  const child = spawn('pnpm', ['--filter', pkg, 'preview', '--port', String(port), '--strictPort'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return child;
}

async function waitFor(url, timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* сервер ещё поднимается */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`preview не поднялся: ${url}`);
}

(async () => {
  const puppeteer = require(PUPPETEER);
  const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
  const results = [];

  try {
    for (const node of NODES) {
      const child = startPreview(node.pkg, node.port);
      const url = `http://localhost:${node.port}/`;
      try {
        await waitFor(url);
        const page = await browser.newPage();
        await page.setViewport({ width: 1280, height: 800 });
        await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 });

        const button = await page.$('button[aria-label="Сообщить о баге"]');
        if (!button) throw new Error('кнопка 🐞 не найдена в шапке');
        await button.click();
        await page.waitForSelector('.bug-modal', { timeout: 10000 });

        const m = await page.evaluate(() => {
          const backdrop = document.querySelector('.bug-modal__backdrop').getBoundingClientRect();
          const modal = document.querySelector('.bug-modal').getBoundingClientRect();
          return {
            viewport: { w: window.innerWidth, h: window.innerHeight },
            backdrop: { x: backdrop.x, y: backdrop.y, w: backdrop.width, h: backdrop.height },
            modal: { cx: modal.x + modal.width / 2, cy: modal.y + modal.height / 2 },
          };
        });

        const dx = Math.abs(m.modal.cx - m.viewport.w / 2);
        const dy = Math.abs(m.modal.cy - m.viewport.h / 2);
        const covers =
          m.backdrop.x === 0 &&
          m.backdrop.y === 0 &&
          m.backdrop.w === m.viewport.w &&
          m.backdrop.h === m.viewport.h;

        results.push({ node: node.pkg, covers, dx: +dx.toFixed(1), dy: +dy.toFixed(1), ok: covers && dx <= 2 && dy <= 2 });
        await page.close();
      } finally {
        child.kill('SIGTERM');
      }
    }
  } finally {
    await browser.close();
  }

  console.log(JSON.stringify(results, null, 2));
  const failed = results.filter((r) => !r.ok);
  console.log(failed.length === 0 ? 'OK: окно по центру во всех проверенных узлах' : 'FAIL');
  process.exit(failed.length === 0 ? 0 : 1);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
