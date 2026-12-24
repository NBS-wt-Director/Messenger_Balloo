// /api/v1/actions/* — действия пользователя с платформой (тик. 1798105300).
import { Router } from 'express';
import { authRequired } from '../middleware/auth';
import { postActionLog } from '../controllers/actionLogController';

const router = Router() as import('express').Router;

// POST /api/v1/actions/log — записать действие с платформой.
router.post('/log', authRequired, postActionLog);

export { router };
