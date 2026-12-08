// Тикет 1796646000 S12 — «ответить на сообщение лично» (вариант А).
//
// Требование владельца (донор 1796583994 пункт 4): «лично» = пересылается в
// личную переписку, даже если она не создана — создаём. Здесь два слоя:
//  1) кнопка «↩️ Ответить лично» в MessageBubble вызывает onReplyPrivately;
//  2) сам сценарий replyPrivatelyToMessage: direct с автором (find-or-create)
//     → пересылка исходного сообщения туда → цитата на копию → переход.
//     Цитата возможна только по сообщению того же чата (server
//     messageService.ts:146), поэтому копия в direct обязательна.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent, screen } from '@testing-library/react';
import { MessageBubble } from '@/components/chat/MessageBubble';
import { replyPrivatelyToMessage } from '@/components/chat/replyPrivately';
import type { MessageWithSender } from '@/store/chatStore';

const authorMessage: MessageWithSender = {
  id: 'msg-7',
  chatId: 'group-1',
  senderId: 'author-42',
  type: 'text',
  content: 'Встреча в 15:00',
  editCount: 0,
  deleted: false,
  status: 'sent',
  createdAt: 1700000000000,
  updatedAt: 1700000000000,
  sender: { id: 'author-42', username: 'author', displayName: 'Автор' } as any,
};

describe('MessageBubble — кнопка «Ответить лично» (S12)', () => {
  it('в группе вызывает onReplyPrivately с сообщением', () => {
    const onReplyPrivately = vi.fn();
    const { container } = render(
      <MessageBubble
        message={authorMessage}
        isOwn={false}
        chatType="group"
        onReplyPrivately={onReplyPrivately}
      />
    );

    fireEvent.mouseEnter(container.querySelector('.message')!);
    fireEvent.click(screen.getByTitle('Ответить лично'));

    expect(onReplyPrivately).toHaveBeenCalledTimes(1);
    expect(onReplyPrivately.mock.calls[0][0].id).toBe('msg-7');
  });

  it('не рендерится на своём сообщении и без onReplyPrivately', () => {
    const { container, rerender } = render(
      <MessageBubble message={authorMessage} isOwn={false} chatType="group" />
    );
    fireEvent.mouseEnter(container.querySelector('.message')!);
    expect(screen.queryByTitle('Ответить лично')).toBeNull();

    rerender(
      <MessageBubble
        message={authorMessage}
        isOwn={true}
        chatType="group"
        onReplyPrivately={vi.fn()}
      />
    );
    fireEvent.mouseEnter(container.querySelector('.message')!);
    expect(screen.queryByTitle('Ответить лично')).toBeNull();
  });
});

describe('replyPrivatelyToMessage — direct + копия + цитата (S12)', () => {
  const directChat = { id: 'direct-9', type: 'direct', createdAt: 1700000000 };
  const copy = {
    id: 'copy-1',
    senderId: 'me',
    content: 'Встреча в 15:00',
    sender: { username: 'me', displayName: 'Я' },
  };

  let deps: any;

  beforeEach(() => {
    deps = {
      createDirectChat: vi.fn().mockResolvedValue({ ...directChat }),
      forwardMessages: vi.fn().mockResolvedValue({
        results: [{ chatId: 'direct-9', message: copy }],
      }),
      hasChat: vi.fn().mockReturnValue(false),
      addChat: vi.fn(),
      addMessage: vi.fn(),
      navigate: vi.fn(),
      setReplyTo: vi.fn(),
    };
  });

  it('direct находится/создаётся по автору, сообщение пересылается в него', async () => {
    await replyPrivatelyToMessage(authorMessage, deps);

    expect(deps.createDirectChat).toHaveBeenCalledWith('author-42');
    expect(deps.forwardMessages).toHaveBeenCalledWith(['msg-7'], ['direct-9']);
  });

  it('копия попадает в стор чата, цитата ставится на КОПИЮ (не на msg-7)', async () => {
    await replyPrivatelyToMessage(authorMessage, deps);

    expect(deps.addMessage).toHaveBeenCalledWith('direct-9', expect.objectContaining({ id: 'copy-1' }));
    // Сервер отвергает replyToId чужого чата, поэтому цитата — на копию.
    expect(deps.setReplyTo).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'copy-1', author: 'Автор', content: 'Встреча в 15:00' })
    );
  });

  it('переход в direct — только после успешной пересылки', async () => {
    await replyPrivatelyToMessage(authorMessage, deps);
    expect(deps.navigate).toHaveBeenCalledWith('/chat/direct-9');
  });

  it('чат отсутствует в списке → добавляется в стор', async () => {
    deps.hasChat.mockReturnValue(false);
    await replyPrivatelyToMessage(authorMessage, deps);
    expect(deps.addChat).toHaveBeenCalledWith(expect.objectContaining({ id: 'direct-9' }));
  });

  it('чат уже в списке → порядок списка не меняется', async () => {
    deps.hasChat.mockReturnValue(true);
    await replyPrivatelyToMessage(authorMessage, deps);
    expect(deps.addChat).not.toHaveBeenCalled();
  });

  it('ошибка создания direct — никаких переходов и цитат', async () => {
    deps.createDirectChat.mockRejectedValue(new Error('boom'));

    await expect(replyPrivatelyToMessage(authorMessage, deps)).rejects.toThrow('boom');

    expect(deps.forwardMessages).not.toHaveBeenCalled();
    expect(deps.navigate).not.toHaveBeenCalled();
    expect(deps.setReplyTo).not.toHaveBeenCalled();
  });

  it('пересылка без результата → в чат не переходим (нечего цитировать)', async () => {
    deps.forwardMessages.mockResolvedValue({ results: [] });

    await replyPrivatelyToMessage(authorMessage, deps);

    expect(deps.navigate).not.toHaveBeenCalled();
    expect(deps.setReplyTo).not.toHaveBeenCalled();
  });

  it('сообщение без автора — no-op', async () => {
    const anonymous = { ...authorMessage, sender: undefined } as MessageWithSender;
    await replyPrivatelyToMessage(anonymous, deps);
    expect(deps.createDirectChat).not.toHaveBeenCalled();
  });
});
