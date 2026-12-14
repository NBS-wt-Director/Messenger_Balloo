// Тик. 1797273800: проверка раскладки панели ввода в КОДЕ web (не в макете).
//
// Раскладка задана владельцем 14.12.2026 (см. tickets/active/
// 1797273800-message-input-grid-4x4.md):
//   • десктоп (>600px): сетка 4×4 — 12 ячеек + отправка ОДНОЙ кнопкой на
//     4 плитки (2×2) справа снизу; 📎/😊 — крайняя правая линия над ней,
//     🎤/🎥 — следующая линия;
//   • мобильные (≤600px): отправка справа на высоту поля + кнопок, слева —
//     те же 12 кнопок листаемым слайдером, открытым на правом краю.
//
// Скрипт берёт классы, которые реально рендерит MessageInput.tsx, и
// подключает стили приложения, чтобы убедиться: раскладка живёт и в
// собранном клиенте, без наложений и обрезаний на 360 / 600 / 768 / 1280 px.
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

// Ячейки панели в порядке DOM (= порядок мобильного слайдера): «скоро»
// слева, активные кнопки — к правому краю.
// [data-cell, testid, глиф, класс, disabled]
const CELLS = [
  [5, 'soon-btn-5', '⋯', 'input-area__btn--soon', true],
  [6, 'soon-btn-6', '⋯', 'input-area__btn--soon', true],
  [9, 'soon-btn-9', '⋯', 'input-area__btn--soon', true],
  [10, 'soon-btn-10', '⋯', 'input-area__btn--soon', true],
  [13, 'soon-btn-13', '⋯', 'input-area__btn--soon', true],
  [14, 'soon-btn-14', '⋯', 'input-area__btn--soon', true],
  [2, 'more-btn', '⋯', 'input-area__btn--more', true],
  [1, 'scheduled-btn', '⏱', '', false],
  [7, 'video-btn', '🎥', 'input-area__btn--video', false],
  [3, 'voice-btn', '🎤', '', false],
  [8, 'emoji-btn', '😊', '', false],
  [4, 'attach-btn', '📎', '', false],
];

function cellStyle(cell) {
  const col = ((cell - 1) % 4) + 2; // +1: первая колонка сетки — поле ввода
  const row = Math.ceil(cell / 4);
  return `grid-column:${col};grid-row:${row}`;
}

const padHtml = CELLS.map(
  ([cell, id, glyph, cls, disabled]) =>
    `      <button class="input-area__btn ${cls}" style="${cellStyle(cell)}" data-cell="${cell}" data-testid="${id}"${disabled ? ' disabled' : ''}>${glyph}</button>`
).join('\n');

// Разметка повторяет MessageInput.tsx: .input-area.input-area--grid →
// .input-area__grid → (.input-area__field-col > textarea) + (.input-area__pad >
// 12 кнопок) + (.input-area__btn--send).
const HTML = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8">
<link rel="stylesheet" href="GLOBAL">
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
    <div class="input-area__pad" data-testid="input-pad">
${padHtml}
    </div>
    <button class="input-area__btn input-area__btn--send" data-testid="send-btn" title="Отправить">➤</button>
  </div>
</div>
</div>
<script>
  // Компонент ставит слайдер на правый край при монтировании — повторяем.
  var pad = document.querySelector('.input-area__pad');
  if (pad) pad.scrollLeft = pad.scrollWidth;
</script>
</body></html>`;

function fileUri(rel) {
  return 'file://' + path.join(ROOT, rel);
}

(async () => {
  const tmp = path.join(os.tmpdir(), 'balloo-input-grid-code.html');
  fs.writeFileSync(
    tmp,
    HTML.replace('GLOBAL', fileUri('packages/web/src/styles/global.css'))
      .replace('THEMES', fileUri('packages/web/src/styles/themes.css'))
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
      const send = document.querySelector('.input-area__btn--send');
      if (!pad || !field || !send) return null;

      const rect = (el) => {
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
      };

      const btns = [...pad.querySelectorAll('.input-area__btn')].map((b) => ({
        label: b.textContent.trim(),
        testid: b.getAttribute('data-testid'),
        cls: b.className,
        ...rect(b),
      }));

      // На десктопе .input-area__pad — display:contents (своего бокса нет):
      // рамку панели считаем как объединение рамок её кнопок.
      const padBox = btns.length
        ? btns.reduce(
            (acc, b) => ({
              x: Math.min(acc.x, b.x),
              y: Math.min(acc.y, b.y),
              right: Math.max(acc.right, b.x + b.w),
              bottom: Math.max(acc.bottom, b.y + b.h),
            }),
            { x: Infinity, y: Infinity, right: -Infinity, bottom: -Infinity }
          )
        : null;

      return {
        btns,
        padBox: padBox && {
          x: padBox.x,
          y: padBox.y,
          w: padBox.right - padBox.x,
          h: padBox.bottom - padBox.y,
        },
        field: rect(field),
        send: rect(send),
        fieldRows: field.rows,
        scrollable: pad.scrollWidth > pad.clientWidth + 4,
        scrollLeft: Math.round(pad.scrollLeft),
        scrollMax: Math.round(pad.scrollWidth - pad.clientWidth),
        vw: window.innerWidth,
      };
    });

    if (!boxes) {
      problems.push(`${label}: нет .input-area__pad / .input-area__field / кнопки отправки`);
      await page.close();
      continue;
    }

    const seen = boxes.btns.filter((b) => b.w > 0 && b.h > 0);
    if (seen.length !== 12) problems.push(`${label}: видно ${seen.length} ячеек панели из 12`);

    // Поле — минимум 3 строки
    if (boxes.fieldRows !== 3) problems.push(`${label}: textarea rows=${boxes.fieldRows}, ожидалось 3`);
    if (boxes.field.h < 60) problems.push(`${label}: высота поля ${boxes.field.h}px < 3 строк`);

    // Ячейки панели не накладываются друг на друга
    for (let i = 0; i < seen.length; i++) {
      for (let j = i + 1; j < seen.length; j++) {
        const a = seen[i];
        const b = seen[j];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (ox > 1 && oy > 1) problems.push(`${label}: наложение «${a.label}»/«${b.label}» ${ox}×${oy}px`);
      }
    }

    // Ячейки не выходят за рамку панели
    for (const b of seen) {
      const p = boxes.padBox;
      if (b.x < p.x - 1 || b.y < p.y - 1 || b.x + b.w > p.x + p.w + 1 || b.y + b.h > p.y + p.h + 1) {
        problems.push(`${label}: «${b.label}» выходит за пределы сетки`);
      }
    }

    // Ничего не обрезано вьюпортом. На мобильных (≤600px) ячейки слайдера
    // слева закономерно уходят за левый край (слайдер открыт на правом краю) —
    // для них проверяем обратное: активные кнопки видны справа, а «скоро» — левее.
    const clippedCheck = width <= 600 ? [boxes.field, boxes.send] : [boxes.field, boxes.send, ...seen];
    for (const el of clippedCheck) {
      if (el.x < -1 || el.x + el.w > boxes.vw + 1) {
        problems.push(`${label}: элемент «${el.testid || 'поле/отправка'}» обрезан вьюпортом (${el.x}..${el.x + el.w} > ${boxes.vw})`);
      }
    }
    if (width <= 600) {
      for (const id of ['attach-btn', 'emoji-btn', 'voice-btn', 'video-btn', 'scheduled-btn']) {
        const b = seen.find((x) => x.testid === id);
        if (!b) continue;
        if (b.x < -1 || b.x + b.w > boxes.vw + 1) {
          problems.push(`${label}: активная кнопка «${id}» не видна на правом краю (${b.x}..${b.x + b.w})`);
        }
      }
    }

    // Рамки кнопкам (тик. 1796322339, требование владельца)
    const borders = await page.evaluate(() =>
      [...document.querySelectorAll('.input-area__btn')].map((b) => {
        const cs = getComputedStyle(b);
        return { label: b.textContent.trim(), w: parseFloat(cs.borderTopWidth) || 0, style: cs.borderTopStyle };
      })
    );
    for (const br of borders) {
      if (br.w < 1 || br.style === 'none') {
        problems.push(`${label}: у кнопки «${br.label}» нет рамки (width=${br.w}, style=${br.style})`);
      }
    }

    const ref = seen[0];
    const send = boxes.send;
    const padRight = boxes.padBox.x + boxes.padBox.w;
    const padBottom = boxes.padBox.y + boxes.padBox.h;

    if (width <= 600) {
      // Мобильные (тик. 1797273800): отправка справа на высоту поля + кнопок,
      // слева листаемый слайдер, открытый на правом краю.
      if (!(send.x >= padRight - 1)) {
        problems.push(`${label}: отправка не справа от слайдера (send x=${send.x}, pad right=${padRight})`);
      }
      if (!(send.x >= boxes.field.x + boxes.field.w - 1)) {
        problems.push(`${label}: отправка не справа от поля ввода`);
      }
      const expectedH = boxes.field.h + boxes.padBox.h;
      if (send.h < expectedH - 12) {
        problems.push(`${label}: отправка не на высоту поля+кнопок (${send.h}px, ожидалось ~${expectedH}px)`);
      }
      if (!(boxes.padBox.y >= boxes.field.y + boxes.field.h - 1)) {
        problems.push(`${label}: слайдер не под полем ввода`);
      }
      // Слайдер действительно листается и открыт на правом краю.
      if (!boxes.scrollable) {
        problems.push(`${label}: слайдер из 12 кнопок не прокручивается`);
      }
      if (Math.abs(boxes.scrollMax - boxes.scrollLeft) > 4) {
        problems.push(`${label}: слайдер открыт не на правом краю (scrollLeft=${boxes.scrollLeft}, max=${boxes.scrollMax})`);
      }
      // Активная кнопка «вложения» — последняя в DOM (крайняя правая).
      const last = seen[seen.length - 1];
      if (last.testid !== 'attach-btn') {
        problems.push(`${label}: последняя ячейка слайдера «${last.testid}», ожидалось attach-btn`);
      }
    } else {
      // Десктоп: сетка 4×4, отправка ОДНОЙ кнопкой на 4 плитки (2×2).
      if (!(send.w > ref.w * 1.5 && send.h > ref.h * 1.5)) {
        problems.push(`${label}: отправка не 2×2 (${send.w}×${send.h} vs ${ref.w}×${ref.h})`);
      }
      // Справа снизу: правый край отправки = правый край сетки, нижний = низ сетки.
      if (Math.abs(send.x + send.w - padRight) > 2) {
        problems.push(`${label}: отправка не прижата к правому краю сетки (send right=${send.x + send.w}, pad right=${padRight})`);
      }
      if (Math.abs(send.y + send.h - padBottom) > 2) {
        problems.push(`${label}: отправка не прижата к низу сетки (send bottom=${send.y + send.h}, pad bottom=${padBottom})`);
      }
      // Панель справа от поля
      if (!(boxes.padBox.x > boxes.field.x)) {
        problems.push(`${label}: на десктопе панель должна быть справа от поля`);
      }
      // Крайняя правая линия над отправкой: 📎 и 😊 — самые правые из ячеек.
      for (const id of ['attach-btn', 'emoji-btn']) {
        const b = seen.find((x) => x.testid === id);
        if (!b) continue;
        const others = seen.filter((x) => x.testid !== id);
        const maxRightOther = Math.max(...others.map((o) => o.x + o.w));
        if (b.x + b.w < maxRightOther - 1) {
          problems.push(`${label}: «${id}» не на крайней правой линии (right=${b.x + b.w}, max=${maxRightOther})`);
        }
      }
      // 🎤/🎥 — следующая линия левее
      const attach = seen.find((x) => x.testid === 'attach-btn');
      for (const id of ['voice-btn', 'video-btn']) {
        const b = seen.find((x) => x.testid === id);
        if (!b || !attach) continue;
        if (!(b.x + b.w <= attach.x + 1)) {
          problems.push(`${label}: «${id}» не на линии левее вложений`);
        }
      }
    }

    // Поле и сетка не должны перекрываться ни на одном брейкпоинте
    const fx = boxes.field;
    const px = boxes.padBox;
    const overlapX = Math.min(fx.x + fx.w, px.x + px.w) - Math.max(fx.x, px.x);
    const overlapY = Math.min(fx.y + fx.h, px.y + px.h) - Math.max(fx.y, px.y);
    if (overlapX > 1 && overlapY > 1) {
      problems.push(`${label}: поле перекрывает сетку кнопок (${overlapX}×${overlapY}px)`);
    }

    console.log(
      `[${label}] pad ${px.w}x${px.h}, field ${fx.w}x${fx.h}, send ${send.w}x${send.h}, ` +
        `scroll ${boxes.scrollLeft}/${boxes.scrollMax}`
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
    '\n=== OK: панель ввода в коде — десктоп 4×4 (12 ячеек, отправка 2×2 справа снизу, ' +
      '📎/😊 на крайней правой линии, 🎤/🎥 на следующей); ≤600px отправка справа на высоту ' +
      'поля+кнопок, слева слайдер 12 кнопок, открыт на правом краю; рамки; без наложений и обрезаний ==='
  );
})();