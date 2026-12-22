// api.ts — минимальный HTTP-клиент админ-панели (тик. 1795888510).
//
// Не переиспользует `@/services/api` из packages/web: тот на 401 уводит на
// `#/login` главного SPA (hash-роутер balloo.su), а на admin.balloo.su такого
// маршрута нет — пользователь видел 404 вместо объяснения. Здесь никаких
// редиректов: ошибка возвращается вызывающему, решение принимает AdminGuard.
//
// Авторизация переносится с основного домена: cookie сессии выставлена сервером
// с domain=.balloo.su (packages/server/src/middleware/auth.ts), поэтому здесь
// достаточно `credentials: 'include'`.

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3100';

export class AdminApiError extends Error {
  readonly status?: number;
  /** true — сбой временный (429/5xx/сеть), сессия не потеряна. */
  readonly transient: boolean;

  constructor(message: string, status?: number, transient = false) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
    this.transient = transient;
  }
}

async function request<T>(
  endpoint: string,
  options: { method?: string; data?: unknown } = {}
): Promise<T> {
  const { method = 'GET', data } = options;

  const headers: Record<string, string> = {};
  if (data !== undefined) headers['Content-Type'] = 'application/json';

  const doFetch = () =>
    fetch(`${API_BASE}${endpoint}`, {
      method,
      credentials: 'include',
      headers,
      body: data === undefined ? undefined : JSON.stringify(data),
    });

  let response = await doFetch();

  // 401 — пробуем обновить cookie один раз (та же схема, что в основном клиенте),
  // но без навигации: не удалось — отдаём ошибку наверх.
  if (response.status === 401 && !endpoint.startsWith('/api/auth/')) {
    const refresh = await fetch(`${API_BASE}/api/auth/refresh-cookie`, {
      method: 'POST',
      credentials: 'include',
    }).catch(() => null);

    if (refresh?.ok) {
      response = await doFetch();
    } else if (!refresh || refresh.status >= 500) {
      throw new AdminApiError('Сервис временно недоступен', refresh?.status, true);
    } else {
      throw new AdminApiError('Требуется вход', refresh?.status ?? 401);
    }
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: response.statusText }));
    const transient = response.status === 429 || response.status >= 500;
    throw new AdminApiError(error.message || 'Ошибка API', response.status, transient);
  }

  if (response.status === 204) return undefined as T;
  return response.json();
}

/**
 * Тик. 1797932025: принудительно перевыпустить cookie сессии
 * (access + refresh). Нужно после выдачи роли в БД: старые токены выпускались
 * без поля role, серверный refreshTokens теперь берёт роль из БД.
 */
export async function refreshSessionCookies(): Promise<boolean> {
  const res = await fetch(`${API_BASE}/api/auth/refresh-cookie`, {
    method: 'POST',
    credentials: 'include',
  }).catch(() => null);
  return !!res?.ok;
}

/** Пользователь в ответе /api/users/me — только нужные админке поля. */
export interface AdminUser {
  id: string;
  email?: string | null;
  username?: string | null;
  displayName?: string;
  avatarUrl?: string | null;
  role: string;
  isAdmin: boolean;
  balancePoints?: number;
}

export interface TeamApplication {
  id: string;
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  message: string | null;
  status: 'new' | 'accepted' | 'rejected';
  createdAt: number;
  updatedAt: number;
  reviewedAt: number | null;
  lastMessageAt: number | null;
}

// --- Реакции и права администраторов (тик. 1797324754) ---

export interface ReactionEmoji {
  id: string;
  emoji: string;
  position: number;
  /** How many times this emoji was already used (0 → can be deleted). */
  usageCount: number;
}

export type ReactionPeriod = 'day' | 'week' | 'month' | 'year' | 'all';

export interface ReactionStatItem {
  emoji: string;
  count: number;
  /** Growth against the previous period (equals count for period=all). */
  growth: number;
}

export interface CustomReactionChat {
  chatId: string;
  name: string | null;
  type: string;
  memberCount: number;
  added: string[];
  removed: string[];
}

export interface AdminPermissionsRow {
  userId: string;
  username: string | null;
  displayName: string | null;
  role: string;
  permissions: string[];
}

export interface AdminPermissionsResponse {
  admins: AdminPermissionsRow[];
  modules: string[];
  /** Only for a regular admin: module codes granted by superadmin. */
  myPermissions?: string[];
}

// --- Звонки: факты + метрики (тик. 1797603516) ---

export type CallPeriod = 'day' | 'week' | 'month' | 'year' | 'all';

export type CallStatus =
  | 'ringing'
  | 'ongoing'
  | 'ended'
  | 'missed'
  | 'declined'
  | 'cancelled'
  | 'failed';

export interface CallParticipantRef {
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

export interface AdminCall {
  id: string;
  chatId: string;
  chatName: string | null;
  /** audio | video */
  type: string;
  status: CallStatus;
  isGroup: boolean;
  /** Unix seconds. */
  startedAt: number | null;
  endedAt: number | null;
  durationSec: number;
  participants: CallParticipantRef[];
}

export interface CallStats {
  total: number;
  byStatus: Record<CallStatus, number>;
  /** Answered calls (ongoing | ended). */
  answered: number;
  missed: number;
  declined: number;
  cancelled: number;
  failed: number;
  ringing: number;
  /** Success rate in %, over finished calls (ringing excluded). */
  successRate: number;
  avgDurationSec: number;
  totalDurationSec: number;
}

export interface AdminCallsResponse {
  calls: AdminCall[];
  stats: CallStats;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
  filters: { period: CallPeriod; status: string | null; type: string | null };
}

export interface AdminCallsQuery {
  period?: CallPeriod;
  status?: string;
  type?: string;
  participantId?: string;
  page?: number;
  limit?: number;
}

// --- Разделы по порядку ответа 19 (тик. 1797603520) ---
// Сервер — packages/server/src/controllers/adminSectionsController.ts.

export interface AdminPageInfo {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AdminUserRef {
  id: string;
  username: string | null;
  displayName: string | null;
}

/** Истории (право stories.moderate). */
export interface AdminStory {
  id: string;
  userId: string;
  author: AdminUserRef;
  /** image | video */
  type: string;
  mediaUrl: string;
  /** all | friends | self | selective */
  visibility: string;
  viewCount: number;
  viewsCount: number;
  framesCount: number;
  /** Unix seconds (BigInt → string). */
  expiresAt: string | number;
  createdAt: string | number;
  expired: boolean;
}

export interface AdminStoriesResponse {
  stories: AdminStory[];
  pagination: AdminPageInfo;
}

/** Платежи и баллы (право payments.read). */
export interface AdminDonation {
  id: string;
  userId: string;
  user: AdminUserRef;
  /** Сумма в минимальных единицах валюты (копейки). */
  amount: number;
  currency: string;
  /** pending | manual_pending | yookassa_pending | completed | failed | refunded */
  status: string;
  /** sbp_manual | yookassa */
  provider: string;
  paymentMethod: string | null;
  tier: { id: string; name: string; amount: number } | null;
  createdAt: string | number;
}

export interface AdminPaymentsResponse {
  donations: AdminDonation[];
  summary: {
    completedCount: number;
    /** Сумма завершённых донатов (копейки). */
    completedAmount: number;
    byStatus: Record<string, number>;
  };
  /** Топ-10 балансов баллов (user.balancePoints). */
  topBalances: Array<AdminUserRef & { balancePoints: number }>;
  pagination: AdminPageInfo;
}

/** Приглашения (право invites.read). */
export interface AdminInvite {
  id: string;
  code: string;
  chat: { id: string; name: string | null; type: string };
  creator: AdminUserRef;
  maxUses: number | null;
  usedCount: number;
  acceptancesCount: number;
  expiresAt: string | number | null;
  /** pending | accepted | expired */
  status: string;
  ttlType: string;
  createdAt: string | number;
}

export interface AdminInvitesResponse {
  invites: AdminInvite[];
  pagination: AdminPageInfo;
}

/** Устройства (право devices.read). */
export interface AdminDevice {
  id: string;
  userId: string;
  user: AdminUserRef;
  /** web | desktop | android | ios */
  type: string;
  name: string | null;
  platform: string | null;
  lastIp: string | null;
  lastActive: string | number;
  createdAt: string | number;
}

export interface AdminDevicesResponse {
  devices: AdminDevice[];
  pagination: AdminPageInfo;
}

/** Журнал уведомлений (право settings.manage — системный блок). */
export interface AdminNotification {
  id: string;
  userId: string;
  user: AdminUserRef;
  type: string;
  preview: string;
  isRead: boolean;
  createdAt: string | number;
}

export interface AdminNotificationsResponse {
  notifications: AdminNotification[];
  pagination: AdminPageInfo;
}

// --- Чаты и сообщения: агрегаты + контекст жалобы (тик. 1797603515) ---

export type ChatStatsPeriod = 'day' | 'week' | 'month' | 'year' | 'all';

/**
 * GET /api/admin/chats/stats — агрегаты БЕЗ текста сообщений (ответ 17.4).
 * Текст переписки отдаёт только эндпоинт контекста жалобы.
 */
export interface ChatStatsResponse {
  period: ChatStatsPeriod;
  /** Границы выборки в unix-секундах (`from = null` — всё время). */
  range: { from: number | null; to: number };
  messages: {
    total: number;
    /** Среднее сообщений в сутки по выборке. */
    perDayAvg: number;
    /** Разбивка по суткам (только числа, текстов нет). */
    perDay: { date: string; count: number }[];
  };
  chats: {
    /** Чаты, в которых были сообщения за период. */
    active: number;
    total: number;
  };
  reports: {
    total: number;
    open: number;
    reviewing: number;
    resolved: number;
    dismissed: number;
  };
  reactions: {
    total: number;
    top: { emoji: string; count: number }[];
  };
  /** Периоды, которые принимает сервер (для переключателя выборки). */
  periods: ChatStatsPeriod[];
  /** Половина окна контекста жалобы (15 → до 31 сообщения). */
  contextWindowSize: number;
}

/** Строка из GET /api/admin/reports (BigInt в JSON приходит строкой). */
export interface AdminReportRow {
  id: string;
  reporterId: string;
  targetId: string;
  /** user | message | chat | post | story */
  targetType: string;
  reason: string;
  content: string | null;
  /** open | reviewing | resolved | dismissed */
  status: string;
  resolvedBy: string | null;
  resolvedAt: number | string | null;
  action: string | null;
  comment: string | null;
  createdAt: number | string;
  updatedAt: number | string;
  reporter?: { id: string; email?: string | null; username?: string | null } | null;
}

export interface AdminReportsResponse {
  reports: AdminReportRow[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface AdminReportsQuery {
  status?: string;
  targetType?: string;
  page?: number;
  limit?: number;
}

export interface ReportContextUser {
  id: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  status: string;
  createdAt: number | null;
}

export interface ReportContextMessage {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string | null;
  type: string;
  /** true — сообщение, на которое подана жалоба (центр окна). */
  isReported: boolean;
  deleted: boolean;
  createdAt: number;
  /** Текст доступен только внутри окна жалобы; в списках его нет. */
  content: string | null;
}

export interface ReportContextTargetReport {
  id: string;
  reason: string;
  status: string;
  reporterName: string | null;
  createdAt: number;
}

/** GET /api/admin/chats/reports/:id/context (право chats.moderate). */
export interface ReportContextResponse {
  report: {
    id: string;
    targetType: string;
    targetId: string;
    reason: string;
    content: string | null;
    status: string;
    action: string | null;
    createdAt: number;
  };
  chat: { id: string; name: string | null; type: string } | null;
  anchorMessageId: string | null;
  windowAvailable: boolean;
  windowReason: string | null;
  window: { size: number; before: number; after: number };
  messages: ReportContextMessage[];
  reporter: ReportContextUser | null;
  /** Нарушитель: автор сообщения жалобы либо цель жалобы типа `user`. */
  target: ReportContextUser | null;
  targetReports: ReportContextTargetReport[];
  targetReportsTotal: number;
}

export interface SystemInfo {
  appVersion: string;
  prismaVersion: string;
  database: string;
  nodeEnv: string;
  nodeVersion: string;
  uptimeSec: number;
  startedAt: string;
}

// --- Предупреждения: «дорога к бану» (тик. 1797603514) ---

export interface AdminWarning {
  id: string;
  userId: string;
  adminId: string;
  adminName: string | null;
  reason: string;
  /** Категория: spam | abuse | flood | content | other. */
  type: string;
  /** global_admin | chat_admin. */
  basis: string;
  chatId: string | null;
  chatName: string | null;
  /** Unix seconds, null = бессрочное. */
  expiresAt: number | null;
  createdAt: number;
}

export interface WarningStats {
  userId: string;
  /** Сколько предупреждений за всё время (не сбрасываются). */
  total: number;
  threshold: number;
  /** true при 7+ — «дорога к бану» открыта (бан решает админ). */
  banRoadOpen: boolean;
  remaining: number;
  lastWarningAt: number | null;
}

export interface AdminWarningsResponse {
  warnings: AdminWarning[];
  stats: WarningStats;
  threshold: number;
  types: string[];
}

/** Сводка метрик сервиса — GET /api/admin/metrics (тик. 1797603518). */
export interface AdminMetricsSummary {
  totalUsers: number;
  activeUsers: number;
  totalChats: number;
  totalMessages: number;
  totalReports: number;
  openReports: number;
  totalBans: number;
  activeBans: number;
}

export interface AdminMetricsResponse {
  summary: AdminMetricsSummary;
  recentMetrics: { id: string; name: string; value: number; timestamp: number }[];
}

export const adminApi = {
  /** Текущий пользователь по cookie основного домена (SSO). */
  getMe: () => request<AdminUser>('/api/users/me'),

  /** Подать заявку в команду Balloo. */
  submitTeamApplication: (message?: string) =>
    request<TeamApplication>('/api/team-applications', {
      method: 'POST',
      data: { message },
    }),

  listTeamApplications: (status?: string) =>
    request<{ applications: TeamApplication[] }>(
      `/api/admin/team-applications${status ? `?status=${encodeURIComponent(status)}` : ''}`
    ),

  acceptTeamApplication: (id: string) =>
    request<{ application: TeamApplication; granted: boolean }>(
      `/api/admin/team-applications/${id}/accept`,
      { method: 'POST' }
    ),

  rejectTeamApplication: (id: string) =>
    request<{ application: TeamApplication }>(
      `/api/admin/team-applications/${id}/reject`,
      { method: 'POST' }
    ),

  messageTeamApplicant: (id: string, text: string) =>
    request<{ message: { id: string } }>(
      `/api/admin/team-applications/${id}/message`,
      { method: 'POST', data: { text } }
    ),

  /** Смена роли — только superadmin (сервер вернёт 403 остальным). */
  setUserRole: (userId: string, role: 'admin' | 'user') =>
    request<{ id: string; role: string }>(`/api/admin/users/${userId}/role`, {
      method: 'PATCH',
      data: { role },
    }),

  /** Global reaction set (right: reactions.manage, superadmin always). */
  listReactions: () => request<{ emojis: ReactionEmoji[] }>('/api/admin/reactions'),

  addReaction: (emoji: string) =>
    request<ReactionEmoji>('/api/admin/reactions', {
      method: 'POST',
      data: { emoji },
    }),

  deleteReaction: (reactionId: string) =>
    request<{ emoji: string }>(`/api/admin/reactions/${reactionId}`, {
      method: 'DELETE',
    }),

  reactionStats: (period: ReactionPeriod) =>
    request<{ period: ReactionPeriod; items: ReactionStatItem[] }>(
      `/api/admin/reactions/stats?period=${encodeURIComponent(period)}`
    ),

  /** Chats with an overridden reaction set — list only, no reset. */
  reactionChats: () => request<{ chats: CustomReactionChat[] }>('/api/admin/reactions/chats'),

  /** superadmin: all admins; regular admin: own module codes only. */
  listAdminPermissions: () => request<AdminPermissionsResponse>('/api/admin/permissions'),

  setAdminPermissions: (userId: string, permissions: string[]) =>
    request<{ userId: string; permissions: string[] }>(
      `/api/admin/permissions/${userId}`,
      { method: 'PUT', data: { permissions } }
    ),

  /** Информация о системе (тик. 1797663663): версия приложения/Prisma, БД, окружение. */
  getSystemInfo: () => request<SystemInfo>('/api/admin/system'),

  /**
   * Звонки: список + агрегаты (тик. 1797603516). Право: calls.read
   * (superadmin проходит всегда).
   */
  listCalls: (query: AdminCallsQuery = {}) => {
    const params = new URLSearchParams();
    if (query.period) params.set('period', query.period);
    if (query.status) params.set('status', query.status);
    if (query.type) params.set('type', query.type);
    if (query.participantId) params.set('participantId', query.participantId);
    if (query.page) params.set('page', String(query.page));
    if (query.limit) params.set('limit', String(query.limit));
    const qs = params.toString();
    return request<AdminCallsResponse>(`/api/admin/calls${qs ? `?${qs}` : ''}`);
  },

  /**
   * Статистика чатов: агрегаты без текста сообщений (тик. 1797603515).
   * Право: chats.read (superadmin проходит всегда), иначе 403.
   */
  chatStats: (period: ChatStatsPeriod) =>
    request<ChatStatsResponse>(`/api/admin/chats/stats?period=${encodeURIComponent(period)}`),

  /** Список жалоб (цель выборки — переписка чатов/сообщений). */
  listChatReports: (query: AdminReportsQuery = {}) => {
    const params = new URLSearchParams();
    if (query.status) params.set('status', query.status);
    if (query.targetType) params.set('targetType', query.targetType);
    if (query.page) params.set('page', String(query.page));
    if (query.limit) params.set('limit', String(query.limit));
    const qs = params.toString();
    return request<AdminReportsResponse>(`/api/admin/reports${qs ? `?${qs}` : ''}`);
  },

  /**
   * Контекст жалобы: окно ±15 сообщений + профили заявителя/нарушителя +
   * история жалоб на нарушителя (тик. 1797603515). Право: chats.moderate.
   * Каждый просмотр сервер пишет в audit_logs.
   */
  reportContext: (reportId: string) =>
    request<ReportContextResponse>(
      `/api/admin/chats/reports/${encodeURIComponent(reportId)}/context`
    ),

  /**
   * Метрики сервиса (тик. 1797603518): сводка + последние ServiceMetric.
   * Право: adminOnly (экран «Метрики» дополнительно гейтится superadmin'ом
   * в UI и меню).
   */
  getMetrics: () =>
    request<AdminMetricsResponse>('/api/admin/metrics'),

  /**
   * Предупреждения пользователя (тик. 1797603514). Право: users.manage
   * (superadmin проходит всегда). 7 предупреждений = «дорога к бану».
   */
  listUserWarnings: (userId: string, limit = 50) =>
    request<AdminWarningsResponse>(`/api/admin/users/${userId}/warnings?limit=${limit}`),

  issueUserWarning: (userId: string, data: { reason: string; type?: string; expiresAt?: number }) =>
    request<{ warning: AdminWarning; stats: WarningStats; threshold: number }>(
      `/api/admin/users/${userId}/warnings`,
      { method: 'POST', data }
    ),

  /**
   * Уведомление от лица поддержки администраторам чата (ответ 23.8 «в»):
   * глобальный админ в чужой чат не пишет, только передаёт сообщение.
   */
  sendSupportNotice: (chatId: string, text: string) =>
    request<{ chatId: string; recipients: number }>(
      `/api/admin/chats/${chatId}/support-notice`,
      { method: 'POST', data: { text } }
    ),

  // --- Разделы по порядку ответа 19 (тик. 1797603520) ---

  /** Истории: список (право stories.moderate). */
  listStories: (query: { userId?: string; page?: number; limit?: number } = {}) => {
    const params = new URLSearchParams();
    if (query.userId) params.set('userId', query.userId);
    if (query.page) params.set('page', String(query.page));
    if (query.limit) params.set('limit', String(query.limit));
    const qs = params.toString();
    return request<AdminStoriesResponse>(`/api/admin/stories${qs ? `?${qs}` : ''}`);
  },

  /** Истории: удалить (модерация, право stories.moderate). */
  deleteStory: (storyId: string) =>
    request<{ success: boolean; id: string }>(
      `/api/admin/stories/${encodeURIComponent(storyId)}`,
      { method: 'DELETE' }
    ),

  /** Платежи и баллы: донаты + агрегаты + топ балансов (право payments.read). */
  listPayments: (query: { status?: string; page?: number; limit?: number } = {}) => {
    const params = new URLSearchParams();
    if (query.status) params.set('status', query.status);
    if (query.page) params.set('page', String(query.page));
    if (query.limit) params.set('limit', String(query.limit));
    const qs = params.toString();
    return request<AdminPaymentsResponse>(`/api/admin/payments${qs ? `?${qs}` : ''}`);
  },

  /** Приглашения: invite-ссылки (право invites.read). */
  listInvites: (query: { status?: string; page?: number; limit?: number } = {}) => {
    const params = new URLSearchParams();
    if (query.status) params.set('status', query.status);
    if (query.page) params.set('page', String(query.page));
    if (query.limit) params.set('limit', String(query.limit));
    const qs = params.toString();
    return request<AdminInvitesResponse>(`/api/admin/invites${qs ? `?${qs}` : ''}`);
  },

  /** Устройства: список (право devices.read). */
  listDevices: (query: { userId?: string; page?: number; limit?: number } = {}) => {
    const params = new URLSearchParams();
    if (query.userId) params.set('userId', query.userId);
    if (query.page) params.set('page', String(query.page));
    if (query.limit) params.set('limit', String(query.limit));
    const qs = params.toString();
    return request<AdminDevicesResponse>(`/api/admin/devices${qs ? `?${qs}` : ''}`);
  },

  /** Журнал уведомлений (право settings.manage). */
  listNotifications: (query: { userId?: string; type?: string; page?: number; limit?: number } = {}) => {
    const params = new URLSearchParams();
    if (query.userId) params.set('userId', query.userId);
    if (query.type) params.set('type', query.type);
    if (query.page) params.set('page', String(query.page));
    if (query.limit) params.set('limit', String(query.limit));
    const qs = params.toString();
    return request<AdminNotificationsResponse>(`/api/admin/notifications${qs ? `?${qs}` : ''}`);
  },
};
