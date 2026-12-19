// banController.ts — HTTP-слой банов и обжалования (тик. 1797663656, C-3, подзадачи 1–2).
//
// Контракт — mockups/shared/ban-appeal.md §API и mockups/shared/error-555.md §API.
// DTO (BanStatusDto / BanAppealStatusDto) и константы (72 ч окно, 24 ч на
// рассмотрение, 30 дней на повтор, 2000 символов, 4 подтверждения) берутся из
// @balloo/shared (packages/shared/src/components/banAppeal.ts) — сервер их не
// дублирует.
//
// Маршруты (монтируются на /api/bans):
//   GET  /api/bans/me             — активный бан пользователя;
//   GET  /api/bans/appeal/status  — последняя апелляция по этому бану;
//   POST /api/bans/appeal         — подача апелляции.
//
// UserBan/BanAppeal хранят метки времени как BigInt в СЕКУНДАХ, поэтому наружу
// отдаём обычные числа (BigInt не переживает JSON.stringify).
import { Response } from 'express';
import { PrismaClient, type BanAppeal, type UserBan } from '@prisma/client';
import {
  APPEAL_CONFIRMATIONS_TOTAL,
  APPEAL_RETRY_AFTER_DAYS,
  APPEAL_TEXT_MAX_LENGTH,
  APPEAL_WINDOW_HOURS,
  nowTimestamp,
  pluralFormFor,
  type BanAppealDecision,
  type BanAppealStatusDto,
  type BanStatusDto,
} from '@balloo/shared';
import { AuthenticatedRequest } from '../middleware/auth';
import { internalError } from '../middleware/errorHandler';

const prisma = new PrismaClient();

const APPEAL_WINDOW_SECONDS = APPEAL_WINDOW_HOURS * 60 * 60;
const APPEAL_RETRY_SECONDS = APPEAL_RETRY_AFTER_DAYS * 24 * 60 * 60;

const APPEAL_DECISIONS: readonly string[] = ['pending', 'approved', 'rejected'];

// Ошибки домена: клиенту уходит единый формат { error, code, message }.
type BanErrorStatus = 400 | 403 | 404 | 409;

class BanError extends Error {
  constructor(
    readonly status: BanErrorStatus,
    readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'BanError';
  }
}

const ERROR_TITLE: Record<BanErrorStatus, string> = {
  400: 'Bad Request',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
};

const handleError = (res: Response, error: unknown, logTag: string): void => {
  if (error instanceof BanError) {
    res.status(error.status).json({
      error: ERROR_TITLE[error.status],
      code: error.code,
      message: error.message,
    });
    return;
  }
  internalError(res, error, logTag);
};

/**
 * Дедлайн обжалования в секундах.
 *
 * `appealDeadline` заполняет админка при выдаче бана, но старые записи
 * (adminController.banUser) его не пишут — там null. Чтобы такой бан не
 * оставался необжалуемым, окно считаем от момента выдачи: createdAt + 72 ч.
 * createdAt = 0 (время выдачи неизвестно) → дедлайн null: окно не ограничивает,
 * иначе апелляция была бы невозможна в принципе.
 */
const appealDeadlineOf = (ban: UserBan): number | null => {
  if (ban.appealDeadline !== null) return Number(ban.appealDeadline);
  const createdAt = Number(ban.createdAt);
  return createdAt > 0 ? createdAt + APPEAL_WINDOW_SECONDS : null;
};

const toBanStatus = (ban: UserBan): BanStatusDto => ({
  id: ban.id,
  reason: ban.reason,
  type: ban.type,
  global: ban.global,
  createdAt: Number(ban.createdAt),
  expiresAt: ban.expiresAt === null ? null : Number(ban.expiresAt),
  appealDeadline: appealDeadlineOf(ban),
  confirmations: ban.confirmations,
});

const toAppealStatus = (appeal: BanAppeal): BanAppealStatusDto => ({
  id: appeal.id,
  banId: appeal.banId,
  text: appeal.text,
  confirmations: appeal.confirmations,
  totalConfirmations: APPEAL_CONFIRMATIONS_TOTAL,
  decision: APPEAL_DECISIONS.includes(appeal.decision ?? '')
    ? (appeal.decision as BanAppealDecision)
    : null,
  createdAt: Number(appeal.createdAt),
});

/**
 * Активный бан пользователя: `expiresAt IS NULL` (постоянный) либо срок ещё не
 * истёк. Берём последний по времени выдачи.
 */
const findActiveBan = async (userId: string): Promise<UserBan | null> => {
  const now = BigInt(nowTimestamp());
  return prisma.userBan.findFirst({
    where: { userId, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    orderBy: { createdAt: 'desc' },
  });
};

/** Последняя апелляция пользователя по конкретному бану. */
const findLatestAppeal = async (banId: string, userId: string): Promise<BanAppeal | null> => {
  return prisma.banAppeal.findFirst({
    where: { banId, userId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
};

/** GET /api/bans/me — `{ ban: BanStatusDto | null }`. */
export const getMyBanCtrl = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const ban = await findActiveBan(req.user!.id);
    res.json({ ban: ban ? toBanStatus(ban) : null });
  } catch (error) {
    handleError(res, error, 'banController.getMyBanCtrl');
  }
};

/** GET /api/bans/appeal/status — `{ appeal: BanAppealStatusDto | null }`. */
export const getBanAppealStatusCtrl = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const userId = req.user!.id;
    const ban = await findActiveBan(userId);
    const appeal = ban ? await findLatestAppeal(ban.id, userId) : null;
    res.json({ appeal: appeal ? toAppealStatus(appeal) : null });
  } catch (error) {
    handleError(res, error, 'banController.getBanAppealStatusCtrl');
  }
};

/**
 * POST /api/bans/appeal — подача апелляции, body `{ text }`.
 *
 * Отказы: 400 (пустой/слишком длинный текст), 403 (нет активного бана, истекло
 * 72-часовое окно), 409 (апелляция уже на рассмотрении; кулдаун 30 дней после
 * отказа). Успех — 201 `{ appeal }`.
 */
export const submitBanAppealCtrl = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { text } = req.body ?? {};

    if (typeof text !== 'string' || text.trim().length === 0) {
      throw new BanError(400, 'APPEAL_TEXT_REQUIRED', 'Опишите ситуацию: текст обжалования обязателен');
    }

    const trimmed = text.trim();
    if (trimmed.length > APPEAL_TEXT_MAX_LENGTH) {
      throw new BanError(
        400,
        'APPEAL_TEXT_TOO_LONG',
        `Текст обжалования не длиннее ${APPEAL_TEXT_MAX_LENGTH} символов`
      );
    }

    const ban = await findActiveBan(userId);
    if (!ban) {
      throw new BanError(403, 'NO_ACTIVE_BAN', 'Активный бан не найден — обжаловать нечего');
    }

    const now = nowTimestamp();
    const deadline = appealDeadlineOf(ban);
    if (deadline !== null && deadline < now) {
      throw new BanError(
        403,
        'APPEAL_WINDOW_EXPIRED',
        `Срок обжалования истёк: ${APPEAL_WINDOW_HOURS} часа с момента блокировки`
      );
    }

    const previous = await findLatestAppeal(ban.id, userId);
    if (previous && previous.decision === null) {
      throw new BanError(
        409,
        'APPEAL_ALREADY_PENDING',
        'Обжалование уже подано и находится на рассмотрении'
      );
    }
    if (previous && previous.decision === 'rejected') {
      // Момент решения: `updatedAt` проставляет админка при отказе; пока его нет
      // (старые записи, decision выставляется напрямую) считаем от даты подачи.
      const decidedAt =
        Number(previous.updatedAt) > 0 ? Number(previous.updatedAt) : Number(previous.createdAt);
      const retryAt = decidedAt + APPEAL_RETRY_SECONDS;
      if (retryAt > now) {
        const daysLeft = Math.max(1, Math.ceil((retryAt - now) / 86400));
        throw new BanError(
          409,
          'APPEAL_RETRY_LATER',
          `Обжалование отклонено: повторная попытка возможна через ${daysLeft} ${pluralFormFor(daysLeft, 'ru')}. Поддержка: support@balloo.su`
        );
      }
    }

    const appeal = await prisma.banAppeal.create({
      data: {
        banId: ban.id,
        userId,
        text: trimmed,
        confirmations: 0,
        decision: null, // null = на рассмотрении
        createdAt: BigInt(now),
        updatedAt: BigInt(now),
      },
    });

    res.status(201).json({ appeal: toAppealStatus(appeal) });
  } catch (error) {
    handleError(res, error, 'banController.submitBanAppealCtrl');
  }
};