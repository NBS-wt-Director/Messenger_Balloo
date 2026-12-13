// Stories Screen — история = 1–5 КАДРОВ (концепция 13.12.2026).
// Макет: mockups/balloo-su/stories.md (обновлён по РЕШЕНИЯ_ВЛАДЕЛЬЦА §29)
// Тикет: DBG___-stories-koncepciya-kadry
//
// Отличия от старой реализации:
// - кадр = квадратная основа (фото/видео) + вложения (музыка/текст/контакт/
//   ссылка/групповой чат); текст отображается ПОД кадром;
// - при музыке звук кадра отключается (video muted);
// - страница публичная (гость видит; POST /view для гостя молча пропускается);
// - реакции и комментарии — MVP2, в этом UI НЕ выводятся.

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { StoriesEmptyState } from './StoriesEmptyState';
import { StoriesInfoModal } from './StoriesInfoModal';
import { DEMO_STORIES } from './demoStories';
import type { DemoStory } from './demoStories';
import { useStoriesStore } from '@/store/storiesStore';
import './stories.css';

// --- Types ---

/** Кадр в отрендеренном виде (общий для API-историй и демо) */
interface StoryFrameView {
  type: 'image' | 'video';
  mediaUrl: string;
  /** Музыка кадра: при её наличии звук кадра отключается */
  musicUrl?: string | null;
  /** Текст под кадром (контрастная пара цвет/фон) */
  text?: string | null;
  textColor?: string | null;
  bgColor?: string | null;
  /** Вложение: контакт */
  contactUserId?: string | null;
  /** Вложение: ссылка (MVP2 — 5 баллов) */
  linkUrl?: string | null;
  linkLabel?: string;
  /** Вложение: ссылка на групповой чат Балло (всегда бесплатная) */
  groupChatId?: string | null;
}

interface StoryUser {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  stories: Story[];
  hasUnviewed: boolean;
}

interface Story {
  id: string;
  userId: string;
  type: string;
  mediaUrl: string;
  thumbnail: string | null;
  createdAt: number;
  expiresAt: number;
  viewCount: number;
  frames: StoryFrameView[];
}

// Ответ GET /api/stories — НЕ массив StoryUser[]: сервер отдаёт
// `{ stories, nextCursor }` (storyService.getStories), где каждая история
// плоская, а автор вложен в `user`. Раньше этот объект клали прямо в state,
// `users.filter(...)` падал с TypeError и ErrorBoundary заменял всю страницу
// (вместе с шапкой/подвалом) на «Что-то пошло не так».
interface ApiFrame {
  id: string;
  order: number;
  type: string;
  mediaUrl: string;
  thumbnail: string | null;
  musicUrl: string | null;
  text: string | null;
  textColor: string | null;
  bgColor: string | null;
  contactUserId: string | null;
  linkUrl: string | null;
  groupChatId: string | null;
}

interface ApiStory {
  id: string;
  userId: string;
  type: string;
  mediaUrl: string;
  thumbnail: string | null;
  createdAt: number;
  expiresAt: number;
  viewCount: number;
  hasViewed?: boolean;
  frames?: ApiFrame[];
  user?: {
    id: string;
    username?: string | null;
    displayName?: string | null;
    avatarUrl?: string | null;
  };
}

// Концепция 13.12.2026: кадры истории. Для старых историй без кадров
// (созданных до миграции) — fallback на legacy-поля type/mediaUrl.
function toFrameViews(s: ApiStory): StoryFrameView[] {
  if (s.frames && s.frames.length > 0) {
    return s.frames.map((f) => ({
      type: f.type as 'image' | 'video',
      mediaUrl: f.mediaUrl,
      musicUrl: f.musicUrl,
      text: f.text,
      textColor: f.textColor,
      bgColor: f.bgColor,
      contactUserId: f.contactUserId,
      linkUrl: f.linkUrl,
      groupChatId: f.groupChatId,
    }));
  }
  return [
    {
      type: s.type === 'video' ? 'video' : 'image',
      mediaUrl: s.mediaUrl,
    },
  ];
}

// Группируем плоский список историй в StoryUser[] (по одному элементу на автора).
function groupStories(list: ApiStory[]): StoryUser[] {
  const byUser = new Map<string, StoryUser>();
  for (const s of list) {
    const group = byUser.get(s.userId) ?? {
      id: s.userId,
      userId: s.userId,
      username: s.user?.username ?? '',
      displayName: s.user?.displayName || s.user?.username || 'Пользователь',
      avatarUrl: s.user?.avatarUrl ?? null,
      stories: [],
      hasUnviewed: false,
    };
    group.stories.push({
      id: s.id,
      userId: s.userId,
      type: s.type,
      mediaUrl: s.mediaUrl,
      thumbnail: s.thumbnail,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
      viewCount: s.viewCount,
      frames: toFrameViews(s),
    });
    if (!s.hasViewed) group.hasUnviewed = true;
    byUser.set(s.userId, group);
  }
  return Array.from(byUser.values());
}

// Демо-история (концепция 13.12.2026: мультитрековая) → StoryUser для viewer.
function demoToStoryUser(demo: DemoStory): StoryUser {
  return {
    id: demo.id,
    userId: demo.id,
    username: 'demo',
    displayName: demo.title,
    avatarUrl: null,
    hasUnviewed: false,
    stories: [
      {
        id: demo.id,
        userId: demo.id,
        type: demo.frames[0]?.type ?? 'image',
        mediaUrl: demo.frames[0]?.src ?? '',
        thumbnail: demo.frames[0]?.poster ?? null,
        createdAt: Date.now(),
        expiresAt: Date.now() + 86400000,
        viewCount: 0,
        frames: demo.frames.map((f) => ({
          type: f.type,
          mediaUrl: f.src,
          text: f.text,
          textColor: f.textColor,
          bgColor: f.bgColor,
          linkUrl: f.linkUrl,
          linkLabel: f.linkLabel,
          groupChatId: f.groupChatId,
        })),
      },
    ],
  };
}

// --- Story Circle Component ---

function StoryCircle({
  user,
  onClick,
}: {
  user: StoryUser;
  onClick: () => void;
}) {
  return (
    <div
      className="story-circle"
      onClick={onClick}
      style={{ cursor: 'pointer', flexShrink: 0 }}
    >
      <div
        className={`story-circle__ring ${user.hasUnviewed ? 'story-circle__ring--unviewed' : 'story-circle__ring--viewed'}`}
      >
        <div className="story-circle__avatar">
          <div
            className={`avatar avatar--md ${user.avatarUrl ? '' : 'avatar--bordered avatar--status-online'}`}
          >
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.displayName}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              <div className="avatar__inner">
                <span>
                  {user.displayName
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .toUpperCase()
                    .slice(0, 2)}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="story-circle__name">
        {user.displayName.split(' ')[0]}
      </div>
    </div>
  );
}

// --- Рендер одного кадра (концепция 13.12.2026) ---
// Квадратная основа (фото/видео) + текст ПОД кадром + вложения
// (контакт / ссылка / групповой чат). При музыке звук кадра отключается.

function StoryFrameRenderer({
  frame,
  onVideoEnded,
}: {
  frame: StoryFrameView;
  onVideoEnded?: () => void;
}) {
  const hasMusic = Boolean(frame.musicUrl);
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 12,
        width: '100%',
      }}
    >
      {/* Квадратная основа кадра */}
      <div
        style={{
          position: 'relative',
          width: 'min(92vw, 62vh)',
          aspectRatio: '1 / 1',
          background: '#000',
          overflow: 'hidden',
        }}
      >
        {frame.type === 'image' ? (
          <img
            src={frame.mediaUrl}
            alt={frame.text || ''}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : (
          <video
            src={frame.mediaUrl}
            autoPlay
            playsInline
            loop
            muted={hasMusic}
            onEnded={onVideoEnded}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        )}
        {hasMusic && (
          <div
            style={{
              position: 'absolute',
              top: 8,
              right: 8,
              background: 'rgba(0,0,0,0.55)',
              color: '#fff',
              fontSize: 12,
              padding: '4px 8px',
            }}
          >
            🎵 музыка кадра
          </div>
        )}
      </div>

      {/* Текст под кадром (контрастная пара цвет/фон) */}
      {frame.text && (
        <div
          style={{
            color: frame.textColor || '#FFFFFF',
            background: frame.bgColor || 'transparent',
            padding: '10px 18px',
            maxWidth: 'min(92vw, 62vh)',
            textAlign: 'center',
            fontSize: 16,
            lineHeight: 1.4,
          }}
        >
          {frame.text}
        </div>
      )}

      {/* Вложения кадра: контакт / ссылка / групповой чат */}
      {(frame.contactUserId || frame.linkUrl || frame.groupChatId) && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
          {frame.contactUserId && (
            <span
              style={{
                background: 'rgba(255,255,255,0.12)',
                color: '#fff',
                fontSize: 13,
                padding: '6px 12px',
              }}
            >
              👤 Контакт Balloo
            </span>
          )}
          {frame.groupChatId && (
            <a
              href={`#/chat/${frame.groupChatId}`}
              onClick={(e) => e.stopPropagation()}
              style={{
                background: 'rgba(255,255,255,0.12)',
                color: '#fff',
                fontSize: 13,
                padding: '6px 12px',
                textDecoration: 'none',
              }}
            >
              💬 Групповой чат (бесплатно)
            </a>
          )}
          {frame.linkUrl && (
            <a
              href={frame.linkUrl}
              target="_blank"
              rel="noreferrer noopener"
              onClick={(e) => e.stopPropagation()}
              style={{
                background: 'rgba(255,255,255,0.12)',
                color: '#fff',
                fontSize: 13,
                padding: '6px 12px',
                textDecoration: 'none',
              }}
            >
              🔗 {frame.linkLabel || frame.linkUrl}
            </a>
          )}
        </div>
      )}
    </div>
  );
}

// --- Story Viewer Component ---
// Листает КАДРЫ текущей истории (прогресс-бар — по кадрам), затем следующую
// историю автора. Реакции/комментарии — MVP2, в просмотрщике нет.

function StoryViewer({
  storyUsers,
  initialUserId,
  initialStoryIndex,
  onClose,
  onView,
}: {
  storyUsers: StoryUser[];
  initialUserId: string;
  initialStoryIndex: number;
  onClose: () => void;
  onView: (storyId: string) => void;
}) {
  const [currentIndex, setCurrentIndex] = useState({
    userId: initialUserId,
    storyIndex: initialStoryIndex,
  });
  const [frameIndex, setFrameIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [swipeDir, setSwipeDir] = useState<'left' | 'right' | null>(null);
  const timerRef = useRef<number | null>(null);
  const touchStartX = useRef(0);

  const currentUser = storyUsers.find((u) => u.id === currentIndex.userId);
  const currentStory = currentUser?.stories[currentIndex.storyIndex];
  const frames = currentStory?.frames ?? [];
  const currentFrame = frames[frameIndex];

  const IMAGE_DURATION = 5000;

  // Прогресс-бар: только для фото-кадров (видео идёт до конца Own duration)
  useEffect(() => {
    setProgress(0);
    if (timerRef.current) clearInterval(timerRef.current);
    if (!currentFrame || currentFrame.type === 'video') return;

    const startTime = Date.now();
    timerRef.current = window.setInterval(() => {
      const elapsed = Date.now() - startTime;
      const p = Math.min((elapsed / IMAGE_DURATION) * 100, 100);
      setProgress(p);
      if (p >= 100) {
        if (timerRef.current) clearInterval(timerRef.current);
        advanceFrame();
      }
    }, 50);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIndex.userId, currentIndex.storyIndex, frameIndex]);

  // Mark as viewed (гость — POST /view отклонится, ошибка молча игнорируется)
  useEffect(() => {
    if (currentStory) {
      onView(currentStory.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIndex.userId, currentIndex.storyIndex]);

  // Сброс кадра при смене истории
  useEffect(() => {
    setFrameIndex(0);
  }, [currentIndex.userId, currentIndex.storyIndex]);

  const advanceFrame = useCallback(() => {
    if (!currentStory) return;
    if (frameIndex + 1 < currentStory.frames.length) {
      setFrameIndex((i) => i + 1);
    } else {
      advanceStory(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameIndex, currentStory]);

  const advanceStory = useCallback(
    (delta: number) => {
      const user = storyUsers.find((u) => u.id === currentIndex.userId);
      if (!user) return;

      const newIndex = currentIndex.storyIndex + delta;

      if (newIndex >= 0 && newIndex < user.stories.length) {
        setCurrentIndex((prev) => ({ ...prev, storyIndex: newIndex }));
      } else {
        const userIdx = storyUsers.findIndex(
          (u) => u.id === currentIndex.userId
        );
        const nextUserIdx = userIdx + (delta > 0 ? 1 : -1);

        if (nextUserIdx >= 0 && nextUserIdx < storyUsers.length) {
          const nextUser = storyUsers[nextUserIdx];
          if (nextUser.stories.length > 0) {
            const nextStoryIdx = delta > 0 ? 0 : nextUser.stories.length - 1;
            setCurrentIndex({
              userId: nextUser.id,
              storyIndex: nextStoryIdx,
            });
          }
        } else {
          onClose();
        }
      }
    },
    [currentIndex, storyUsers, onClose]
  );

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const diff = e.changedTouches[0].clientX - touchStartX.current;
    if (Math.abs(diff) > 50) {
      setSwipeDir(diff > 0 ? 'left' : 'right');
      setTimeout(() => setSwipeDir(null), 300);
      advanceStory(diff > 0 ? -1 : 1);
    }
  };

  const handleLeftClick = () => advanceStory(-1);
  const handleRightClick = () => advanceStory(1);

  if (!currentStory || !currentUser || !currentFrame) {
    return null;
  }

  return (
    <div className="story-viewer-overlay">
      {/* Progress bars — по КАДРАМ истории */}
      <div className="story-viewer__progress" style={{ marginBottom: 8 }}>
        {frames.map((_, i) => (
          <div
            key={i}
            className="story-viewer__progress-bar"
            style={{
              flex: 1,
              marginRight: i < frames.length - 1 ? 2 : 0,
            }}
          >
            {i === frameIndex ? (
              <div
                className="story-viewer__progress-fill"
                style={{ width: `${progress}%` }}
              />
            ) : i < frameIndex ? (
              <div
                className="story-viewer__progress-fill story-viewer__progress-fill--done"
                style={{ width: '100%' }}
              />
            ) : null}
          </div>
        ))}
      </div>

      {/* Header */}
      <div className="story-viewer__header">
        <div className="story-viewer__user">
          <div
            className={`avatar avatar--sm ${currentUser.avatarUrl ? '' : 'avatar--bordered avatar--status-online'}`}
          >
            {currentUser.avatarUrl ? (
              <img
                src={currentUser.avatarUrl}
                alt={currentUser.displayName}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              <div className="avatar__inner">
                <span>
                  {currentUser.displayName
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .toUpperCase()
                    .slice(0, 2)}
                </span>
              </div>
            )}
          </div>
          <div>
            <div className="font-bold" style={{ fontSize: 14 }}>
              {currentUser.displayName}
            </div>
            <div className="text-muted" style={{ fontSize: 12 }}>
              {new Date(currentStory.createdAt).toLocaleTimeString('ru-RU', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </div>
          </div>
        </div>
        <div className="topbar__actions-btn" onClick={onClose}>
          ✕
        </div>
      </div>

      {/* Content: кадр истории */}
      <div
        className="story-viewer__content"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        style={{ position: 'relative' }}
      >
        <div
          className="story-viewer__tap-zone story-viewer__tap-zone--left"
          onClick={handleLeftClick}
        />
        <div
          className="story-viewer__tap-zone story-viewer__tap-zone--right"
          onClick={handleRightClick}
        />

        <div
          className="story-viewer__media"
          style={{
            background: '#0d0d0d',
            transform:
              swipeDir === 'left'
                ? 'translateX(-100%)'
                : swipeDir === 'right'
                ? 'translateX(100%)'
                : 'none',
            transition: 'transform 0.3s ease',
          }}
        >
          <StoryFrameRenderer
            frame={currentFrame}
            onVideoEnded={advanceFrame}
          />
        </div>
      </div>

      {/* Footer: счётчик просмотров (реакции/комментарии — MVP2) */}
      <div className="story-viewer__footer">
        <div className="text-muted" style={{ fontSize: 12 }}>
          👁 {currentStory.viewCount} · кадр {frameIndex + 1} из {frames.length}
        </div>
      </div>
    </div>
  );
}

// --- Main Screen ---

function StoriesScreen() {
  const navigate = useNavigate();
  const refreshStoriesBadge = useStoriesStore((s) => s.refresh);
  const [users, setUsers] = useState<StoryUser[]>([]);
  const [viewer, setViewer] = useState<{
    userId: string;
    storyIndex: number;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  // T4: «Что это?» — доступно и когда истории есть, и когда их нет.
  const [infoOpen, setInfoOpen] = useState(false);
  // T2: демо-ролик открыт крупно
  const [demoIndex, setDemoIndex] = useState<number | null>(null);

  const loadStories = async () => {
    setLoading(true);
    try {
      // Сервер отдаёт объект { stories, nextCursor }; на всякий случай
      // принимаем и голый массив (старые моки/эндпоинты).
      const res = await api.get<{ stories?: ApiStory[] } | ApiStory[]>(
        '/api/stories'
      );
      const list = Array.isArray(res) ? res : res?.stories ?? [];
      setUsers(groupStories(list));
      // U10: после загрузки обновляем бейдж «есть новые истории» во всех меню.
      void refreshStoriesBadge();
    } catch {
      setUsers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStories();
  }, []);

  const handleOpenStory = (userId: string, storyIndex: number) => {
    setViewer({ userId, storyIndex });
  };

  const handleView = async (storyId: string) => {
    try {
      await api.post(`/api/stories/${storyId}/view`);
    } catch {
      // Гость без сессии: POST /view требует авторизацию — молча пропускаем
    }
  };

  const handleCreateStory = () => {
    navigate('/stories/create');
  };

  const usersWithStories = users.filter((u) => u.stories.length > 0);

  return (
    <div className="stories-screen">
      {/* Header: T6 — «Добавить» активная (primary) кнопка; T4 — «Что это?» */}
      <div
        className="stories-screen__header"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}
      >
        <h2 style={{ margin: 0, fontSize: 20 }}>Истории</h2>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn btn--primary btn--sm" onClick={handleCreateStory}>
            + Добавить
          </button>
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => setInfoOpen(true)}>
            ❓ Что это?
          </button>
        </div>
      </div>

      {/* T1–T3: пустое состояние с демо-видео и призывом к действию */}
      {!loading && usersWithStories.length === 0 ? (
        <StoriesEmptyState onOpenDemo={(index) => setDemoIndex(index)} />
      ) : (
        <>
          {/* Story circles */}
          <div className="stories-screen__circles">
            {/* Add story */}
            <div className="story-circle" onClick={handleCreateStory}>
              <div className="story-circle__ring story-circle__ring--add">
                <div className="story-circle__avatar">
                  <div className="avatar avatar--md">
                    <div className="avatar__inner">
                      <span>Я</span>
                    </div>
                    <div className="story-circle__add">+</div>
                  </div>
                </div>
              </div>
              <div className="story-circle__name">Добавить</div>
            </div>

            {/* Other users */}
            {usersWithStories.map((user) => (
              <StoryCircle
                key={user.id}
                user={user}
                onClick={() => handleOpenStory(user.id, 0)}
              />
            ))}
          </div>

          {/* Stories list */}
          <div className="stories-screen__list">
            {loading ? (
              <div className="text-muted" style={{ padding: 24, textAlign: 'center' }}>
                Загрузка историй...
              </div>
            ) : (
              usersWithStories.map((user) =>
                user.stories.map((story) => (
              <div
                key={story.id}
                className="card story-item"
                onClick={() =>
                  handleOpenStory(
                    user.id,
                    user.stories.indexOf(story)
                  )
                }
                style={{ cursor: 'pointer', marginBottom: 12 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    className={`avatar avatar--sm ${user.avatarUrl ? '' : 'avatar--bordered'}`}
                  >
                    {user.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={user.displayName}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <div className="avatar__inner">
                        <span>
                          {user.displayName
                            .split(' ')
                            .map((n) => n[0])
                            .join('')
                            .toUpperCase()
                            .slice(0, 2)}
                        </span>
                      </div>
                    )}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div className="font-bold" style={{ fontSize: 14 }}>
                      {user.displayName}
                    </div>
                    <div className="text-muted" style={{ fontSize: 12 }}>
                      {story.frames.length === 1
                        ? story.frames[0]?.type === 'video'
                          ? '🎥 Видео · 1 кадр'
                          : '🖼️ Фото · 1 кадр'
                        : `🎞 ${story.frames.length} кадра`}{' '}
                      ·{' '}
                      {new Date(story.createdAt).toLocaleTimeString('ru-RU', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    👁 {story.viewCount}
                  </div>
                </div>
              </div>
            ))
          )
        )}
          </div>
        </>
      )}

      {/* Story Viewer Overlay */}
      {viewer && (
        <StoryViewer
          storyUsers={users}
          initialUserId={viewer.userId}
          initialStoryIndex={viewer.storyIndex}
          onClose={() => setViewer(null)}
          onView={handleView}
        />
      )}

      {/* T4: «Что это?» */}
      <StoriesInfoModal open={infoOpen} onClose={() => setInfoOpen(false)} />

      {/* T2: демо-история (мультитрековая, концепция 13.12.2026) — тот же viewer */}
      {demoIndex != null && DEMO_STORIES[demoIndex] && !viewer && (
        <StoryViewer
          storyUsers={[demoToStoryUser(DEMO_STORIES[demoIndex])]}
          initialUserId={DEMO_STORIES[demoIndex].id}
          initialStoryIndex={0}
          onClose={() => setDemoIndex(null)}
          onView={() => {
            /* демо-просмотры не учитываем */
          }}
        />
      )}
    </div>
  );
}

export default StoriesScreen;
