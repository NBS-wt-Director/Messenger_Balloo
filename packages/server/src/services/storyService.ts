import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// ============================================================
// Типы
// ============================================================

// Концепция историй 13.12.2026 (РЕШЕНИЯ_ВЛАДЕЛЬЦА §29, тикет
// DBG___-stories-koncepciya-kadry): кадр = квадратная основа (фото/видео)
// + опциональные вложения (музыка, текст, контакт, ссылка, групповой чат).
export interface StoryFrameInput {
  type: string; // image, video
  mediaUrl: string;
  thumbnail?: string;
  musicUrl?: string;
  text?: string;
  textColor?: string;
  bgColor?: string;
  contactUserId?: string;
  linkUrl?: string;
  groupChatId?: string;
}

// Базовый лимит кадров истории (MVP2: сверх — платно, 3 балла за кадр)
export const MAX_STORY_FRAMES = 5;

interface CreateStoryInput {
  userId: string;
  // Legacy-форма (один медиафайл). Оставлена для совместимости: оборачивается
  // в один кадр. Новая форма — `frames` (1–5 кадров).
  type?: string; // image, video
  mediaUrl?: string;
  thumbnail?: string;
  frames?: StoryFrameInput[];
  expiresAt: number; // Unix seconds
  // Тикет 1792072292: выборочный доступ
  visibility?: 'all' | 'friends' | 'self' | 'selective';
  audienceUserIds?: string[];
  // Тикет 1794850879: группы контактов как аудитория
  audienceGroupIds?: string[];
}

interface DeleteStoryInput {
  storyId: string;
  userId: string;
}

interface GetStoriesInput {
  userIds?: string[];
  limit?: number;
  before?: number; // cursor
}

interface AddStoryReactionInput {
  storyId: string;
  userId: string;
  emoji: string;
}

// ============================================================
// Создание истории
// ============================================================

export const createStory = async (input: CreateStoryInput) => {
  const { userId, expiresAt } = input;

  // Нормализация кадров: новая форма `frames` либо legacy (type+mediaUrl)
  const frames: StoryFrameInput[] =
    input.frames && input.frames.length > 0
      ? input.frames
      : input.type && input.mediaUrl
      ? [
          {
            type: input.type,
            mediaUrl: input.mediaUrl,
            thumbnail: input.thumbnail,
          },
        ]
      : [];

  if (frames.length === 0) {
    throw new Error('Необходим хотя бы один кадр (frames или type+mediaUrl)');
  }
  if (frames.length > MAX_STORY_FRAMES) {
    throw new Error(`Кадров не более ${MAX_STORY_FRAMES} (базовый лимит)`);
  }
  for (const f of frames) {
    if (!f || !['image', 'video'].includes(f.type) || !f.mediaUrl) {
      throw new Error('Кадр: type должен быть image или video, mediaUrl обязателен');
    }
  }

  // Тикет 1792072292: выборочный доступ к истории
  const visibility = input.visibility || 'all';
  const audienceUserIds: string[] = input.audienceUserIds || [];
  // Тикет 1794850879: группы контактов как аудитория — состав разворачивается
  // в StoryAudience на момент публикации (решение владельца: группа = её
  // участники на момент публикации; удаление группы не отзывает доступ).
  const audienceGroupIds: string[] = input.audienceGroupIds || [];

  let finalAudience: string[] = [...audienceUserIds];
  if (visibility === 'selective' && audienceGroupIds.length > 0) {
    const groupMembers = await prisma.contactGroupMember.findMany({
      where: {
        groupId: { in: audienceGroupIds },
        group: { ownerId: userId }, // только свои группы
      },
      select: { memberId: true },
    });
    finalAudience = Array.from(
      new Set([...finalAudience, ...groupMembers.map((m) => m.memberId)]),
    );
  }

  // Валидация: expiresAt не в прошлом
  const now = Math.floor(Date.now() / 1000);
  if (expiresAt <= now) {
    throw new Error('Срок действия должен быть в будущем');
  }

  // Валидация: максимум 50 историй в активной очереди пользователя
  const activeCount = await prisma.story.count({
    where: { userId, expiresAt: { gt: now } },
  });
  if (activeCount >= 50) {
    throw new Error('Достигнут лимит активных историй (50)');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const story = await prisma.story.create({
    data: {
      userId,
      // Legacy-колонки Story.type/mediaUrl/thumbnail — по первому кадру
      type: frames[0].type,
      mediaUrl: frames[0].mediaUrl,
      thumbnail: frames[0].thumbnail ?? null,
      expiresAt,
      visibility,
      // Концепция 13.12.2026: кадры истории (порядок 0..N-1)
      frames: {
        create: frames.map((f, i) => ({
          order: i,
          type: f.type,
          mediaUrl: f.mediaUrl,
          thumbnail: f.thumbnail ?? null,
          musicUrl: f.musicUrl ?? null,
          text: f.text ?? null,
          textColor: f.textColor ?? null,
          bgColor: f.bgColor ?? null,
          contactUserId: f.contactUserId ?? null,
          linkUrl: f.linkUrl ?? null,
          groupChatId: f.groupChatId ?? null,
          createdAt: nowSec,
        })),
      },
      // Для selective — привязываем выбранных контактов и участников групп
      ...(visibility === 'selective' && finalAudience.length > 0
        ? { audience: { create: finalAudience.map((uid) => ({ userId: uid })) } }
        : {}),
    },
    include: {
      user: {
        include: {
          publicProfile: true,
        },
      },
      frames: { orderBy: { order: 'asc' } },
      _count: {
        select: { views: true, reactions: true },
      },
    },
  });

  return story;
};

// Формат кадра для ответов API (концепция 13.12.2026)
const formatFrame = (f: {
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
}) => ({
  id: f.id,
  order: f.order,
  type: f.type,
  mediaUrl: f.mediaUrl,
  thumbnail: f.thumbnail,
  musicUrl: f.musicUrl,
  text: f.text,
  textColor: f.textColor,
  bgColor: f.bgColor,
  contactUserId: f.contactUserId,
  linkUrl: f.linkUrl,
  groupChatId: f.groupChatId,
});

// ============================================================
// Получить истории (круг + лента)
// ============================================================

export const getStories = async (input: GetStoriesInput, viewerId?: string) => {
  const { limit = 50, before } = input;
  const now = Math.floor(Date.now() / 1000);

  let whereClause: any = {
    expiresAt: { gt: now },
  };

  // Фильтр по userIds (для круга историй конкретных пользователей)
  if (input.userIds && input.userIds.length > 0) {
    whereClause.userId = { in: input.userIds };
  }

  // Cursor pagination
  if (before) {
    whereClause.createdAt = { lt: before };
  }

  // Тикет 1792072292: фильтрация по visibility для зрителя.
  // Если viewerId задан (не автор), исключаем:
  //   - visibility='self' — только автор видит
  //   - visibility='selective' — зритель должен быть в audience
  if (viewerId) {
    whereClause.OR = [
      { visibility: 'all' },
      { visibility: 'friends' },
      { userId: viewerId },
      {
        visibility: 'selective',
        audience: { some: { userId: viewerId } },
      },
    ];
  } else {
    // Гость видит только публичные
    whereClause.visibility = 'all';
  }

  const stories = await prisma.story.findMany({
    where: whereClause,
    include: {
      user: {
        include: {
          publicProfile: true,
        },
      },
      views: viewerId
        ? { where: { viewerId }, select: { viewerId: true } }
        : false,
      frames: { orderBy: { order: 'asc' } },
      _count: {
        select: { views: true, reactions: true },
      },
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });

  // Форматируем ответ
  const formatted = stories.map((story) => {
    const hasViewed = viewerId
      ? story.views && story.views.some((v) => v.viewerId === viewerId)
      : false;

    const pp = story.user.publicProfile;

    return {
      id: story.id,
      userId: story.userId,
      type: story.type,
      mediaUrl: story.mediaUrl,
      thumbnail: story.thumbnail,
      expiresAt: Number(story.expiresAt),
      createdAt: Number(story.createdAt),
      viewCount: story._count.views,
      reactionCount: story._count.reactions,
      hasViewed,
      frames: (story.frames ?? []).map(formatFrame),
      user: {
        id: story.user.id,
        username: pp?.username ?? story.user.username,
        displayName: pp?.displayName,
        avatarUrl: pp?.avatarUrl ?? story.user.avatarUrl,
        isPrivate: pp?.isPrivate ?? false,
      },
    };
  });

  // Cursor для следующей страницы (самый старый created)
  const nextCursor = formatted.length > 0 ? formatted[formatted.length - 1].createdAt : null;

  return { stories: formatted, nextCursor };
};

// ============================================================
// Получить одну историю (GET /api/stories/:id)
// ============================================================

export const getStory = async (storyId: string, viewerId?: string) => {
  const now = Math.floor(Date.now() / 1000);

  const story = await prisma.story.findUnique({
    where: { id: storyId },
    include: {
      user: {
        include: {
          publicProfile: true,
        },
      },
      views: viewerId
        ? { where: { viewerId }, select: { viewerId: true } }
        : false,
      frames: { orderBy: { order: 'asc' } },
      _count: {
        select: { views: true, reactions: true },
      },
    },
  });

  if (!story) {
    throw new Error('История не найдена');
  }

  if (story.expiresAt <= BigInt(now)) {
    throw new Error('История истекла');
  }

  const hasViewed = viewerId
    ? story.views && story.views.some((v) => v.viewerId === viewerId)
    : false;

  const pp = story.user.publicProfile;

  return {
    id: story.id,
    userId: story.userId,
    type: story.type,
    mediaUrl: story.mediaUrl,
    thumbnail: story.thumbnail,
    expiresAt: Number(story.expiresAt),
    createdAt: Number(story.createdAt),
    viewCount: story._count.views,
    reactionCount: story._count.reactions,
    hasViewed,
    frames: (story.frames ?? []).map(formatFrame),
    user: {
      id: story.user.id,
      username: pp?.username ?? story.user.username,
      displayName: pp?.displayName,
      avatarUrl: pp?.avatarUrl ?? story.user.avatarUrl,
      isPrivate: pp?.isPrivate ?? false,
    },
  };
};

// ============================================================
// Лента историй (GET /api/stories/feed) — все активные истории
// ============================================================

export const getStoriesFeed = async (viewerId?: string, limit = 50, before?: number) => {
  // Лента = все истории без фильтра по userIds (все пользователи).
  // Публичный эндпоинт: viewerId может отсутствовать (гость).
  return getStories({ limit, before }, viewerId);
};

// ============================================================
// Получить просмотры истории
// ============================================================

export const getStoryViews = async (storyId: string) => {
  const views = await prisma.storyView.findMany({
    where: { storyId },
    include: {
      viewer: {
        include: {
          publicProfile: true,
        },
      },
    },
    orderBy: { viewedAt: 'desc' },
  });

  const formatted = views.map((view) => {
    const pp = view.viewer.publicProfile;
    return {
      viewerId: view.viewer.id,
      username: pp?.username ?? view.viewer.username,
      displayName: pp?.displayName,
      avatarUrl: pp?.avatarUrl ?? view.viewer.avatarUrl,
      viewedAt: Number(view.viewedAt),
    };
  });

  return { views: formatted, total: views.length };
};

// ============================================================
// Отметить просмотр истории (POST /api/stories/:id/view) — В-116
// StoriesScreen.handleView зовёт этот маршрут при открытии истории.
// Повторный просмотр не дублируется: @@unique([storyId, viewerId]) + upsert
// (viewedAt обновляется — метрика «последний просмотр» живая).
// ============================================================

export const viewStory = async (storyId: string, viewerId: string) => {
  const story = await prisma.story.findUnique({
    where: { id: storyId },
    select: { id: true, expiresAt: true },
  });

  if (!story) {
    throw new Error('История не найдена');
  }

  const now = Math.floor(Date.now() / 1000);
  if (story.expiresAt <= BigInt(now)) {
    throw new Error('История истекла');
  }

  const view = await prisma.storyView.upsert({
    where: { storyId_viewerId: { storyId, viewerId } },
    create: { storyId, viewerId, viewedAt: now },
    update: { viewedAt: now },
  });

  const total = await prisma.storyView.count({ where: { storyId } });

  return {
    storyId,
    viewerId,
    viewedAt: Number(view.viewedAt),
    totalViews: total,
  };
};

// ============================================================
// Добавить реакцию на историю
// ============================================================

export const addStoryReaction = async (input: AddStoryReactionInput) => {
  const { storyId, userId, emoji } = input;

  // Проверяем существование истории
  const story = await prisma.story.findUnique({
    where: { id: storyId },
  });

  if (!story) {
    throw new Error('История не найдена');
  }

  // Проверяем, не истекла ли история
  const now = Math.floor(Date.now() / 1000);
  if (story.expiresAt <= now) {
    throw new Error('История истекла');
  }

  // Upsert реакции (unique constraint: storyId + userId + emoji)
  const reaction = await prisma.storyReaction.upsert({
    where: {
      storyId_userId_emoji: {
        storyId,
        userId,
        emoji,
      },
    },
    create: {
      storyId,
      userId,
      emoji,
      createdAt: now,
    },
    update: {
      createdAt: now, // обновляем timestamp при повторной реакции
    },
    include: {
      user: {
        include: {
          publicProfile: true,
        },
      },
    },
  });

  return reaction;
};

// ============================================================
// Удалить историю
// ============================================================

export const deleteStory = async (input: DeleteStoryInput) => {
  const { storyId, userId } = input;

  const story = await prisma.story.findUnique({
    where: { id: storyId },
  });

  if (!story) {
    throw new Error('История не найдена');
  }

  // Проверяем: владелец или админ
  if (story.userId !== userId) {
    throw new Error('Доступ запрещён');
  }

  await prisma.story.delete({
    where: { id: storyId },
  });

  return { success: true, message: 'История удалена' };
};

// ============================================================
// Удалить истекшие истории (для cron job)
// ============================================================

export const expireOldStories = async () => {
  const now = Math.floor(Date.now() / 1000);

  const deleted = await prisma.story.deleteMany({
    where: {
      expiresAt: { lte: now },
    },
  });

  return { deletedCount: deleted.count };
};
