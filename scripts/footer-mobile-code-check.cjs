// Тик. 1796029272 A4: проверка раскладки подвала в КОДЕ @balloo/ui (chrome.css),
// а не в макете.
//
// Тик. 1796322339 (03.12.2026): мобильный подвал переделан в ОДНУ строку,
// поэтому DOM теперь ДВА разных (Footer.tsx рендерит их по ширине):
//   десктоп (>600px) — строка ссылок + два тикера + копирайт (display:contents,
//                    порядок через order): © → ltr → Поддержка → rtl → правовые;
//   мобил  (≤600px) — ОДНА строка: один чередующийся тикер + копирайт,
//                    все ссылки — в меню копирайта.
// Скрипт проверяет каждый вьюпорт соответствующим DOM-вариантом.
//
// data-theme="dark" обязателен: переменные --border-color/--border-strong
// объявлены в [data-theme='dark'] (themes.css), а не в :root — без него
// рамка не вычисляется и проверка даёт ложное нарушение.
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

const TICKER = (dir) =>
  `<span class="balloo-footer__ticker-wrap"><span class="balloo-footer__ticker balloo-footer__ticker--${dir}"><span class="balloo-footer__ticker-track"><span class="balloo-footer__ticker-run"><i class="balloo-footer__morse balloo-footer__morse--dash"></i><i class="balloo-footer__morse balloo-footer__morse--gap"></i><i class="balloo-footer__morse balloo-footer__morse--dot"></i></span></span></span></span>`;

const COPYRIGHT = `<div class="balloo-footer__left"><button type="button" class="balloo-footer__copyright">© Balloo Messenger 2026</button></div>`;

// Десктопный DOM = Footer.tsx при innerWidth > 600
const HTML_DESKTOP = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8">
<link rel="stylesheet" href="THEMES">
<link rel="stylesheet" href="CHROME">
<style>html,body{margin:0} .stage{position:fixed;left:0;right:0;bottom:0}</style>
</head><body data-theme="dark">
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
    ${TICKER('ltr')}
    ${TICKER('rtl')}
    ${COPYRIGHT}
  </div>
</footer>
</div>
</body></html>`;

// Мобильный DOM = Footer.tsx при innerWidth ≤ 600 (тик. 1796322339):
// верхней строки нет, тикер один (FooterMorseSequence), класс --mobile на footer
const HTML_MOBILE = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8">
<link rel="stylesheet" href="THEMES">
<link rel="stylesheet" href="CHROME">
<style>html,body{margin:0} .stage{position:fixed;left:0;right:0;bottom:0}</style>
</head><body data-theme="dark">
<div class="stage">
<footer class="balloo-footer balloo-footer--mobile">
  <div class="balloo-footer__row balloo-footer__row--bottom">
    ${TICKER('ltr')}
    ${COPYRIGHT}
  </div>
</footer>
</div>
</body></html>`;


function fileUri(rel) {
  return 'file://' + path.join(ROOT, rel);
}

function writePage(name, html) {
  const tmp = path.join(os.tmpdir(), `balloo-footer-${name}.html`);
  fs.writeFileSync(
    tmp,
    html.replace('THEMES', fileUri('packages/ui/src/styles/themes.css')).replace(
      'CHROME',
      fileUri('packages/ui/src/styles/chrome.css')
    ),
    'utf8'
  );
  return tmp;
}

(async () => {
  const tmpDesktop = writePage('desktop', HTML_DESKTOP);
  const tmpMobile = writePage('mobile', HTML_MOBILE);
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
    const mobile = width <= 600;
    const label = `code @${width}`;
    const page = await browser.newPage();
    await page.setViewport({ width, height: 600, deviceScaleFactor: 1 });
    await page.goto('file://' + (mobile ? tmpMobile : tmpDesktop), { waitUntil: 'load' });
    await new Promise((r) => setTimeout(r, 200));

    const d = await collect(page);
    if (!d.footer || !d.copyright || !d.rowBottom) {
      problems.push(`${label}: не найдены ряды/копирайт`);
      await page.close();
      continue;
    }

    if (mobile) {
      // Тик. 1796322339: ОДНА строка, один чередующийся тикер, копирайт справа.
      if (d.rowTop) problems.push(`${label}: на мобиле верхней строки ссылок быть не должно`);
      if (d.tickers.length !== 1) {
        problems.push(`${label}: тикеров ${d.tickers.length}, ожидалось 1 (один на оба текста)`);
      }
      const rightGap = d.vw - (d.copyright.x + d.copyright.w);
      if (rightGap < 0 || rightGap > 24) {
        problems.push(`${label}: копирайт не прижат к правому краю (gap=${rightGap})`);
      }
      const t = d.tickers[0];
      if (t) {
        if (t.x + t.w > d.copyright.x + 1) problems.push(`${label}: тикер не слева от копирайта`);
        if (t.w < 20) problems.push(`${label}: тикер сжат до ${t.w}px`);
      }
      // Подвал — одна строка: высота не больше двух строк текста
      if (d.footer.h > 60) problems.push(`${label}: подвал ${d.footer.h}px — это больше одной строки`);
      // Рамка кнопки копирайта (тик. 1796322339)
      const cb = await page.evaluate(() => {
        const cs = getComputedStyle(document.querySelector('.balloo-footer__copyright'));
        return { w: parseFloat(cs.borderTopWidth) || 0, style: cs.borderTopStyle };
      });
      if (cb.w < 1 || cb.style === 'none') {
        problems.push(`${label}: у кнопки копирайта нет рамки (width=${cb.w}, style=${cb.style})`);
      }
      console.log(
        `[${label}] footer ${d.footer.w}x${d.footer.h}; © x=${d.copyright.x}..${d.copyright.x + d.copyright.w}; ` +
          `тикер: ${t ? `${t.dir}@${t.x}+${t.w}` : 'нет'}; рамка ©: ${cb.w} ${cb.style}`
      );
    } else {
      if (!d.rowTop) {
        problems.push(`${label}: на десктопе нет верхней строки ссылок`);
        await page.close();
        continue;
      }
      // Десктоп: одна строка, прежний порядок © → ltr → Поддержка → rtl → правовые.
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
  fs.unlinkSync(tmpDesktop);
  fs.unlinkSync(tmpMobile);

  if (problems.length) {
    console.log('\n=== НАРУШЕНИЯ ===');
    for (const p of problems) console.log(' - ' + p);
    process.exit(1);
  }
  console.log(
    '\n=== OK: подвал в коде — мобил (360/600): ОДНА строка, один тикер + копирайт с рамкой; ' +
      'десктоп (1280): прежняя одна строка © → ltr → Поддержка → rtl → правовые ==='
  );
  console.log('Скриншоты: tickets/active/artifacts/1796029272/footer-{360,600,1280}.png');
})();
