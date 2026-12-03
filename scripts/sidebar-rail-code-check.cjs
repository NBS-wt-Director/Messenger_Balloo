// Тик. 1796029272 B7: проверка мобильной левой панели в КОДЕ web (chat.css),
// не в макете. Разметка повторяет MainLayout.tsx + Sidebar.tsx + NavItem.tsx
// (те же классы и inline-стили), стили — приложения.
//
// Проверяет:
//   ≤768px  — свёрнутая панель = рейл 48px, иконка целиком внутри рейла
//             (не обрезана), список чатов занимает остаток ширины, ничего
//             не вылезает за вьюпорт; раскрытая панель = 100% ширины.
//   1280px  — рейл 64px / раскрытая 280px (прежнее поведение).
//
// Запуск: node scripts/sidebar-rail-code-check.cjs
// Скриншоты: tickets/active/artifacts/1796029272/rail-<state>-<width>.png
// Выход: 0 — зелёное, 1 — есть нарушения.

const path = require('path');
const fs = require('fs');
const os = require('os');
const puppeteer = require(path.join(__dirname, 'node_modules', 'puppeteer'));

const ROOT = path.resolve(__dirname, '..');
const ARTIFACTS = path.join(ROOT, 'tickets', 'active', 'artifacts', '1796029272');

// NavItem: ровно те же inline-стили, что в components/sidebar/NavItem.tsx
const navItem = (icon, label) => `
  <div class="sidebar-nav-item" style="display:flex;align-items:center;gap:12px;padding:10px 16px;margin:2px 8px;background:transparent;color:var(--text-primary);font-size:14px;border-left:3px solid transparent;">
    <span style="font-size:18px;width:24px;text-align:center;flex-shrink:0">${icon}</span>
    <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${label}</span>
  </div>`;

// MainLayout(.main) → Sidebar(inline ширины как в компоненте) + колонки
// по логике MainLayout: на мобиле в рейле показана ОДНА соседняя колонка
// (список чатов на /chat), на десктопе — обе.
const html = (railWidth, open, mobile) => `<!doctype html>
<html lang="ru"><head><meta charset="utf-8">
<link rel="stylesheet" href="THEMES">
<link rel="stylesheet" href="DESIGN">
<link rel="stylesheet" href="CHAT">
<style>html,body{margin:0}
  .main-layout{display:flex;flex-direction:column;height:100vh;width:100%;overflow:hidden}
  .main{flex:1;display:flex;overflow:hidden;min-height:0}</style>
</head><body>
<div class="main-layout"><div class="main">
  <div id="app-sidebar" class="sidebar ${open ? 'sidebar--open' : 'sidebar--rail'}"
       style="display:flex;flex-direction:column;height:100%;width:${open ? (railWidth === 48 ? '100%' : '280px') : railWidth + 'px'};min-width:${open ? (railWidth === 48 ? '100%' : '280px') : railWidth + 'px'};background:var(--bg-primary);flex-shrink:0;overflow:hidden">
    <div style="display:flex;align-items:center;justify-content:${open ? 'space-between' : 'center'};padding:${open ? '12px 8px 8px' : '8px'};flex-shrink:0">
      <div style="display:flex;align-items:center;gap:8px;font-weight:700;color:var(--accent)">
        <span style="font-size:20px">🎈</span>${open ? '<span>Balloo</span>' : ''}
      </div>
    </div>
    <div class="sidebar-user-card" style="display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid var(--border-color)">
      <div style="width:${open ? 40 : 36}px;height:${open ? 40 : 36}px;flex-shrink:0;background:var(--accent)"></div>
      ${open ? '<div style="flex:1;min-width:0">Tester</div>' : ''}
    </div>
    <div style="flex:1;overflow-y:auto;padding-top:4px">
      ${navItem('💬', 'Чаты')}${navItem('👥', 'Контакты')}${navItem('📷', 'Истории')}${navItem('⚙️', 'Настройки')}
    </div>
  </div>
  ${open ? '' : `<div class="sidebar sidebar--chat">
    <div style="padding:12px">Список чатов</div>
    <div style="flex:1">${'<div style="height:34px">чат</div>'.repeat(6)}</div>
  </div>`}
  ${open || mobile ? '' : '<main class="main-content" style="flex:1;min-width:0;display:flex;flex-direction:column;height:100%;overflow:hidden"><div style="flex:1;background:var(--bg-primary)">Контент</div></main>'}
</div></div>
</body></html>`;

function fileUri(rel) {
  return 'file://' + path.join(ROOT, rel);
}

function pageHtml(s) {
  return s.replace('THEMES', fileUri('packages/web/src/styles/themes.css'))
    .replace('DESIGN', fileUri('packages/web/src/styles/design-system.css'))
    .replace('CHAT', fileUri('packages/web/src/styles/chat.css'));
}

(async () => {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  const browser = await puppeteer.launch({ args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  const problems = [];

  const measure = async (page) =>
    page.evaluate(() => {
      const r = (el) => {
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
      };
      const sb = document.querySelector('#app-sidebar');
      const item = document.querySelector('.sidebar-nav-item');
      const icon = item?.querySelector('span');
      return {
        vw: window.innerWidth,
        scrollW: document.querySelector('.main').scrollWidth,
        sidebar: r(sb),
        item: r(item),
        icon: r(icon),
        chatList: r(document.querySelector('.sidebar--chat')),
        open: sb.className.includes('sidebar--open'),
      };
    });

  const run = async (label, width, railWidth, open, shot) => {
    const tmp = path.join(os.tmpdir(), `balloo-rail-${label}.html`);
    fs.writeFileSync(tmp, pageHtml(html(railWidth, open, width <= 768)), 'utf8');
    const page = await browser.newPage();
    await page.setViewport({ width, height: 700, deviceScaleFactor: 1 });
    await page.goto('file://' + tmp, { waitUntil: 'load' });
    await new Promise((r) => setTimeout(r, 150));
    const d = await measure(page);
    if (shot) await page.screenshot({ path: path.join(ARTIFACTS, shot) });
    await page.close();
    fs.unlinkSync(tmp);

    if (!d.sidebar) {
      problems.push(`${label}: нет #app-sidebar`);
      return d;
    }
    const mobile = width <= 768;
    const wantRail = mobile ? 48 : railWidth;

    if (open && mobile) {
      if (Math.abs(d.sidebar.w - d.vw) > 1) problems.push(`${label}: раскрытая панель ${d.sidebar.w}px ≠ ${d.vw}px`);
    } else if (open) {
      if (Math.abs(d.sidebar.w - 280) > 1) problems.push(`${label}: десктоп раскрытая ${d.sidebar.w}px ≠ 280px`);
    } else {
      if (Math.abs(d.sidebar.w - wantRail) > 1) problems.push(`${label}: рейл ${d.sidebar.w}px ≠ ${wantRail}px`);
    }

    if (!open) {
      // Иконка целиком внутри рейла (не обрезана overflow: hidden)
      if (d.icon && (d.icon.x < d.sidebar.x - 1 || d.icon.x + d.icon.w > d.sidebar.x + d.sidebar.w + 1)) {
        problems.push(`${label}: иконка обрезана рейлом (иконка ${d.icon.x}..${d.icon.x + d.icon.w}, рейл ${d.sidebar.x}..${d.sidebar.x + d.sidebar.w})`);
      }
      if (d.item && d.item.w > d.sidebar.w + 1) {
        problems.push(`${label}: item навигации ${d.item.w}px шире рейла ${d.sidebar.w}px`);
      }
      // Соседняя колонка начинается сразу за рейлом и не вылезает за вьюпорт
      if (d.chatList) {
        if (Math.abs(d.chatList.x - (d.sidebar.x + d.sidebar.w)) > 1) {
          problems.push(`${label}: список чатов x=${d.chatList.x}, за рейлом ожидалось ${d.sidebar.x + d.sidebar.w}`);
        }
        if (d.chatList.x + d.chatList.w > d.vw + 1) {
          problems.push(`${label}: список чатов вылезает за вьюпорт (${d.chatList.x + d.chatList.w} > ${d.vw})`);
        }
      }
      if (d.scrollW > d.vw + 1) problems.push(`${label}: .main переполнен по горизонтали (${d.scrollW} > ${d.vw})`);
    }

    console.log(
      `[${label}] рейл/панель ${d.sidebar.w}px${d.chatList ? `, чаты x=${d.chatList.x} w=${d.chatList.w}` : ', чаты скрыты'}; ` +
      `item ${d.item?.w}px, иконка ${d.icon?.x}..${(d.icon?.x ?? 0) + (d.icon?.w ?? 0)}`
    );
    return d;
  };

  // Мобильный рейл (48px) + соседние колонки
  for (const width of [360, 600, 768]) {
    await run(`mobile @${width}`, width, 48, false, `rail-mobile-${width}.png`);
  }
  // Мобильное раскрытие — на весь экран
  await run('mobile-open @360', 360, 48, true, 'rail-mobile-open-360.png');
  // Десктоп: свёрнутая 64px и раскрытая 280px — без изменений
  await run('desktop-rail @1280', 1280, 64, false, 'rail-desktop-1280.png');
  await run('desktop-open @1280', 1280, 64, true);

  await browser.close();

  if (problems.length) {
    console.log('\n=== НАРУШЕНИЯ ===');
    for (const p of problems) console.log(' - ' + p);
    process.exit(1);
  }
  console.log('\n=== OK: левая панель — мобил рейл 48px (иконки не обрезаны), раскрытие 100%, десктоп 64/280px ===');
  console.log('Скриншоты: tickets/active/artifacts/1796029272/rail-*.png');
})();
