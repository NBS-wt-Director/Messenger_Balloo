// Ban / ban-appeal data hooks (тик. 1797663656, C-3).
//
// Screens 1_00_07 (555) and 1_00_08 (ban-appeal) used to render a hardcoded
// ban (reason, date, id) and a fake 71:59:42 countdown. Both now read the real
// payload from the API and fall back to "no data" instead of invented values.
//
// Contract: mockups/shared/ban-appeal.md §API — GET /api/bans/me,
// GET /api/bans/appeal/status, POST /api/bans/appeal.

import { useCallback, useEffect, useState } from 'react';
import {
  normalizeBanAppealStatus,
  normalizeBanStatus,
  type BanAppealStatusDto,
  type BanStatusDto,
} from '@balloo/shared';
import { api } from '@/services/api';

const LOAD_ERROR = 'Не удалось загрузить данные о блокировке.';
const SUBMIT_ERROR = 'Не удалось отправить обжалование. Попробуйте ещё раз.';

export interface BanStatusState {
  /** Current ban, or null when the user has none / the API has no data. */
  ban: BanStatusDto | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

/** Loads the current user's ban (GET /api/bans/me). */
export function useBanStatus(): BanStatusState {
  const [ban, setBan] = useState<BanStatusDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const reload = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getMyBan()
      .then((payload) => {
        if (cancelled) return;
        setBan(normalizeBanStatus(payload));
        setError(null);
      })
      .catch(() => {
        if (cancelled) return;
        setBan(null);
        setError(LOAD_ERROR);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tick]);

  return { ban, loading, error, reload };
}

export interface BanAppealState {
  /** Existing appeal of the user, or null when none was filed. */
  appeal: BanAppealStatusDto | null;
  loading: boolean;
  submitting: boolean;
  error: string | null;
  /** Sends the appeal text; resolves to true when the server accepted it. */
  submit: (text: string) => Promise<boolean>;
  reload: () => void;
}

/** Loads the appeal status and submits a new appeal. */
export function useBanAppeal(): BanAppealState {
  const [appeal, setAppeal] = useState<BanAppealStatusDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const reload = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getBanAppealStatus()
      .then((payload) => {
        if (cancelled) return;
        setAppeal(normalizeBanAppealStatus(payload));
        setError(null);
      })
      .catch(() => {
        if (cancelled) return;
        setAppeal(null);
        setError(null); // «апелляции нет» — штатное состояние, ошибку не показываем
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tick]);

  const submit = useCallback(async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return false;
    setSubmitting(true);
    setError(null);
    try {
      const payload = await api.submitBanAppeal(trimmed);
      setAppeal(normalizeBanAppealStatus(payload));
      return true;
    } catch {
      setError(SUBMIT_ERROR);
      return false;
    } finally {
      setSubmitting(false);
    }
  }, []);

  return { appeal, loading, submitting, error, submit, reload };
}