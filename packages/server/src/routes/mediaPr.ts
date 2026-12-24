// Публичные PR-заявки СМИ (тик. 1798055800). Отправитель не авторизован,
// поэтому роутер монтируется отдельно от /api/v1/groups (где все маршруты
// под authRequired): POST /api/groups/:id/pr-request.
import { Router } from 'express';
import { postPublicPrRequest } from '../controllers/mediaPrController';
import { prRequestHourlyLimiter, prRequestDailyLimiter } from '../middleware/rateLimit';

const router = Router() as import('express').Router;

router.post(
  '/:id/pr-request',
  prRequestHourlyLimiter,
  prRequestDailyLimiter,
  postPublicPrRequest
);

export { router };
