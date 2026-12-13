import { Router } from 'express';
import { authRequired, optionalAuth } from '../middleware/auth';
import {
  createStory,
  getStories,
  getStory,
  getStoriesFeed,
  getStoryViews,
  viewStory,
  addStoryReaction,
  deleteStory,
} from '../controllers/storyController';

const router = Router() as import('express').Router;

// Концепция историй 13.12.2026 (РЕШЕНИЯ_ВЛАДЕЛЬЦА §29, тикет
// DBG___-stories-koncepciya-kadry): страница истории/историй ОБЩЕДОСТУПНА —
// чтение (GET) без авторизации (optionalAuth: если токен есть — учитываем
// зрителя). Запись (POST/DELETE) — по-прежнему под authRequired.

// Чтение — публично
router.get('/', optionalAuth, getStories);
router.get('/feed', optionalAuth, getStoriesFeed);
router.get('/:id', optionalAuth, getStory);

// Запись и персональные данные — только авторизованные
router.use(authRequired);

// POST /api/stories — создать историю (1–5 кадров)
router.post('/', createStory);

// GET /api/stories/:id/views — просмотры истории (персональные данные)
router.get('/:id/views', getStoryViews);

// POST /api/stories/:id/view — отметить просмотр (В-116, StoriesScreen.handleView)
router.post('/:id/view', viewStory);

// POST /api/stories/:id/reactions — реакция на историю (в UI — MVP2)
router.post('/:id/reactions', addStoryReaction);

// DELETE /api/stories/:id — удалить историю
router.delete('/:id', deleteStory);

export default router;
