// Тик. 1796027870 C11: проверка раскладки панели ввода в КОДЕ web (не в макете).
//
// mockup-acceptance-check.cjs сверяет макеты. Этот скрипт берёт те же
// классы, которые реально рендерит MessageInput.tsx, и подключает стили
// приложения (packages/web/src/styles/*), чтобы убедиться: сетка 3×3
// живёт и в собранном клиенте, без наложений и обрезаний на
// 360 / 600 / 768 / 1280 px.
//
// Запуск: node scripts/input-grid-code-check.cjs
// Выход: 0 — зелёное, 1 — есть нарушения.

const path = require('path');
const fs = require('fs');
const os = require('os');
const puppeteer = require(path.join(__dirname, 'node_modules', 'puppeteer'));

const ROOT = path.resolve(__dirname, '..');
const WIDTHS = [360, 600, 768, 1280];
const HEIGHT = 900;

// Разметка повторяет MessageInput.tsx: .input-area.input-area--grid →
// .input-area__grid → (.input-area__field-col > textarea) + (.input-area__pad > 6 кнопок)
const HTML = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8">
<link rel="stylesheet" href="THEMES">
<link rel="stylesheet" href="DESIGN">
<link rel="stylesheet" href="CHAT">
<style>html,body{margin:0} .stage{position:fixed;left:0;right:0;bottom:0}</style>
</head><body data-theme="dark">
<div class="stage">
<div class="input-area input-area--grid" style="position:relative;">
  <div class="input-area__grid">
    <div class="input-area__field-col">
      <textarea class="input-area__field" rows="3" placeholder="Напишите сообщение..."></textarea>
    </div>
    <div class="input-area__pad">
      <button class="input-area__btn" title="Вложения">📎</button>
      <button class="input-area__btn" title="Смайлики">😊</button>
      <button class="input-area__btn" title="Отложенные сообщения">⏱<span class="input-area__btn-badge">3</span></button>
      <button class="input-area__btn" title="Аудиосообщение">🎤</button>
      <button class="input-area__btn input-area__btn--more" title="Ещё" disabled>⋯</button>
      <button class="input-area__btn input-area__btn--send" title="Отправить">➤</button>
    </div>
  </div>
</div>
</div>
</body></html>`;

function fileUri(rel) {
  return 'file://' + path.join(ROOT, rel);
}

(async () => {
  const tmp = path.join(os.tmpdir(), 'balloo-input-grid-code.html');
  fs.writeFileSync(
    tmp,
    HTML.replace('THEMES', fileUri('packages/web/src/styles/themes.css'))
      .replace('DESIGN', fileUri('packages/web/src/styles/design-system.css'))
      .replace('CHAT', fileUri('packages/web/src/styles/chat.css')),
    'utf8'
  );

  const browser = await puppeteer.launch({ args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  const problems = [];

  for (const width of WIDTHS) {
    const label = `code @${width}`;
    const page = await browser.newPage();
    await page.setViewport({ width, height: HEIGHT, deviceScaleFactor: 1 });
    await page.goto('file://' + tmp, { waitUntil: 'load' });
    await new Promise((r) => setTimeout(r, 200));

    const boxes = await page.evaluate(() => {
      const pad = document.querySelector('.input-area__pad');
      const field = document.querySelector('.input-area__field');
      if (!pad || !field) return null;
      const fr = field.getBoundingClientRect();
      const pr = pad.getBoundingClientRect();
      const btns = [...pad.querySelectorAll('.input-area__btn')].map((b) => {
        const r = b.getBoundingClientRect();
        return {
          label: b.textContent.trim(),
          cls: b.className,
          x: Math.round(r.x), y: Math.round(r.y),
          w: Math.round(r.width), h: Math.round(r.height),
          visible: r.width > 0 && r.height > 0,
        };
      });
      return {
        btns,
        pad: { x: Math.round(pr.x), y: Math.round(pr.y), w: Math.round(pr.width), h: Math.round(pr.height) },
        field: { x: Math.round(fr.x), y: Math.round(fr.y), w: Math.round(fr.width), h: Math.round(fr.height) },
        fieldRows: field.rows,
        fieldH: Math.round(fr.height),
        vw: window.innerWidth,
      };
    });

    if (!boxes) {
      problems.push(`${label}: нет .input-area__pad / .input-area__field`);
      await page.close();
      continue;
    }

    const seen = boxes.btns.filter((b) => b.visible);
    if (seen.length !== 6) problems.push(`${label}: видно ${seen.length} кнопок из 6`);

    // Поле — минимум 3 строки
    if (boxes.fieldRows !== 3) problems.push(`${label}: textarea rows=${boxes.fieldRows}, ожидалось 3`);
    if (boxes.fieldH < 60) problems.push(`${label}: высота поля ${boxes.fieldH}px < 3 строк`);

    const singles = seen.filter((b) => !b.cls.includes('btn--send'));
    for (let i = 0; i < singles.length; i++) {
      for (let j = i + 1; j < singles.length; j++) {
        const a = singles[i], b = singles[j];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (ox > 1 && oy > 1) problems.push(`${label}: наложение «${a.label}»/«${b.label}» ${ox}×${oy}px`);
      }
    }

    for (const b of seen) {
      if (b.x < boxes.pad.x - 1 || b.y < boxes.pad.y - 1 ||
          b.x + b.w > boxes.pad.x + boxes.pad.w + 1 ||
          b.y + b.h > boxes.pad.y + boxes.pad.h + 1) {
        problems.push(`${label}: «${b.label}» выходит за пределы сетки`);
      }
      if (b.x < 0 || b.x + b.w > boxes.vw) {
        problems.push(`${label}: «${b.label}» обрезана вьюпортом (${b.x}..${b.x + b.w} > ${boxes.vw})`);
      }
    }

    // Рамки кнопкам (тик. 1796322339, требование владельца)
    const borders = await page.evaluate(() =>
      [...document.querySelectorAll('.input-area__btn')].map((b) => {
        const cs = getComputedStyle(b);
        return {
          label: b.textContent.trim(),
          w: parseFloat(cs.borderTopWidth) || 0,
          style: cs.borderTopStyle,
        };
      })
    );
    for (const br of borders) {
      if (br.w < 1 || br.style === 'none') {
        problems.push(`${label}: у кнопки «${br.label}» нет рамки (width=${br.w}, style=${br.style})`);
      }
    }

    const send = seen.find((b) => b.cls.includes('btn--send'));

    if (width <= 600) {
      // Тик. 1796322339: на мобиле — ОДНА СТРОКА НАД полем ввода.
      // Порядок: вложение первое, отправка последняя.
      // Порядок строки: вложение (📎) первой, отправка (➤) последней
      if (seen[0] && seen[0].label !== '📎') {
        problems.push(`${label}: первая кнопка строки «${seen[0].label}», ожидалось 📎 (вложение)`);
      }
      if (send && seen[seen.length - 1] !== send) {
        problems.push(`${label}: отправка не последняя в строке (${seen[seen.length - 1]?.label})`);
      }
      // Все кнопки — один ряд (одинаковый центр по вертикали)
      const cy = seen.map((b) => b.y + b.h / 2);
      if (Math.max(...cy) - Math.min(...cy) > 4) {
        problems.push(`${label}: кнопки не в одну строку (cy разброс ${Math.max(...cy) - Math.min(...cy)}px)`);
      }
      // Строка кнопок — НАД полем
      if (!(boxes.pad.y + boxes.pad.h <= boxes.field.y + 1)) {
        problems.push(`${label}: панель кнопок не над полем (pad y=${boxes.pad.y}+${boxes.pad.h}, field y=${boxes.field.y})`);
      }
      // Отправка на мобиле — обычная ячейка, не 2×2
      if (send) {
        const ref = singles[0];
        if (ref && (send.w > ref.w * 1.5 || send.h > ref.h * 1.5)) {
          problems.push(`${label}: на мобиле отправка не должна быть 2×2 (${send.w}×${send.h} vs ${ref.w}×${ref.h})`);
        }
      }
    } else {
      // Десктоп: сетка 3×3, отправка 2×2, панель справа от поля
      if (send && singles.length) {
        const ref = singles[0];
        if (!(send.w > ref.w * 1.5 && send.h > ref.h * 1.5)) {
          problems.push(`${label}: отправка не 2×2 (${send.w}×${send.h} vs ${ref.w}×${ref.h})`);
        }
      }
      if (!(boxes.pad.x > boxes.field.x)) {
        problems.push(`${label}: на десктопе панель должна быть справа от поля`);
      }
    }

    // Поле и сетка не должны перекрываться ни на одном брейкпоинте
    const fx = boxes.field, px = boxes.pad;
    const overlapX = Math.min(fx.x + fx.w, px.x + px.w) - Math.max(fx.x, px.x);
    const overlapY = Math.min(fx.y + fx.h, px.y + px.h) - Math.max(fx.y, px.y);
    if (overlapX > 1 && overlapY > 1) {
      problems.push(`${label}: поле перекрывает сетку кнопок (${overlapX}×${overlapY}px)`);
    }
    if (fx.w + px.w - Math.min(overlapX, 0) > boxes.vw + 1 && overlapY <= 1) {
      // строкой: суммарная ширина допустима только если они в разных рядах
    }
    if (fx.x < 0 || fx.x + fx.w > boxes.vw) {
      problems.push(`${label}: поле обрезано вьюпортом (${fx.x}..${fx.x + fx.w})`);
    }

    console.log(
      `[${label}] pad ${boxes.pad.w}x${boxes.pad.h}, field ${boxes.field.w}x${boxes.field.h}, ` +
      `кнопки: ${seen.map((b) => `${b.label}@${b.w}x${b.h}`).join(' ')}`
    );
    await page.close();
  }

  await browser.close();
  fs.unlinkSync(tmp);

  if (problems.length) {
    console.log('\n=== НАРУШЕНИЯ ===');
    for (const p of problems) console.log(' - ' + p);
    process.exit(1);
  }
  console.log(
    '\n=== OK: панель ввода в коде — ≤600px одна строка НАД полем (📎 первой, ➤ последней), ' +
      '>600px сетка 3×3 с отправкой 2×2; рамки на кнопках; без наложений и обрезаний ==='
  );
})();
