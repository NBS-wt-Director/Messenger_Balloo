// ReactionPicker — picker реакций (быстрый выбор эмодзи).
// Тик. 1797324754 (решение п.5): набор берётся из API чата (chatId) —
// быстрые 10 + «ещё» (остальные); при недоступности API — прежний
// захардкоженный набор (fallback).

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

const FALLBACK_QUICK = ['👍', '❤', '🔥', '😂', '😮', '😢', '🤮', '👎', '🎉', '💯'];
const FALLBACK_MORE = ['😍', '🤩', '😎', '🤔', '🙏', '💪', '🚀', '⭐', '✅', '❌'];

export const ReactionPicker: React.FC<ReactionPickerProps> = ({ onSelect, messageId, anchorElement, onClose, chatId }) => {
  const [showMore, setShowMore] = useState(false);
  const [quickEmojis, setQuickEmojis] = useState<string[]>(FALLBACK_QUICK);
  const [moreEmojis, setMoreEmojis] = useState<string[]>(FALLBACK_MORE);
  const pickerRef = useRef<HTMLDivElement>(null);

  // Набор чата из API; ошибка/отсутствие — остаётся fallback-набор.
  useEffect(() => {
    if (!chatId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await api.getChatReactions(chatId);
        if (cancelled || !res?.emojis?.length) return;
        const all = res.emojis.map((e) => e.emoji);
        setQuickEmojis(all.slice(0, 10));
        setMoreEmojis(all.slice(10));
        setShowMore(false);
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

  return (
    <div
      ref={pickerRef}
      className="reaction-float"
      style={{
        position: 'fixed',
        top: position.top,
        left: position.left,
        display: 'flex',
        gap: '2px',
        padding: '6px 8px',
        background: 'var(--bg-secondary)',
        border: '1px solid var(--border-color)',
        zIndex: 1000,
        boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
        flexWrap: 'wrap',
        /* Тик. 1797603547: одна строка = 10 быстрых эмодзи + «+». */
        maxWidth: '380px',
      }}
    >
      {quickEmojis.map((emoji) => (
        <button
          key={emoji}
          className="reaction-float__btn"
          style={{
            fontSize: '20px',
            padding: '6px 8px',
            cursor: 'pointer',
            borderRadius: '4px',
            transition: 'all 0.15s ease',
            background: 'transparent',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.transform = 'scale(1.3)';
            e.currentTarget.style.background = 'var(--bg-hover)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.transform = 'scale(1)';
            e.currentTarget.style.background = 'transparent';
          }}
          onClick={() => {
            onSelect(messageId, emoji);
            onClose();
          }}
        >
          {emoji}
        </button>
      ))}
      {moreEmojis.length > 0 && (
        <button
          className="reaction-float__more"
          title={showMore ? 'Свернуть' : 'Ещё эмодзи'}
          aria-expanded={showMore}
          style={{
            fontSize: '14px',
            padding: '6px 8px',
            cursor: 'pointer',
            color: 'var(--text-muted)',
            background: 'transparent',
          }}
          onClick={() => setShowMore((v) => !v)}
        >
          {showMore ? '−' : '+'}
        </button>
      )}
      {/* Тик. 1797603547: вторая строка открывается в ТОМ ЖЕ поповере (не отдельным
          меню); повторный клик по «+» сворачивает её. */}
      {showMore &&
        moreEmojis.map((emoji) => (
          <button
            key={`more-${emoji}`}
            className="reaction-float__btn"
            style={{
              fontSize: '20px',
              padding: '6px 8px',
              cursor: 'pointer',
              borderRadius: '4px',
              transition: 'all 0.15s ease',
              background: 'transparent',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.transform = 'scale(1.3)';
              e.currentTarget.style.background = 'var(--bg-hover)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.transform = 'scale(1)';
              e.currentTarget.style.background = 'transparent';
            }}
            onClick={() => {
              onSelect(messageId, emoji);
              onClose();
            }}
          >
            {emoji}
          </button>
        ))}
    </div>
  );
};
