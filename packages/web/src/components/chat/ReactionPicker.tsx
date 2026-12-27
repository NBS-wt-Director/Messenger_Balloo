// ReactionPicker — picker реакций сеткой 4×4 (вопрос 22, тик. 1798401126).
// Тик. 1797324754 (решение п.5): набор берётся из API чата (chatId) —
// при недоступности API остаётся прежний захардкоженный набор (fallback).
//
// Вопрос 22 (решение владельца 28.12.2026): базовый вид — сетка 4×4 РОВНО
// 16 ячеек (по образцу ThemePickerGrid/LanguagePickerGrid из @balloo/ui:
// позиции ячеек — инлайн grid-column/grid-row, ячейка — кнопка). Набор
// больше 16 эмодзи листается страницами ←/→ внутри пикера; если эмодзи
// меньше 16 — оставшиеся ячейки пустые (сетка остаётся 4×4). Прежние
// «быстрые 10 + «+» со второй строкой» (тик. 1797603547) заменены листанием.
// Внешний вид — chat.css (.grid4, .reaction-float).

import React, { useState, useRef, useEffect } from 'react';
import { api } from '@/services/api';

interface ReactionPickerProps {
  onSelect: (messageId: string, emoji: string) => void;
  messageId: string;
  anchorElement: HTMLElement | null;
  onClose: () => void;
  /** Набор реакций этого чата (GET /api/chats/:id/reactions). */
  chatId?: string;
}

/** Ячеек в сетке — ровно 16 (4×4). */
export const REACTION_PAGE_SIZE = 16;

/** Fallback-набор (20 эмодзи = 2 страницы 4×4): прежние quick 10 + «ещё» 10. */
const FALLBACK_EMOJIS = [
  '👍', '❤', '🔥', '😂', '😮', '😢', '🤮', '👎', '🎉', '💯',
  '😍', '🤩', '😎', '🤔', '🙏', '💪', '🚀', '⭐', '✅', '❌',
];

export const ReactionPicker: React.FC<ReactionPickerProps> = ({ onSelect, messageId, anchorElement, onClose, chatId }) => {
  const [emojis, setEmojis] = useState<string[]>(FALLBACK_EMOJIS);
  const [page, setPage] = useState(0);
  const pickerRef = useRef<HTMLDivElement>(null);

  // Набор чата из API; ошибка/отсутствие — остаётся fallback-набор.
  useEffect(() => {
    if (!chatId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await api.getChatReactions(chatId);
        if (cancelled || !res?.emojis?.length) return;
        setEmojis(res.emojis.map((e: { emoji: string }) => e.emoji));
        setPage(0);
      } catch {
        // fallback — прежний захардкоженный набор
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [chatId]);

  // Close on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [onClose]);

  // Position picker near anchor
  const getPosition = (): { top: number; left: number } => {
    if (!anchorElement) return { top: 0, left: 0 };
    const rect = anchorElement.getBoundingClientRect();
    return {
      top: rect.bottom + 8,
      left: Math.min(rect.left, window.innerWidth - 280),
    };
  };

  const position = getPosition();

  // Без якоря позиционировать не от чего — не рисуем в (0,0)
  if (!anchorElement) return null;

  const pageCount = Math.max(1, Math.ceil(emojis.length / REACTION_PAGE_SIZE));
  const pageEmojis = emojis.slice(
    page * REACTION_PAGE_SIZE,
    page * REACTION_PAGE_SIZE + REACTION_PAGE_SIZE
  );

  return (
    <div
      ref={pickerRef}
      className="reaction-float"
      style={{
        position: 'fixed',
        top: position.top,
        left: position.left,
        padding: '8px',
        background: 'var(--bg-secondary)',
        border: '1px solid var(--border-color)',
        zIndex: 1000,
        boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
      }}
    >
      {/* Сетка 4×4: ровно 16 ячеек (пустые — если набор меньше 16). */}
      <div className="grid4" role="group" aria-label="Реакции" data-testid="reaction-grid">
        {Array.from({ length: REACTION_PAGE_SIZE }, (_, i) => {
          const cell = i + 1;
          const emoji = pageEmojis[i];
          const style = {
            gridColumn: ((cell - 1) % 4) + 1,
            gridRow: Math.ceil(cell / 4),
          };
          if (emoji === undefined) {
            return (
              <button
                key={`empty-${cell}`}
                type="button"
                className="grid4__cell grid4__cell--empty"
                style={style}
                disabled
                aria-hidden="true"
                data-testid={`reaction-cell-${cell}`}
              />
            );
          }
          return (
            <button
              key={`${page}-${cell}`}
              type="button"
              className="grid4__cell grid4__cell--emoji"
              style={style}
              title={emoji}
              data-testid={`reaction-cell-${cell}`}
              data-emoji={emoji}
              onClick={() => {
                onSelect(messageId, emoji);
                onClose();
              }}
            >
              {emoji}
            </button>
          );
        })}
      </div>

      {/* Листание страниц (вопрос 22): показывается только когда эмодзи
          больше 16. Кнопки «←»/«→», а не «◀»/«▶»: ◀ занята кнопкой
          сворачивания сайдбара (MainLayout, см. LanguagePickerGrid). */}
      {pageCount > 1 && (
        <div className="grid4__nav">
          <button
            type="button"
            className="grid4__nav-btn"
            disabled={page === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            aria-label="Предыдущая страница реакций"
            data-testid="reaction-page-prev"
          >
            <span aria-hidden="true">←</span>
          </button>
          <span className="grid4__page" data-testid="reaction-page-indicator">
            {page + 1} / {pageCount}
          </span>
          <button
            type="button"
            className="grid4__nav-btn"
            disabled={page >= pageCount - 1}
            onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
            aria-label="Следующая страница реакций"
            data-testid="reaction-page-next"
          >
            <span aria-hidden="true">→</span>
          </button>
        </div>
      )}
    </div>
  );
};
