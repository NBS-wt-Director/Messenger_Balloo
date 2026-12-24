// Публичные формы групп (без авторизации). Монтируются на /api/groups —
// вне /api/v1/groups (там все маршруты под authRequired).
//   • тик. 1798055800 — PR-заявки СМИ: POST /:id/pr-request
//   • тик. 1798055900 — заявка на локализацию («Инагент»):
//     POST /:id/localization-requests
import { Router } from 'express';
import { postPublicPrRequest } from '../controllers/mediaPrController';
import { postPublicLocalizationRequest } from '../controllers/localizationController';
import { publicFormHourlyLimiter, publicFormDailyLimiter } from '../middleware/rateLimit';

const router = Router() as import('express').Router;

router.post(
  '/:id/pr-request',
  publicFormHourlyLimiter,
  publicFormDailyLimiter,
  postPublicPrRequest
);

router.post(
  '/:id/localization-requests',
  publicFormHourlyLimiter,
  publicFormDailyLimiter,
  postPublicLocalizationRequest
);

export { router };
