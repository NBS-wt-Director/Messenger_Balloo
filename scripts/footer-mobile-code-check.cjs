// Тик. 1796029272 A4: проверка раскладки подвала в КОДЕ @balloo/ui (chrome.css),
// а не в макете. Разметка повторяет Footer.tsx: две строки (.balloo-footer__row
// --top / --bottom), на десктопе строки — display: contents и порядок
// восстанавливается через order.
//
// Проверяет:
//   ≤600px  — две строки: верхняя (Поддержка + правовые) над нижней
//             (тикеры + копирайт); копирайт прижат к правому краю; тикеры
//             слева от копирайта; ничего не вылезает за вьюпорт.
//   1280px  — одна строка в прежнем порядке:
//             © → ltr → Поддержка → rtl → правовые.
//
// Запуск: node scripts/footer-mobile-code-check.cjs
// Скриншоты: tickets/active/artifacts/1796029272/footer-<width>.png
// Выход: 0 — зелёное, 1 — есть нарушения.

const path = require('path');
const fs = require('fs');
const os = require('os');
const puppeteer = require(path.join(__dirname, 'node_modules', 'puppeteer'));

const ROOT = path.resolve(__dirname, '..');
const ARTIFACTS = path.join(ROOT, 'tickets', 'active', 'artifacts', '1796029272');

// Разметка = DOM Footer.tsx (классы и вложенность один в один)
const HTML = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8">
<link rel="stylesheet" href="THEMES">
<link rel="stylesheet" href="CHROME">
<style>html,body{margin:0} .stage{position:fixed;left:0;right:0;bottom:0}</style>
</head><body>
<div class="stage">
<footer class="balloo-footer">
  <div class="balloo-footer__row balloo-footer__row--top">
    <a class="balloo-footer__link" href="/support">Поддержка</a>
    <div class="balloo-footer__links">
      <a class="balloo-footer__link" href="/rules">Правила</a>
      <a class="balloo-footer__link" href="/privacy">Конфиденциальность</a>
      <a class="balloo-footer__link" href="/cookies">Cookies</a>
    </div>
  </div>
  <div class="balloo-footer__row balloo-footer__row--bottom">
    <span class="balloo-footer__ticker-wrap"><span class="balloo-footer__ticker balloo-footer__ticker--ltr"><span class="balloo-footer__ticker-track"><span class="balloo-footer__ticker-run"><i class="balloo-footer__morse balloo-footer__morse--dash"></i><i class="balloo-footer__morse balloo-footer__morse--gap"></i><i class="balloo-footer__morse balloo-footer__morse--dot"></i></span></span></span></span>
    <span class="balloo-footer__ticker-wrap"><span class="balloo-footer__ticker balloo-footer__ticker--rtl"><span class="balloo-footer__ticker-track"><span class="balloo-footer__ticker-run"><i class="balloo-footer__morse balloo-footer__morse--dot"></i><i class="balloo-footer__morse balloo-footer__morse--gap"></i><i class="balloo-footer__morse balloo-footer__morse--dash"></i></span></span></span></span>
    <div class="balloo-footer__left">
      <button type="button" class="balloo-footer__copyright">© Balloo Messenger 2026</button>
    </div>
  </div>
</footer>
</div>
</body></html>`;

function fileUri(rel) {
  return 'file://' + path.join(ROOT, rel);
}

(async () => {
  const tmp = path.join(os.tmpdir(), 'balloo-footer-code.html');
  fs.writeFileSync(
    tmp,
    HTML.replace('THEMES', fileUri('packages/ui/src/styles/themes.css'))
      .replace('CHROME', fileUri('packages/ui/src/styles/chrome.css')),
    'utf8'
  );
  fs.mkdirSync(ARTIFACTS, { recursive: true });

  const browser = await puppeteer.launch({ args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  const problems = [];

  const collect = async (page) =>
    page.evaluate(() => {
      const r = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
      };
      const top = [...document.querySelectorAll('.balloo-footer__row--top .balloo-footer__link')].map((a) => {
        const b = a.getBoundingClientRect();
        return { label: a.textContent.trim(), x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
      });
      const tickers = [...document.querySelectorAll('.balloo-footer__row--bottom .balloo-footer__ticker-wrap')].map((t) => {
        const b = t.getBoundingClientRect();
        return { dir: t.querySelector('.balloo-footer__ticker').className.includes('ltr') ? 'ltr' : 'rtl', x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
      });
      return {
        vw: window.innerWidth,
        footer: r('.balloo-footer'),
        rowTop: r('.balloo-footer__row--top'),
        rowBottom: r('.balloo-footer__row--bottom'),
        copyright: r('.balloo-footer__copyright'),
        top,
        tickers,
      };
    });

  const overlaps = (a, b) =>
    Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 &&
    Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1;

  for (const width of [360, 600, 1280]) {
    const label = `code @${width}`;
    const page = await browser.newPage();
    await page.setViewport({ width, height: 600, deviceScaleFactor: 1 });
    await page.goto('file://' + tmp, { waitUntil: 'load' });
    await new Promise((r) => setTimeout(r, 200));

    const d = await collect(page);
    if (!d.footer || !d.copyright || !d.rowTop || !d.rowBottom) {
      problems.push(`${label}: не найдены ряды/копирайт`);
      await page.close();
      continue;
    }

    if (width <= 600) {
      // Две строки: верхняя над нижней
      if (!(d.rowTop.y + d.rowTop.h <= d.rowBottom.y + 1)) {
        problems.push(`${label}: строки не вертикальные (top ${d.rowTop.y}+${d.rowTop.h} vs bottom ${d.rowBottom.y})`);
      }
      // Копирайт у правого края вьюпорта (с учётом паддинга)
      const rightGap = d.vw - (d.copyright.x + d.copyright.w);
      if (rightGap < 0 || rightGap > 24) {
        problems.push(`${label}: копирайт не прижат к правому краю (gap=${rightGap})`);
      }
      // Тикеры — слева от копирайта, оба видны
      for (const t of d.tickers) {
        if (t.x + t.w > d.copyright.x + 1) problems.push(`${label}: тикер ${t.dir} не слева от копирайта`);
        if (t.w < 20) problems.push(`${label}: тикер ${t.dir} сжат до ${t.w}px`);
      }
      if (d.tickers.length !== 2) problems.push(`${label}: тикеров ${d.tickers.length}, ожидалось 2`);
      // Поддержка + правовые — в верхней строке, без выхода за вьюпорт
      for (const a of d.top) {
        if (a.x < 0 || a.x + a.w > d.vw) problems.push(`${label}: «${a.label}» вылезает за вьюпорт (${a.x}..${a.x + a.w})`);
        if (a.y >= d.rowBottom.y) problems.push(`${label}: «${a.label}» не в верхней строке`);
      }
      // Верхняя строка светлее нижней: фон верхней прозрачный → сравниваем по факту CSS
      const bgs = await page.evaluate(() => {
        const g = (sel) => getComputedStyle(document.querySelector(sel)).backgroundColor;
        return { top: g('.balloo-footer__row--top'), bottom: g('.balloo-footer__row--bottom') };
      });
      const opaque = (c) => !/rgba\(.*,\s*0\)/.test(c) && c !== 'transparent';
      if (opaque(bgs.top) || !opaque(bgs.bottom)) {
        problems.push(`${label}: строки не различаются по фону (top=${bgs.top}, bottom=${bgs.bottom})`);
      }
      console.log(`[${label}] footer ${d.footer.w}x${d.footer.h}; top y=${d.rowTop.y} h=${d.rowTop.h}; bottom y=${d.rowBottom.y} h=${d.rowBottom.h}; © x=${d.copyright.x}..${d.copyright.x + d.copyright.w}; тикеры: ${d.tickers.map((t) => `${t.dir}@${t.x}+${t.w}`).join(' ')}`);
    } else {
      // Десктоп: одна строка, прежний порядок © → ltr → Поддержка → rtl → правовые.
      // Сравниваем центры по вертикали (у тикеров wrap выше кнопки, верхи не совпадают).
      const els = [
        { label: '©', ...d.copyright },
        ...d.tickers.map((t) => ({ label: t.dir, ...t })),
        ...d.top.map((a) => ({ label: a.label, ...a })),
      ];
      const cy = els.map((e) => e.y + e.h / 2);
      if (Math.max(...cy) - Math.min(...cy) > 4) {
        problems.push(`${label}: десктоп — элементы в разных строках (cy разброс ${Math.max(...cy) - Math.min(...cy)}px)`);
      }
      const xOf = (l) => els.find((e) => e.label === l)?.x;
      const order = ['©', 'ltr', 'Поддержка', 'rtl', 'Правила'];
      for (let i = 0; i < order.length - 1; i++) {
        const a = xOf(order[i]);
        const b = xOf(order[i + 1]);
        if (a == null || b == null || !(a < b)) problems.push(`${label}: порядок нарушен: ${order[i]}(${a}) → ${order[i + 1]}(${b})`);
      }
      for (const e of els) {
        if (overlaps(e, d.copyright) && e.label !== '©') problems.push(`${label}: «${e.label}» перекрывает копирайт`);
      }
      console.log(`[${label}] footer ${d.footer.w}x${d.footer.h}, порядок: ${order.map((l) => `${l}@${xOf(l)}`).join(' → ')}`);
    }

    await page.screenshot({ path: path.join(ARTIFACTS, `footer-${width}.png`) });
    await page.close();
  }

  await browser.close();
  fs.unlinkSync(tmp);

  if (problems.length) {
    console.log('\n=== НАРУШЕНИЯ ===');
    for (const p of problems) console.log(' - ' + p);
    process.exit(1);
  }
  console.log('\n=== OK: подвал в коде — мобил (360/600): две строки, копирайт справа, морзе слева; десктоп (1280): прежняя одна строка ===');
  console.log('Скриншоты: tickets/active/artifacts/1796029272/footer-{360,600,1280}.png');
})();
