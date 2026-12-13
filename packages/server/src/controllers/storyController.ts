import { Request, Response, NextFunction } from 'express';
import {
  createStory as createStoryService,
  getStories as getStoriesService,
  getStory as getStoryService,
  getStoriesFeed as getStoriesFeedService,
  getStoryViews as getStoryViewsService,
  viewStory as viewStoryService,
  addStoryReaction as addStoryReactionService,
  deleteStory as deleteStoryService,
} from '../services/storyService';
import { AuthenticatedRequest } from '../middleware/auth';
import { internalError } from '../middleware/errorHandler';

// ============================================================
// Создать историю (POST /api/stories)
// ============================================================

export const createStory = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { type, mediaUrl, thumbnail, frames, expiresAt, visibility, audienceUserIds, audienceGroupIds } = req.body;

    // Концепция 13.12.2026 (РЕШЕНИЯ_ВЛАДЕЛЬЦА §29): история = 1–5 кадров.
    // Новая форма — `frames`; legacy (type+mediaUrl) поддерживается для
    // совместимости и оборачивается в один кадр (валидация — в сервисе).
    const hasFrames = Array.isArray(frames) && frames.length > 0;
    const hasLegacy = Boolean(type && mediaUrl);

    if (!hasFrames && !hasLegacy) {
      res.status(400).json({
        error: 'Bad Request',
        message: 'Необходимы: frames (1–5 кадров) или type+mediaUrl, expiresAt',
      });
      return;
    }

    if (!expiresAt) {
      res.status(400).json({ error: 'Bad Request', message: 'Необходим: expiresAt' });
      return;
    }

    if (hasFrames) {
      for (const f of frames) {
        if (!f || !['image', 'video'].includes(f.type) || !f.mediaUrl) {
          res.status(400).json({
            error: 'Bad Request',
            message: 'Кадр: type должен быть image или video, mediaUrl обязателен',
          });
          return;
        }
      }
    } else if (!['image', 'video'].includes(type)) {
      res.status(400).json({ error: 'Bad Request', message: 'type должен быть image или video' });
      return;
    }

    const story = await createStoryService({
      userId,
      type,
      mediaUrl,
      thumbnail,
      frames: hasFrames ? frames : undefined,
      expiresAt,
      // Тикет 1792072292: выборочный доступ — раньше эти поля терялись
      // при деструктуризации (существующий баг, найден тик. 1794850879)
      visibility,
      audienceUserIds,
      // Тикет 1794850879: группы контактов как аудитория
      audienceGroupIds,
    });

    res.status(201).json(story);
  } catch (error: any) {
    if (error.message.includes('Кадров') || error.message.includes('кадр')) {
      // Концепция 13.12.2026: ошибки кадров — ошибка клиента (400), а не лимит
      res.status(400).json({ error: 'Bad Request', message: error.message });
    } else if (error.message.includes('лимит')) {
      res.status(429).json({ error: 'Too Many Requests', message: error.message });
    } else if (error.message.includes('будущему')) {
      res.status(400).json({ error: 'Bad Request', message: error.message });
    } else {
      internalError(res, error, 'storyController.createStory');
    }
  }
};

// ============================================================
// Получить истории (GET /api/stories)
// ============================================================

export const getStories = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const viewerId = req.user?.id;
    const { userIds, limit, before } = req.query;

    const userIdsArr = userIds
      ? String(userIds).split(',').filter(Boolean)
      : undefined;

    const limitNum = Math.min(parseInt(String(limit), 10) || 50, 100);
    const beforeNum = before ? parseInt(String(before), 10) : undefined;

    const result = await getStoriesService(
      { userIds: userIdsArr, limit: limitNum, before: beforeNum },
      viewerId
    );

    res.json(result);
  } catch (error: any) {
    internalError(res, error, 'storyController.getStories');
  }
};

// ============================================================
// Получить просмотры истории (GET /api/stories/:id/views)
// ============================================================

export const getStoryViews = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;

    if (!id) {
      res.status(400).json({ error: 'Bad Request', message: 'Story ID обязателен' });
      return;
    }

    const result = await getStoryViewsService(id);
    res.json(result);
  } catch (error: any) {
    if (error.message === 'История не найдена') {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else {
      internalError(res, error, 'storyController.getStoryViews');
    }
  }
};

// ============================================================
// Отметить просмотр истории (POST /api/stories/:id/view) — В-116
// ============================================================

export const viewStory = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id } = req.params;

    if (!id) {
      res.status(400).json({ error: 'Bad Request', message: 'Story ID обязателен' });
      return;
    }

    const result = await viewStoryService(id, userId);
    res.json(result);
  } catch (error: any) {
    if (error.message === 'История не найдена') {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message === 'История истекла') {
      res.status(410).json({ error: 'Gone', message: error.message });
    } else {
      internalError(res, error, 'storyController.viewStory');
    }
  }
};

// ============================================================
// Добавить реакцию на историю (POST /api/stories/:id/reactions)
// ============================================================

export const addStoryReaction = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id } = req.params;
    const { emoji } = req.body;

    if (!id) {
      res.status(400).json({ error: 'Bad Request', message: 'Story ID обязателен' });
      return;
    }

    if (!emoji || typeof emoji !== 'string' || emoji.length > 20) {
      res.status(400).json({ error: 'Bad Request', message: 'emoji обязателен (до 20 символов)' });
      return;
    }

    const reaction = await addStoryReactionService({ storyId: id, userId, emoji });
    res.json(reaction);
  } catch (error: any) {
    if (error.message === 'История не найдена') {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message === 'История истекла') {
      res.status(410).json({ error: 'Gone', message: error.message });
    } else {
      internalError(res, error, 'storyController.addStoryReaction');
    }
  }
};

// ============================================================
// Удалить историю (DELETE /api/stories/:id)
// ============================================================

export const deleteStory = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id } = req.params;

    if (!id) {
      res.status(400).json({ error: 'Bad Request', message: 'Story ID обязателен' });
      return;
    }

    const result = await deleteStoryService({ storyId: id, userId });
    res.json(result);
  } catch (error: any) {
    if (error.message === 'История не найдена') {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message === 'Доступ запрещён') {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'storyController.deleteStory');
    }
  }
};

// ============================================================
// GET /api/stories/:id — одна история
// ============================================================

export const getStory = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id } = req.params;
    // Публичный эндпоинт (концепция 13.12.2026): зритель может быть гостем
    const userId = req.user?.id;

    if (!id) {
      res.status(400).json({ error: 'Bad Request', message: 'Story ID обязателен' });
      return;
    }

    const story = await getStoryService(id, userId);
    res.json(story);
  } catch (error: any) {
    if (error.message === 'История не найдена') {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message === 'История истекла') {
      res.status(410).json({ error: 'Gone', message: error.message });
    } else {
      internalError(res, error, 'storyController.getStory');
    }
  }
};

// ============================================================
// GET /api/stories/feed — лента историй
// ============================================================

export const getStoriesFeed = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    // Публичный эндпоинт (концепция 13.12.2026): гость без токена
    const userId = req.user?.id;
    const { limit, before } = req.query;

    const result = await getStoriesFeedService(
      userId,
      parseInt(String(limit), 10) || 50,
      parseInt(String(before), 10) || undefined
    );

    res.json(result);
  } catch (error: any) {
    internalError(res, error, 'storyController.getStoriesFeed');
  }
};
