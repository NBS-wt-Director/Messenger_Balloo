// Тик. 1796379696 S6 (требования 1, 2 и 4 тик. 1796296946):
// правая панель чата и шапка.
//
// Проверяет: название чата в шапке кликабельно и открывает панель; панель
// рендерит РЕАЛЬНЫХ участников с рольями; кнопка «…» догружает следующую
// страницу; есть последние вложения и ссылка на профиль собеседника (p2p);
// скрепка в меню чата ведёт на просмотр вложений, а не на прикрепление.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ChatInfoPanel, type ChatInfoMember } from '@/components/chat/ChatInfoPanel';
import { ChatHeader } from '@/components/chat/ChatHeader';
import type { UserChat } from '@/store/chatStore';

vi.mock('@/services/api', () => ({
  api: { createInviteLink: vi.fn() },
}));

// presenceStore используется ChatHeader; в юнит-тесте шапки он не нужен.
vi.mock('@/store/presenceStore', () => ({
  usePresenceStore: (selector: (s: any) => any) => selector({ byUser: {} }),
}));

const chat = (over: Partial<UserChat> = {}): UserChat =>
  ({
    id: 'c1',
    type: 'group',
    name: 'Команда',
    joinedAt: 0,
    pinned: false,
    muted: false,
    unreadCount: 0,
    createdAt: 0,
    updatedAt: 0,
    ...over,
  }) as UserChat;

const MEMBERS: ChatInfoMember[] = [
  { id: 'u1', username: 'ivan', displayName: 'Иван Иванов', role: 'owner', online: true },
  { id: 'u2', username: 'anna', displayName: 'Анна Петрова', role: 'admin' },
  { id: 'u3', username: 'sergey', displayName: null, role: 'member' },
];

describe('ChatHeader — требование 1: название чата кликабельно', () => {
  it('клик по названию вызывает onNameClick', () => {
    const onNameClick = vi.fn();
    render(<ChatHeader chat={chat()} onNameClick={onNameClick} />);
    fireEvent.click(screen.getByText('Команда'));
    expect(onNameClick).toHaveBeenCalledTimes(1);
  });

  it('без onNameClick название не кнопка и не реагирует', () => {
    render(<ChatHeader chat={chat()} />);
    const name = screen.getByText('Команда');
    expect(name.getAttribute('role')).toBeNull();
    expect(name.getAttribute('tabIndex')).toBeNull();
  });

  it('Enter по названию открывает панель (доступность с клавиатуры)', () => {
    const onNameClick = vi.fn();
    render(<ChatHeader chat={chat()} onNameClick={onNameClick} />);
    fireEvent.keyDown(screen.getByText('Команда'), { key: 'Enter' });
    expect(onNameClick).toHaveBeenCalledTimes(1);
  });
});

describe('ChatHeader — требование 2: скрепка в меню чата = вложения этого чата', () => {
  it('пункт меню ведёт на onViewAttachments, а не на панель прикрепления', () => {
    const onViewAttachments = vi.fn();
    const onAttachments = vi.fn();
    render(<ChatHeader chat={chat()} onViewAttachments={onViewAttachments} onAttachments={onAttachments} />);
    fireEvent.click(screen.getByTitle('Меню чата'));
    fireEvent.click(screen.getByText('📎 Прикреплённые вложения'));
    expect(onViewAttachments).toHaveBeenCalledTimes(1);
    expect(onAttachments).not.toHaveBeenCalled();
  });

  it('кнопка 📎 в шапке остаётся прикреплением', () => {
    const onAttachments = vi.fn();
    render(<ChatHeader chat={chat()} onAttachments={onAttachments} />);
    fireEvent.click(screen.getByTitle('Прикрепить вложение'));
    expect(onAttachments).toHaveBeenCalledTimes(1);
  });
});

describe('ChatInfoPanel — требование 4: участники постранично', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('рендерит реальных участников с именами и подрольями', () => {
    render(<ChatInfoPanel chat={chat()} isOpen members={MEMBERS} membersTotal={3} />);
    expect(screen.getByText('Участники (3)')).toBeTruthy();
    expect(screen.getByText('Иван Иванов')).toBeTruthy();
    expect(screen.getByText('👑 Владелец')).toBeTruthy();
    expect(screen.getByText('🛡 Админ')).toBeTruthy();
    // displayName=null → показываем логин
    expect(screen.getByText('sergey')).toBeTruthy();
  });

  it('кнопка «…» догружает следующую страницу с offset = уже показанных', () => {
    const onLoadMoreMembers = vi.fn();
    render(
      <ChatInfoPanel
        chat={chat()}
        isOpen
        members={MEMBERS}
        membersTotal={40}
        membersHasMore
        onLoadMoreMembers={onLoadMoreMembers}
      />,
    );
    fireEvent.click(screen.getByText('…'));
    expect(onLoadMoreMembers).toHaveBeenCalledWith(3);
  });

  it('когда все участники показаны — кнопки догрузки нет', () => {
    render(<ChatInfoPanel chat={chat()} isOpen members={MEMBERS} membersTotal={3} membersHasMore={false} onLoadMoreMembers={vi.fn()} />);
    expect(screen.queryByText('…')).toBeNull();
  });

  it('счётчик берётся из membersTotal, а не из длины страницы', () => {
    const page20 = Array.from({ length: 20 }, (_, i) => ({
      id: `u${i}`,
      username: `user${i}`,
    })) as ChatInfoMember[];
    render(<ChatInfoPanel chat={chat()} isOpen members={page20} membersTotal={137} membersHasMore />);
    expect(screen.getByText('Участники (137)')).toBeTruthy();
  });
});

describe('ChatInfoPanel — последние вложения и профиль собеседника', () => {
  it('клик по вложению открывает подробности', () => {
    const onAttachmentClick = vi.fn();
    render(
      <ChatInfoPanel
        chat={chat()}
        isOpen
        attachments={[{ id: 'att1', type: 'poll', url: '', name: 'Опрос?', createdAt: Math.floor(Date.now() / 1000) }]}
        onAttachmentClick={onAttachmentClick}
      />,
    );
    fireEvent.click(screen.getByText('Опрос?'));
    expect(onAttachmentClick).toHaveBeenCalledTimes(1);
  });

  it('показаны не более 5 вложений', () => {
    const many = Array.from({ length: 8 }, (_, i) => ({
      id: `a${i}`,
      type: 'file',
      url: 'https://x/f.pdf',
      name: `файл${i}.pdf`,
      createdAt: Math.floor(Date.now() / 1000),
    }));
    render(<ChatInfoPanel chat={chat()} isOpen attachments={many} />);
    expect(screen.getByText('файл4.pdf')).toBeTruthy();
    expect(screen.queryByText('файл5.pdf')).toBeNull();
    expect(screen.getByText('ещё 3…')).toBeTruthy();
  });

  it('для p2p есть «Открыть профиль», для группы — нет', () => {
    const { rerender } = render(
      <ChatInfoPanel chat={chat({ type: 'direct' })} isOpen onOpenPeerProfile={vi.fn()} />,
    );
    expect(screen.getByText('👤 Открыть профиль')).toBeTruthy();
    rerender(<ChatInfoPanel chat={chat({ type: 'group' })} isOpen onOpenPeerProfile={vi.fn()} />);
    expect(screen.queryByText('👤 Открыть профиль')).toBeNull();
  });

  it('для p2p заголовок берётся из собеседника, а не «Чат»', () => {
    render(
      <ChatInfoPanel
        chat={chat({ type: 'direct', name: '', peer: { id: 'u2', username: 'anna', displayName: 'Анна Петрова', avatarUrl: null } })}
        isOpen
      />,
    );
    // Имя собеседника выводится дважды: заголовок панели и строка участника —
    // проверяем, что захардкоженного «Чат» нет.
    expect(screen.queryByText('Чат')).toBeNull();
    expect(screen.getAllByText('Анна Петрова').length).toBeGreaterThan(0);
  });

  it('подпись опроса берётся из payload, когда имени файла нет', () => {
    render(
      <ChatInfoPanel
        chat={chat()}
        isOpen
        attachments={[{ id: 'p1', type: 'poll', url: '', name: null, createdAt: Math.floor(Date.now() / 1000), data: { question: 'Когда встреча?' } }]}
      />,
    );
    expect(screen.getByText('Когда встреча?')).toBeTruthy();
  });

  it('декоративных кнопок «Заблокировать» больше нет', () => {
    render(<ChatInfoPanel chat={chat()} isOpen />);
    expect(screen.queryByText('🚫 Заблокировать')).toBeNull();
  });
});
