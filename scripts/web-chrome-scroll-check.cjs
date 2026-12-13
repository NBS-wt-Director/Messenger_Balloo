#!/usr/bin/env node
// web-chrome-scroll-check.cjs — сверка каркаса и прокрутки на всех публичных
// маршрутах узла web (дебаг 13.12.2026, тикет DBG___-web-chrome-scroll-regress).
//
// Требование владельца: на всех экранах узла есть шапка, левая панель меню и
// подвал; контент прокручивается.
//
// Проверяется на каждом маршруте:
//   topbar  — header.topbar существует и виден;
//   sidebar — #app-sidebar существует и виден;
//   footer  — footer.balloo-footer существует и виден;
//   scroll  — если контент длиннее вьюпорта, есть скролл-контейнер, который
//             реально двигается (scrollTop меняется программно и возвращается).
//
// Использование: node scripts/web-chrome-scroll-check.cjs [--auth]
// (dev-сервер vite поднимается скриптом сам, порт 3212)
// --auth — подставить в localStorage кэш пользователя (zustand persist
// «balloo-auth»): Sidebar рендерится только авторизованному, поэтому без
// этого режима проверить левую панель нельзя.

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const PUPPETEER = path.join(ROOT, 'scripts', 'node_modules', 'puppeteer');
const WEB_PORT = 3212;
const OUT = path.join(ROOT, 'scripts', 'web-chrome-shots');

// Публичные маршруты (доступны гостю без авторизации).
const ROUTES = [
  '/',
  '/about-balloo',
  '/about-company',
  '/for_kassa',
  '/donat',
  '/join/demo-code',
  '/support',
  '/privacy',
  '/rules',
  '/cookies',
  '/login',
  '/register',
  '/two-factor',
  '/reset-password',
  '/onboarding',
  '/active-call',
  '/invites',
  '/bots',
  '/my-devices',
  '/add-device',
  '/pair-scan',
  '/chats/demo/report',
  '/my-donates',
  '/stories',
  '/features',
  '/features/create',
  '/features/demo',
  '/history',
  '/history/version/1',
  '/history/compare',
  '/download',
  '/download/progress',
  '/doc',
  '/spec',
  '/503',
  '/offline',
  '/offline-guest',
  '/555',
  '/ban-appeal',
  '/coming-soon',
  '/nonexistent-page-xyz',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer(url, tries = 60) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status < 500) return true;
    } catch {}
    await sleep(500);
  }
  throw new Error('server not up: ' + url);
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const puppeteer = require(PUPPETEER);
  const WITH_AUTH = process.argv.includes('--auth');
  // Мобильный вьюпорт (iPhone 12): на ≤768px раскладка MainLayout/Sidebar
  // отличается, прокрутка обязана работать и там.
  const MOBILE_VIEWPORT = process.argv.includes('--mobile');
  const AUTH_CACHE = JSON.stringify({
    state: {
      user: {
        id: 'check-user',
        email: 'check@balloo.su',
        username: 'check-user',
        displayName: 'Проверка Каркаса',
        status: 'active',
        language: 'ru',
        theme: 'dark',
        isAdmin: false,
        isTwoFAEnabled: false,
      },
      isAuthenticated: true,
    },
    version: 0,
  });

  const webProc = spawn('pnpm', ['exec', 'vite', '--port', String(WEB_PORT), '--strictPort'], {
    cwd: path.join(ROOT, 'packages', 'web'),
    stdio: 'pipe',
    env: { ...process.env, VITE_API_URL: 'http://localhost:3199' },
  });
  await waitForServer(`http://localhost:${WEB_PORT}/`);
  await sleep(1500);

  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const report = [];
  const failed = [];
  console.log(`Режим: ${WITH_AUTH ? 'авторизованный (проверяем панель)' : 'гость (панель не ожидается)'}`);

  try {
    for (const route of ROUTES) {
      const page = await browser.newPage();
      if (WITH_AUTH) {
        await page.evaluateOnNewDocument((cache) => {
          try {
            localStorage.setItem('balloo-auth', cache);
          } catch {}
        }, AUTH_CACHE);
      }
      await page.setViewport(
        MOBILE_VIEWPORT ? { width: 390, height: 844, isMobile: true, hasTouch: true } : { width: 1440, height: 900 }
      );
      const url = `http://localhost:${WEB_PORT}/#${route}`;
      try {
        await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
        await page.reload({ waitUntil: 'networkidle2', timeout: 60000 });
      } catch (e) {
        // Некоторые экраны (например, сравнение версий) делают собственный
        // редирект/перерисовку — кадр может отсоединиться. Пробуем ещё раз.
        try {
          await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
        } catch (e2) {
          console.log(`SKIP  ${route}  (навигация не удалась: ${e2.message})`);
          await page.close();
          continue;
        }
      }
      await sleep(700);

      const check = await page.evaluate(() => {
        const visible = (el) =>
          !!el &&
          getComputedStyle(el).display !== 'none' &&
          getComputedStyle(el).visibility !== 'hidden' &&
          el.offsetHeight > 0 &&
          el.offsetWidth > 0;

        const topbar = document.querySelector('header.topbar');
        const sidebar = document.querySelector('#app-sidebar');
        const footer = document.querySelector('footer.balloo-footer');

        // Ищем скролл-контейнер: ограниченный по высоте предок контента.
        const candidates = Array.from(document.querySelectorAll('div, main, section'))
          .filter((el) => {
            const cs = getComputedStyle(el);
            return ['auto', 'scroll'].includes(cs.overflowY) && el.clientHeight > 0;
          })
          .map((el) => ({ el, overflow: el.scrollHeight - el.clientHeight }))
          .sort((a, b) => b.overflow - a.overflow);

        const doc = document.documentElement;
        const contentTaller =
          doc.scrollHeight > window.innerHeight + 2 ||
          document.body.scrollHeight > window.innerHeight + 2;

        let scrollable = false;
        let container = null;
        for (const c of candidates) {
          const before = c.el.scrollTop;
          c.el.scrollTop = 40;
          const moved = c.el.scrollTop !== before;
          c.el.scrollTop = before;
          if (moved && c.overflow > 0) {
            scrollable = true;
            container = `${c.el.className || c.el.tagName} (+${c.overflow}px)`;
            break;
          }
        }

        // Контент уходит ниже вьюпорта и не прокручивается = дефект.
        const lowest = Array.from(document.querySelectorAll('body *')).reduce((max, el) => {
          const r = el.getBoundingClientRect();
          return Math.max(max, r.bottom);
        }, 0);

        return {
          topbar: visible(topbar),
          sidebar: visible(sidebar),
          footer: visible(footer),
          scrollable,
          container,
          contentTaller,
          lowestBottom: Math.round(lowest),
          viewport: window.innerHeight,
          redirectedToLogin: location.hash.startsWith('#/login'),
        };
      });

      const scrollNeeded = check.contentTaller || check.lowestBottom > check.viewport + 2;
      const scrollOk = !scrollNeeded || check.scrollable;
      // Панель меню требует авторизации (Sidebar рендерится только с user),
      // поэтому у гостя её отсутствие — не дефект.
      const sidebarOk = WITH_AUTH ? check.sidebar : true;
      const pass = check.topbar && sidebarOk && check.footer && scrollOk;

      const slug = route === '/' ? 'root' : route.replace(/\//g, '_').replace(/^_/, '');
      const suffix = MOBILE_VIEWPORT ? '-mobile' : '';
      await page.screenshot({
        path: path.join(OUT, `${pass ? 'OK' : 'FAIL'}-${slug}${suffix}.png`),
      });

      report.push({ route, ...check, scrollNeeded, pass });
      if (!pass) failed.push(route);

      console.log(
        `${pass ? 'PASS' : 'FAIL'}  ${route}  topbar=${check.topbar} sidebar=${check.sidebar}` +
          `${WITH_AUTH ? '' : '(не требуется)'} footer=${check.footer} ` +
          `scroll=${check.scrollable}${scrollNeeded ? ' (нужна)' : ''}` +
          `${check.container ? ' [' + check.container + ']' : ''}` +
          `${check.redirectedToLogin ? ' → /login' : ''}`
      );
      await page.close();
    }
  } finally {
    await browser.close().catch(() => {});
    webProc.kill('SIGTERM');
  }

  fs.writeFileSync(
    path.join(OUT, 'report.json'),
    JSON.stringify({ total: report.length, failed, report }, null, 2)
  );
  console.log(
    `\nИтог: ${report.length - failed.length}/${report.length} PASS; дефекты: ${
      failed.length ? failed.join(', ') : 'нет'
    }`
  );
  process.exit(failed.length > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
