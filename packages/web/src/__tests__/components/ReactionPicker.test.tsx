// ReactionPicker — набор из API чата (тик. 1797324754):
// быстрые 10 + «ещё», при ошибке API — прежний захардкоженный набор.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

const mocks = vi.hoisted(() => ({
  getChatReactions: vi.fn(),
}));

vi.mock('@/services/api', () => ({
  api: { getChatReactions: mocks.getChatReactions },
}));

import { ReactionPicker } from '@/components/chat/ReactionPicker';

const anchor = document.createElement('button');
document.body.appendChild(anchor);

const makePicker = (props: Partial<React.ComponentProps<typeof ReactionPicker>> = {}) => (
  <ReactionPicker
    messageId="m1"
    onSelect={vi.fn()}
    anchorElement={anchor}
    onClose={vi.fn()}
    chatId="c1"
    {...props}
  />
);

describe('ReactionPicker — набор реакций чата', () => {
  beforeEach(() => {
    mocks.getChatReactions.mockReset();
  });

  it('берёт набор из API: быстрые 10 + «ещё» (остальные)', async () => {
    const emojis = ['🅰', '🅱', '🆎', '🆑', '🅾', '🆘', '🆔', '🅿', '🆚', '🈁', '🈂', '🈷'];
    mocks.getChatReactions.mockResolvedValue({
      source: 'chat',
      emojis: emojis.map((emoji, i) => ({ id: `r${i}`, emoji, position: i, usageCount: 0 })),
      canManage: false,
      myPermissions: [],
      myRole: 'member',
    });

    const { container } = render(makePicker());

    await waitFor(() => expect(container.textContent).toContain('🅰'));
    expect(mocks.getChatReactions).toHaveBeenCalledWith('c1');
    // Быстрые 10: одиннадцатый скрыт до «ещё»
    expect(container.textContent).toContain('🈁');
    expect(container.textContent).not.toContain('🈂');

    fireEvent.click(screen.getByText('+'));

    expect(container.textContent).toContain('🈂');
    expect(container.textContent).toContain('🈷');
  });

  it('выбор эмодзи из набора чата уходит в onSelect с messageId', async () => {
    mocks.getChatReactions.mockResolvedValue({
      source: 'chat',
      emojis: [{ id: 'r1', emoji: '🆕', position: 0, usageCount: 0 }],
      canManage: false,
      myPermissions: [],
      myRole: 'member',
    });
    const onSelect = vi.fn();
    const { container } = render(makePicker({ onSelect }));

    await waitFor(() => expect(container.textContent).toContain('🆕'));
    // В наборе один эмодзи — кнопки «ещё» нет
    expect(screen.queryByText('+')).toBeNull();

    fireEvent.click(screen.getByText('🆕'));
    expect(onSelect).toHaveBeenCalledWith('m1', '🆕');
  });

  // Тик. 1797603547: «+» раскрывает вторую строку в том же поповере, повторный
  // клик сворачивает; первая строка остаётся видимой.
  it('«+» раскрывает вторую строку в том же окне и сворачивает повторным кликом', async () => {
    mocks.getChatReactions.mockRejectedValue(new Error('network'));
    const { container } = render(makePicker());

    await waitFor(() => expect(container.textContent).toContain('👍'));
    const more = screen.getByTitle('Ещё эмодзи');
    expect(more.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(more);
    expect(screen.getByTitle('Свернуть').getAttribute('aria-expanded')).toBe('true');
    // обе строки в одном поповере
    expect(container.textContent).toContain('👍');
    expect(container.textContent).toContain('😍');

    fireEvent.click(screen.getByTitle('Свернуть'));
    expect(screen.getByTitle('Ещё эмодзи')).toBeTruthy();
    expect(container.textContent).not.toContain('😍');
  });

  it('ошибка API — fallback на прежний захардкоженный набор', async () => {
    mocks.getChatReactions.mockRejectedValue(new Error('network'));
    const { container } = render(makePicker());

    await waitFor(() => expect(mocks.getChatReactions).toHaveBeenCalled());
    expect(container.textContent).toContain('👍');
    expect(container.textContent).toContain('❤');

    fireEvent.click(screen.getByText('+'));
    expect(container.textContent).toContain('😍');
  });
});
