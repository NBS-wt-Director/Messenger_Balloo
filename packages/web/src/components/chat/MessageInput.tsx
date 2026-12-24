// MessageInput — панель ввода. ДВЕ раскладки (тик. 1797603550 D-7, повторный
// открытие 20.12.2026): десктоп (>600px) — сетка 4×4, мобильный (≤600px) —
// «кнопки сверху, поле снизу» + слайдер.
//
// ДЕСКТОП (>600px) — сетка 4×4 (решение владельца 14.12.2026, тик. 1797273800;
// возвращена тик. 1797603550, т.к. правка 15.12 `524ff6c` заменила её на
// «кнопки сверху» и на десктопе тоже):
//
//   ┌───────────────────────┬────┬────┬────┬────┐
//   │                       │ 1 ⏱│ 2 ⋯│ 3 🎤│ 4 📎│
//   │  textarea (на всю     ├────┼────┼────┼────┤
//   │  высоту сетки)        │ 5 ⋯│ 6 ⋯│ 7 🎥│ 8 😊│
//   │                       ├────┼────┤11 12│
//   │                       ├────┼────┤    │ ← отправка 2×2
//   │                       │13 ⋯│14 ⋯┤15 16│
//   └───────────────────────┴────┴────┴────┴────┘
//
//   Позиции ячеек задаёт cellPosition() инлайном; .input-area__pad на десктопе —
//   display:contents (кнопки — прямые grid-элементы). Отправка — одна кнопка
//   2×2 справа снизу (.input-area__btn--send: grid-column 4/6, grid-row 3/5).
//   Полукнопки ℹ/⇄ на десктопе скрыты: в сетке 4×4 нет свободных ячеек
//   (12 действий + отправка 2×2 = 16). ℹ/⇄ сохранены на мобильном.
//
// МОБИЛЬНЫЙ (≤600px) — раскладка 15.12.2026 (тик. 1797314243 баг 4): «вверху
// кнопки, внизу поле ввода». Отправка — квадратная по высоте кнопок, по центру
// правой колонки; над ней полукнопка (описание чата / профиль собеседника),
// под ней полукнопка канала отправки (неактивна, MVP3).
//
//   ┌────────────────────────────────────────────┬──────┐
//   │ ⋯ ⋯ ⋯ ⋯ ⋯ ⋯ ⏱ 🎥 🎤 😊 📎   (полоса,     │  ℹ   │ ← полукнопка
//   ├────────────────────────────────────────────┤      │   описание чата
//   │  textarea (ровно 3 строки)                ├──────┤   / профиль
//   │                                            │  ➤   │ ← отправка 40×40
//   │                                            ├──────┤
//   │                                            │  ⇄   │ ← полукнопка,
//   └────────────────────────────────────────────┴──────┘   disabled (MVP3)
//
// Аудио и видео — РАЗДЕЛЬНЫЕ кнопки (тик. 1797273800): прежнее переключение
// двойным кликом (тик. 1796027870 C6) убрано. Типы вложений (опрос/квиз/списки/
// персонали/контакт) отдельных кнопок НЕ получают — путь прежний: 📎 панель
// вложений и slash-команды.
//
// МОБИЛЬНЫЕ (≤600px) — та же раскладка, полоса кнопок — листаемый слайдер
// (без кнопок переключения). Активные кнопки — к правому краю, по умолчанию
// слайдер открыт на правом краю; затухание у края показывает, что можно листать.
//
// Кнопка 🖼 «Фото/видео» убрана (тик. 1795560005), 📊 «Интерактив» — по
// решению владельца 30.11.2026 (шаг C8): быстрый путь к формам вложений —
// slash-команды (:57-63 ниже).
//
// Стили — packages/web/src/styles/chat.css (.input-area--grid, .input-area__pad).

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';

export interface MessageInputProps {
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
  /** Шаг C7: сколько отложенных на этот чат — бейдж на ячейке 1. */
  scheduledCount?: number;
  /**
   * Тик. 1797314243 (баг 4): верхняя полукнопка правой колонки — описание
   * чата (группы/канала) или профиль собеседника (п2п). Что именно открыть,
   * решает родитель.
   */
  onChatInfoClick?: () => void;
  /** Тип активного чата — от него зависит подпись верхней полукнопки. */
  chatType?: 'direct' | 'group' | 'channel';
  /**
   * Шаблоны сообщений группы (тик. 1798055600, решение владельца 24.12.2026
   * §34.2): кнопка 📝 занимает свободную ячейку 14 панели ввода.
   * Одинарный клик — всплывающее окно со списком, двойной — быстрый список.
   */
  templates?: MessageTemplate[];
  /** Выбор шаблона: родитель увеличивает usageCount (POST …/use). */
  onTemplateUse?: (template: MessageTemplate) => void;
}

/** Шаблон сообщения группы (ответ GET /api/v1/groups/:id/templates). */
export interface MessageTemplate {
  id: string;
  title: string;
  category: string;
  content: string;
  usageCount?: number;
}

/**
 * Ячейки панели (порядок = DOM = порядок на мобильном слайдере).
 * `cell` — номер ячейки в сетке 4×4 (нумерация владельца, 1…16).
 *
 * Порядок для мобильного слайдера: «скоро»-заглушки слева, активные кнопки —
 * к правому краю (решение владельца: «что уже есть - к правому краю»).
 */
type PadAction =
  | 'scheduled'
  | 'soon'
  | 'voice'
  | 'attach'
  | 'video'
  | 'emoji'
  | 'more'
  | 'templates';

interface PadCellDef {
  action: PadAction;
  cell: number;
}

export const INPUT_PAD_CELLS: PadCellDef[] = [
  { action: 'soon', cell: 5 },
  { action: 'soon', cell: 6 },
  { action: 'soon', cell: 9 },
  { action: 'soon', cell: 10 },
  { action: 'soon', cell: 13 },
  // Тик. 1798055600, решение владельца 24.12.2026 §34.1/§34.2: кнопка 📝
  // занимает свободную ячейку с конца очереди (14 → 13 → 10 → 9 → 6 → 5).
  { action: 'templates', cell: 14 },
  { action: 'more', cell: 2 },
  { action: 'scheduled', cell: 1 },
  { action: 'video', cell: 7 },
  { action: 'voice', cell: 3 },
  { action: 'emoji', cell: 8 },
  { action: 'attach', cell: 4 },
];

/**
 * Позиция ячейки в сетке 4×4: колонка/строка по номеру (1…16).
 * Колонки сдвинуты на +1: первая колонка `.input-area__grid` — поле ввода,
 * сетка кнопок живёт в колонках 2…5.
 *
 * Тик. 1797603550 (D-7, повторный открытие 20.12.2026): позиции нужны для
 * десктопной сетки 4×4 (>600px, .input-area__pad — display:contents, кнопки
 * становятся прямыми grid-элементами). На мобильном (≤600px) .input-area__pad —
 * flex-слайдер, инлайн grid-column/grid-row там игнорируются.
 */
function cellPosition(cell: number): { gridColumn: number; gridRow: number } {
  return { gridColumn: ((cell - 1) % 4) + 2, gridRow: Math.ceil(cell / 4) };
}

/**
 * Высота поля — ФИКСИРОВАННО 3 строки (тик. 1797314243 баг 6, решение
 * владельца 15.12.2026: «3 строки поле ввода. не больше и не меньше»).
 * Раньше поле росло до 7 строк (шаг C2) — на мобильном это выглядело как
 * «поле всегда выше кнопок». Теперь лишние строки прокручиваются внутри поля.
 * Высота задаётся в CSS (chat.css, .input-area__field).
 */
export const FIELD_LINES = 3;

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
  onChatInfoClick,
  chatType,
  templates = [],
  onTemplateUse,
}) => {
  const { t } = useI18n();
  const [content, setContent] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [showSlashHint, setShowSlashHint] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const padRef = useRef<HTMLDivElement>(null);

  // Шаблоны сообщений (тик. 1798055600, §34.2): 'window' — всплывающее окно
  // со списком, 'quick' — быстрый выпадающий список. Кнопка активна только
  // в группе (шаблоны — сущность группы).
  const [templatePanel, setTemplatePanel] = useState<'window' | 'quick' | null>(null);
  const templateClickTimer = useRef<number | null>(null);
  const templatesEnabled = chatType === 'group';

  const openTemplates = useCallback(
    (mode: 'window' | 'quick') => {
      if (!templatesEnabled) return;
      if (templateClickTimer.current) {
        window.clearTimeout(templateClickTimer.current);
        templateClickTimer.current = null;
      }
      setTemplatePanel((prev) => (prev === mode ? null : mode));
    },
    [templatesEnabled]
  );

  // Одинарный клик откладывается, чтобы двойной не открывал окно первым.
  const handleTemplatesClick = useCallback(() => {
    if (!templatesEnabled) return;
    if (templateClickTimer.current) return;
    templateClickTimer.current = window.setTimeout(() => {
      templateClickTimer.current = null;
      setTemplatePanel((prev) => (prev === 'window' ? null : 'window'));
    }, 250);
  }, [templatesEnabled]);

  const handleTemplatesDoubleClick = useCallback(() => {
    if (!templatesEnabled) return;
    if (templateClickTimer.current) {
      window.clearTimeout(templateClickTimer.current);
      templateClickTimer.current = null;
    }
    setTemplatePanel((prev) => (prev === 'quick' ? null : 'quick'));
  }, [templatesEnabled]);

  useEffect(
    () => () => {
      if (templateClickTimer.current) window.clearTimeout(templateClickTimer.current);
    },
    []
  );

  const pickTemplate = useCallback(
    (tpl: MessageTemplate) => {
      setContent(tpl.content);
      setTemplatePanel(null);
      onTemplateUse?.(tpl);
      textareaRef.current?.focus();
    },
    [onTemplateUse]
  );

  // Полоса кнопок (тик. 1797273800, 1797314243): затухание у того края,
  // за которым ещё есть кнопки. Прокрутка появляется, когда 12 кнопок не
  // влезают в ширину (узкое окно / мобильный).
  const [padFade, setPadFade] = useState<'none' | 'left' | 'right'>('none');

  const syncPadFade = useCallback(() => {
    const el = padRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    if (max <= 4) {
      setPadFade('none');
      return;
    }
    const atLeft = el.scrollLeft <= 4;
    const atRight = el.scrollLeft >= max - 4;
    if (atLeft) setPadFade('right');
    else if (atRight) setPadFade('left');
    else setPadFade('none');
  }, []);

  // «По умолчанию открыт правый край»: активные кнопки видны сразу.
  //
  // Тик. 1797314243 (баг 5): на первом кадре scrollWidth ещё не посчитан
  // (раскладка/шрифты не применены), поэтому одного присваивания в useEffect
  // мало — на мобильном слайдер оставался у левого края. Повторяем через
  // requestAnimationFrame (два кадра = после первого layout) и через timeout
  // (поздние шрифты/иконки). Повтор не мешает пользователю: он срабатывает
  // в первые ~100 мс после монтирования.
  useEffect(() => {
    const el = padRef.current;
    if (!el) return;
    let raf = 0;
    let timer = 0;
    const openAtRightEdge = () => {
      el.scrollLeft = el.scrollWidth;
      syncPadFade();
    };
    openAtRightEdge();
    raf = requestAnimationFrame(() => {
      requestAnimationFrame(openAtRightEdge);
    });
    timer = window.setTimeout(openAtRightEdge, 120);
    el.addEventListener('scroll', syncPadFade, { passive: true });
    window.addEventListener('resize', syncPadFade);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      el.removeEventListener('scroll', syncPadFade);
      window.removeEventListener('resize', syncPadFade);
    };
  }, [syncPadFade]);

  // Эмодзи-панель — тот же набор, что в макете (A1.1)
  const emojis = ['😀', '😂', '🥰', '😍', '🤩', '😎', '🤔', '😢', '😡', '🤮', '👍', '👎', '❤', '🔥', '🎉', '💯', '✅', '❌', '⭐', '👋', '🙏', '💪', '🤝', '🚀'];

  // Высота поля фиксирована — 3 строки (см. FIELD_LINES): авто-ресайз не нужен,
  // лишние строки прокручиваются внутри поля (height задаёт chat.css).

  // Закрытие панелей по клику вне
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (areaRef.current && !areaRef.current.contains(e.target as Node)) {
        setShowEmoji(false);
        setShowSlashHint(false);
        setTemplatePanel(null);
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

  // Тик. 1797273800: аудио и видео — РАЗДЕЛЬНЫЕ кнопки, двойной клик-
  // переключение (тик. 1796027870 C6) больше не нужно.
  const handleVoiceClick = useCallback(() => {
    onVoiceClick?.();
  }, [onVoiceClick]);

  const handleVideoClick = useCallback(() => {
    onVideoClick?.();
  }, [onVideoClick]);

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

      {/* Шаблоны сообщений (тик. 1798055600, §34.2): одинарный клик — окно,
          двойной — быстрый выпадающий список. */}
      {templatePanel && (
        <div
          className={`template-panel template-panel--${templatePanel}`}
          data-testid="templates-panel"
          role="listbox"
          aria-label={templatePanel === 'quick' ? t('templates.quickTitle') : t('templates.title')}
          style={{
            position: 'absolute',
            bottom: '100%',
            left: 0,
            right: 0,
            maxHeight: templatePanel === 'quick' ? 220 : 360,
            overflowY: 'auto',
            background: 'var(--bg-secondary)',
            border: '1px solid var(--border-color)',
            borderRadius: 12,
            padding: templatePanel === 'quick' ? 6 : 12,
            marginBottom: 8,
            zIndex: 30,
            boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
          }}
        >
          <div
            className="text-sm text-muted"
            style={{ padding: templatePanel === 'quick' ? '4px 8px' : '0 0 8px' }}
          >
            {templatePanel === 'quick' ? t('templates.quickTitle') : t('templates.title')}
          </div>
          {templates.length === 0 ? (
            <div className="text-sm text-muted" style={{ padding: 8 }}>
              {t('templates.empty')}
            </div>
          ) : (
            templates.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                role="option"
                aria-selected={false}
                data-testid={`template-option-${tpl.id}`}
                onClick={() => pickTemplate(tpl)}
                style={{
                  display: 'block',
                  width: '100%',
                  textAlign: 'left',
                  background: 'transparent',
                  border: 'none',
                  borderRadius: 8,
                  padding: templatePanel === 'quick' ? '6px 8px' : 10,
                  cursor: 'pointer',
                  color: 'var(--text-primary)',
                }}
              >
                <div style={{ fontWeight: 600 }}>{tpl.title}</div>
                {templatePanel === 'window' && (
                  <div className="text-sm text-secondary" style={{ whiteSpace: 'pre-wrap' }}>
                    {tpl.content}
                  </div>
                )}
              </button>
            ))
          )}
        </div>
      )}

      {/* Тик. 1797314243 (баг 4): кнопки — полосой сверху, поле ввода — снизу.
          Справа колонка: полукнопка (описание чата / профиль) → отправка 40×40
          → полукнопка выбора канала отправки (неактивна, MVP3). */}
      <div className="input-area__grid">
        {/* 12 ячеек действий. На мобильном (≤600px) тот же DOM становится
            листаемым слайдером (порядок = DOM = слева «скоро», справа активные). */}
        <div
          ref={padRef}
          className={`input-area__pad${padFade === 'none' ? '' : ` input-area__pad--fade-${padFade}`}`}
          data-testid="input-pad"
        >
          {INPUT_PAD_CELLS.map(({ action, cell }) => {
            // Тик. 1797603550 (D-7): инлайн-позиция для десктопной сетки 4×4
            // (>600px). На мобильном (≤600px) flex-слайдер эти значения игнорирует.
            const style = cellPosition(cell);
            switch (action) {
              case 'attach':
                return (
                  <button
                    key={cell}
                    className="input-area__btn"
                    style={style}
                    data-testid="attach-btn"
                    data-cell={cell}
                    title={t('input.attach')}
                    onClick={() => onAttachClick?.()}
                  >
                    📎
                  </button>
                );
              case 'emoji':
                return (
                  <button
                    key={cell}
                    className="input-area__btn"
                    style={style}
                    data-testid="emoji-btn"
                    data-cell={cell}
                    title={t('input.emoji')}
                    onClick={() => setShowEmoji(!showEmoji)}
                  >
                    {isTyping ? '⏳' : '😊'}
                  </button>
                );
              case 'scheduled':
                return (
                  <button
                    key={cell}
                    className="input-area__btn"
                    style={style}
                    data-testid="scheduled-btn"
                    data-cell={cell}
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
                );
              case 'voice':
                return (
                  <button
                    key={cell}
                    className="input-area__btn"
                    style={style}
                    data-testid="voice-btn"
                    data-cell={cell}
                    title={t('input.voice')}
                    onClick={handleVoiceClick}
                  >
                    🎤
                  </button>
                );
              case 'video':
                return (
                  <button
                    key={cell}
                    className="input-area__btn input-area__btn--video"
                    style={style}
                    data-testid="video-btn"
                    data-cell={cell}
                    title={t('input.video')}
                    onClick={handleVideoClick}
                  >
                    🎥
                  </button>
                );
              case 'more':
                return (
                  <button
                    key={cell}
                    className="input-area__btn input-area__btn--more"
                    style={style}
                    data-testid="more-btn"
                    data-cell={cell}
                    title={`${t('input.more')} — ${t('input.moreSoon')}`}
                    disabled
                  >
                    ⋯
                  </button>
                );
              case 'templates':
                // Шаблоны сообщений группы (тик. 1798055600, §34.2). вне группы
                // кнопка остаётся «скоро»-заглушкой (шаблоны — сущность группы).
                if (!templatesEnabled) {
                  return (
                    <button
                      key={cell}
                      className="input-area__btn input-area__btn--soon"
                      style={style}
                      data-testid={`soon-btn-${cell}`}
                      data-cell={cell}
                      title={t('input.soon')}
                      disabled
                      aria-disabled="true"
                    >
                      ⋯
                    </button>
                  );
                }
                return (
                  <button
                    key={cell}
                    className="input-area__btn input-area__btn--templates"
                    style={style}
                    data-testid="templates-btn"
                    data-cell={cell}
                    title={t('input.templatesQuick')}
                    aria-haspopup="listbox"
                    aria-expanded={templatePanel !== null}
                    onClick={handleTemplatesClick}
                    onDoubleClick={handleTemplatesDoubleClick}
                  >
                    📝
                  </button>
                );
              default:
                // «скоро»-заглушка: серая, неактивна (решение владельца —
                // расстановку свободных ячеек оставить на усмотрение).
                return (
                  <button
                    key={cell}
                    className="input-area__btn input-area__btn--soon"
                    style={style}
                    data-testid={`soon-btn-${cell}`}
                    data-cell={cell}
                    title={t('input.soon')}
                    disabled
                    aria-disabled="true"
                  >
                    ⋯
                  </button>
                );
            }
          })}
        </div>

        {/* Правая колонка: полукнопка → отправка (квадрат по высоте кнопок)
            → полукнопка канала отправки (MVP3, неактивна). */}
        <div className="input-area__side">
          <button
            className="input-area__half"
            data-testid="chat-info-btn"
            title={chatType === 'direct' ? t('input.peerProfile') : t('input.chatInfo')}
            onClick={() => onChatInfoClick?.()}
          >
            ℹ
          </button>

          <button
            className="input-area__btn input-area__btn--send"
            data-testid="send-btn"
            title={t('message.send')}
            onClick={handleSend}
          >
            ➤
          </button>

          <button
            className="input-area__half input-area__half--soon"
            data-testid="channel-btn"
            title={t('input.channelSoon')}
            disabled
            aria-disabled="true"
          >
            ⇄
          </button>
        </div>

        <div className="input-area__field-col">
          <textarea
            ref={textareaRef}
            className="input-area__field"
            data-testid="input-field"
            placeholder={t('input.placeholder')}
            rows={FIELD_LINES}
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
      </div>
    </div>
  );
};

export default MessageInput;
