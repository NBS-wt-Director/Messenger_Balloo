import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MessageBubble } from '../../components/chat/MessageBubble';
import type { MessageWithSender } from '../../store/chatStore';

const baseMessage: MessageWithSender = {
  id: 'msg1',
  chatId: 'chat1',
  senderId: 'user1',
  type: 'text',
  content: 'Hello World',
  editCount: 0,
  deleted: false,
  status: 'sent',
  createdAt: 1700000000000,
  updatedAt: 1700000000000,
};

describe('MessageBubble', () => {
  it('renders text message content', () => {
    render(<MessageBubble message={baseMessage} isOwn={false} />);
    expect(screen.getByText('Hello World')).toBeInTheDocument();
  });

  it('renders deleted message placeholder', () => {
    const deletedMsg = { ...baseMessage, deleted: true };
    render(<MessageBubble message={deletedMsg} isOwn={false} />);
    expect(screen.getByText('Сообщение удалено')).toBeInTheDocument();
  });

  it('renders system message', () => {
    const systemMsg = { ...baseMessage, type: 'system' as const, content: 'User joined' };
    render(<MessageBubble message={systemMsg} isOwn={false} />);
    expect(screen.getByText('User joined')).toBeInTheDocument();
  });

  it('renders edited indicator', () => {
    const editedMsg = { ...baseMessage, editCount: 1 };
    render(<MessageBubble message={editedMsg} isOwn={false} />);
    expect(screen.getByText('✏ Изменено')).toBeInTheDocument();
  });

  it('renders forwarded tag', () => {
    const forwardedMsg = { ...baseMessage, forwarded: true };
    render(<MessageBubble message={forwardedMsg} isOwn={false} />);
    expect(screen.getByText('↩ Переслано')).toBeInTheDocument();
  });

  it('renders AI tag', () => {
    const aiMsg = { ...baseMessage, ai: true };
    render(<MessageBubble message={aiMsg} isOwn={false} />);
    expect(screen.getByText('🤖 ИИ')).toBeInTheDocument();
  });

  it('renders reactions', () => {
    const msgWithReactions = {
      ...baseMessage,
      reactions: [
        { emoji: '👍', userId: 'user2' },
        { emoji: '👍', userId: 'user3' },
      ],
    };
    render(<MessageBubble message={msgWithReactions} isOwn={false} />);
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it('renders reply preview', () => {
    const msgWithReply = {
      ...baseMessage,
      replyTo: {
        id: 'msg0',
        content: 'Original message',
        sender: { username: 'alice' },
      },
    };
    render(<MessageBubble message={msgWithReply} isOwn={false} />);
    expect(screen.getByText('alice')).toBeInTheDocument();
    expect(screen.getByText('Original message')).toBeInTheDocument();
  });

  it('renders read ticks for own messages', () => {
    const ownMsg = { ...baseMessage, status: 'read' as const };
    const { container } = render(<MessageBubble message={ownMsg} isOwn={true} />);
    const ticks = container.querySelector('.msg-ticks');
    expect(ticks).toBeInTheDocument();
  });

  it('does not render read ticks for others messages', () => {
    const { container } = render(<MessageBubble message={baseMessage} isOwn={false} />);
    const ticks = container.querySelector('.msg-ticks');
    expect(ticks).not.toBeInTheDocument();
  });

  it('renders file attachment', () => {
    const fileMsg = {
      ...baseMessage,
      type: 'file' as const,
      content: '',
      attachment: { name: 'document.pdf', size: 1024 },
    };
    render(<MessageBubble message={fileMsg} isOwn={false} />);
    expect(screen.getByText('document.pdf')).toBeInTheDocument();
  });

  // Тик. 1795456886 — вложения приходят массивом `attachments` (сервер:
  // messageService.ts:362-372), а не одиночным `attachment`.
  describe('вложения (массив attachments)', () => {
    it('одиночное изображение рендерится как <img> с url вложения', () => {
      const imgMsg = {
        ...baseMessage,
        type: 'image' as const,
        content: '',
        attachments: [{ id: 'a1', type: 'image', url: 'https://cdn/photo.jpg', name: 'photo.jpg', size: 2048 }],
      };
      const { container } = render(<MessageBubble message={imgMsg} isOwn={false} />);
      const img = container.querySelector('img.message__attachment-image') as HTMLImageElement;
      expect(img).toBeInTheDocument();
      expect(img.getAttribute('src')).toBe('https://cdn/photo.jpg');
    });

    it('одиночный файл рендерится карточкой с именем и размером', () => {
      const fileMsg = {
        ...baseMessage,
        type: 'file' as const,
        content: '',
        attachments: [{ id: 'a1', type: 'file', url: 'https://cdn/doc.pdf', name: 'doc.pdf', size: 2048 }],
      };
      render(<MessageBubble message={fileMsg} isOwn={false} />);
      expect(screen.getByText('doc.pdf')).toBeInTheDocument();
      expect(screen.getByText('2 КБ')).toBeInTheDocument();
    });

    it('несколько вложений — collapsible-блок «📎 N вложений» (макет chats.html:245)', () => {
      const multi = {
        ...baseMessage,
        type: 'file' as const,
        content: '',
        attachments: [
          { id: 'a1', type: 'image', url: 'https://cdn/1.png', name: '1.png' },
          { id: 'a2', type: 'file', url: 'https://cdn/2.pdf', name: '2.pdf' },
          { id: 'a3', type: 'file', url: 'https://cdn/3.txt', name: '3.txt' },
        ],
      };
      const { container } = render(<MessageBubble message={multi} isOwn={false} />);
      expect(screen.getByText('📎 3 вложений')).toBeInTheDocument();
      expect(container.querySelector('.message__attachments')).toBeInTheDocument();
    });

    it('клик по изображению вызывает onFileView с вложением и индексом', () => {
      const onFileView = vi.fn();
      const imgMsg = {
        ...baseMessage,
        type: 'image' as const,
        content: '',
        attachments: [{ id: 'a1', type: 'image', url: 'https://cdn/photo.jpg', name: 'photo.jpg' }],
      };
      const { container } = render(
        <MessageBubble message={imgMsg} isOwn={false} onFileView={onFileView} />
      );
      fireEvent.click(container.querySelector('img.message__attachment-image')!);
      expect(onFileView).toHaveBeenCalledTimes(1);
      expect(onFileView.mock.calls[0][0]).toMatchObject({ url: 'https://cdn/photo.jpg' });
      expect(onFileView.mock.calls[0][1]).toBe(0);
    });

    it('текстовое вложение показывается иконкой 📝', () => {
      const txtMsg = {
        ...baseMessage,
        type: 'file' as const,
        content: '',
        attachments: [{ id: 'a1', type: 'text', url: 'https://cdn/notes.txt', name: 'notes.txt', size: 4096 }],
      };
      const { container } = render(<MessageBubble message={txtMsg} isOwn={false} />);
      expect(container.querySelector('.message__attachment-file-icon')?.textContent).toBe('📝');
      expect(screen.getByText('notes.txt')).toBeInTheDocument();
    });
  });

  it('renders poll message', () => {
    const pollMsg = {
      ...baseMessage,
      type: 'poll' as const,
      content: JSON.stringify({
        question: 'What?',
        options: [
          { text: 'Yes', votes: 2 },
          { text: 'No', votes: 1 },
        ],
        votes: 3,
        anonymous: false,
      }),
    };
    render(<MessageBubble message={pollMsg} isOwn={false} />);
    // По макету вопрос опроса рендерится с префиксом 📊
    expect(screen.getByText('📊 What?')).toBeInTheDocument();
    expect(screen.getByText('Yes')).toBeInTheDocument();
    expect(screen.getByText('No')).toBeInTheDocument();
  });

  // Тик. 1795677071: не-файловые вложения (опрос/квиз/списки/персонали)
  // хранят данные формы в attachment.data, url пустой.
  describe('не-файловые вложения (data)', () => {
    it('одиночный опрос рендерится карточкой с вопросом и вариантами', () => {
      const msg = {
        ...baseMessage,
        type: 'poll' as const,
        content: '',
        attachments: [
          {
            id: 'a1',
            type: 'poll',
            url: '',
            data: { question: 'Где встречаемся?', options: ['Парк', 'Кафе'], multiple: true },
          },
        ],
      };
      render(<MessageBubble message={msg} isOwn={false} />);

      const card = screen.getByTestId('nonfile-poll');
      expect(card).toHaveTextContent('Опрос');
      expect(card).toHaveTextContent('Где встречаемся?');
      expect(card).toHaveTextContent('Парк');
      expect(card).toHaveTextContent('Можно выбрать несколько');
    });

    it('квиз отмечает правильный вариант галочкой', () => {
      const msg = {
        ...baseMessage,
        type: 'quiz' as const,
        content: '',
        attachments: [
          {
            id: 'a1',
            type: 'quiz',
            url: '',
            data: { question: '2+2?', options: ['3', '4'], multiple: false, correctIndex: 1 },
          },
        ],
      };
      render(<MessageBubble message={msg} isOwn={false} />);

      const card = screen.getByTestId('nonfile-quiz');
      expect(card).toHaveTextContent('Квиз');
      expect(card).toHaveTextContent('2+2?');
      const correct = screen.getByText('✓');
      expect(correct.parentElement).toHaveTextContent('4');
    });

    it('активный список рендерится заголовком и пунктами', () => {
      const msg = {
        ...baseMessage,
        type: 'list_active' as const,
        content: '',
        attachments: [
          { id: 'a1', type: 'list_active', url: '', data: { title: 'Дела', items: ['Хлеб', 'Молоко'] } },
        ],
      };
      render(<MessageBubble message={msg} isOwn={false} />);

      const card = screen.getByTestId('nonfile-list_active');
      expect(card).toHaveTextContent('Активный список');
      expect(card).toHaveTextContent('Дела');
      expect(card).toHaveTextContent('Хлеб');
      expect(card).toHaveTextContent('Молоко');
    });

    it('несколько вложений: файлы в миниатюрах, опрос — карточкой без дубля', () => {
      const msg = {
        ...baseMessage,
        type: 'poll' as const,
        content: '',
        attachments: [
          { id: 'a1', type: 'image', url: 'https://cdn/1.png', name: '1.png' },
          { id: 'a2', type: 'image', url: 'https://cdn/2.png', name: '2.png' },
          { id: 'a3', type: 'poll', url: '', data: { question: 'Да или нет?', options: ['Да', 'Нет'] } },
        ],
      };
      const { container } = render(<MessageBubble message={msg} isOwn={false} />);

      expect(screen.getByText('📎 3 вложений')).toBeInTheDocument();
      // В ленте миниатюр — только два файла, опрос туда не попадает
      expect(container.querySelectorAll('.message__attachment-thumb').length).toBe(2);
      expect(screen.getByTestId('nonfile-poll')).toHaveTextContent('Да или нет?');
    });

    it('клик по миниатюре передаёт только файловые вложения', () => {
      const onFileView = vi.fn();
      const msg = {
        ...baseMessage,
        type: 'poll' as const,
        content: '',
        attachments: [
          { id: 'a1', type: 'image', url: 'https://cdn/1.png', name: '1.png' },
          { id: 'a3', type: 'poll', url: '', data: { question: 'Q', options: ['A', 'B'] } },
        ],
      };
      const { container } = render(
        <MessageBubble message={msg} isOwn={false} onFileView={onFileView} />
      );
      fireEvent.click(container.querySelector('.message__attachment-thumb')!);

      expect(onFileView).toHaveBeenCalledTimes(1);
      const [, , all] = onFileView.mock.calls[0];
      expect(all).toHaveLength(1);
      expect(all[0]).toMatchObject({ type: 'image' });
    });
  });

  // Тик. 1795894524: интерактивные ответы на не-файловые вложения.
  describe('интерактивные ответы (тик. 1795894524)', () => {
    it('list_active: клик по пункту вызывает onRespondAttachment с индексом', () => {
      const onRespondAttachment = vi.fn();
      const msg = {
        ...baseMessage,
        type: 'list_active' as const,
        content: '',
        attachments: [
          {
            id: 'att-la',
            type: 'list_active',
            url: '',
            data: { title: 'Дела', items: ['Хлеб', 'Молоко', 'Сыр'] },
            responses: { counts: [0, 0, 0], mine: [], total: 0, interactive: true },
          },
        ],
      };
      render(
        <MessageBubble message={msg} isOwn={false} onRespondAttachment={onRespondAttachment} />
      );
      fireEvent.click(screen.getByText('Молоко'));
      expect(onRespondAttachment).toHaveBeenCalledWith('att-la', 1);
    });

    // Регресс: клик по строке list_active/personali давал ДВА вызова — строка
    // была обёрнута в <label>, который нативно активирует вложенный чекбокс, и
    // на <li> всплывали два click. Отметка ставилась и сразу снималась, пункт
    // выглядел неактивным (тик. 1795894524).
    it('list_active: один клик по строке = ровно один вызов (без label-двойника)', () => {
      const onRespondAttachment = vi.fn();
      const msg = {
        ...baseMessage,
        type: 'list_active' as const,
        content: '',
        attachments: [
          {
            id: 'att-la',
            type: 'list_active',
            url: '',
            data: { title: 'Дела', items: ['Хлеб', 'Молоко'] },
            responses: { counts: [0, 0], mine: [], total: 0, interactive: true },
          },
        ],
      };
      const { container } = render(
        <MessageBubble message={msg} isOwn={false} onRespondAttachment={onRespondAttachment} />
      );
      // Строка не должна быть <label> — иначе двойная активация чекбокса.
      expect(container.querySelector('label')).toBeNull();
      const row = screen.getByText('Молоко').closest('li')!;
      fireEvent.click(row);
      expect(onRespondAttachment).toHaveBeenCalledTimes(1);
      expect(onRespondAttachment).toHaveBeenCalledWith('att-la', 1);
    });

    it('list_active: отмеченный пункт показан как checked', () => {
      const msg = {
        ...baseMessage,
        type: 'list_active' as const,
        content: '',
        attachments: [
          {
            id: 'att-la',
            type: 'list_active',
            url: '',
            data: { title: 'Дела', items: ['Хлеб', 'Молоко'] },
            responses: { counts: [1, 0], mine: [0], total: 1, interactive: true },
          },
        ],
      };
      const { container } = render(<MessageBubble message={msg} isOwn={false} />);
      const checkboxes = container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
      expect(checkboxes[0].checked).toBe(true);
      expect(checkboxes[1].checked).toBe(false);
    });

    it('poll: показывает проценты и вызывает onRespondAttachment', () => {
      const onRespondAttachment = vi.fn();
      const msg = {
        ...baseMessage,
        type: 'poll' as const,
        content: '',
        attachments: [
          {
            id: 'att-poll',
            type: 'poll',
            url: '',
            data: { question: 'Куда?', options: ['Море', 'Горы'], multiple: false },
            responses: { counts: [3, 1], mine: [], total: 4, interactive: true },
          },
        ],
      };
      render(
        <MessageBubble message={msg} isOwn={false} onRespondAttachment={onRespondAttachment} />
      );
      expect(screen.getByText('75%')).toBeInTheDocument();
      expect(screen.getByText('25%')).toBeInTheDocument();
      fireEvent.click(screen.getByText('Горы'));
      expect(onRespondAttachment).toHaveBeenCalledWith('att-poll', 1);
    });

    it('quiz: после выбора показывает верно/неверно', () => {
      const msg = {
        ...baseMessage,
        type: 'quiz' as const,
        content: '',
        attachments: [
          {
            id: 'att-quiz',
            type: 'quiz',
            url: '',
            data: { question: '2+2?', options: ['3', '4'], multiple: false, correctIndex: 1 },
            responses: { counts: [1, 0], mine: [0], total: 1, interactive: true },
          },
        ],
      };
      render(<MessageBubble message={msg} isOwn={false} />);
      // Выбран неверный вариант — показывается ✗
      expect(screen.getByText('✗')).toBeInTheDocument();
      // Верный вариант помечен ✓
      expect(screen.getByText('✓')).toBeInTheDocument();
    });

    it('list_passive: не интерактивен, onRespondAttachment не вызывается', () => {
      const onRespondAttachment = vi.fn();
      const msg = {
        ...baseMessage,
        type: 'list_passive' as const,
        content: '',
        attachments: [
          {
            id: 'att-lp',
            type: 'list_passive',
            url: '',
            data: { title: 'Список', items: ['A', 'B'] },
            responses: { counts: [], mine: [], total: 0, interactive: false },
          },
        ],
      };
      render(
        <MessageBubble message={msg} isOwn={false} onRespondAttachment={onRespondAttachment} />
      );
      fireEvent.click(screen.getByText('A'));
      expect(onRespondAttachment).not.toHaveBeenCalled();
    });
  });

  /**
   * Регрессия приёмки «два окна» (тик. 1793567633, 15.11.2026).
   *
   * baseMessage.createdAt = 1700000000000 — миллисекеды числом, а реальный
   * API отдаёт СЕКУНДЫ строкой: GET /api/chats/:id/messages →
   *   {"createdAt":"1794768916"}   (BigInt сериализуется строкой в app.ts)
   * new Date("1794768916") → Invalid Date, и в пузыре было видно «Invalid
   * Date» вместо времени. Прежний набор тестов время не проверял вообще,
   * поэтому дефект был зелёным.
   */
  describe('время сообщения в форме реального API', () => {
    it('секунды unix строкой рисуются как ЧЧ:ММ, а не «Invalid Date»', () => {
      const realShape = { ...baseMessage, createdAt: '1794768916' as any };
      render(<MessageBubble message={realShape} isOwn={false} />);

      const expected = new Date(1794768916 * 1000).toLocaleTimeString('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const el = screen.getByText(expected);
      expect(el).toBeInTheDocument();
      expect(el.textContent).toMatch(/^\d{2}:\d{2}$/);
      expect(document.body.textContent).not.toContain('Invalid Date');
    });

    it('секунды unix числом тоже дают корректное время', () => {
      const numericSeconds = { ...baseMessage, createdAt: 1794768916 as any };
      render(<MessageBubble message={numericSeconds} isOwn={false} />);

      expect(document.body.textContent).not.toContain('Invalid Date');
      const expected = new Date(1794768916 * 1000).toLocaleTimeString('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
      });
      expect(screen.getByText(expected)).toBeInTheDocument();
    });
  });

  // Тик. 1796027870 A4: кнопка «Подробности» — только у интерактивных вложений.
  describe('кнопка «Подробности» вложения', () => {
    const withAttachment = (att: Record<string, unknown>) =>
      ({ ...baseMessage, type: 'poll' as const, content: '', attachments: [att] }) as any;

    it('poll: кнопка есть и вызывает onShowAttachmentDetails с id вложения', () => {
      const onShowAttachmentDetails = vi.fn();
      render(
        <MessageBubble
          message={withAttachment({
            id: 'a1',
            type: 'poll',
            url: '',
            data: { question: 'Q?', options: ['A', 'B'] },
          })}
          isOwn={false}
          onShowAttachmentDetails={onShowAttachmentDetails}
        />
      );

      const btn = screen.getByTestId('attachment-details-btn-poll');
      fireEvent.click(btn);
      expect(onShowAttachmentDetails).toHaveBeenCalledWith('a1');
    });

    it('list_active/personali/quiz тоже получают кнопку', () => {
      for (const type of ['list_active', 'personali', 'quiz']) {
        render(
          <MessageBubble
            message={withAttachment({
              id: 'a1',
              type,
              url: '',
              data: { title: 'T', items: ['A'], options: ['A', 'B'] },
            })}
            isOwn={false}
            onShowAttachmentDetails={vi.fn()}
          />
        );
        expect(screen.getByTestId(`attachment-details-btn-${type}`)).toBeInTheDocument();
      }
    });

    it('list_passive и файл кнопки «Подробности» не получают', () => {
      const { rerender } = render(
        <MessageBubble
          message={withAttachment({
            id: 'a1',
            type: 'list_passive',
            url: '',
            data: { title: 'Список', items: ['A'] },
          })}
          isOwn={false}
          onShowAttachmentDetails={vi.fn()}
        />
      );
      expect(screen.queryByTestId('attachment-details-btn-list_passive')).toBeNull();

      rerender(
        <MessageBubble
          message={withAttachment({ id: 'a2', type: 'image', url: 'https://cdn/1.png', name: '1.png' })}
          isOwn={false}
          onShowAttachmentDetails={vi.fn()}
        />
      );
      expect(screen.queryByTestId('attachment-details-btn-image')).toBeNull();
    });

    it('без обработчика кнопка не рендерится (модалку открыть некому)', () => {
      render(
        <MessageBubble
          message={withAttachment({
            id: 'a1',
            type: 'poll',
            url: '',
            data: { question: 'Q?', options: ['A', 'B'] },
          })}
          isOwn={false}
        />
      );
      expect(screen.queryByTestId('attachment-details-btn-poll')).toBeNull();
    });
  });

  // Тик. 1796583994 S11: «Написать» на чужом сообщении в группе открывает/
  // создаёт личный чат с автором через onCreateChat({ userId }).
  describe('кнопка «Написать» в группе (S6/S11)', () => {
    const withSender: MessageWithSender = {
      ...baseMessage,
      sender: { id: 'author-42', username: 'author', displayName: 'Автор' } as any,
    };

    it('вызывает onCreateChat с автором в группе', () => {
      const onCreateChat = vi.fn();
      const { container } = render(
        <MessageBubble
          message={withSender}
          isOwn={false}
          chatType="group"
          onCreateChat={onCreateChat}
        />
      );
      // Действия показываются по наведению (showActions).
      fireEvent.mouseEnter(container.querySelector('.message')!);
      const btn = screen.getByTitle('Написать');
      fireEvent.click(btn);
      expect(onCreateChat).toHaveBeenCalledWith({ userId: 'author-42' });
    });

    it('не рендерится вне группы и на своих сообщениях', () => {
      const onCreateChat = vi.fn();
      const { container, rerender } = render(
        <MessageBubble
          message={withSender}
          isOwn={false}
          chatType="direct"
          onCreateChat={onCreateChat}
        />
      );
      fireEvent.mouseEnter(container.querySelector('.message')!);
      expect(screen.queryByTitle('Написать')).toBeNull();

      rerender(
        <MessageBubble
          message={withSender}
          isOwn={true}
          chatType="group"
          onCreateChat={onCreateChat}
        />
      );
      fireEvent.mouseEnter(container.querySelector('.message')!);
      expect(screen.queryByTitle('Написать')).toBeNull();
    });
  });

  // Кнопка «Реакция» (😊) открывает ReactionPicker через onOpenReactionPicker,
  // а не ставит 👍 сразу; клик по готовому reaction-chip по-прежнему вызывает onReact.
  describe('кнопка «Реакция» открывает picker', () => {
    it('клик по 😊 вызывает onOpenReactionPicker с id сообщения и anchor-кнопкой', () => {
      const onOpenReactionPicker = vi.fn();
      const onReact = vi.fn();
      const { container } = render(
        <MessageBubble
          message={baseMessage}
          isOwn={false}
          onReact={onReact}
          onOpenReactionPicker={onOpenReactionPicker}
        />
      );
      // Действия появляются по наведению (showActions).
      fireEvent.mouseEnter(container.querySelector('.message')!);
      const btn = screen.getByTitle('Реакция');
      fireEvent.click(btn);

      expect(onOpenReactionPicker).toHaveBeenCalledTimes(1);
      expect(onOpenReactionPicker.mock.calls[0][0]).toBe('msg1');
      expect(onOpenReactionPicker.mock.calls[0][1]).toBe(btn);
      // Прямой onReact по кнопке больше не вызывается.
      expect(onReact).not.toHaveBeenCalled();
    });

    it('клик по существующему reaction-chip по-прежнему вызывает onReact', () => {
      const onReact = vi.fn();
      const msgWithReactions = {
        ...baseMessage,
        reactions: [{ emoji: '👍', userId: 'user2' }],
      };
      const { container } = render(
        <MessageBubble message={msgWithReactions} isOwn={false} onReact={onReact} />
      );
      const chip = container.querySelector('.message__reaction')!;
      expect(chip).toBeInTheDocument();
      fireEvent.click(chip);
      expect(onReact).toHaveBeenCalledTimes(1);
      expect(onReact).toHaveBeenCalledWith('msg1', '👍');
    });
  });

  // Тик. 1798401124, этап 1 «скрывать вместо удалять» (модель А, вопрос 24):
  // «Восстановить» и просмотр оригинала — только автор/owner/admin.
  describe('удалённые сообщения (soft-delete)', () => {
    const deletedMsg: MessageWithSender = {
      ...baseMessage,
      deleted: true,
      content: '',
      originalBody: 'Секретный текст',
    };

    /** Наведение на сообщение — без него панель действий скрыта. */
    function renderHovered(ui: React.ReactElement) {
      const view = render(ui);
      fireEvent.mouseEnter(view.container.firstElementChild!);
      return view;
    }

    it('автор видит «Восстановить» и может восстановить', () => {
      const onRestore = vi.fn();
      renderHovered(<MessageBubble message={deletedMsg} isOwn onRestore={onRestore} />);
      const btn = screen.getByTestId('restore-message-btn');
      fireEvent.click(btn);
      expect(onRestore).toHaveBeenCalledWith('msg1');
    });

    it('чужое удалённое сообщение без прав: «Восстановить» не показывается', () => {
      renderHovered(<MessageBubble message={deletedMsg} isOwn={false} onRestore={vi.fn()} />);
      expect(screen.queryByTestId('restore-message-btn')).toBeNull();
    });

    it('owner/admin (canManageDeleted) может восстановить чужое сообщение', () => {
      const onRestore = vi.fn();
      renderHovered(
        <MessageBubble message={deletedMsg} isOwn={false} canManageDeleted onRestore={onRestore} />
      );
      fireEvent.click(screen.getByTestId('restore-message-btn'));
      expect(onRestore).toHaveBeenCalledWith('msg1');
    });

    it('«Показать оригинал» раскрывает originalBody', () => {
      render(<MessageBubble message={deletedMsg} isOwn />);
      expect(screen.queryByText('Секретный текст')).toBeNull();
      fireEvent.click(screen.getByText('Показать оригинал'));
      expect(screen.getByText('Секретный текст')).toBeInTheDocument();
    });

    it('чужой без прав не видит оригинал даже при originalBody', () => {
      render(<MessageBubble message={deletedMsg} isOwn={false} />);
      expect(screen.queryByText('Показать оригинал')).toBeNull();
      expect(screen.queryByText('Секретный текст')).toBeNull();
    });

    it('«Удалить» чужого доступен owner/admin, но не модератору (canModerate)', () => {
      const onDelete = vi.fn();
      const mod = renderHovered(
        <MessageBubble
          message={baseMessage}
          isOwn={false}
          canModerate
          onDelete={onDelete}
          onPin={vi.fn()}
        />
      );
      expect(screen.queryByTitle('Удалить')).toBeNull();
      // Закрепить у модератора остаётся (messages.moderate).
      expect(screen.getByTitle('Закрепить')).toBeInTheDocument();
      mod.unmount();

      renderHovered(
        <MessageBubble message={baseMessage} isOwn={false} canManageDeleted onDelete={onDelete} />
      );
      fireEvent.click(screen.getByTitle('Удалить'));
      expect(onDelete).toHaveBeenCalledWith('msg1');
    });
  });
});
