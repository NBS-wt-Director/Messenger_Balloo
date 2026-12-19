// Роуты банов и обжалования (тик. 1797663656, C-3).
// Контракт — mockups/shared/ban-appeal.md §API, mockups/shared/error-555.md §API.
import { Router } from 'express';

const router = Router() as import('express').Router;
import {
  getBanAppealStatusCtrl,
  getMyBanCtrl,
  submitBanAppealCtrl,
} from '../controllers/banController';
import { authRequired } from '../middleware/auth';

// ============================================================
// GET /api/bans/me — активный бан авторизованного пользователя
// ============================================================
router.get('/me', authRequired, getMyBanCtrl);

// ============================================================
// GET /api/bans/appeal/status — статус последней апелляции
// ============================================================
router.get('/appeal/status', authRequired, getBanAppealStatusCtrl);

// ============================================================
// POST /api/bans/appeal — подача апелляции
// ============================================================
router.post('/appeal', authRequired, submitBanAppealCtrl);

export { router };