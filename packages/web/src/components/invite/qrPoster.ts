// qrPoster.ts — рендер QR-плаката приглашения в canvas (тик. 1798208484).
// Рубленый стиль: только прямые углы 90°, прямоугольные рамки, градиенты.
// Используется и для живого предпросмотра в модалке, и для экспорта в PDF.

import QRCode from 'qrcode';
import type { InviteQrSettings } from '@/services/api';
import { QR_THEMES, DEFAULT_QR_THEME, type InviteQrTheme } from './qrThemes';

export interface QrPosterOptions {
  /** Текстовая ссылка, из которой генерируется QR */
  url: string;
  settings: InviteQrSettings;
  /** Название группы — подпись по умолчанию для верхней надписи */
  groupName?: string;
  /** Аватарка группы для варианта логотипа `group` */
  groupAvatarUrl?: string | null;
}

/** Дефолтные настройки QR (совпадают с формой модалки). */
export const DEFAULT_QR_SETTINGS: Required<InviteQrSettings> = {
  theme: DEFAULT_QR_THEME,
  logo: 'balloo',
  titleTop: '',
  titleBottom: 'Мы есть в Balloo. Присоединяйся!',
  orientation: 'portrait',
};

const DEFAULT_BOTTOM_TEXT = 'Мы есть в Balloo. Присоединяйся!';

/** Размеры плаката: портрет / альбом (пропорции 4:5 и 5:4). */
export function posterSize(orientation: InviteQrSettings['orientation']): { w: number; h: number } {
  return orientation === 'landscape' ? { w: 1350, h: 1080 } : { w: 1080, h: 1350 };
}

/** Ссылка для QR: только сам путь, без протокола, если это наш домен. */
export function shortLink(url: string): string {
  return url.replace(/^https?:\/\//, '');
}

/** Страховка от «висящего» изображения: ни onload, ни onerror не пришли. */
const IMAGE_LOAD_TIMEOUT_MS = 3000;

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    let done = false;
    const finish = (value: HTMLImageElement | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), IMAGE_LOAD_TIMEOUT_MS);
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = src;
  });
}

function logoSource(opts: QrPosterOptions): string | null {
  switch (opts.settings.logo) {
    case 'balloo':
      return '/assets/logos/product-logo.png';
    case 'mascot':
      return '/assets/logos/mascot.png';
    case 'group':
      return opts.groupAvatarUrl || '/assets/logos/product-logo.png';
    default:
      return null;
  }
}

/** Рисует текст с переносом по словам; возвращает занятую высоту. */
function drawWrapped(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
  align: CanvasTextAlign
): number {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const next = current ? `${current} ${w}` : w;
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = w;
      if (lines.length === maxLines) break;
    } else {
      current = next;
    }
  }
  if (lines.length < maxLines && current) lines.push(current);

  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  lines.forEach((line, i) => {
    ctx.fillText(line, x, y + i * lineHeight);
  });
  return lines.length * lineHeight;
}

function drawGradient(ctx: CanvasRenderingContext2D, w: number, h: number, theme: InviteQrTheme) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, theme.gradient[0]);
  g.addColorStop(0.55, theme.gradient[1]);
  g.addColorStop(1, theme.gradient[2]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/** Акцентная полоса (прямоугольная, без скруглений). */
function drawAccentBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

interface QrBlock {
  x: number;
  y: number;
  size: number;
}

/** Рамка + подложка + QR + логотип в центре. */
function drawQr(
  ctx: CanvasRenderingContext2D,
  block: QrBlock,
  theme: InviteQrTheme,
  qrImg: HTMLImageElement | null,
  logoImg: HTMLImageElement | null
) {
  const border = 10;
  // Внешняя рамка (прямые углы).
  ctx.fillStyle = theme.accent;
  ctx.fillRect(block.x - border, block.y - border, block.size + border * 2, block.size + border * 2);
  // Подложка QR.
  ctx.fillStyle = theme.qrBackground;
  ctx.fillRect(block.x, block.y, block.size, block.size);
  // QR-изображение.
  if (qrImg) {
    try {
      ctx.drawImage(qrImg, block.x, block.y, block.size, block.size);
    } catch {
      // В jsdom drawImage может не сработать — превью просто останется без QR.
    }
  }
  // Логотип поверх центра QR (белая квадратная подложка).
  if (logoImg) {
    const side = Math.round(block.size * 0.2);
    const lx = block.x + (block.size - side) / 2;
    const ly = block.y + (block.size - side) / 2;
    const pad = 8;
    ctx.fillStyle = theme.accent;
    ctx.fillRect(lx - pad, ly - pad, side + pad * 2, side + pad * 2);
    ctx.fillStyle = theme.qrBackground;
    ctx.fillRect(lx - 2, ly - 2, side + 4, side + 4);
    try {
      ctx.drawImage(logoImg, lx, ly, side, side);
    } catch {
      // см. выше
    }
  }
}

/**
 * Рендерит плакат в переданный canvas (меняет его width/height).
 * Никогда не бросает из-за недоступности картинок (логотип/QR пропускаются).
 */
export async function renderQrPoster(canvas: HTMLCanvasElement, opts: QrPosterOptions): Promise<void> {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const settings: Required<InviteQrSettings> = {
    ...DEFAULT_QR_SETTINGS,
    ...opts.settings,
    titleTop: opts.settings.titleTop ?? DEFAULT_QR_SETTINGS.titleTop,
    titleBottom: opts.settings.titleBottom ?? DEFAULT_QR_SETTINGS.titleBottom,
  };
  const theme = QR_THEMES[settings.theme] ?? QR_THEMES[DEFAULT_QR_THEME];
  const { w, h } = posterSize(settings.orientation);
  canvas.width = w;
  canvas.height = h;

  drawGradient(ctx, w, h, theme);

  const topText = (settings.titleTop || opts.groupName || 'Balloo').trim();
  const bottomText = (settings.titleBottom || DEFAULT_BOTTOM_TEXT).trim();

  // QR-изображение (data URL) — при ошибке просто без QR.
  let qrImg: HTMLImageElement | null = null;
  try {
    const qrSize = 760;
    const dataUrl = await QRCode.toDataURL(opts.url || 'https://balloo.su', {
      errorCorrectionLevel: 'H',
      margin: 0,
      width: qrSize,
      color: { dark: theme.qrColor, light: theme.qrBackground },
    });
    qrImg = await loadImage(dataUrl);
  } catch {
    qrImg = null;
  }

  const logoSrc = logoSource(opts);
  const logoImg = logoSrc ? await loadImage(logoSrc) : null;

  if (settings.orientation === 'landscape') {
    // Альбомная: левая колонка текста, справа QR.
    const qrBlock: QrBlock = { x: 520, y: 160, size: 760 };

    ctx.fillStyle = theme.titleColor;
    ctx.font = 'bold 72px Arial, Helvetica, sans-serif';
    drawWrapped(ctx, topText, 72, 150, 400, 84, 3, 'left');

    drawAccentBar(ctx, 72, 430, 160, 10, theme.accent);

    ctx.fillStyle = theme.subtitleColor;
    ctx.font = '40px Arial, Helvetica, sans-serif';
    drawWrapped(ctx, bottomText, 72, 470, 400, 50, 5, 'left');

    drawQr(ctx, qrBlock, theme, qrImg, logoImg);

    ctx.fillStyle = theme.linkColor;
    ctx.font = '28px Arial, Helvetica, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(shortLink(opts.url || ''), qrBlock.x + qrBlock.size / 2, qrBlock.y + qrBlock.size + 34);
  } else {
    // Портретная: заголовок сверху, QR по центру, подпись снизу.
    const qrBlock: QrBlock = { x: 160, y: 330, size: 760 };

    ctx.fillStyle = theme.titleColor;
    ctx.font = 'bold 64px Arial, Helvetica, sans-serif';
    drawWrapped(ctx, topText, w / 2, 96, 900, 76, 2, 'center');

    drawAccentBar(ctx, w / 2 - 80, 268, 160, 10, theme.accent);

    drawQr(ctx, qrBlock, theme, qrImg, logoImg);

    ctx.fillStyle = theme.linkColor;
    ctx.font = '28px Arial, Helvetica, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(shortLink(opts.url || ''), w / 2, qrBlock.y + qrBlock.size + 40);

    ctx.fillStyle = theme.subtitleColor;
    ctx.font = '40px Arial, Helvetica, sans-serif';
    drawWrapped(ctx, bottomText, w / 2, 1206, 900, 50, 2, 'center');
  }
}
