import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { I18nProvider } from '@balloo/ui';
import { DownloadPage } from '../../../../web-download/src/screens/DownloadPage';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('DownloadPage user guide link', () => {
  it('links to the published PDF path on the current download host', () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ json: async () => ({}) }));
    render(
      <I18nProvider>
        <DownloadPage />
      </I18nProvider>
    );

    const guide = screen.getByRole('link', { name: /полную инструкцию пользователя \(pdf\)/i });
    expect(guide).toHaveAttribute('href', '/docs/balloo-user-guide.pdf');
    expect(guide).toHaveAttribute('target', '_blank');
    expect(guide).toHaveAttribute('rel', 'noreferrer');
  });
});
