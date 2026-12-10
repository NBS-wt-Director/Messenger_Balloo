// bugReports.ts — Маршрут канала «Сообщить о баге» (тик. 1796805236)
// POST /api/bug-reports — публичный: гость тоже сообщает о баге.
// Ограничение частоты — общий apiLimiter (pickLimiter по пути /api/bug-reports),
// дополнительно POST защищён honeypot и мягкой авторизацией.
import { Router } from 'express';
import { optionalAuth } from '../middleware/auth';
import { bugReportCreateCtrl } from '../controllers/bugReportController';
import { bugReportHourlyLimiter, bugReportDailyLimiter } from '../middleware/rateLimit';

const router = Router() as import('express').Router;

// Два окна подряд: часовое 5 и дневное 20. Тестовый режим лимитеры пропускают
// сами (как applyRateLimit), поэтому в jest ограничений нет.
router.post('/',
  bugReportHourlyLimiter,
  bugReportDailyLimiter,
  optionalAuth,
  bugReportCreateCtrl
);

export { router };
