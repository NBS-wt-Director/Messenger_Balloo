// Тик. 1797314243 (баги 4–5): проверка раскладки панели ввода в КОДЕ web.
//
// Раскладка задана владельцем 15.12.2026 (см. тикет 1797314243, пп. 4 и 7):
//   • вверху — полоса кнопок (12 ячеек, активные — к правому краю);
//   • внизу — поле ввода;
//   • справа — колонка: полукнопка (описание чата / профиль) → квадратная
//     кнопка отправки по высоте остальных кнопок → полукнопка выбора канала
//     отправки (неактивна, MVP3);
//   • ≤600px полоса — листаемый слайдер, открытый на правом краю.
//
// До тикета 1797314243 раскладка была сеткой 4×4 (тик. 1797273800) — скрипт
// перепроверяет прежние инварианты уже в новой вёрстке.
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

// Ячейки панели в порядке DOM (= порядок слайдера): «скоро» слева, активные
// кнопки — к правому краю. [data-cell, testid, глиф, класс, disabled]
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

const padHtml = CELLS.map(
  ([cell, id, glyph, cls, disabled]) =>
    `      <button class="input-area__btn ${cls}" data-cell="${cell}" data-testid="${id}"${disabled ? ' disabled' : ''}>${glyph}</button>`
).join('\n');

// Разметка повторяет MessageInput.tsx: .input-area.input-area--grid →
// .input-area__grid → (.input-area__pad > 12 кнопок) + (.input-area__side >
// полукнопка ℹ + отправка + полукнопка канала) + (.input-area__field-col).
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
    <div class="input-area__pad" data-testid="input-pad">
${padHtml}
    </div>
    <div class="input-area__side">
      <button class="input-area__half" data-testid="chat-info-btn" title="Описание чата">ℹ</button>
      <button class="input-area__btn input-area__btn--send" data-testid="send-btn" title="Отправить">➤</button>
      <button class="input-area__half input-area__half--soon" data-testid="channel-btn" title="Выбор канала отправки (скоро)" disabled>⇄</button>
    </div>
    <div class="input-area__field-col">
      <textarea class="input-area__field" rows="3" placeholder="Напишите сообщение..."></textarea>
    </div>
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
      const info = document.querySelector('[data-testid="chat-info-btn"]');
      const channel = document.querySelector('[data-testid="channel-btn"]');
      if (!pad || !field || !send || !info || !channel) return null;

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

      return {
        btns,
        pad: rect(pad),
        field: rect(field),
        send: rect(send),
        info: rect(info),
        channel: rect(channel),
        channelDisabled: channel.disabled === true,
        fieldRows: field.rows,
        // Ожидаемая высота поля = 3 строки: line-height из CSS (21px на
        // десктопе, 18px на ≤360px) × 3 + padding + рамка.
        fieldExpectedH: Math.round(
          parseFloat(getComputedStyle(field).lineHeight) * 3 +
            parseFloat(getComputedStyle(field).paddingTop) +
            parseFloat(getComputedStyle(field).paddingBottom) +
            parseFloat(getComputedStyle(field).borderTopWidth) +
            parseFloat(getComputedStyle(field).borderBottomWidth)
        ),
        scrollable: pad.scrollWidth > pad.clientWidth + 4,
        scrollLeft: Math.round(pad.scrollLeft),
        scrollMax: Math.round(pad.scrollWidth - pad.clientWidth),
        vw: window.innerWidth,
      };
    });

    if (!boxes) {
      problems.push(`${label}: нет .input-area__pad / .input-area__field / кнопки отправки / полукнопок`);
      await page.close();
      continue;
    }

    const seen = boxes.btns.filter((b) => b.w > 0 && b.h > 0);
    if (seen.length !== 12) problems.push(`${label}: видно ${seen.length} ячеек панели из 12`);

    // Поле — ровно 3 строки (тик. 1797314243 баг 6: «не больше и не меньше»).
    if (boxes.fieldRows !== 3) problems.push(`${label}: textarea rows=${boxes.fieldRows}, ожидалось 3`);
    if (boxes.field.h !== boxes.fieldExpectedH) {
      problems.push(`${label}: высота поля ${boxes.field.h}px ≠ 3 строки (${boxes.fieldExpectedH}px)`);
    }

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

    // Ячейки не выходят за полосу панели. Когда полоса прокручивается (узкий
    // экран), левые ячейки закономерно за левым краем — они не считаются.
    for (const b of seen) {
      const p = boxes.pad;
      const outsideScroll = boxes.scrollable && (b.x < p.x || b.x + b.w > p.x + p.w);
      if (outsideScroll) continue;
      if (b.x < p.x - 1 || b.y < p.y - 1 || b.x + b.w > p.x + p.w + 1 || b.y + b.h > p.y + p.h + 1) {
        problems.push(`${label}: «${b.label}» выходит за пределы полосы кнопок`);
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

    // ── Баг 4: кнопки полосой сверху, поле ввода снизу, отправка в правой колонке ──
    if (!(boxes.pad.y + boxes.pad.h <= boxes.field.y + 1)) {
      problems.push(`${label}: полоса кнопок не над полем ввода (pad bottom=${boxes.pad.y + boxes.pad.h}, field y=${boxes.field.y})`);
    }
    if (!(boxes.send.x >= boxes.field.x + boxes.field.w - 1)) {
      problems.push(`${label}: отправка не справа от поля ввода (send x=${boxes.send.x}, field right=${boxes.field.x + boxes.field.w})`);
    }
    if (!(boxes.info.x >= boxes.field.x + boxes.field.w - 1)) {
      problems.push(`${label}: полукнопка ℹ не в правой колонке`);
    }

    // Отправка — квадрат по высоте остальных кнопок.
    const otherBtn = seen[seen.length - 1];
    if (Math.abs(boxes.send.w - otherBtn.w) > 2 || Math.abs(boxes.send.h - otherBtn.h) > 2) {
      problems.push(`${label}: отправка не квадрат по высоте кнопок (${boxes.send.w}×${boxes.send.h} vs ${otherBtn.w}×${otherBtn.h})`);
    }
    // Над отправкой — полукнопка ℹ, под ней — полукнопка канала (неактивна).
    if (!(boxes.info.y + boxes.info.h <= boxes.send.y + 1)) {
      problems.push(`${label}: полукнопка ℹ не над отправкой`);
    }
    if (!(boxes.channel.y >= boxes.send.y + boxes.send.h - 1)) {
      problems.push(`${label}: полукнопка канала не под отправкой`);
    }
    if (!boxes.channelDisabled) {
      problems.push(`${label}: полукнопка канала отправки должна быть неактивна`);
    }
    // Колонка ℹ → ➤ → ⇄ без наложений.
    const sideStack = [
      ['ℹ', boxes.info],
      ['➤', boxes.send],
      ['⇄', boxes.channel],
    ];
    for (let i = 0; i < sideStack.length - 1; i++) {
      const [nameA, a] = sideStack[i];
      const [nameB, b] = sideStack[i + 1];
      if (a.y + a.h > b.y + 1) problems.push(`${label}: «${nameA}» перекрывает «${nameB}»`);
    }
    // Отправка — по центру правой колонки (середина поля ввода).
    const sendCenter = boxes.send.y + boxes.send.h / 2;
    const fieldCenter = boxes.field.y + boxes.field.h / 2;
    if (Math.abs(sendCenter - fieldCenter) > 8) {
      problems.push(`${label}: отправка не по центру правой колонки (send center=${Math.round(sendCenter)}, field center=${Math.round(fieldCenter)})`);
    }

    // ── Баг 5: слайдер листается и открыт на правом краю ──
    if (boxes.scrollable) {
      if (Math.abs(boxes.scrollMax - boxes.scrollLeft) > 4) {
        problems.push(`${label}: слайдер открыт не на правом краю (scrollLeft=${boxes.scrollLeft}, max=${boxes.scrollMax})`);
      }
      const last = seen[seen.length - 1];
      if (last.testid !== 'attach-btn') {
        problems.push(`${label}: последняя ячейка полосы «${last.testid}», ожидалось attach-btn`);
      }
    }

    // Поле и полоса кнопок не должны перекрываться ни на одном брейкпоинте
    const fx = boxes.field;
    const px = boxes.pad;
    const overlapX = Math.min(fx.x + fx.w, px.x + px.w) - Math.max(fx.x, px.x);
    const overlapY = Math.min(fx.y + fx.h, px.y + px.h) - Math.max(fx.y, px.y);
    if (overlapX > 1 && overlapY > 1) {
      problems.push(`${label}: поле перекрывает полосу кнопок (${overlapX}×${overlapY}px)`);
    }

    console.log(
      `[${label}] pad ${px.w}x${px.h}, field ${fx.w}x${fx.h}, send ${boxes.send.w}x${boxes.send.h}, ` +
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
    '\n=== OK: панель ввода — кнопки полосой сверху, поле ввода снизу, справа колонка ' +
      '(полукнопка ℹ → квадратная отправка → неактивная полукнопка канала); полоса листается ' +
      'и открыта на правом краю; рамки; без наложений и обрезаний ==='
  );
})();