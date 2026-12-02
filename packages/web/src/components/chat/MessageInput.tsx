// MessageInput — панель ввода (тик. 1796027870 C: поле в 3 строки + сетка 3×3)
//
// Раскладка по принятому макету mockups/balloo-su/chats.html:
//
//   ┌───────────────────────┬─────┬─────┬─────┐
//   │                       │ 1 📎│ 2 😊│ 3 ⏱ │
//   │  textarea (3 строки)  ├─────┼─────┼─────┤
//   │                       │ 4 🎤│ 5 ↘ │ 6   │
//   │                       ├─────┤ ОТПР │     │
//   │                       │ 7 ⋯ │ 8 ↗ │ 9   │
//   └───────────────────────┴─────┴─────┴─────┘
//
//   1 — вложения, 2 — смайлики, 3 — отложенные, 4 — аудиосообщение
//   (двойной клик переключает на видеосообщение), 7 — «ещё» (неактивна,
//   задел), 5/6/8/9 — одна кнопка отправки 2×2.
//
// Кнопка 🖼 «Фото/видео» убрана: она открывала ту же панель вложений, что и
// 📎 (тик. 1795560005), а в сетке 3×3 для неё нет ячейки. Кнопка 📊
// «Интерактив» удалена по решению владельца 30.11.2026 (шаг C8) — единственный
// быстрый путь к формам вложений теперь slash-команды (:57-63).
//
// Стили — packages/web/src/styles/chat.css (.input-area--grid, .input-area__pad).

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';

export type RecordingMode = 'audio' | 'video';

interface MessageInputProps {
  onSend: (content: string, type: string) => void;
  /** открытие панели вложений (тик. 1792124253) */
  onAttachClick?: () => void;
  /** открытие модалки записи голосового (тик. 1792160023) */
  onVoiceClick?: () => void;
  /**
   * Шаг C6: запись видеосообщения. Модалки видеозаписи в проекте пока нет,
   * поэтому родитель открывает панель вложений с фильтром «видео» [~].
   */
  onVideoClick?: () => void;
  /** Шаг C7: отложенная отправка — список или выбор времени. Передан текст поля. */
  onScheduleClick?: (draft: string) => void;
  /**
   * Факт ввода (тик. 1793873744): вызывается на каждый символ, родитель решает,
   * слать ли typing.start. Без этого индикатор «печатает» не работал никогда —
   * поле не сообщало наружу о наборе текста.
   */
  onTyping?: () => void;
  onCancelReply?: () => void;
  isTyping?: boolean;
  /**
   * Slash-команда (`/poll_`, `/quiz_`, `/list_active_`, `/list_passive_`,
   * `/personali_`) — тик. 1795677071: вместо отправки текста в чат открываем
   * форму вложения. Без обработчика — прежнее поведение (отправка текстом).
   */
  onSlashCommand?: (cmd: string) => void;
  /** Шаг C7: сколько отложенных на этот чат — бейдж на ячейке 3. */
  scheduledCount?: number;
}

/**
 * Высота поля (шаг C2): минимум — 3 строки, потолок поднят с прежних 120px
 * до 168px (~7 строк), дальше textarea скроллит своё содержимое.
 */
const LINE_PX = 21;
const MIN_LINES = 3;
const MAX_HEIGHT = 168;

export const SLASH_COMMANDS = [
  { cmd: 'poll', desc: 'Создать опрос (вопрос;вариант1;вариант2;...)' },
  { cmd: 'quiz', desc: 'Создать квиз (вопрос;вариант1;вариант2;...;correct=2)' },
  { cmd: 'list_active', desc: 'Активный список (пункт1;пункт2;...)' },
  { cmd: 'list_passive', desc: 'Пассивный список (пункт1;пункт2;...)' },
  { cmd: 'personali', desc: 'Персонали (пункт1;пункт2;...;multiple=false)' },
];

export const MessageInput: React.FC<MessageInputProps> = ({
  onSend,
  onAttachClick,
  onVoiceClick,
  onVideoClick,
  onScheduleClick,
  onTyping,
  onSlashCommand,
  isTyping = false,
  scheduledCount = 0,
}) => {
  const { t } = useI18n();
  const [content, setContent] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [showSlashHint, setShowSlashHint] = useState(false);
  const [recMode, setRecMode] = useState<RecordingMode>('audio');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);

  // Эмодзи-панель — тот же набор, что в макете (A1.1)
  const emojis = ['😀', '😂', '🥰', '😍', '🤩', '😎', '🤔', '😢', '😡', '🤮', '👍', '👎', '❤', '🔥', '🎉', '💯', '✅', '❌', '⭐', '👋', '🙏', '💪', '🤝', '🚀'];

  // Auto-resize textarea: не ниже 3 строк, потолок MAX_HEIGHT (шаг C2)
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const next = Math.min(el.scrollHeight, MAX_HEIGHT);
    el.style.height = Math.max(next, LINE_PX * MIN_LINES) + 'px';
  }, [content]);

  // Закрытие панелей по клику вне
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (areaRef.current && !areaRef.current.contains(e.target as Node)) {
        setShowEmoji(false);
        setShowSlashHint(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const handleSend = () => {
    const text = content.trim();
    if (!text) return;

    // Slash-команды (тик. 1795677071): распознаём команду и отдаём её родителю
    // для открытия формы вложения. Раньше текст уходил в чат как сообщение
    // «/poll_ …» — владелец видел это как «нет рендеров».
    if (text.startsWith('/')) {
      // Команда пишется как `/<cmd>_` + аргументы (например
      // `/poll_Вопрос;Да;Нет`). Сравниваем по префиксу, а не по первому
      // токену: у `list_active`/`list_passive` подчёркивание внутри имени,
      // а после имени идёт разделитель `_`, который нельзя путать с ним.
      const matched = SLASH_COMMANDS.find(
        (c) =>
          text === `/${c.cmd}` ||
          text.startsWith(`/${c.cmd}_`) ||
          text.startsWith(`/${c.cmd} `)
      );

      if (matched) {
        if (onSlashCommand) {
          onSlashCommand(matched.cmd);
          setContent('');
          setShowSlashHint(false);
          return;
        }
        // Без обработчика — обратная совместимость: отправляем как текст.
        onSend(text, 'slash');
        setContent('');
        setShowSlashHint(false);
        return;
      }
    }

    onSend(text, 'text');
    setContent('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const insertEmoji = (emoji: string) => {
    setContent((prev) => prev + emoji);
    textareaRef.current?.focus();
  };

  const handleSlashSelect = (cmd: string) => {
    setContent('/' + cmd + '_');
    setShowSlashHint(false);
    textareaRef.current?.focus();
  };

  /** Ячейка 4: двойной клик переключает аудио ↔ видео. */
  const handleModeToggle = useCallback(() => {
    setRecMode((m) => (m === 'audio' ? 'video' : 'audio'));
  }, []);

  /**
   * Ячейка 4: одиночный клик запускает запись в текущем режиме.
   * Таймер нужен, чтобы двойной клик (смена режима) не открыл модалку записи.
   */
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (clickTimer.current) clearTimeout(clickTimer.current);
    },
    []
  );

  const handleRecordClick = useCallback(() => {
    if (clickTimer.current) return;
    clickTimer.current = setTimeout(() => {
      clickTimer.current = null;
      if (recMode === 'video') onVideoClick?.();
      else onVoiceClick?.();
    }, 240);
  }, [recMode, onVoiceClick, onVideoClick]);

  const handleRecordDoubleClick = useCallback(() => {
    if (clickTimer.current) {
      clearTimeout(clickTimer.current);
      clickTimer.current = null;
    }
    handleModeToggle();
  }, [handleModeToggle]);

  const recTitle =
    recMode === 'video'
      ? `${t('input.video')} · ${t('input.videoSwitchHint')}`
      : `${t('input.voice')} · ${t('input.voiceSwitchHint')}`;

  return (
    <div ref={areaRef} className="input-area input-area--grid" style={{ position: 'relative' }}>
      {/* Эмодзи-панель (A1.1) */}
      <div className={`emoji-panel${showEmoji ? ' emoji-panel--visible' : ''}`}>
        {emojis.map((emoji) => (
          <span key={emoji} className="emoji-panel__btn" onClick={() => insertEmoji(emoji)}>
            {emoji}
          </span>
        ))}
      </div>

      {/* Slash command hint (input-hint) */}
      <div className={`input-hint${showSlashHint ? ' input-hint--visible' : ''}`}>
        {SLASH_COMMANDS.map((cmd) => (
          <div
            key={cmd.cmd}
            className="input-hint__item"
            onClick={() => handleSlashSelect(cmd.cmd)}
          >
            <code>{`/${cmd.cmd}_`}</code> — {cmd.desc}
          </div>
        ))}
      </div>

      {/* Сетка: слева поле ввода, справа 9 ячеек (отправка — 2×2) */}
      <div className="input-area__grid">
        <div className="input-area__field-col">
          <textarea
            ref={textareaRef}
            className="input-area__field"
            data-testid="input-field"
            placeholder={t('input.placeholder')}
            rows={MIN_LINES}
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              setShowSlashHint(e.target.value.startsWith('/'));
              // Тик. 1793873744: о наборе текста сообщает родитель (WS typing.start).
              // Пустое поле не считается «печатает» — собеседнику не о чём показывать.
              if (e.target.value) onTyping?.();
            }}
            onKeyDown={handleKeyDown}
          />
        </div>

        <div className="input-area__pad" data-testid="input-pad">
          {/* 1 — вложения */}
          <button
            className="input-area__btn"
            data-testid="attach-btn"
            title={t('input.attach')}
            onClick={() => onAttachClick?.()}
          >
            📎
          </button>

          {/* 2 — смайлики */}
          <button
            className="input-area__btn"
            data-testid="emoji-btn"
            title={t('input.emoji')}
            onClick={() => setShowEmoji(!showEmoji)}
          >
            {isTyping ? '⏳' : '😊'}
          </button>

          {/* 3 — отложенные сообщения (шаг C7) */}
          <button
            className="input-area__btn"
            data-testid="scheduled-btn"
            title={t('input.scheduled')}
            onClick={() => onScheduleClick?.(content)}
          >
            ⏱
            {scheduledCount > 0 && (
              <span className="input-area__btn-badge" data-testid="scheduled-badge">
                {scheduledCount > 99 ? '•••' : scheduledCount}
              </span>
            )}
          </button>

          {/* 4 — аудио; двойной клик переключает на видео (шаг C6) */}
          <button
            className={`input-area__btn${recMode === 'video' ? ' input-area__btn--video' : ''}`}
            data-testid="record-btn"
            data-mode={recMode}
            title={recTitle}
            onClick={handleRecordClick}
            onDoubleClick={handleRecordDoubleClick}
          >
            {recMode === 'video' ? '🎥' : '🎤'}
          </button>

          {/* 7 — «ещё»: неактивная, задел на будущие возможности (шаг C7 UI) */}
          <button
            className="input-area__btn input-area__btn--more"
            data-testid="more-btn"
            title={`${t('input.more')} — ${t('input.moreSoon')}`}
            disabled
          >
            ⋯
          </button>

          {/* 5/6/8/9 — отправка (2×2) */}
          <button
            className="input-area__btn input-area__btn--send"
            data-testid="send-btn"
            title={t('message.send')}
            onClick={handleSend}
          >
            ➤
          </button>
        </div>
      </div>
    </div>
  );
};

export default MessageInput;
