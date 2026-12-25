// qrPdf.ts — скачивание QR-плаката приглашения в PDF A4 (тик. 1798208484).
// Плакат рендерится в offscreen-canvas, затем вставляется в A4 с полями,
// с сохранением пропорций и выбором ориентации листа (портрет/альбом).

import { jsPDF } from 'jspdf';
import { renderQrPoster, posterSize, type QrPosterOptions } from './qrPoster';

export const DEFAULT_PDF_FILE_NAME = 'balloo-invite.pdf';

export async function downloadInviteQrPdf(
  opts: QrPosterOptions & { fileName?: string }
): Promise<void> {
  const canvas = document.createElement('canvas');
  await renderQrPoster(canvas, opts);

  const { w, h } = posterSize(opts.settings.orientation);
  const imgData = canvas.toDataURL('image/png');

  const pdf = new jsPDF({
    orientation: w > h ? 'landscape' : 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 24;
  const availW = pageW - margin * 2;
  const availH = pageH - margin * 2;
  const scale = Math.min(availW / w, availH / h);
  const drawW = w * scale;
  const drawH = h * scale;
  const x = (pageW - drawW) / 2;
  const y = (pageH - drawH) / 2;

  pdf.addImage(imgData, 'PNG', x, y, drawW, drawH);
  pdf.save(opts.fileName || DEFAULT_PDF_FILE_NAME);
}
