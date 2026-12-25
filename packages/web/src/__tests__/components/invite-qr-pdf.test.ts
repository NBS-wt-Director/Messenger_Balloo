// Тик. 1798208484 (п.6) — экспорт QR-плаката приглашения в PDF A4.
import { describe, it, expect, beforeEach, vi } from 'vitest';

const m = vi.hoisted(() => ({
  addImage: vi.fn(),
  save: vi.fn(),
}));

vi.mock('jspdf', () => {
  class JsPDF {
    internal = { pageSize: { getWidth: () => 595.28, getHeight: () => 841.89 } };
    addImage = m.addImage;
    save = m.save;
  }
  return { jsPDF: JsPDF };
});

vi.mock('qrcode', () => ({
  default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,AAAA') },
}));

// Рендер плаката проверяется отдельно (в модалке); здесь важна логика PDF:
// вставка в A4 и имя файла. Рендер мок-аем, чтобы не ждать загрузки изображений.
vi.mock('@/components/invite/qrPoster', async () => {
  const actual: any = await vi.importActual('@/components/invite/qrPoster');
  return { ...actual, renderQrPoster: vi.fn().mockResolvedValue(undefined) };
});

import { downloadInviteQrPdf, DEFAULT_PDF_FILE_NAME } from '@/components/invite/qrPdf';

function fakeCtx() {
  return {
    createLinearGradient: () => ({ addColorStop: () => {} }),
    fillRect: () => {},
    drawImage: () => {},
    fillText: () => {},
    measureText: () => ({ width: 10 }),
    set fillStyle(_v: any) {},
    set font(_v: any) {},
    set textAlign(_v: any) {},
    set textBaseline(_v: any) {},
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  // jsdom без canvas: заглушка контекста и toDataURL
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    fakeCtx() as unknown as CanvasRenderingContext2D
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AAAA');
});

describe('downloadInviteQrPdf (тик. 1798208484)', () => {
  it('вставляет плакат в A4 и сохраняет файл с дефолтным именем', async () => {
    await downloadInviteQrPdf({
      url: 'https://balloo.su/#/join/ABC123',
      settings: { orientation: 'portrait' },
    });

    expect(m.addImage).toHaveBeenCalledTimes(1);
    expect(m.save).toHaveBeenCalledWith(DEFAULT_PDF_FILE_NAME);
  });

  it('использует переданное имя файла и альбомную ориентацию', async () => {
    await downloadInviteQrPdf({
      url: 'https://balloo.su/#/join/ABC123',
      settings: { orientation: 'landscape' },
      fileName: 'my-invite.pdf',
    });

    expect(m.save).toHaveBeenCalledWith('my-invite.pdf');
    // Для альбомной ориентации ширины листа больше — координата x в пределах листа
    const args = m.addImage.mock.calls[0];
    expect(args[3]).toBeGreaterThan(0);
    expect(args[4]).toBeGreaterThan(0);
  });
});
