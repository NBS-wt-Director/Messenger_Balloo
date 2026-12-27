// Меню чата — сетка 4×4 (вопрос 22, тик. 1798401126, решение владельца
// 28.12.2026): p2p-чаты и админы групп/каналов видят все 16 ячеек
// (действия + «⋯ Скоро»); остальные участники — только «вложения» 2×2
// в центре (колонки 2–3, строки 2–3), остальные ячейки скрыты.

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ChatHeader } from '@/components/chat/ChatHeader';
import type { UserChat } from '@/store/chatStore';

// presenceStore используется ChatHeader; в юнит-тесте шапки он не нужен.
vi.mock('@/store/presenceStore', () => ({
  usePresenceStore: (selector: (s: any) => any) => selector({ byUser: {} }),
}));

const directChat = {
  id: 'chat-1',
  type: 'direct',
  name: 'Иван Иванов',
  peer: { id: 'user-2', username: 'ivan', displayName: 'Иван Иванов', avatarUrl: null },
} as unknown as UserChat;

const groupChat = {
  id: 'chat-2',
  type: 'group',
  name: 'Команда',
} as unknown as UserChat;

function openMenu() {
  fireEvent.click(screen.getByTitle('Меню чата'));
}

function cellAt(cell: number): HTMLElement {
  return screen.getByTestId(`chat-menu-cell-${cell}`) as HTMLElement;
}

describe('ChatHeader — меню чата сеткой 4×4 (вопрос 22)', () => {
  it('CSS: сетка из 4 колонок (.grid4 в chat.css)', () => {
    // jsdom не применяет CSS-файлы, поэтому 4-колоночный контракт проверяем
    // по исходнику chat.css (так же — тесты LanguagePickerGrid/MessageInput).
    const css = readFileSync(resolve(process.cwd(), 'src/styles/chat.css'), 'utf8');
    expect(css).toContain('.grid4 {');
    expect(css).toContain('grid-template-columns: repeat(4, minmax(0, 1fr));');
  });

  it('p2p-чат: все 16 ячеек (действия + «⋯ Скоро»), позиции 1…16', () => {
    render(<ChatHeader chat={directChat} />);
    openMenu();

    expect(screen.getByTestId('chat-menu-grid').className).toContain('grid4');
    // 16 ячеек: нумерация testid — 1…16.
    const cells = screen.getAllByTestId(/^chat-menu-cell-\d+$/);
    expect(cells.length).toBe(16);

    // Ячейка 1 — «📎 Прикреплённые вложения» (строка 1, колонка 1).
    expect(cellAt(1).textContent).toContain('Прикреплённые вложения');
    expect(cellAt(1).style.gridColumn).toBe('1');
    expect(cellAt(1).style.gridRow).toBe('1');
    // Ячейка 5 — строка 2, колонка 1; ячейка 16 — строка 4, колонка 4.
    expect(cellAt(5).style.gridColumn).toBe('1');
    expect(cellAt(5).style.gridRow).toBe('2');
    expect(cellAt(16).style.gridColumn).toBe('4');
    expect(cellAt(16).style.gridRow).toBe('4');
    // Ячейка 16 — неактивная заглушка «⋯ Скоро».
    expect(cellAt(16).hasAttribute('disabled')).toBe(true);
  });

  it('группа + админ (onSettings): все 16 ячеек, включая «Настройки группы»', () => {
    render(<ChatHeader chat={groupChat} onSettings={vi.fn()} />);
    openMenu();

    expect(screen.getAllByTestId(/^chat-menu-cell-\d+$/).length).toBe(16);
    expect(screen.getByText('⚙️ Настройки группы')).toBeTruthy();
    expect(screen.getByText('🔊 Голосовые каналы')).toBeTruthy();
    expect(cellAt(16).hasAttribute('disabled')).toBe(true);
  });

  it('группа без прав админа: только «вложения» 2×2 в центре, остальные ячейки скрыты', () => {
    render(<ChatHeader chat={groupChat} />);
    openMenu();

    const grid = screen.getByTestId('chat-menu-grid');
    // Ровно одна кнопка — вложения.
    expect(grid.querySelectorAll('button').length).toBe(1);
    const cell = screen.getByText('📎 Прикреплённые вложения');
    // 2×2 в центре: колонки 2–3, строки 2–3.
    expect(cell.style.gridColumn).toBe('2 / span 2');
    expect(cell.style.gridRow).toBe('2 / span 2');

    // Остальных пунктов для участника нет.
    for (const label of [
      '☑️ Выделить сообщения',
      '📌 Закрепить чат',
      '📦 В архив',
      '🚫 Заблокировать',
      '⚙️ Настройки группы',
    ]) {
      expect(screen.queryByText(label)).toBeNull();
    }
  });

  it('клик по ячейке «вложения» участника ведёт на onViewAttachments и закрывает меню', () => {
    const onViewAttachments = vi.fn();
    render(<ChatHeader chat={groupChat} onViewAttachments={onViewAttachments} />);
    openMenu();

    fireEvent.click(screen.getByText('📎 Прикреплённые вложения'));
    expect(onViewAttachments).toHaveBeenCalledTimes(1);
    expect(
      (document.querySelector('.topbar__dropdown') as HTMLElement).style.display
    ).toBe('none');
  });

  it('клик по ячейке действия закрывает меню (p2p)', () => {
    const onArchive = vi.fn();
    render(<ChatHeader chat={directChat} onArchive={onArchive} />);
    openMenu();

    fireEvent.click(screen.getByText('📦 В архив'));
    expect(onArchive).toHaveBeenCalledTimes(1);
    expect(
      (document.querySelector('.topbar__dropdown') as HTMLElement).style.display
    ).toBe('none');
  });
});
