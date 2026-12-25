// Тик. 1798208484 (п.6) — модалка приглашений с QR: две вкладки, настройки
// темы, предвыбранный заблокированный чат, создание ссылки и сохранение QR.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, fireEvent, waitFor, cleanup, screen } from '@testing-library/react';

const h = vi.hoisted(() => ({
  createInvite: vi.fn(),
  updateInvite: vi.fn(),
}));

vi.mock('@/services/api', () => ({
  api: {
    createInvite: (...a: any[]) => h.createInvite(...a),
    updateInvite: (...a: any[]) => h.updateInvite(...a),
  },
}));

import InviteQrModal from '@/components/invite/InviteQrModal';

const chat = { id: 'c1', name: 'Команда', type: 'group' };
const groups = [{ id: 'c2', name: 'Другая группа', type: 'group' }];

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  // jsdom без canvas: предпросмотр плаката просто не рисуется — глушим шум.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    null as unknown as CanvasRenderingContext2D
  );
  h.createInvite.mockResolvedValue({
    id: 'inv1',
    code: 'ABC123',
    url: 'https://balloo.su/#/join/ABC123',
  });
  h.updateInvite.mockResolvedValue({
    id: 'inv1',
    code: 'ABC123',
    url: 'https://balloo.su/#/join/ABC123',
    qrSettings: { theme: 'dark' },
  });
});

describe('InviteQrModal (тик. 1798208484)', () => {
  it('показывает две вкладки; чат предвыбран и чекбокс заблокирован', () => {
    render(<InviteQrModal open onClose={() => {}} chat={chat} groups={groups} />);

    expect(screen.getByTestId('invite-qr-tab-text')).toBeInTheDocument();
    expect(screen.getByTestId('invite-qr-tab-qr')).toBeInTheDocument();

    const chatCheckbox = screen.getByTestId('invite-qr-chat-checkbox') as HTMLInputElement;
    expect(chatCheckbox.checked).toBe(true);
    expect(chatCheckbox.disabled).toBe(true);
    expect(screen.getByText(/Другая группа/)).toBeInTheDocument();
  });

  it('выбор темы меняет активный элемент (aria-pressed)', () => {
    render(<InviteQrModal open onClose={() => {}} chat={chat} />);
    fireEvent.click(screen.getByTestId('invite-qr-tab-qr'));

    const dark = document.querySelector('[data-theme="dark"]') as HTMLElement;
    expect(dark).not.toBeNull();
    expect(dark.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(dark);
    expect(dark.getAttribute('aria-pressed')).toBe('true');
  });

  it('«Создать ссылку» вызывает api.createInvite с chatId и qrSettings', async () => {
    render(<InviteQrModal open onClose={() => {}} chat={chat} groups={groups} />);

    // Выбираем дополнительную группу
    const extra = screen.getByText(/Другая группа/).closest('label')!.querySelector('input')!;
    fireEvent.click(extra);

    fireEvent.click(screen.getByTestId('invite-qr-create'));

    await waitFor(() => expect(h.createInvite).toHaveBeenCalledTimes(1));
    const arg = h.createInvite.mock.calls[0][0];
    expect(arg.chatId).toBe('c1');
    expect(arg.groupIds).toEqual(['c2']);
    expect(arg.qrSettings).toMatchObject({
      theme: 'russian',
      logo: 'balloo',
      titleBottom: 'Мы есть в Balloo. Присоединяйся!',
      orientation: 'portrait',
    });
  });

  it('режим существующего приглашения: «Сохранить» вызывает api.updateInvite(id, { qrSettings })', async () => {
    render(
      <InviteQrModal
        open
        onClose={() => {}}
        chat={chat}
        invite={{
          id: 'inv1',
          code: 'ABC123',
          url: 'https://balloo.su/#/join/ABC123',
          qrSettings: { theme: 'russian', logo: 'balloo' },
        }}
      />
    );

    fireEvent.click(screen.getByTestId('invite-qr-tab-qr'));
    const dark = document.querySelector('[data-theme="dark"]') as HTMLElement;
    fireEvent.click(dark);
    fireEvent.click(screen.getByTestId('invite-qr-save'));

    await waitFor(() => expect(h.updateInvite).toHaveBeenCalledTimes(1));
    expect(h.updateInvite.mock.calls[0][0]).toBe('inv1');
    expect(h.updateInvite.mock.calls[0][1].qrSettings).toMatchObject({ theme: 'dark' });
  });

  it('до создания ссылки вместо предпросмотра — заглушка', () => {
    render(<InviteQrModal open onClose={() => {}} chat={chat} />);
    fireEvent.click(screen.getByTestId('invite-qr-tab-qr'));
    expect(screen.getByTestId('invite-qr-placeholder')).toBeInTheDocument();
    expect(screen.getByTestId('invite-qr-download')).toBeDisabled();
  });
});
