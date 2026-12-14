// StoryViewerWindow — просмотрщик кадров в ОТДЕЛЬНОМ подокне (тик. 1797139687,
// подзадача 4 «Desktop: то же в DesktopStoryViewer»).
//
// Решение владельца 14.12.2026: «просмотрщик в отдельном подокне для не
// мобильных». На десктопе (web в Electron и обычный браузер) просмотр истории
// открывается отдельным окном/вкладкой, а не полноэкранным оверлеем поверх
// ленты; на мобильных (≤768px) остаётся оверлей в `StoriesScreen`.
//
// Окно грузит этот роут с параметром `?story=<id>` (публичный — гость видит;
// серверный `GET /api/stories/:id` идёт с `optionalAuth`).
//
// Что умеет просмотрщик (паритет с оверлеем в `StoriesScreen.tsx`):
//   • кадры из `frames[]` (fallback на legacy `type`+`mediaUrl`);
//   • прогресс-бары ПО КАДРАМ, таймер только для фото-кадров;
//   • счётчик «кадр N из M» и просмотры `👁`;
//   • листание: зоны ‹ ›, клавиши ←/→, Esc — закрыть окно.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '@/services/api';
import './stories.css';

interface ApiFrame {
  id: string;
  order: number;
  type: string;
  mediaUrl: string;
  musicUrl: string | null;
  text: string | null;
  textColor: string | null;
  bgColor: string | null;
  linkUrl: string | null;
  groupChatId: string | null;
}

interface ApiStory {
  id: string;
  userId: string;
  type: string;
  mediaUrl: string;
  createdAt: number;
  viewCount: number;
  frames?: ApiFrame[];
  user?: {
    username?: string | null;
    displayName?: string | null;
    avatarUrl?: string | null;
  };
}

const IMAGE_DURATION = 5000;

export function StoryViewerWindow() {
  const [params] = useSearchParams();
  const storyId = params.get('story');
  const [story, setStory] = useState<ApiStory | null>(null);
  const [frameIndex, setFrameIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const frames: ApiFrame[] = story?.frames?.length
    ? story.frames
    : story
    ? [
        {
          id: `${story.id}-legacy`,
          order: 0,
          type: story.type,
          mediaUrl: story.mediaUrl,
          musicUrl: null,
          text: null,
          textColor: null,
          bgColor: null,
          linkUrl: null,
          groupChatId: null,
        },
      ]
    : [];

  const currentFrame = frames[frameIndex];

  useEffect(() => {
    if (!storyId) {
      setError('История не выбрана');
      return;
    }
    let alive = true;
    api
      .get<ApiStory>(`/api/stories/${storyId}`)
      .then((res) => {
        if (alive) setStory(res);
      })
      .catch((e: any) => {
        if (alive) setError(e?.message || 'История недоступна');
      });
    return () => {
      alive = false;
    };
  }, [storyId]);

  const close = useCallback(() => {
    // Подокно открывается через window.open — закрываем его же; если окно
    // одно (прямой заход по ссылке) — уводим на ленту историй.
    if (window.opener || window.history.length > 1) {
      window.close();
      // window.close() не срабатывает для вкладок, открытых скриптом без
      // opener — тогда просто уходим на ленту.
      window.setTimeout(() => {
        window.location.hash = '#/stories';
      }, 120);
    } else {
      window.location.hash = '#/stories';
    }
  }, []);

  const markViewed = useCallback(() => {
    if (!storyId) return;
    // Гость без сессии: POST /view отклонится — молча пропускаем.
    api.post(`/api/stories/${storyId}/view`).catch(() => {});
  }, [storyId]);

  useEffect(() => {
    markViewed();
  }, [markViewed]);

  // Клавиатура: ←/→ — кадры, Esc — закрыть.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') setFrameIndex((i) => Math.min(i + 1, frames.length - 1));
      if (e.key === 'ArrowLeft') setFrameIndex((i) => Math.max(i - 1, 0));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, frames.length]);

  // Таймер кадра: фото — IMAGE_DURATION, видео идёт до конца Own duration.
  useEffect(() => {
    setProgress(0);
    if (timerRef.current) clearInterval(timerRef.current);
    if (!currentFrame || currentFrame.type === 'video') return;
    const start = Date.now();
    timerRef.current = window.setInterval(() => {
      const p = Math.min(((Date.now() - start) / IMAGE_DURATION) * 100, 100);
      setProgress(p);
      if (p >= 100) {
        if (timerRef.current) clearInterval(timerRef.current);
        setFrameIndex((i) => (i + 1 < frames.length ? i + 1 : i));
      }
    }, 50);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [currentFrame, frames.length]);

  if (error) {
    return (
      <div className="story-viewer-overlay" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: '#fff', fontSize: 15 }}>{error}</div>
        <button type="button" className="story-viewer__close" onClick={close} title="Закрыть">
          ✕
        </button>
      </div>
    );
  }

  if (!story || !currentFrame) {
    return (
      <div className="story-viewer-overlay" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: '#fff', fontSize: 15 }}>Загрузка истории…</div>
      </div>
    );
  }

  const authorName = story.user?.displayName || story.user?.username || 'Пользователь';

  return (
    <div className="story-viewer-overlay story-viewer-overlay--window" data-testid="story-viewer-window">
      {/* Прогресс-бары — по КАДРАМ */}
      <div className="story-viewer__progress">
        {frames.map((frame, i) => (
          <div key={frame.id} className="story-viewer__progress-bar">
            {i === frameIndex ? (
              <div className="story-viewer__progress-fill" style={{ width: `${progress}%` }} />
            ) : i < frameIndex ? (
              <div className="story-viewer__progress-fill story-viewer__progress-fill--done" />
            ) : null}
          </div>
        ))}
      </div>

      {/* Хедер */}
      <div className="story-viewer__header">
        <div className="story-viewer__user">
          <div className="story-viewer__avatar">
            <div className="story-viewer__avatar-inner">
              {story.user?.avatarUrl ? (
                <img src={story.user.avatarUrl} alt={authorName} />
              ) : (
                <span>
                  {authorName
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .toUpperCase()
                    .slice(0, 2)}
                </span>
              )}
            </div>
          </div>
          <div>
            <div className="story-viewer__user-name">{authorName}</div>
            <div className="story-viewer__user-time">
              {new Date(story.createdAt).toLocaleTimeString('ru-RU', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </div>
          </div>
        </div>
        <div className="story-viewer__counter" data-testid="story-frame-counter">
          кадр {frameIndex + 1} из {frames.length}
        </div>
        <div className="story-viewer__close" onClick={close} role="button" title="Закрыть окно">
          ✕
        </div>
      </div>

      {/* Кадр */}
      <div className="story-viewer__content">
        <div
          className="story-viewer__tap-zone story-viewer__tap-zone--left"
          onClick={() => setFrameIndex((i) => Math.max(i - 1, 0))}
        />
        <div
          className="story-viewer__tap-zone story-viewer__tap-zone--right"
          onClick={() => setFrameIndex((i) => Math.min(i + 1, frames.length - 1))}
        />
        <div className="story-viewer__media">
          <div className="story-frame">
            <div className="story-frame__base">
              {currentFrame.type === 'video' ? (
                <video
                  className="story-frame__media"
                  src={currentFrame.mediaUrl}
                  autoPlay
                  controls
                  muted={!!currentFrame.musicUrl}
                />
              ) : (
                <img className="story-frame__media" src={currentFrame.mediaUrl} alt="" />
              )}
              {currentFrame.musicUrl ? (
                <div className="story-frame__music-badge">🎵 музыка кадра</div>
              ) : null}
            </div>
            {currentFrame.text ? (
              <div
                className="story-frame__text"
                style={{
                  color: currentFrame.textColor || undefined,
                  background: currentFrame.bgColor || undefined,
                }}
              >
                {currentFrame.text}
              </div>
            ) : null}
            {currentFrame.linkUrl || currentFrame.groupChatId ? (
              <div className="story-frame__attachments">
                {currentFrame.linkUrl ? (
                  <a
                    className="story-frame__attach"
                    href={currentFrame.linkUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    🔗 Ссылка
                  </a>
                ) : null}
                {currentFrame.groupChatId ? (
                  <span className="story-frame__attach">💬 Групповой чат</span>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Футер: счётчик просмотров и кадра */}
      <div className="story-viewer__footer">
        <div>
          👁 {story.viewCount} · кадр {frameIndex + 1} из {frames.length}
        </div>
      </div>
    </div>
  );
}

export default StoryViewerWindow;