// bugReportController.ts — Контроллер канала «Сообщить о баге» (тик. 1796805236)
// POST /api/bug-reports — публичный (гость тоже сообщает о баге).

import { Request, Response } from 'express';
import { internalError } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../middleware/auth';
import {
  createBugReport,
  listBugReports,
  getBugReport,
  setBugReportStatus,
  type BugReportInput,
} from '../services/bugReportService';

/**
 * Мягкая авторизация + отметка «это не кросс-доменный запрос».
 *
 * Отчёт принимает fetch с balloo.su; чужой origin отклоняем, иначе форму
 * можно спамить со своего сайта. Пустой Origin (curl, мобильные) пропускаем —
 * для них барьером служит rate-limit и honeypot.
 */
export const bugReportCreateCtrl = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const result = await createBugReport((req.body ?? {}) as BugReportInput, {
      userId: req.user?.id ?? null,
      ip: req.ip || req.socket?.remoteAddress || null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    res.status(201).json({ ok: true, publicId: result.publicId });
  } catch (error: any) {
    if (error?.code === 'INVALID_REPORT') {
      res.status(400).json({ error: 'Bad Request', message: error.message });
      return;
    }
    internalError(res, error, 'bugReportController.create');
  }
};

// GET /api/admin/bug-reports — список отчётов
export const bugReportListCtrl = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const page = parseInt(String(req.query.page ?? '1'), 10) || 1;
    const limit = parseInt(String(req.query.limit ?? '20'), 10) || 20;
    res.json(await listBugReports({ status, page, limit }));
  } catch (error: any) {
    internalError(res, error, 'bugReportController.list');
  }
};

// GET /api/admin/bug-reports/:id — отчёт целиком
export const bugReportGetCtrl = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    res.json(await getBugReport(req.params.id));
  } catch (error: any) {
    if (error?.code === 'NOT_FOUND') {
      res.status(404).json({ error: 'Not Found', message: error.message });
      return;
    }
    internalError(res, error, 'bugReportController.get');
  }
};

// PATCH /api/admin/bug-reports/:id — смена статуса разбора
export const bugReportStatusCtrl = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const status = typeof req.body?.status === 'string' ? req.body.status : '';
    res.json(await setBugReportStatus(req.params.id, status));
  } catch (error: any) {
    if (error?.code === 'NOT_FOUND') {
      res.status(404).json({ error: 'Not Found', message: error.message });
      return;
    }
    if (error?.code === 'INVALID_STATUS') {
      res.status(400).json({ error: 'Bad Request', message: error.message });
      return;
    }
    internalError(res, error, 'bugReportController.status');
  }
};
