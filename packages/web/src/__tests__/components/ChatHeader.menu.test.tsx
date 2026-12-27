// Тик. 1797663652 B-3 — пункты меню чата «🚫 Заблокировать» и др.
// Тик. 1798401127 (вопрос 28) — «📸 Снимок чата» (PNG) вместо заглушки «· позже»:
// без onSnapshot пункт неактивен, с onSnapshot — открывает диалог снимка.
// Блокировка: в личном чате — реальное действие (onBlock), в группе/канале — «позже».

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ChatHeader } from '@/components/chat/ChatHeader';
import type { UserChat } from '@/store/chatStore';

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

describe('ChatHeader — снимок чата (тик. 1798401127, вопрос 28)', () => {
  it('без onSnapshot пункт неактивен и помечен «позже»', () => {
    render(<ChatHeader chat={directChat} />);
    openMenu();

    const item = screen.getByText('📸 Снимок чата · позже');
    expect(item.getAttribute('aria-disabled')).toBe('true');
    expect(item.getAttribute('title')).toBe('Снимок чата пока недоступен');

    fireEvent.click(item);
  });

  it('с onSnapshot пункт активен и вызывает onSnapshot', () => {
    const onSnapshot = vi.fn();
    render(<ChatHeader chat={directChat} onSnapshot={onSnapshot} />);
    openMenu();

    fireEvent.click(screen.getByText('📸 Снимок чата (PNG)'));
    expect(onSnapshot).toHaveBeenCalledTimes(1);
  });
});

describe('ChatHeader — блокировка (тик. 1797663652 B-3)', () => {
  it('в личном чате пункт вызывает onBlock', () => {
    const onBlock = vi.fn();
    render(<ChatHeader chat={directChat} onBlock={onBlock} />);
    openMenu();

    fireEvent.click(screen.getByText('🚫 Заблокировать'));
    expect(onBlock).toHaveBeenCalledTimes(1);
  });

  it('заблокированный собеседник → пункт «Разблокировать»', () => {
    const onBlock = vi.fn();
    render(<ChatHeader chat={directChat} onBlock={onBlock} peerBlocked />);
    openMenu();

    fireEvent.click(screen.getByText('✅ Разблокировать'));
    expect(onBlock).toHaveBeenCalledTimes(1);
  });

  it('в групповом чате пункт неактивен («позже»)', () => {
    const onBlock = vi.fn();
    // Вопрос 22 (тик. 1798401126): у участника без прав админа меню сокращено
    // до «вложения» 2×2 — блокировку видит только админ (onSettings).
    render(<ChatHeader chat={groupChat} onBlock={onBlock} blockDisabled onSettings={vi.fn()} />);
    openMenu();

    const item = screen.getByText('🚫 Заблокировать · позже');
    expect(item.getAttribute('aria-disabled')).toBe('true');
    expect(item.getAttribute('title')).toBe('Блокировка доступна только в личном чате');

    fireEvent.click(item);
    expect(onBlock).not.toHaveBeenCalled();
  });
});

// Тик. 1798197418 — меню администратора: «⚙️ Настройки группы/канала».
describe('ChatHeader — меню администратора (тик. 1798197418)', () => {
  it('в группе с onSettings показывает «Настройки группы» и вызывает переход', () => {
    const onSettings = vi.fn();
    render(<ChatHeader chat={groupChat} onSettings={onSettings} />);
    openMenu();

    fireEvent.click(screen.getByText('⚙️ Настройки группы'));
    expect(onSettings).toHaveBeenCalledTimes(1);
  });

  it('без onSettings (не owner/admin) пункта нет', () => {
    render(<ChatHeader chat={groupChat} />);
    openMenu();

    expect(screen.queryByText('⚙️ Настройки группы')).toBeNull();
  });

  it('в личном чате пункт не показывается', () => {
    const onSettings = vi.fn();
    render(<ChatHeader chat={directChat} onSettings={onSettings} />);
    openMenu();

    expect(screen.queryByText('⚙️ Настройки группы')).toBeNull();
  });
});