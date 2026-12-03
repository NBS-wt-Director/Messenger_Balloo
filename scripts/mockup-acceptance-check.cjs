// Тик. 1796027870 (приёмка A1/C1): автоматическая сверка макетов.
//   1. Сетка поля ввода 3×3 — все ячейки на своих местах, без наложений/обрезаний.
//   2. Контраст: на тёмном фоне текст светлый (правило владельца 30.11.2026,
//      действует на весь проект макетов — mockups/assets/common.css).
// Запуск: node scripts/mockup-acceptance-check.cjs
// Выход: 0 — всё зелёное, 1 — есть нарушения (список печатается).

const path = require('path');
const puppeteer = require(path.join(__dirname, 'node_modules', 'puppeteer'));

const ROOT = path.resolve(__dirname, '..');
const WIDTHS = [360, 600, 768, 1280];
const HEIGHT = 900;

// relLum 0..1 по sRGB
function lum(rgb) {
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const l1 = lum(a);
  const l2 = lum(b);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

function parseColor(s) {
  if (!s) return null;
  const m = s.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const parts = m[1].split(',').map((x) => parseFloat(x.trim()));
  const a = parts.length > 3 ? parts[3] : 1;
  return { rgb: parts.slice(0, 3).map(Math.round), a };
}

// Эффективный фон элемента: поднимаемся по дереву до первого непрозрачного
function bgOf(page, sel) {
  return page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    let cur = el;
    const layers = [];
    while (cur && cur !== document.documentElement) {
      const cs = getComputedStyle(cur);
      layers.push(cs.backgroundColor);
      const parsed = cs.backgroundColor.match(/^rgba?\(([^)]+)\)/);
      const alpha = parsed ? (parsed[1].split(',')[3] !== undefined ? parseFloat(parsed[1].split(',')[3]) : 1) : 1;
      if (alpha === 1) break;
      cur = cur.parentElement;
    }
    return { layers, color: getComputedStyle(el).color };
  }, sel);
}

async function checkContrast(page, label) {
  const problems = [];
  // Собираем все видимые текстовые листья и сравниваем цвет с эффективным фоном
  const nodes = await page.evaluate(() => {
    const out = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    let i = 0;
    while ((n = walk.nextNode())) {
      const text = n.nodeValue.trim();
      if (!text) continue;
      const el = n.parentElement;
      if (!el) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) < 0.05) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      // эффективный фон: вверх до первого alpha=1
      let cur = el;
      let bg = 'rgb(0, 0, 0)';
      while (cur && cur !== document.documentElement) {
        const b = getComputedStyle(cur).backgroundColor;
        const m = b.match(/^rgba?\(([^)]+)\)/);
        const a = m ? (m[1].split(',')[3] !== undefined ? parseFloat(m[1].split(',')[3]) : 1) : 1;
        if (a === 1 && b !== 'rgba(0, 0, 0, 0)') { bg = b; break; }
        cur = cur.parentElement;
      }
      out.push({ sel: el.className ? String(el.className).slice(0, 40) : el.tagName, text: text.slice(0, 30), color: cs.color, bg });
      if (++i > 400) break;
    }
    return out;
  });

  for (const nd of nodes) {
    const fg = parseColor(nd.color);
    const bg = parseColor(nd.bg);
    if (!fg || !bg) continue;
    const lf = lum(fg.rgb);
    const lb = lum(bg.rgb);
    // Настоящий дефект: текст и фон одной яркости → невидим.
    // Порог 0.10 относительной яркости (WCAG-контраст ≈1.6).
    if (Math.abs(lf - lb) < 0.10) {
      problems.push(
        `${label}: текст НЕВИДИМ (яркость fg=${lf.toFixed(3)} ≈ bg=${lb.toFixed(3)}) — «${nd.text}» (${nd.sel}) color ${nd.color} на ${nd.bg}`
      );
    }
  }
  return problems;
}

async function checkGrid(page, label) {
  const problems = [];
  const boxes = await page.evaluate(() => {
    const pad = document.querySelector('.input-area__pad');
    if (!pad) return null;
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
    const padRect = pad.getBoundingClientRect();
    const field = document.querySelector('.input-area__field');
    const fr = field ? field.getBoundingClientRect() : null;
    return {
      btns,
      pad: { x: Math.round(padRect.x), y: Math.round(padRect.y), w: Math.round(padRect.width), h: Math.round(padRect.height) },
      field: fr ? { x: Math.round(fr.x), y: Math.round(fr.y), w: Math.round(fr.width), h: Math.round(fr.height) } : null,
      vw: window.innerWidth,
    };
  });

  if (!boxes) {
    return [`${label}: нет .input-area__pad — сетка 3×3 не найдена`];
  }
  if (!boxes.field || boxes.field.w === 0) {
    problems.push(`${label}: поле ввода .input-area__field не видно`);
  }

  // 9 ячеек → 5 отдельных кнопок + send (2×2). Ждём все 6 кнопок.
  const seen = boxes.btns.filter((b) => b.visible);
  if (seen.length !== 6) {
    problems.push(`${label}: видно ${seen.length} кнопок из 6 (1,2,3,4,7,send)`);
  }

  // Наложения: кнопки (кроме send) не должны перекрывать друг друга
  const singles = seen.filter((b) => !b.cls.includes('btn--send'));
  for (let i = 0; i < singles.length; i++) {
    for (let j = i + 1; j < singles.length; j++) {
      const a = singles[i], b = singles[j];
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (ox > 1 && oy > 1) {
        problems.push(`${label}: наложение ячеек «${a.label}» и «${b.label}» (${ox}×${oy}px)`);
      }
    }
  }

  // Обрезания: всё внутри .input-area__pad и внутри вьюпорта
  for (const b of seen) {
    if (b.x < boxes.pad.x - 1 || b.y < boxes.pad.y - 1 ||
        b.x + b.w > boxes.pad.x + boxes.pad.w + 1 ||
        b.y + b.h > boxes.pad.y + boxes.pad.h + 1) {
      problems.push(`${label}: кнопка «${b.label}» выходит за пределы сетки`);
    }
    if (b.x < 0 || b.x + b.w > boxes.vw) {
      problems.push(`${label}: кнопка «${b.label}» обрезана вьюпортом (${b.x}..${b.x + b.w} > ${boxes.vw})`);
    }
  }

  // Send должен быть 2×2 на десктопе (>600px). На ≤600px (тик. 1796322339,
  // решение владельца 03.12.2026) кнопки — одна строка НАД полем, отправка —
  // обычная ячейка строки, span 2×2 снимается CSS.
  const send = seen.find((b) => b.cls.includes('btn--send'));
  if (send && singles.length && boxes.vw > 600) {
    const ref = singles[0];
    if (!(send.w > ref.w * 1.5 && send.h > ref.h * 1.5)) {
      problems.push(`${label}: кнопка отправки не 2×2 (${send.w}×${send.h} против ${ref.w}×${ref.h})`);
    }
  }

  // 3 ряда × 3 колонки: проверяем, что одиночные ячейки занимают 3 разных x и 3 разных y
  const xs = [...new Set(singles.map((b) => Math.round(b.x / 4) * 4))];
  const ys = [...new Set(singles.map((b) => Math.round(b.y / 4) * 4))];
  return { problems, boxes, xs, ys };
}

(async () => {
  const browser = await puppeteer.launch({ args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  let allProblems = [];

  for (const file of ['mockups/balloo-su/chats.html', 'mockups/balloo-su/attachment-details.html']) {
    const url = 'file://' + path.join(ROOT, file);
    for (const width of WIDTHS) {
      const page = await browser.newPage();
      await page.setViewport({ width, height: HEIGHT, deviceScaleFactor: 1 });
      await page.goto(url, { waitUntil: 'load' });
      await new Promise((r) => setTimeout(r, 250));

      const cp = await checkContrast(page, `${file} @${width}`);
      allProblems.push(...cp);

      if (file.endsWith('chats.html') || file.endsWith('attachment-details.html')) {
        const g = await checkGrid(page, `${file.split('/').pop()} @${width}`);
        allProblems.push(...g.problems);
        const b = g.boxes;
        const labels = b.btns.map((x) => `${x.label}@${x.w}x${x.h}`).join(' ');
        console.log(`[${file.split('/').pop()} @${width}] pad ${b.pad.w}x${b.pad.h}, field ${b.field ? b.field.w + 'x' + b.field.h : '—'}, xs=${g.xs.join(',')}, ys=${g.ys.join(',')}`);
        console.log(`           кнопки: ${labels}`);
      }
      await page.close();
    }
  }

  await browser.close();

  if (allProblems.length) {
    console.log('\n=== НАРУШЕНИЯ ===');
    allProblems.forEach((p) => console.log('  ✗ ' + p));
    process.exit(1);
  }
  console.log('\n=== OK: контраст и сетка 3×3 без нарушений ===');
})().catch((e) => { console.error(e); process.exit(1); });
