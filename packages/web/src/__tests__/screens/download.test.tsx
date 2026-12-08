// Тик. 1796646000 I4/I5 — страница загрузок.
// Проверяет: нативные сборки (Windows/Linux/macOS/Android/iOS) показаны как
// «позже» без активных ссылок на download.balloo.su / Google Play / App Store,
// а установка доступна как PWA через кнопку beforeinstallprompt.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DownloadScreen } from '@/screens/download/DownloadScreen';

vi.mock('@/services/api', () => ({
  api: {
    getDownloads: vi.fn().mockResolvedValue({ desktop: {}, mobile: {} }),
  },
}));

function renderScreen() {
  return render(
    <MemoryRouter>
      <DownloadScreen />
    </MemoryRouter>,
  );
}

describe('DownloadScreen: только PWA, нативные — «позже» (I4/I5)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    // сброс пользовательского события между тестами
    vi.restoreAllMocks();
  });

  it('не содержит активных ссылок на нативные сборки', async () => {
    const { container } = renderScreen();
    await waitFor(() => expect(container.textContent).toContain('Скачать Balloo'));

    const hrefs = Array.from(container.querySelectorAll('a')).map(
      (a) => a.getAttribute('href') || '',
    );
    expect(hrefs.some((h) => h.includes('download.balloo.su'))).toBe(false);
    expect(hrefs.some((h) => h.includes('play.google.com'))).toBe(false);
    expect(hrefs.some((h) => h.includes('apps.apple.com'))).toBe(false);
  });

  it('показывает «позже» для нативных платформ', async () => {
    const { container } = renderScreen();
    await waitFor(() => expect(container.textContent).toContain('Скачать Balloo'));
    expect(container.textContent).toContain('Скоро');
  });

  it('кнопка «Установить приложение» появляется по beforeinstallprompt', async () => {
    const { container } = renderScreen();
    await waitFor(() => expect(container.textContent).toContain('Скачать Balloo'));

    const prompt = vi.fn().mockResolvedValue(undefined);
    const evt: any = new Event('beforeinstallprompt');
    evt.prompt = prompt;
    evt.userChoice = Promise.resolve({ outcome: 'accepted' });
    await act(async () => {
      window.dispatchEvent(evt);
    });

    const btn = await waitFor(() => {
      const b = Array.from(container.querySelectorAll('button')).find((x) =>
        x.textContent?.includes('Установить приложение'),
      );
      if (!b) throw new Error('install button not rendered');
      return b;
    });
    fireEvent.click(btn);
    expect(prompt).toHaveBeenCalled();
  });
});
