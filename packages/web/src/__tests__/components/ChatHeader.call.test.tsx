// Тик. 1797603506 — кнопки 📞/📹 в шапке чата.
// 1-на-1: кнопки активны (звонок запускает экран активного звонка).
// Групповой/канал: кнопки активны с тик. 1797603508 (POST /api/calls/group).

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

describe('ChatHeader — кнопка звонка (тик. 1797603506)', () => {
  it('в 1-на-1 чате кнопки звонка активны и вызывают onCall с типом', () => {
    const onCall = vi.fn();
    render(<ChatHeader chat={directChat} onCall={onCall} />);

    fireEvent.click(screen.getByTitle('Аудиозвонок'));
    fireEvent.click(screen.getByTitle('Видеозвонок'));

    expect(onCall).toHaveBeenNthCalledWith(1, 'audio');
    expect(onCall).toHaveBeenNthCalledWith(2, 'video');
  });

  it('в групповом чате кнопки звонка активны (тик. 1797603508)', () => {
    const onCall = vi.fn();
    render(<ChatHeader chat={groupChat} onCall={onCall} />);

    fireEvent.click(screen.getByTitle('Аудиозвонок'));
    fireEvent.click(screen.getByTitle('Видеозвонок'));

    expect(onCall).toHaveBeenNthCalledWith(1, 'audio');
    expect(onCall).toHaveBeenNthCalledWith(2, 'video');
  });

  it('callDisabled отключает кнопки («Звонок недоступен»)', () => {
    const onCall = vi.fn();
    render(<ChatHeader chat={groupChat} onCall={onCall} callDisabled />);

    const audio = screen.getAllByTitle('Звонок недоступен')[0];
    expect(audio).toBeDisabled();

    fireEvent.click(audio);
    expect(onCall).not.toHaveBeenCalled();
  });
});