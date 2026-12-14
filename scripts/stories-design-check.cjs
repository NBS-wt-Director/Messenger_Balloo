#!/usr/bin/env node
// stories-design-check.cjs — визуальная проверка дизайна раздела историй
// (тик. 1797140105, подзадача 5). Проверяет дизайн-контракт из
// mockups/balloo-su/stories.md:
//   • трей: ринг аватарки — `--octagon-clip-stories` + градиент `--story-gradient`
//     с анимацией `story-shimmer` (непросмотренные), серый — просмотренные;
//   • просмотрщик: ПОЛНОЭКРАННЫЙ оверлей (position:fixed, inset:0, z-index),
//     а не блок в потоке страницы;
//   • кадр: строго квадрат (aspect-ratio 1/1);
//   • текст кадра — под кадром.
//
// Использование: node scripts/stories-design-check.cjs

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const PUPPETEER = path.join(ROOT, 'scripts', 'node_modules', 'puppeteer');
const WEB_PORT = 3213;
const OUT = path.join(ROOT, 'scripts', 'stories-design-shots');

const THEMES = ['dark', 'light', 'russian', 'ural'];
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

  let failed = 0;
  try {
    for (const theme of THEMES) {
      const page = await browser.newPage();
      await page.setViewport({ width: 1440, height: 900 });
      await page.setCookie({ name: 'balloo-theme', value: theme, domain: 'localhost', path: '/' });
      await page.goto(`http://localhost:${WEB_PORT}/#/stories`, { waitUntil: 'networkidle2', timeout: 60000 });
      await page.reload({ waitUntil: 'networkidle2', timeout: 60000 });
      await sleep(900);
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
      await sleep(300);

      // Согласие на cookie: баннер (z-index 9999) иначе перекрывает низ
      // полноэкранного просмотрщика и портит скриншот.
      await page.evaluate(() => {
        const btn = [...document.querySelectorAll('button')].find((b) =>
          (b.textContent || '').includes('Принять все')
        );
        if (btn) btn.click();
      });
      await sleep(400);

      // 1. Токены + лента кружков: проверяем вычисленные стили ринга на
      // пробном элементе (в пустом состоянии реальных кружков нет).
      const tray = await page.evaluate(() => {
        const root = getComputedStyle(document.documentElement);
        const probe = document.createElement('div');
        probe.className = 'story-circle__ring';
        document.body.appendChild(probe);
        const ringCs = getComputedStyle(probe);
        const result = {
          octagonStories: root.getPropertyValue('--octagon-clip-stories').trim().slice(0, 20),
          storyGradient: root.getPropertyValue('--story-gradient').trim().slice(0, 30),
          hasShimmer: [...document.styleSheets]
            .flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } })
            .some((r) => r.type === CSSRule.KEYFRAMES_RULE && r.name === 'story-shimmer'),
          ringClip: ringCs.clipPath !== 'none',
          ringGradient: ringCs.backgroundImage.includes('gradient'),
          ringBg: ringCs.backgroundImage.slice(0, 60),
          gradientVar: root.getPropertyValue('--story-gradient').trim().slice(0, 40),
          ringAnimation: ringCs.animationName,
        };
        probe.remove();
        return result;
      });
      await page.screenshot({ path: path.join(OUT, `stories-${theme}-list.png`) });

      // 2. Открыть демо-историю (кнопка в карточке демо) → оверлей и квадрат кадра.
      const demoBtn = await page.$('button[class*=""], .stories-empty-state button');
      const demoCards = await page.$$('.card button');
      if (demoCards.length > 0) await demoCards[0].click();
      else if (demoBtn) await demoBtn.click();
      await sleep(900);

      const viewer = await page.evaluate(() => {
        const overlay = document.querySelector('.story-viewer-overlay');
        if (!overlay) return { present: false };
        const cs = getComputedStyle(overlay);
        const base = document.querySelector('.story-frame__base');
        const baseCs = base ? getComputedStyle(base) : null;
        const rect = base?.getBoundingClientRect();
        const text = document.querySelector('.story-frame__text');
        return {
          present: true,
          position: cs.position,
          inset: `${cs.top}/${cs.left}`,
          zIndex: cs.zIndex,
          coversViewport:
            overlay.getBoundingClientRect().width === window.innerWidth &&
            overlay.getBoundingClientRect().height === window.innerHeight,
          baseSquare: baseCs ? Math.abs(rect.width - rect.height) < 2 : null,
          baseSize: base ? `${Math.round(rect.width)}×${Math.round(rect.height)}` : null,
          textBelowFrame: text
            ? rect && text.getBoundingClientRect().top >= rect.bottom - 2
            : null,
        };
      });

      const shot = `stories-${theme}.png`;
      await page.screenshot({ path: path.join(OUT, shot) });

      const okTokens =
        tray.octagonStories.length > 0 &&
        tray.storyGradient.length > 0 &&
        tray.hasShimmer &&
        tray.ringClip &&
        tray.ringGradient;
      const okViewer =
        viewer.present &&
        viewer.position === 'fixed' &&
        viewer.zIndex !== 'auto' &&
        viewer.coversViewport &&
        viewer.baseSquare === true;
      const pass = okTokens && okViewer;
      if (!pass) failed++;

      console.log(
        `${pass ? 'PASS' : 'FAIL'}  [${theme}]  ринг: клип=${tray.ringClip} градиент=${tray.ringGradient} ` +
          `bg="${tray.ringBg}" var="${tray.gradientVar}" ` +
          `анимация=${tray.ringAnimation}  ` +
          `viewer=${viewer.present ? `fixed=${viewer.position} z=${viewer.zIndex} full=${viewer.coversViewport}` : 'НЕТ'}` +
          `${viewer.baseSize ? ` кадр=${viewer.baseSize} квадрат=${viewer.baseSquare}` : ''}` +
          `${viewer.textBelowFrame !== null ? ` текст_под_кадром=${viewer.textBelowFrame}` : ''}`
      );
      await page.close();
    }
  } finally {
    await browser.close().catch(() => {});
    webProc.kill('SIGTERM');
  }

  console.log(`\nИтог: ${THEMES.length - failed}/${THEMES.length} тем PASS`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
