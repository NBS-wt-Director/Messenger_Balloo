// DesktopStoriesScreen — stories viewer with desktop controls
// Mockup: mockups/desktop/stories.html (1_09_12)
//
// Тик. 1797139687: приведён к концепции историй 13.12.2026 (РЕШЕНИЯ_ВЛАДЕЛЬЦА
// §29) и к фактическому контракту API:
//   • `GET /api/stories` отдаёт объект `{ stories, nextCursor }`, а не массив —
//     прежний код `Array.isArray(res) ? res : []` всегда давал пустую ленту;
//   • просмотр идёт по КАДРАМ (`frames[]`), с fallback на legacy `type`+`mediaUrl`;
//   • добавлен счётчик кадров и листание ←/→ по кадрам (Esc — закрыть);
//   • прокрутка: лента и просмотрщик обёрнуты в контейнер с `overflow: auto`
//     (раньше длинная лента не прокручивалась).
//
// ВАЖНО: фактический просмотр в desktop-клиенте идёт через web-роутер
// (`DesktopApp.tsx` оборачивает `@balloo/web/router`), поэтому просмотрщик
// историй на десктопе открывается ОТДЕЛЬНЫМ подокном `#/story-view?story=<id>`
// (см. `StoryViewerWindow.tsx` в web и `openStoryViewerWindow` в `main.ts`).
// Этот экран — витрина-лента из макета `mockups/desktop/stories.md`.

import React, { useState, useEffect } from 'react';
import { api } from '@balloo/web/services/api';

interface StoryFrame {
  id: string;
  order: number;
  type: 'image' | 'video';
  mediaUrl: string;
  musicUrl?: string | null;
  text?: string | null;
  textColor?: string | null;
  bgColor?: string | null;
  linkUrl?: string | null;
  groupChatId?: string | null;
}

interface Story {
  id: string;
  authorName: string;
  authorAvatar?: string;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  createdAt: number;
  viewed: boolean;
  viewCount: number;
  frames: StoryFrame[];
}

export function DesktopStoriesScreen() {
  const [stories, setStories] = useState<Story[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [frameIndex, setFrameIndex] = useState(0);

  useEffect(() => {
    const load = async () => {
      try {
        const res: any = await api.getStories();
        // Сервер отдаёт `{ stories, nextCursor }`; массив тоже принимаем.
        const list: any[] = Array.isArray(res) ? res : Array.isArray(res?.stories) ? res.stories : [];
        setStories(
          list.map((s) => ({
            id: s.id,
            authorName: s.user?.displayName || s.user?.username || 'Пользователь',
            authorAvatar: s.user?.avatarUrl ?? undefined,
            mediaUrl: s.mediaUrl,
            mediaType: s.type === 'video' ? 'video' : 'image',
            createdAt: s.createdAt,
            viewed: !!s.hasViewed,
            viewCount: s.viewCount ?? 0,
            frames:
              Array.isArray(s.frames) && s.frames.length > 0
                ? s.frames
                : [
                    {
                      id: `${s.id}-legacy`,
                      order: 0,
                      type: s.type === 'video' ? 'video' : 'image',
                      mediaUrl: s.mediaUrl,
                    },
                  ],
          }))
        );
      } catch { /* no stories */ }
      finally { setLoading(false); }
    };
    load();
  }, []);

  const story = activeIndex >= 0 ? stories[activeIndex] : undefined;
  const frames = story?.frames ?? [];

  // Листание КАДРОВ (клавиатура десктопа): ←/→ — кадр, Esc — закрыть просмотр.
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (activeIndex < 0) return;
    if (e.key === 'ArrowRight') setFrameIndex((i) => Math.min(i + 1, frames.length - 1));
    if (e.key === 'ArrowLeft') setFrameIndex((i) => Math.max(i - 1, 0));
    if (e.key === 'Escape') setActiveIndex(-1);
  };

  if (loading) return <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-secondary)' }}>Загрузка…</div>;

  if (story && frames[frameIndex]) {
    const frame = frames[frameIndex];
    return (
      <div style={styles.viewer} tabIndex={0} onKeyDown={handleKeyDown}>
        <div style={styles.viewerHeader}>
          <span style={{ fontWeight: 600 }}>{story.authorName}</span>
          {/* Счётчик кадров */}
          <span style={styles.counter} data-testid="story-frame-counter">
            кадр {frameIndex + 1} из {frames.length}
          </span>
          <button onClick={() => setActiveIndex(-1)} style={styles.closeBtn}>✕</button>
        </div>
        {/* Прогресс-бары — по кадрам */}
        <div style={styles.progress}>
          {frames.map((f, i) => (
            <div key={f.id} style={{ flex: 1, height: 3, background: i <= frameIndex ? 'var(--accent, #2db84d)' : 'rgba(255,255,255,0.3)' }} />
          ))}
        </div>
        <div style={styles.media}>
          {frame.type === 'video' ? <video src={frame.mediaUrl} autoPlay controls style={{ maxWidth: '100%', maxHeight: '100%' }} /> : <img src={frame.mediaUrl} alt="" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />}
        </div>
        {frame.text ? (
          <div style={{ ...styles.frameText, color: frame.textColor ?? '#fff', background: frame.bgColor ?? 'transparent' }}>
            {frame.text}
          </div>
        ) : null}
        <div style={styles.nav}>
          <button onClick={() => setFrameIndex((i) => Math.max(i - 1, 0))} disabled={frameIndex === 0} style={styles.navBtn}>‹ предыдущий кадр</button>
          <button onClick={() => setFrameIndex((i) => Math.min(i + 1, frames.length - 1))} disabled={frameIndex >= frames.length - 1} style={styles.navBtn}>следующий кадр ›</button>
        </div>
      </div>
    );
  }

  return (
    // Прокрутка ленты (исправлено в тик. 1797139687)
    <div style={styles.feed}>
      <h2 style={{ margin: '0 0 16px', fontSize: 20, color: 'var(--text-primary, #fff)' }}>📖 Истории</h2>
      {stories.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 48, color: 'var(--text-secondary, #8a8aa0)' }}>Нет активных историй</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 12 }}>
          {stories.map((s, i) => (
            <div key={s.id} onClick={() => { setActiveIndex(i); setFrameIndex(0); }} style={{ cursor: 'pointer', textAlign: 'center' }}>
              <div style={{ width: 64, height: 64, borderRadius: '50%', margin: '0 auto 8px', border: s.viewed ? '2px solid var(--border-color, #333)' : '2px solid var(--accent, #2db84d)', overflow: 'hidden' }}>
                {s.authorAvatar ? <img src={s.authorAvatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <div style={{ width: '100%', height: '100%', background: 'var(--bg-tertiary, #2a2a3a)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{s.authorName[0]}</div>}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-primary, #fff)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.authorName}</div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary, #8a8aa0)' }}>
                🎞 {s.frames.length} · 👁 {s.viewCount}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  feed: { padding: 24, overflowY: 'auto', flex: 1, minHeight: 0 },
  viewer: { position: 'fixed', inset: 0, background: '#000', zIndex: 1000, display: 'flex', flexDirection: 'column', outline: 'none', overflowY: 'auto' },
  viewerHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', color: '#fff', gap: 12 },
  counter: { fontSize: 12, color: 'rgba(255,255,255,0.8)' },
  closeBtn: { background: 'none', border: 'none', color: '#fff', fontSize: 20, cursor: 'pointer' },
  progress: { display: 'flex', gap: 4, padding: '0 16px' },
  media: { flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 0 },
  frameText: { padding: '10px 16px', textAlign: 'center', fontSize: 15 },
  nav: { display: 'flex', justifyContent: 'center', gap: 16, padding: 12 },
  navBtn: { background: 'rgba(255,255,255,0.1)', border: 'none', color: '#fff', padding: '6px 12px', cursor: 'pointer' },
};
