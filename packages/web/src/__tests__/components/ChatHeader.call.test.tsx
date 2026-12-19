// Тик. 1797603506 — кнопки 📞/📹 в шапке чата.
// 1-на-1: кнопки активны (звонок запускает экран активного звонка).
// Групповой/канал: звонки ещё не реализованы (тик. 1797603508) — кнопки «Скоро».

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

  it('в групповом чате кнопки звонка неактивны («Скоро»)', () => {
    const onCall = vi.fn();
    render(<ChatHeader chat={groupChat} onCall={onCall} callDisabled />);

    const audio = screen.getByTitle('Групповой звонок — скоро');
    const video = screen.getByTitle('Групповой видеозвонок — скоро');

    expect(audio).toBeDisabled();
    expect(video).toBeDisabled();

    fireEvent.click(audio);
    expect(onCall).not.toHaveBeenCalled();
  });
});