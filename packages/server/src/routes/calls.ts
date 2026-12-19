import { Router } from 'express';

const router = Router() as import('express').Router;
import {
  getCallHistoryCtrl,
  createCallCtrl,
  endCallCtrl,
  cancelCallCtrl,
} from '../controllers/callController';
import { authRequired } from '../middleware/auth';

// ============================================================
// GET /api/calls — история звонков пользователя
// ============================================================
router.get('/', authRequired, getCallHistoryCtrl);

// ============================================================
// POST /api/calls — инициация звонка
// ============================================================
router.post('/', authRequired, createCallCtrl);

// ============================================================
// POST /api/calls/:id/end — завершение звонка
// ============================================================
router.post('/:id/end', authRequired, endCallCtrl);

// ============================================================
// POST /api/calls/:id/cancel — отмена звонка инициатором до ответа
// (тик. 1797603501 п.5, ответ 39)
// ============================================================
router.post('/:id/cancel', authRequired, cancelCallCtrl);

export { router };
