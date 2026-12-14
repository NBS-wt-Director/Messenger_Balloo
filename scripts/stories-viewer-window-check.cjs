#!/usr/bin/env node
// stories-viewer-window-check.cjs — живая проверка просмотра КАДРОВ истории
// (тик. 1797139687):
//   • десктоп (>768px): клик по истории открывает ОТДЕЛЬНОЕ подокно
//     `#/story-view?story=<id>`; в подокне — счётчик «кадр N из M»,
//     прогресс-бары по кадрам, листание кадра (клик по зоне › и клавиша →);
//   • мобильные (≤768px): остаётся полноэкранный оверлей в ленте, тот же
//     счётчик и листание кадров.
//
// API мокируется перехватом запросов (сервер не поднимается): лента отдаёт
// историю с 3 кадрами.
//
// Запуск: node scripts/stories-viewer-window-check.cjs
// Выход: 0 — зелёное, 1 — есть нарушения.

const { spawn } = require('child_process');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PUPPETEER = path.join(ROOT, 'scripts', 'node_modules', 'puppeteer');
const WEB_PORT = 3214;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const IMG =
  'data:image/svg+xml;base64,' +
  Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#2db84d"/></svg>'
  ).toString('base64');

const STORY = {
  id: 'story-1',
  userId: 'u1',
  type: 'image',
  mediaUrl: IMG,
  createdAt: Math.floor(Date.now() / 1000),
  viewCount: 7,
  user: { id: 'u1', username: 'tester', displayName: 'Тестер', avatarUrl: null },
  frames: [1, 2, 3].map((n) => ({
    id: `f${n}`,
    order: n - 1,
    type: 'image',
    mediaUrl: IMG,
    musicUrl: null,
    text: n === 1 ? 'Текст первого кадра' : null,
    textColor: '#ffffff',
    bgColor: '#111111',
    contactUserId: null,
    linkUrl: null,
    groupChatId: null,
  })),
};

const MOCK_API_PORT = 3199;

async function waitForServer(url, tries = 80) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status < 500) return true;
    } catch {}
    await sleep(500);
  }
  throw new Error('server not up: ' + url);
}

// Мок API-сервера (порт 3199): отдельный HTTP-сервер, чтобы запросы работали
// и в основном окне, и в подокне window.open (у него нет перехвата запросов).
function startMockApi() {
  const http = require('http');
  const server = http.createServer((req, res) => {
    const origin = req.headers.origin || '*';
    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
      'Access-Control-Allow-Headers':
        req.headers['access-control-request-headers'] ||
        'Content-Type,Authorization,x-device-id',
    };
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      return res.end();
    }
    const url = (req.url || '').split('?')[0];
    if (process.env.MOCK_DEBUG) console.log('[mock]', req.method, req.url);
    const json = (body, status = 200) => {
      res.writeHead(status, { ...cors, 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (url === '/api/stories' || url === '/api/stories/feed') {
      return json({ stories: [STORY], nextCursor: null });
    }
    if (url === `/api/stories/${STORY.id}`) return json(STORY);
    if (url === `/api/stories/${STORY.id}/view`) return json({ success: true });
    if (url === '/api/users/me') return json({ message: 'unauthorized' }, 401);
    if (url === '/api/stories/badge') return json({ hasUnviewed: true });
    return json({}, 200);
  });
  return new Promise((resolve) => server.listen(MOCK_API_PORT, () => resolve(server)));
}

async function main() {
  const puppeteer = require(PUPPETEER);

  const webProc = spawn('pnpm', ['exec', 'vite', '--port', String(WEB_PORT), '--strictPort'], {
    cwd: path.join(ROOT, 'packages', 'web'),
    stdio: 'pipe',
    env: { ...process.env, VITE_API_URL: 'http://localhost:3199' },
  });
  webProc.stdout.on('data', () => {});
  webProc.stderr.on('data', () => {});

  const problems = [];
  const mockServer = await startMockApi();
  try {
    await waitForServer(`http://localhost:${WEB_PORT}/`);
    await sleep(1500);

    const browser = await puppeteer.launch({
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    // --- 1. Десктоп: подокно `#/story-view?story=...` ---
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(`http://localhost:${WEB_PORT}/#/story-view?story=story-1`, {
      waitUntil: 'networkidle2',
      timeout: 60000,
    });
    await page.waitForSelector('[data-testid="story-viewer-window"]', { timeout: 20000 });

    const counter = await page.$eval('[data-testid="story-frame-counter"]', (el) => el.textContent.trim());
    if (counter !== 'кадр 1 из 3') problems.push(`десктоп: счётчик кадров «${counter}», ожидалось «кадр 1 из 3»`);

    const bars = await page.$$eval('.story-viewer__progress-bar', (els) => els.length);
    if (bars !== 3) problems.push(`десктоп: прогресс-баров ${bars}, ожидалось 3 (по кадрам)`);

    const textUnderFrame = await page.$eval('.story-frame__text', (el) => el.textContent.trim()).catch(() => null);
    if (textUnderFrame !== 'Текст первого кадра') {
      problems.push(`десктоп: текст под кадром «${textUnderFrame}», ожидалось «Текст первого кадра»`);
    }

    // Листание кадра: клик по зоне ›
    await page.click('.story-viewer__tap-zone--right');
    await sleep(300);
    const counter2 = await page.$eval('[data-testid="story-frame-counter"]', (el) => el.textContent.trim());
    if (counter2 !== 'кадр 2 из 3') problems.push(`десктоп: после клика › счётчик «${counter2}», ожидалось «кадр 2 из 3»`);

    // Листание клавиатурой
    await page.keyboard.press('ArrowRight');
    await sleep(300);
    const counter3 = await page.$eval('[data-testid="story-frame-counter"]', (el) => el.textContent.trim());
    if (counter3 !== 'кадр 3 из 3') problems.push(`десктоп: после → счётчик «${counter3}», ожидалось «кадр 3 из 3»`);

    // Клик по истории в ленте на десктопе открывает подокно (window.open)
    const feed = await browser.newPage();
    await feed.setViewport({ width: 1440, height: 900 });
    const popupPromise = new Promise((resolve) => {
      browser.on('targetcreated', async (target) => {
        const p = await target.page();
        if (p) resolve(p);
      });
    });
    await feed.goto(`http://localhost:${WEB_PORT}/#/stories`, { waitUntil: 'networkidle2', timeout: 60000 });
    await feed.waitForSelector('.story-item', { timeout: 20000 }).catch((e) => {
      problems.push('десктоп: лента историй не отрендерила .story-item');
    });
    await feed.click('.story-item');
    const popup = await Promise.race([popupPromise, sleep(6000).then(() => null)]);
    if (!popup) {
      problems.push('десктоп: клик по истории в ленте не открыл отдельное подокно');
    } else {
      await popup.waitForSelector('[data-testid="story-viewer-window"]', { timeout: 20000 }).catch(() => {});
      const popupCounter = await popup
        .$eval('[data-testid="story-frame-counter"]', (el) => el.textContent.trim())
        .catch(() => '');
      if (popupCounter !== 'кадр 1 из 3') {
        problems.push(`десктоп: в подокне счётчик «${popupCounter}», ожидалось «кадр 1 из 3»`);
      }
      const url = popup.url();
      if (!/#\/story-view\?story=story-1/.test(decodeURIComponent(url))) {
        problems.push(`десктоп: подокно открыто по адресу ${url}, ожидался #/story-view?story=story-1`);
      }
    }

    // --- 2. Мобильные: оверлей в ленте, тот же счётчик и листание ---
    const mobile = await browser.newPage();
    await mobile.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await mobile.goto(`http://localhost:${WEB_PORT}/#/stories`, {
      waitUntil: 'networkidle2',
      timeout: 60000,
    });
    // На мобильных PageChrome прячет контент, пока левая панель раскрыта
    // (тик. 1796029272 B) — сворачиваем её, чтобы проверить ленту.
    const toggle = await mobile.$('.topbar__sidebar-btn');
    if (toggle) {
      const expanded = await mobile.evaluate(
        (el) => el.getAttribute('aria-expanded') === 'true',
        toggle
      );
      if (expanded) await toggle.click();
    }
    const hasMobileItem = await mobile
      .waitForSelector('.story-item', { timeout: 20000 })
      .then(() => true)
      .catch(() => false);
    if (!hasMobileItem) {
      const html = await mobile.evaluate(
        () => document.querySelector('.stories-screen')?.innerHTML.slice(0, 600) || 'нет .stories-screen'
      );
      problems.push('мобильные: лента не отрендерила .story-item :: ' + html);
    }
    await mobile.click('.story-item');
    await mobile.waitForSelector('.story-viewer-overlay', { timeout: 20000 });
    const overlayHtml = await mobile.evaluate(
      () => document.querySelector('.story-viewer-overlay')?.outerHTML.slice(0, 900) || 'нет оверлея'
    );
    const mCounter = await mobile
      .$eval('.story-viewer__footer', (el) => el.textContent)
      .then((t) => t.trim())
      .catch(() => `[нет футера] ${overlayHtml}`);
    if (!/кадр 1 из 3/.test(mCounter)) {
      problems.push(`мобильные: футер просмотрщика «${mCounter}», ожидалось «… кадр 1 из 3»`);
    }
    // Свайп/тап по правой зоне — следующий кадр
    await mobile.click('.story-viewer__tap-zone--right');
    await sleep(400);
    const mCounter2 = await mobile
      .$eval('.story-viewer__footer', (el) => el.textContent.trim())
      .catch(() => '[нет футера после тапа]');
    if (!/кадр 2 из 3/.test(mCounter2)) {
      problems.push(`мобильные: после тапа › футер «${mCounter2}», ожидалось «… кадр 2 из 3»`);
    }
    // Прокрутка ленты на мобильных (фикс прокрутки, тик. 1797139687)
    const scrollable = await mobile.$eval('.stories-screen', (el) => ({
      overflowY: getComputedStyle(el).overflowY,
      canScroll: el.scrollHeight > el.clientHeight,
    }));
    if (scrollable.overflowY !== 'auto' && scrollable.overflowY !== 'scroll') {
      problems.push(`мобильные: у .stories-screen overflow-y=${scrollable.overflowY}, ожидалась прокрутка`);
    }

    await browser.close();

    if (problems.length) {
      console.log('=== НАРУШЕНИЯ ===');
      for (const p of problems) console.log(' - ' + p);
      process.exitCode = 1;
    } else {
      console.log(
        '=== OK: просмотр кадров — десктоп открывает отдельное подокно #/story-view ' +
          '(счётчик «кадр N из M», 3 прогресс-бара, текст под кадром, листание кликом и →); ' +
          'на ≤768px — оверлей в ленте с тем же счётчиком и листанием; лента прокручивается ==='
      );
    }
  } finally {
    webProc.kill('SIGTERM');
    mockServer.close();
  }
}

main().catch((e) => {
  console.error('ОШИБКА:', e.message);
  process.exit(1);
});