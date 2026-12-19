// StoriesTray — stories tray above the chat list (ticket 1797663653, B-4).
// Mockup (source of truth): mockups/balloo-su/stories.html — «Stories Tray
// (above chat list)»; описание компонента — mockups/components/stories/stories.md.
//
// Данные — существующий публичный эндпоинт GET /api/stories (тот же, что у
// StoriesScreen и storiesStore): сервер отдаёт { stories, nextCursor },
// истории плоские, автор вложен в `user`, флаг `hasViewed` = просмотрено.
//
// Клик по аватарке открывает просмотр существующим роутом
// `#/story-view?story=<id>` (StoryViewerWindow): на десктопе — отдельным
// окном (решение владельца 14.12.2026, тик. 1797139687), если браузер
// заблокировал окно — в этой же вкладке.

import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { useIsMobile } from '@/hooks/useIsMobile';

// --- Types ---

interface ApiStory {
  id: string;
  userId: string;
  createdAt?: number;
  hasViewed?: boolean;
  user?: {
    id?: string;
    username?: string | null;
    displayName?: string | null;
    avatarUrl?: string | null;
  };
}

/** Одна аватарка в ленте: автор + его последняя история. */
export interface TrayStoryItem {
  /** id истории, которая откроется по клику (самая свежая у автора) */
  id: string;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  /** Есть хотя бы одна непросмотренная история автора */
  hasUnviewed: boolean;
}

// Плоский список историй → аватарки по одному на автора.
// Непросмотренные — первыми (макет: unviewed до viewed), внутри — по свежести.
export function groupTrayStories(list: ApiStory[]): TrayStoryItem[] {
  const byUser = new Map<string, TrayStoryItem & { newestAt: number }>();

  for (const story of list) {
    const userId = story.userId || story.user?.id || '';
    if (!userId) continue;

    const existing = byUser.get(userId);
    if (!existing) {
      byUser.set(userId, {
        id: story.id,
        userId,
        displayName:
          story.user?.displayName || story.user?.username || 'Пользователь',
        avatarUrl: story.user?.avatarUrl ?? null,
        hasUnviewed: !story.hasViewed,
        newestAt: story.createdAt ?? 0,
      });
      continue;
    }

    if (!story.hasViewed) existing.hasUnviewed = true;
    if ((story.createdAt ?? 0) > existing.newestAt) {
      existing.newestAt = story.createdAt ?? 0;
      existing.id = story.id;
    }
  }

  return Array.from(byUser.values())
    .sort((a, b) => {
      if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
      return b.newestAt - a.newestAt;
    })
    .map(({ newestAt: _newestAt, ...item }) => item);
}

function initials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

interface StoriesTrayProps {
  /** Переопределение открытия истории (тесты / кастомный хост). */
  onOpenStory?: (storyId: string) => void;
  /** Переопределение «Моя история». */
  onCreate?: () => void;
}

export function StoriesTray({ onOpenStory, onCreate }: StoriesTrayProps) {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const [items, setItems] = useState<TrayStoryItem[]>([]);

  useEffect(() => {
    let alive = true;
    api
      .get<{ stories?: ApiStory[] } | ApiStory[]>('/api/stories')
      .then((res) => {
        if (!alive) return;
        // Сервер отдаёт { stories, nextCursor }; голый массив — для совместимости.
        const list = Array.isArray(res) ? res : res?.stories ?? [];
        setItems(groupTrayStories(list));
      })
      .catch(() => {
        // Гость без сессии / сервер недоступен — лента не показывается.
        if (alive) setItems([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  const openStory = useCallback(
    (storyId: string) => {
      if (onOpenStory) {
        onOpenStory(storyId);
        return;
      }
      const query = `story=${encodeURIComponent(storyId)}`;
      // Десктоп: просмотрщик в отдельном подокне (как в StoriesScreen).
      if (!isMobile) {
        const popup = window.open(
          `${window.location.pathname}#/story-view?${query}`,
          'balloo-story-view',
          'width=560,height=860,menubar=no,toolbar=no'
        );
        if (popup) return;
        // Popup заблокирован браузером — открываем в этой же вкладке.
      }
      navigate(`/story-view?${query}`);
    },
    [isMobile, navigate, onOpenStory]
  );

  const createStory = useCallback(() => {
    if (onCreate) {
      onCreate();
      return;
    }
    navigate('/stories/create');
  }, [navigate, onCreate]);

  // Пустая лента не занимает место над списком чатов.
  if (items.length === 0) return null;

  return (
    <div className="stories-tray" data-testid="stories-tray">
      {/* «Моя история» — создание (макет: story-item с «+») */}
      <button
        type="button"
        className="stories-tray__item"
        title="Моя история"
        aria-label="Моя история"
        onClick={createStory}
      >
        <span className="stories-tray__avatar stories-tray__avatar--add">
          <span className="stories-tray__inner stories-tray__inner--add">+</span>
        </span>
        <span className="stories-tray__name">Моя история</span>
      </button>

      {items.map((item) => (
        <button
          key={item.userId}
          type="button"
          className="stories-tray__item"
          title={
            item.hasUnviewed
              ? `${item.displayName} — новая история`
              : `${item.displayName} — просмотрено`
          }
          aria-label={
            item.hasUnviewed
              ? `${item.displayName} — новая история`
              : `${item.displayName} — просмотрено`
          }
          onClick={() => openStory(item.id)}
        >
          {/* Непросмотренные — переливающийся градиент-ринг, просмотренные — серый */}
          <span
            className={`stories-tray__avatar ${
              item.hasUnviewed
                ? 'stories-tray__avatar--unviewed'
                : 'stories-tray__avatar--viewed'
            }`}
          >
            <span className="stories-tray__inner">
              {item.avatarUrl ? (
                <img src={item.avatarUrl} alt={item.displayName} />
              ) : (
                <span>{initials(item.displayName)}</span>
              )}
            </span>
          </span>
          <span className="stories-tray__name">
            {item.displayName.split(' ')[0]}
          </span>
        </button>
      ))}
    </div>
  );
}

export default StoriesTray;