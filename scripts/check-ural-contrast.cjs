// WCAG contrast audit for the 'ural' theme (ticket DBG___-ural-theme-contrast).
// Computes contrast ratios for every real "text / background" pair used by the
// theme. Semi-transparent surfaces are composited over their real backdrop;
// gradients are checked at their worst point.
//
// Usage: node scripts/check-ural-contrast.cjs
// Exit code 1 if any pair fails its threshold.

function srgbToLinear(c) {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function luminance([r, g, b]) {
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

function contrast(fg, bg) {
  const l1 = luminance(hexToRgb(fg));
  const l2 = luminance(hexToRgb(bg));
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

// rgba over an opaque backdrop
function composite(fg, alpha, bgHex) {
  const [r, g, b] = hexToRgb(fg);
  const [br, bg_, bb] = hexToRgb(bgHex);
  const mix = (a, b2) => Math.round(a * alpha + b2 * (1 - alpha));
  const toHex = (v) => v.toString(16).padStart(2, '0');
  return `#${toHex(mix(r, br))}${toHex(mix(g, bg_))}${toHex(mix(b, bb))}`;
}

const T = {
  bgPrimary: '#06231a',
  bgSecondary: '#f2f0ec',
  bgTertiary: '#fafaf8',
  bgHover: '#e9e5de',
  bgActive: '#e0dbd2',
  textPrimary: '#06231a',
  textSecondary: '#40604f',
  textMuted: '#4f6055',
  accent: '#8a5220',
  accentText: '#ffffff',
  warning: '#7d5207',
  danger: '#b3261e',
  textOnDark: '#e8a860',
  textOnMarble: '#06231a',
  malachiteDeep: '#06231a',
};

// Malachite page gradient after the fix (worst = brightest stop).
const GRADIENT_WORST = '#0e4a36';
// Marble surface over malachite (glass 0.92)
const glassOverMalachite = composite('#fafaf8', 0.92, T.bgPrimary);
// Danger chip over marble
const dangerBgOverMarble = composite('#b3261e', 0.12, T.bgSecondary);
// Primary button gradient stops (worst = brightest)
const BTN_WORST = '#9c5f26';
const BTN_HOVER_WORST = '#8a5220';

const rows = [
  ['Основной текст на мраморном листе (.content, экраны вне чата)', T.textPrimary, glassOverMalachite, 4.5],
  ['Основной текст на мраморной карточке (.card)', T.textPrimary, T.bgSecondary, 4.5],
  ['Вторичный текст на мраморном листе', T.textSecondary, glassOverMalachite, 4.5],
  ['Вторичный текст на карточке', T.textSecondary, T.bgSecondary, 4.5],
  ['Приглушённый текст на мраморном листе', T.textMuted, glassOverMalachite, 4.5],
  ['Приглушённый текст на карточке', T.textMuted, T.bgSecondary, 4.5],
  ['Приглушённый текст на tertiary (#fafaf8)', T.textMuted, T.bgTertiary, 4.5],
  ['Приглушённый текст на hover (#e9e5de)', T.textMuted, T.bgHover, 4.5],
  ['Приглушённый текст на active (#e0dbd2)', T.textMuted, T.bgActive, 4.5],
  ['Медь как текст на active (#e0dbd2)', T.accent, T.bgActive, 4.5],
  ['Медь как текст на карточке', T.accent, T.bgSecondary, 4.5],
  ['Warning-текст на active', T.warning, T.bgActive, 4.5],
  ['Warning-текст на карточке', T.warning, T.bgSecondary, 4.5],
  ['Danger-текст на danger-чипе над мрамором', T.danger, dangerBgOverMarble, 4.5],
  ['Белый текст на медном --accent (бейдж, плашка)', T.accentText, T.accent, 4.5],
  ['Белый текст на primary-кнопке (худшая точка градиента)', T.accentText, BTN_WORST, 4.5],
  ['Белый текст на primary:hover (худшая точка)', T.accentText, BTN_HOVER_WORST, 4.5],
  ['Белый текст на пузыре отправителя (--bubble-sender)', T.accentText, T.accent, 4.5],
  ['Тёмный текст на мраморном пузыре получателя', T.textOnMarble, T.bgSecondary, 4.5],
  ['Светлая медь на малахите страницы (худшая точка градиента)', T.textOnDark, GRADIENT_WORST, 4.5],
  ['Светлая медь (h1–h6) на самом тёмном малахите', T.textOnDark, T.malachiteDeep, 4.5],
  ['Светлая медь в техснимке багрепорта', T.textOnDark, T.malachiteDeep, 4.5],
  ['Светлая медь на малахитовом чате (худшая точка)', T.textOnDark, GRADIENT_WORST, 4.5],
];

let failed = 0;
console.log('Тема «Урал» — WCAG-контраст (после правок)');
console.log('='.repeat(96));
for (const [label, fg, bg, min] of rows) {
  const cr = contrast(fg, bg);
  const ok = cr >= min;
  if (!ok) failed++;
  console.log(
    `${ok ? 'OK  ' : 'FAIL'} ${cr.toFixed(2).padStart(6)} >= ${min}  ${fg} / ${bg}  ${label}`,
  );
}
console.log('='.repeat(96));
console.log(`Пар: ${rows.length}, провалившихся: ${failed}`);
process.exit(failed === 0 ? 0 : 1);