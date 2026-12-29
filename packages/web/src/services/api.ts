// API Service — HTTP client for Balloo backend
// JWT tokens stored in httpOnly cookies (not localStorage)
// Browser automatically sends httpOnly cookies with requests

import { getDeviceId } from '../utils/deviceId';
import { logUserAction } from './actionLogger';
import type {
  AttachmentDetailsResponse,
  ScheduledMessageDto,
  BanStatusDto,
  BanAppealStatusDto,
} from '@balloo/shared';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3100';

/**
 * Настройки QR-оформления приглашения (тик. 1798208484).
 * Хранятся на сервере в `InviteLink.qrSettings` (JSON).
 */
export interface InviteQrSettings {
  /** 4 базовые темы оформления с градиентами */
  theme?: 'russian' | 'dark' | 'light' | 'ural';
  /** Логотип: нет / Balloo / маскот / аватарка группы */
  logo?: 'none' | 'balloo' | 'mascot' | 'group';
  /** Верхняя надпись (по умолчанию — название группы) */
  titleTop?: string;
  /** Нижняя надпись («Мы есть в Balloo. Присоединяйся!») */
  titleBottom?: string;
  /** Ориентация макета */
  orientation?: 'portrait' | 'landscape';
}

interface ApiOptions extends RequestInit {
  data?: unknown;
}

/**
 * Активная сессия устройства (тик. 1798490803) — строка таблицы sessions.
 * `familyId` (= sessions.sessionToken) идентификатор выдачи токенов: по нему
 * сервер отзывает именно эту сессию и узнаёт «текущее устройство».
 */
export interface DeviceSessionDto {
  id: string;
  familyId: string;
  isActive: boolean;
  isCurrent: boolean;
  expires: number;
  createdAt: number;
  updatedAt: number;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/** Устройство аккаунта (строка devices) вместе с его активными сессиями. */
export interface DeviceListItem {
  id: string;
  name: string;
  /** DeviceType: web | desktop | android | ios, либо `session` для сессии без devices-строки */
  type: string;
  platform?: string | null;
  lastActive: number;
  createdAt: number;
  isCurrent: boolean;
  isActive: boolean;
  ipAddress?: string | null;
  os?: string | null;
  sessions: DeviceSessionDto[];
}

/**
 * Ошибка API с HTTP-статусом и признаком временности (тик. 1795343610).
 *
 * `transient` — сбой, при котором сессия НЕ потеряна (429 «слишком много
 * запросов», 5xx, сеть). Вызывающий не должен сбрасывать пользователя: иначе
 * холодное обновление вкладки при 429 выбрасывало авторизованного на /login.
 */
export class ApiError extends Error {
  readonly status?: number;
  readonly transient: boolean;
  /** Тик. 1797749000: машиночитаемый код ошибки сервера (CHAT_BANNED, CHAT_MUTED…). */
  readonly code?: string;
  /** Полное тело ответа об ошибке (reason, mutedUntil и пр.). */
  readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    status?: number,
    transient = false,
    code?: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.transient = transient;
    this.code = code;
    this.details = details;
  }
}

// Очистка httpOnly refresh-cookie при выходе из аккаунта.
// Не проходит через request(): при logout 401 и ошибки сети штатны, а
// retry-with-refresh и редирект на #/login из общего клиента здесь только мешают.
// keepalive — чтобы запрос дожил до навигации, которая следует за logout
// (метод в authStore вызывает его как fire-and-forget).
export async function clearAuthCookies(): Promise<void> {
  await fetch(`${API_BASE}/api/auth/clear-cookie`, {
    method: 'POST',
    credentials: 'include',
    keepalive: true,
  });
}

async function request<T>(
  endpoint: string,
  options: ApiOptions = {}
): Promise<T> {
  const { data, headers: customHeaders, ...rest } = options;

  // FormData (загрузка файла/аватара/истории): Content-Type должен проставить
  // сам браузер — `multipart/form-data; boundary=…`. Явный application/json
  // ломал загрузку: express.json() до multer пытался распарсить multipart-тело
  // как JSON и отдавал 400 (тик. 1795381463).
  const isFormData = typeof FormData !== 'undefined' && rest.body instanceof FormData;

  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    // Мультиаккаунт (тик. 1792124252): сервер связывает вход/операции
    // аккаунтов со стабильным id устройства.
    'X-Device-Id': getDeviceId(),
    ...(customHeaders as Record<string, string>),
  };

  const config: RequestInit = {
    ...rest,
    credentials: 'include', // Отправлять httpOnly cookie с запросом
    headers,
  };

  if (data) {
    config.body = JSON.stringify(data);
  }

  let response = await fetch(`${API_BASE}${endpoint}`, config);

  // If 401, try refresh token via httpOnly cookie
  // Для auth-эндпоинтов (login/register/refresh) 401 — штатный ответ «неверные
  // учётные данные», а не «сессия истекла»: попытка refresh здесь подменяла
  // «Неверный email или пароль» на «Session expired» (e2e mvp1-04).
  const isAuthEndpoint = endpoint.startsWith('/api/auth/');
  if (response.status === 401 && !isAuthEndpoint) {
    // Сервер берёт refresh token из cookie (body не нужен). Ответ /refresh-cookie
    // различает два состояния — раньше оба трактовались как «сессия протухла»,
    // из-за чего гость на публичных страницах сбрасывался на #/login
    // (тикет 1790480787-01, P38-0):
    //   400 — refresh-куки нет вообще, сессии не было. Это гость: URL не
    //         трогаем, решение о входе принимает ProtectedRoute
    //         (src/router/index.tsx) — на защищённом маршруте сам отведёт
    //         на /login, на публичном гость остаётся где был.
    //   401 — refresh-токен есть, но невалиден/истёк: сессия протухла,
    //         редирект на вход остаётся.
    //   сетевая ошибка/5xx — про refresh ничего неизвестно, со страницы не
    //         выкидываем (API может быть временно недоступен).
    const refreshResponse = await fetch(`${API_BASE}/api/auth/refresh-cookie`, {
      method: 'POST',
      credentials: 'include',
    }).catch(() => null);

    if (refreshResponse?.ok) {
      // Retry original request with fresh cookies
      response = await fetch(`${API_BASE}${endpoint}`, {
        ...rest,
        credentials: 'include',
        headers,
        body: data ? JSON.stringify(data) : undefined,
      });
    } else if (refreshResponse?.status === 401) {
      window.location.hash = '#/login';
      throw new ApiError('Session expired. Please login again.', 401);
    } else if (!refreshResponse || refreshResponse.status >= 500) {
      // Сеть/недоступный API/5xx — про сессию ничего не известно: помечаем
      // ошибку временной, чтобы вызывающий не сбрасывал пользователя.
      throw new ApiError('Not authenticated.', refreshResponse?.status, true);
    } else {
      // 400 — refresh-куки нет вообще: сессии не было (гость) или она завершена.
      throw new ApiError('Not authenticated.', refreshResponse.status);
    }
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({
      message: response.statusText,
    }));
    // 429 (лимит запросов) и 5xx — временный сбой сервера, а не потеря сессии:
    // помечаем transient, иначе авторизованного выбрасывало на /login
    // (тик. 1795343610).
    const transient = response.status === 429 || response.status >= 500;
    throw new ApiError(
      error.message || 'API Error',
      response.status,
      transient,
      typeof error.code === 'string' ? error.code : undefined,
      error as Record<string, unknown>
    );
  }

  return response.json();
}

export const api = {
  // Generic GET (для публичных endpoints)
  get: <T>(endpoint: string) =>
    request<T>(endpoint, { method: 'GET', data: undefined }),

  // Generic POST
  post: <T>(endpoint: string, data?: any) =>
    request<T>(endpoint, { method: 'POST', data }),

  // Generic DELETE
  delete: <T>(endpoint: string) =>
    request<T>(endpoint, { method: 'DELETE' }),

  // Generic request (для FormData и кастомных опций)
  request: <T>(endpoint: string, options: RequestInit & { data?: unknown } = {}) =>
    request<T>(endpoint, options),

  // Auth
  login: async (email: string, password: string) => {
    const res = await request<{ user: any }>('/api/auth/login', {
      method: 'POST',
      data: { email, password },
    });
    logUserAction('login');
    return res;
  },

  register: async (data: {
    email: string;
    password: string;
    username: string;
    displayName?: string;
    // id-метка приглашения (тик. 1795270823)
    inviteCode?: string;
  }) => {
    const res = await request<{ user: any }>('/api/auth/register', {
      method: 'POST',
      data,
    });
    logUserAction('register');
    return res;
  },

  verifyEmail: (code: string) =>
    request<{ success: boolean }>('/api/auth/verify-email', {
      method: 'POST',
      data: { code },
    }),

  requestPasswordReset: (email: string) =>
    request<{ success: boolean; email: string }>('/api/auth/request-reset', {
      method: 'POST',
      data: { email },
    }),

  resetPassword: (token: string, newPassword: string) =>
    request<{ success: boolean }>('/api/auth/reset-password', {
      method: 'POST',
      data: { token, newPassword },
    }),

  // Смена пароля из настроек (авторизованный пользователь)
  sendPasswordChangeCode: () =>
    request<{ ok: boolean }>('/api/users/me/password/send-code', {
      method: 'POST',
    }),

  changePassword: (code: string, newPassword: string) =>
    request<{ ok: boolean }>('/api/users/me/password', {
      method: 'POST',
      data: { code, newPassword },
    }),

  logout: () => clearAuthCookies(),

  getMe: () =>
    request<any>('/api/users/me'),

  // QR pair-token — вход/привязка устройства по QR (docs/04, add-device.md)
  createPairToken: () =>
    request<{ token: string; code: string; expiresIn: number }>('/api/devices/pair-token', {
      method: 'POST',
      data: {},
    }),

  getPairStatus: (token: string) =>
    request<{
      status: 'pending' | 'confirmed' | 'expired';
      user?: { username: string | null; avatarUrl: string | null };
    }>(`/api/devices/pair/${token}/status`),

  // Подтверждение входа с авторизованного устройства (тик. 1795101592):
  // сканер QR на «доверенном» устройстве шлёт сюда токен из balloo://pair/<token>.
  confirmPair: (token: string, deviceType: 'web' | 'desktop' | 'android' | 'ios' = 'web', deviceName?: string) =>
    request<{ message: string; deviceId: string }>('/api/devices/pair/confirm', {
      method: 'POST',
      data: { token, deviceType, deviceName },
    }),

  updateMe: (data: Partial<any>) =>
    request<any>(`/api/users/me`, {
      method: 'PUT',
      data,
    }),

  // 2FA
  // Тик. 1798490800: сервер (authService.enable2FA) возвращает `qrCodeUrl` —
  // otpauth://-URL, который клиент кодирует в QR сам (библиотека `qrcode`),
  // а не поле `qrCode` с картинкой.
  enable2FA: () =>
    request<{ qrCodeUrl: string; secret: string; backupCodes: string[] }>(
      '/api/auth/2fa/enable',
      { method: 'POST' }
    ),

  verify2FA: (code: string, email?: string) =>
    request<{ success: boolean; backupCodes?: string[] }>('/api/auth/2fa/verify', {
      method: 'POST',
      data: { code, email },
    }),

  // Подтверждение ВКЛЮЧЕНИЯ 2FA (setup-режим): отдельный эндпоинт
  // routes/auth.ts `/2fa/verify-enable`; verify-код для входа остаётся
  // на `/2fa/verify`. Образец вызова — mobile-android/src/services/api.ts.
  verify2FAEnable: (code: string) =>
    request<{ enabled: boolean }>('/api/auth/2fa/verify-enable', {
      method: 'POST',
      data: { code },
    }),

  // Код входа (13 цифр) на доверенное устройство (push) или email —
  // тик. 1795101593. Вызывается после login с needs2FA.
  send2FACode: (email: string) =>
    request<{ channel: 'push' | 'email'; expiresIn: number; message: string }>(
      '/api/auth/2fa/send-code',
      { method: 'POST', data: { email } }
    ),

  disable2FA: (password: string) =>
    request<{ success: boolean }>('/api/auth/2fa/disable', {
      method: 'POST',
      data: { password },
    }),

  // Users
  searchUsers: (query: string) =>
    request<any[]>(`/api/users/search?q=${encodeURIComponent(query)}`, {
      method: 'GET',
    }),

  // Ticket 1796458062 H1: global search — people, chats, public channels,
  // files, media, links. Server: GET /api/search?q=
  // Ticket 1797663654 (B-5): the server paginates the MERGED list (limit
  // defaults to 20), so a small limit starves every tab except the first one.
  // The client asks for a wide page and filters by tab locally.
  searchGlobal: (query: string, opts: { limit?: number; offset?: number } = {}) => {
    const qs = new URLSearchParams({ q: query });
    if (opts.limit) qs.set('limit', String(opts.limit));
    if (opts.offset) qs.set('offset', String(opts.offset));
    return request<{ results: any[]; total: number; limit: number; offset: number }>(
      `/api/search?${qs.toString()}`,
      { method: 'GET' },
    );
  },

  blockUser: (userId: string) =>
    request<{ success: boolean }>(`/api/users/${userId}/block`, {
      method: 'POST',
    }),

  unblockUser: (userId: string) =>
    request<{ success: boolean }>(`/api/users/${userId}/block`, {
      method: 'DELETE',
    }),

  // Сервер отдаёт { blocked: [...] } с маршрута /me/blocked
  // (routes/users.ts:60; раньше клиент звал несуществующий /users/blocked)
  getBlockedUsers: () =>
    request<{ blocked: any[] }>('/api/users/me/blocked'),

  // Chats
  // Сервер отдаёт { chats, pagination } (routes/chats.ts → chatController.getChats),
  // НЕ массив. Раньше тип был any[] и потребитель вызывал .map на объекте — TypeError.
  getChats: (cursor?: string, limit = 50) =>
    request<{ chats: any[]; pagination: any }>('/api/chats', {
      method: 'GET',
      data: undefined,
    }),

  // Личный чат (тик. 1795369072): name не нужен, memberIds — ровно один собеседник.
  createDirectChat: (peerId: string) =>
    request<any>('/api/chats', {
      method: 'POST',
      data: { type: 'direct', memberIds: [peerId] },
    }),

  /** Чат «Заметки» (self-chat): find-or-create на сервере. */
  getNotesChat: () =>
    request<any>('/api/chats/notes'),

  /**
   * Отчёт о баге (тик. 1796805236). Публичный: гость тоже сообщает.
   * Тело уже обезличено клиентом, сервер повторит санитайз.
   */
  createBugReport: (data: {
    kind: 'bug' | 'ux' | 'idea';
    severity: 'blocker' | 'major' | 'minor';
    summary: string;
    expected?: string;
    steps?: string;
    route?: string;
    appVersion?: string | null;
    includeTech?: boolean;
    clientMeta?: Record<string, unknown> | null;
    techInfo?: Record<string, unknown> | null;
    /** Honeypot: человек сюда не пишет — поле скрыто в форме. */
    website?: string;
  }) =>
    request<{ ok: boolean; publicId: string }>('/api/bug-reports', {
      method: 'POST',
      data,
    }),

  createChat: async (data: { type: string; name: string; description?: string }) => {
    const res = await request<any>('/api/chats', {
      method: 'POST',
      data,
    });
    logUserAction('chat_created');
    return res;
  },

  getChatInfo: (chatId: string) =>
    request<any>(`/api/chats/${chatId}`),

  // Тик. 1796379696 S2: правая панель догружает участников по 20 (требование 4).
  // Сервер: GET /api/chats/:id?membersLimit=&membersOffset= (chatController:123).
  getChatMembers: (chatId: string, limit = 20, offset = 0) =>
    request<any>(
      `/api/chats/${chatId}?membersLimit=${limit}&membersOffset=${offset}`,
    ),

  updateChat: (chatId: string, data: any) =>
    request<any>(`/api/chats/${chatId}`, {
      method: 'PUT',
      data,
    }),

  deleteChat: (chatId: string) =>
    request<{ success: boolean }>(`/api/chats/${chatId}`, {
      method: 'DELETE',
    }),

  // Server reads `memberId` (chatController.addMember) — sending `userId`
  // silently 400-ed. Ticket 1796458062 G1: invite flow now calls this.
  addMember: (chatId: string, memberId: string) =>
    request<any>(`/api/chats/${chatId}/members`, {
      method: 'POST',
      data: { memberId },
    }),

  removeMember: (chatId: string, userId: string) =>
    request<{ success: boolean }>(`/api/chats/${chatId}/members/${userId}`, {
      method: 'DELETE',
    }),

  // Тик. 1797749000: мут и бан участника чата (ChatMute/ChatBan).
  // Право members.moderate (owner — всегда). Ответ — актуальное состояние.
  muteChatMember: (chatId: string, userId: string, duration?: string, reason?: string) =>
    request<any>(`/api/chats/${chatId}/members/${userId}/mute`, {
      method: 'POST',
      data: { duration, reason },
    }),
  unmuteChatMember: (chatId: string, userId: string) =>
    request<any>(`/api/chats/${chatId}/members/${userId}/unmute`, {
      method: 'POST',
      data: {},
    }),
  banChatMember: (chatId: string, userId: string, reason?: string) =>
    request<any>(`/api/chats/${chatId}/members/${userId}/ban`, {
      method: 'POST',
      data: { reason },
    }),
  unbanChatMember: (chatId: string, userId: string) =>
    request<any>(`/api/chats/${chatId}/members/${userId}/unban`, {
      method: 'POST',
      data: {},
    }),
  getChatRestrictions: (chatId: string) =>
    request<any>(`/api/chats/${chatId}/restrictions`),
  getMyChatBans: () => request<any>('/api/chats/bans/me'),
  submitChatBanAppeal: (chatId: string, text: string) =>
    request<any>(`/api/chats/${chatId}/ban-appeal`, {
      method: 'POST',
      data: { text },
    }),
  getChatBanAppealStatus: (chatId: string) =>
    request<any>(`/api/chats/${chatId}/ban-appeal`),

  joinByInvite: (code: string) =>
    request<any>(`/api/chats/invite/${code}`, {
      method: 'POST',
    }),

  createInviteLink: async (chatId: string, maxUses?: number, expiresAt?: string, addToContacts?: boolean) => {
    const res = await request<any>(`/api/chats/${chatId}/invite`, {
      method: 'POST',
      data: { maxUses, expiresAt, addToContacts },
    });
    logUserAction('invite_created');
    return res;
  },

  // Invite links with TTL (owner decision 23.12.2026, ticket 1798026591, answer 6):
  // 3 ttl types — permanent / timed (1–90 days) / onetime; slug-only links.
  createInviteLinkV2: async (
    chatId: string,
    opts?: { ttlType?: 'permanent' | 'timed' | 'onetime'; durationDays?: number; slug?: string; addToContacts?: boolean }
  ) => {
    const res = await request<any>(`/api/chats/${chatId}/invite`, {
      method: 'POST',
      data: {
        ttlType: opts?.ttlType ?? 'permanent',
        durationDays: opts?.durationDays,
        slug: opts?.slug,
        addToContacts: opts?.addToContacts ?? false,
      },
    });
    logUserAction('invite_created');
    return res;
  },

  // Join requests (owner decision 23.12.2026, ticket 1798026591, answer 5).
  createJoinRequest: (chatId: string, comment?: string) =>
    request<any>(`/api/chats/${chatId}/join-request`, {
      method: 'POST',
      data: comment ? { comment } : {},
    }),
  listJoinRequests: (chatId: string) =>
    request<any[]>(`/api/chats/${chatId}/join-requests`),
  approveJoinRequest: (chatId: string, requestId: string) =>
    request<any>(`/api/chats/${chatId}/join-requests/${requestId}/approve`, { method: 'POST' }),
  rejectJoinRequest: (chatId: string, requestId: string, comment?: string) =>
    request<any>(`/api/chats/${chatId}/join-requests/${requestId}/reject`, {
      method: 'POST',
      data: comment ? { comment } : {},
    }),

  // Group rules (owner decision 23.12.2026, ticket 1798026591, answer 14):
  // max 5000 chars, acceptance is stored.
  acceptRules: (chatId: string) =>
    request<any>(`/api/chats/${chatId}/rules/accept`, { method: 'POST' }),
  listRulesAcceptances: (chatId: string) =>
    request<any[]>(`/api/chats/${chatId}/rules/acceptances`),

  // Export/import (owner decision 23.12.2026, ticket 1798026591, answers 7 and 32.2):
  // chat export json|csv|html|pdf (pdf via puppeteer), members export/import.
  // Тик. 1798401127 (вопросы 27–29): png — серверный снимок той же вёрстки,
  // что и pdf; anonymize по умолчанию включён на сервере, opts.anonymize=false
  // отключает (клиент обязан предупредить о юридических рисках).
  exportChatUrl: (
    chatId: string,
    format: 'json' | 'csv' | 'html' | 'pdf' | 'png',
    opts?: { anonymize?: boolean }
  ) =>
    `${API_BASE}/api/chats/${chatId}/export?format=${format}${
      opts?.anonymize === undefined ? '' : `&anonymize=${opts.anonymize ? 'true' : 'false'}`
    }`,
  exportChatMembersUrl: (chatId: string, format: 'json' | 'csv') =>
    `${API_BASE}/api/chats/${chatId}/export/members?format=${format}`,
  importChatMembers: (chatId: string, data: { format: 'json' | 'csv'; data: unknown }) =>
    request<any>(`/api/chats/${chatId}/import/members`, { method: 'POST', data }),

  // Public group search (owner decision 23.12.2026, ticket 1798026591, answer 13).
  getPublicGroups: (q?: string) =>
    request<any[]>(`/api/v1/groups/public${q ? `?q=${encodeURIComponent(q)}` : ''}`),

  // Message templates (owner decision 23.12.2026, ticket 1798055600):
  // CRUD in group settings + usage counter for the "last 7 days" statistic.
  listTemplates: (chatId: string) =>
    request<any[]>(`/api/v1/groups/${chatId}/templates`),
  createTemplate: (chatId: string, data: { title: string; category?: string; content: string }) =>
    request<any>(`/api/v1/groups/${chatId}/templates`, { method: 'POST', data }),
  updateTemplate: (
    chatId: string,
    templateId: string,
    data: { title?: string; category?: string; content?: string }
  ) =>
    request<any>(`/api/v1/groups/${chatId}/templates/${templateId}`, { method: 'PATCH', data }),
  deleteTemplate: (chatId: string, templateId: string) =>
    request<any>(`/api/v1/groups/${chatId}/templates/${templateId}`, { method: 'DELETE' }),
  useTemplate: (chatId: string, templateId: string) =>
    request<any>(`/api/v1/groups/${chatId}/templates/${templateId}/use`, { method: 'POST' }),

  // Voice channels (owner decision 24.12.2026 §33 В-1…В-5; ticket 1798055407):
  // list/join/leave/mic + moderation (mute/pin/kick) and channel management
  // (rename/delete — owner/admin; create is 501 in MVP1).
  listVoiceChannels: (chatId: string) =>
    request<any[]>(`/api/v1/groups/${chatId}/voice-channels`),
  createVoiceChannel: (chatId: string, data: { name: string }) =>
    request<any>(`/api/v1/groups/${chatId}/voice-channels`, { method: 'POST', data }),
  renameVoiceChannel: (chatId: string, channelId: string, name: string) =>
    request<any>(`/api/v1/groups/${chatId}/voice-channels/${channelId}`, {
      method: 'PATCH',
      data: { name },
    }),
  deleteVoiceChannel: (chatId: string, channelId: string) =>
    request<any>(`/api/v1/groups/${chatId}/voice-channels/${channelId}`, { method: 'DELETE' }),
  joinVoiceChannel: (chatId: string, channelId: string) =>
    request<any>(`/api/v1/groups/${chatId}/voice-channels/${channelId}/join`, { method: 'POST' }),
  leaveVoiceChannel: (chatId: string, channelId: string) =>
    request<any>(`/api/v1/groups/${chatId}/voice-channels/${channelId}/leave`, { method: 'POST' }),
  setVoiceMic: (chatId: string, channelId: string, micMuted: boolean) =>
    request<any>(`/api/v1/groups/${chatId}/voice-channels/${channelId}/mic`, {
      method: 'POST',
      data: { micMuted },
    }),
  muteVoiceUser: (chatId: string, channelId: string, userId: string, micMuted = true) =>
    request<any>(
      `/api/v1/groups/${chatId}/voice-channels/${channelId}/mute/${encodeURIComponent(userId)}`,
      { method: 'POST', data: { micMuted } }
    ),
  pinVoiceUser: (chatId: string, channelId: string, userId: string) =>
    request<any>(
      `/api/v1/groups/${chatId}/voice-channels/${channelId}/pin/${encodeURIComponent(userId)}`,
      { method: 'POST' }
    ),
  unpinVoiceUser: (chatId: string, channelId: string, userId: string) =>
    request<any>(
      `/api/v1/groups/${chatId}/voice-channels/${channelId}/pin/${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    ),
  kickVoiceUser: (chatId: string, channelId: string, userId: string) =>
    request<any>(
      `/api/v1/groups/${chatId}/voice-channels/${channelId}/kick/${encodeURIComponent(userId)}`,
      { method: 'POST' }
    ),

  // Corporate settings (owner decision 23.12.2026 §31 п.9; ticket 1798055700):
  // offices/schedule, showcase, client/employee chat admins, advertising.
  listOffices: (chatId: string) =>
    request<any[]>(`/api/v1/groups/${chatId}/offices`),
  createOffice: (
    chatId: string,
    data: {
      name: string;
      address: string;
      scheduleWeekdays?: string;
      scheduleWeekend?: string;
    }
  ) => request<any>(`/api/v1/groups/${chatId}/offices`, { method: 'POST', data }),
  updateOffice: (
    chatId: string,
    officeId: string,
    data: {
      name?: string;
      address?: string;
      scheduleWeekdays?: string;
      scheduleWeekend?: string;
    }
  ) =>
    request<any>(`/api/v1/groups/${chatId}/offices/${officeId}`, { method: 'PATCH', data }),
  deleteOffice: (chatId: string, officeId: string) =>
    request<any>(`/api/v1/groups/${chatId}/offices/${officeId}`, { method: 'DELETE' }),

  listShowcase: (chatId: string) =>
    request<any[]>(`/api/v1/groups/${chatId}/showcase`),
  createShowcaseItem: (
    chatId: string,
    data: { title: string; type?: 'product' | 'service'; description?: string; fileUrl?: string; isActive?: boolean }
  ) => request<any>(`/api/v1/groups/${chatId}/showcase`, { method: 'POST', data }),
  updateShowcaseItem: (
    chatId: string,
    itemId: string,
    data: { title?: string; type?: 'product' | 'service'; description?: string; fileUrl?: string; isActive?: boolean }
  ) => request<any>(`/api/v1/groups/${chatId}/showcase/${itemId}`, { method: 'PATCH', data }),
  deleteShowcaseItem: (chatId: string, itemId: string) =>
    request<any>(`/api/v1/groups/${chatId}/showcase/${itemId}`, { method: 'DELETE' }),

  listAdditionalChats: (chatId: string) =>
    request<any[]>(`/api/v1/groups/${chatId}/additional-chats`),
  setClientChatAdmin: (
    chatId: string,
    data: { targetChatId: string; adminUserId: string; action?: 'add' | 'remove' }
  ) =>
    request<any>(`/api/v1/groups/${chatId}/client-chat-admins`, { method: 'PATCH', data }),
  setEmployeeChatAdmin: (
    chatId: string,
    data: { targetChatId: string; adminUserId: string; action?: 'add' | 'remove' }
  ) =>
    request<any>(`/api/v1/groups/${chatId}/employee-chat-admins`, { method: 'PATCH', data }),

  listAdvertising: (chatId: string) =>
    request<any[]>(`/api/v1/groups/${chatId}/advertising`),
  createAdvertisingOrder: (
    chatId: string,
    data: { advertiserContact: string; message: string }
  ) => request<any>(`/api/v1/groups/${chatId}/advertising`, { method: 'POST', data }),

  // Incoming PR requests from media (owner decision 23.12.2026 §31 п.9;
  // ticket 1798055800). Public submission lives on the group public page.
  listPrRequests: (chatId: string) =>
    request<any[]>(`/api/v1/groups/${chatId}/pr-requests`),
  respondPrRequest: (
    chatId: string,
    requestId: string,
    action: 'accept' | 'reject',
    responseText?: string
  ) =>
    request<any>(`/api/v1/groups/${chatId}/pr-requests/${requestId}/${action}`, {
      method: 'POST',
      data: { responseText },
    }),

  // «Инагент»: локализация группы (owner decision 23.12.2026 §31 п.9;
  // ticket 1798055900). Публичная заявка — POST /api/groups/:id/localization-requests.
  listLocalizations: (chatId: string) =>
    request<any[]>(`/api/v1/groups/${chatId}/localizations`),
  updateLocalizations: (
    chatId: string,
    countries: { country: string; isForeignAgent: boolean }[]
  ) => request<any>(`/api/v1/groups/${chatId}/localizations`, { method: 'PUT', data: { countries } }),

  leaveChat: (chatId: string) =>
    request<{ success: boolean }>(`/api/chats/${chatId}/leave`, {
      method: 'POST',
    }),

  // Messages
  /**
   * Сообщения чата.
   *
   * Сервер отдаёт страницу `{ messages, pagination }`, а не голый массив
   * (замер 15.11.2026: GET /api/chats/:id/messages → 200 {"messages":[],"pagination":{…}}).
   * Экраны работают со списком, поэтому нормализуем здесь — единственном месте,
   * где форма ответа известна. Иначе `messagesData.map` в ChatViewScreen падал
   * с TypeError и экран выкидывало обратно на список чатов.
   */
  getMessages: async (chatId: string, cursor?: string, limit = 50): Promise<any[]> => {
    const res = await request<any>(`/api/chats/${chatId}/messages`, {
      method: 'GET',
      data: undefined,
    });
    if (Array.isArray(res)) return res;
    return res?.messages ?? [];
  },

  sendMessage: async (
    chatId: string,
    data: {
      type: string;
      content: string;
      replyToId?: string;
      attachments?: Array<{
        type: string;
        url: string;
        thumbnail?: string;
        size?: number;
        name?: string;
        width?: number;
        height?: number;
        duration?: number;
        /** Не-файловые вложения (тик. 1795677071): данные формы. */
        data?: Record<string, unknown>;
      }>;
    }
  ) => {
    const res = await request<any>(`/api/chats/${chatId}/messages`, {
      method: 'POST',
      data,
    });
    logUserAction('message_sent');
    return res;
  },

  updateMessage: (messageId: string, content: string) =>
    request<any>(`/api/messages/${messageId}`, {
      method: 'PUT',
      data: { content },
    }),

  // Тик. 1798401124: удаление — soft-delete, ответ несёт метки удаления
  // (deletedAt/deletedById) для обновления стора без перезагрузки.
  deleteMessage: (messageId: string) =>
    request<{
      message: string;
      id: string;
      chatId: string;
      deleted: boolean;
      deletedAt?: string | null;
      deletedById?: string | null;
    }>(`/api/messages/${messageId}`, {
      method: 'DELETE',
    }),

  /**
   * Тик. 1798401124: восстановление удалённого сообщения (soft-delete,
   * модель А — автор / owner чата / admin). Возвращает восстановленное
   * сообщение в той же форме, что история сообщений.
   */
  restoreMessage: (messageId: string) =>
    request<any>(`/api/messages/${messageId}/restore`, {
      method: 'POST',
    }),

  // Закрепление сообщения (тик. 1797603513 п.4): право messages.moderate
  // (админ чата по chat_admin_permissions). Сервер закрепляет указанное
  // сообщение и снимает ранее закреплённое в этом чате.
  pinMessage: (messageId: string) =>
    request<{ id: string; content: string; pinned: boolean; pinnedAt: string | number }>(
      `/api/messages/${messageId}/pin`,
      { method: 'POST' }
    ),

  /**
   * Пересылка 1..N сообщений в 1..N чатов (тик. 1796458062 B).
   * Ответ — `{ results: [{ chatId, message }] }`. Если исходный чат запретил
   * пересылку, сервер отвечает 403 `{ error: 'Forwarding disabled', chatId }`.
   */
  forwardMessages: (messageIds: string[], chatIds: string[]) =>
    request<{ results: Array<{ chatId: string; message: any }> }>('/api/messages/forward', {
      method: 'POST',
      data: { messageIds, chatIds },
    }),

  reactToMessage: async (messageId: string, emoji: string) => {
    const res = await request<any>(`/api/messages/${messageId}/reactions`, {
      method: 'POST',
      data: { emoji },
    });
    logUserAction('reaction_added');
    return res;
  },

  // Тик. 1796027870 B2: снятие своей реакции (toggle). Сервер ждёт emoji
  // в query-параметре (routes/messages.ts:54, контроллер читает req.query.emoji).
  removeReaction: (messageId: string, emoji: string) =>
    request<any>(`/api/messages/${messageId}/reactions?emoji=${encodeURIComponent(emoji)}`, {
      method: 'DELETE',
    }),

  getMessageReadStatus: (messageId: string) =>
    request<any>(`/api/messages/${messageId}/read`),

  // Не-файловые вложения (тик. 1795894524): ответ на пункт активного
  // списка / опроса / квиза / персоналей. Возвращает актуальный агрегат
  // { counts, mine, total, interactive } — тот же, что приходит с GET
  // /api/chats/:id/messages в attachment.responses.
  respondAttachment: (attachmentId: string, itemIndex: number) =>
    request<{
      attachmentId: string;
      messageId: string;
      chatId: string;
      counts: number[];
      mine: number[];
      total: number;
      interactive: boolean;
    }>(`/api/attachments/${attachmentId}/respond`, {
      method: 'POST',
      data: { itemIndex },
    }),

  // Тик. 1796027870 A: подробности интерактивного вложения — кто и за что
  // проголосовал, сколько просмотрели, сколько использовали.
  getAttachmentDetails: (attachmentId: string) =>
    request<AttachmentDetailsResponse>(`/api/attachments/${attachmentId}/details`),

  // Тик. 1796027870 C7: отложенные сообщения.
  getScheduledMessages: (chatId: string) =>
    request<ScheduledMessageDto[]>(`/api/chats/${chatId}/scheduled`),

  createScheduledMessage: (
    chatId: string,
    data: { content: string; type?: string; sendAt: number; replyToId?: string }
  ) =>
    request<ScheduledMessageDto>(`/api/chats/${chatId}/scheduled`, {
      method: 'POST',
      data,
    }),

  cancelScheduledMessage: (chatId: string, scheduledId: string) =>
    request<{ success: boolean }>(`/api/chats/${chatId}/scheduled/${scheduledId}`, {
      method: 'DELETE',
    }),

  // Upload
  uploadAvatar: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return request<any>('/api/upload/avatar', {
      method: 'POST',
      body: formData,
      headers: {},
    });
  },

  // Сервер (uploadController.uploadMessageFile) требует chatId в body —
  // без него 400 (тик. 1792124253)
  uploadFile: async (file: File, chatId: string) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('chatId', chatId);
    const res = await request<any>('/api/upload/file', {
      method: 'POST',
      body: formData,
      headers: {},
    });
    logUserAction('file_upload');
    return res;
  },

  // Stories
  createStory: (media: File, type: string) => {
    const formData = new FormData();
    formData.append('media', media);
    formData.append('type', type);
    return request<any>('/api/stories', {
      method: 'POST',
      body: formData,
      headers: {},
    });
  },

  getStories: (userId?: string) =>
    request<any[]>('/api/stories', {
      method: 'GET',
      data: undefined,
    }),

  getStoryViews: (storyId: string) =>
    request<any[]>(`/api/stories/${storyId}/views`),

  addStoryReaction: (storyId: string, emoji: string) =>
    request<any>(`/api/stories/${storyId}/reactions`, {
      method: 'POST',
      data: { emoji },
    }),

  deleteStory: (storyId: string) =>
    request<{ success: boolean }>(`/api/stories/${storyId}`, {
      method: 'DELETE',
    }),

  // Polls
  createPoll: (chatId: string, data: {
    question: string;
    options: string[];
    allowsMultiple: boolean;
    expiresAt?: string;
  }) =>
    request<any>(`/api/polls/chats/${chatId}`, {
      method: 'POST',
      data,
    }),

  votePoll: (pollId: string, optionIndex: number | number[]) =>
    request<any>(`/api/polls/${pollId}/vote`, {
      method: 'POST',
      data: { optionIndex },
    }),

  getPollResults: (pollId: string) =>
    request<any>(`/api/polls/${pollId}/results`),

  deletePoll: (pollId: string) =>
    request<{ success: boolean }>(`/api/polls/${pollId}`, {
      method: 'DELETE',
    }),

  // Blog
  getBlogPosts: (cursor?: string, limit = 20, channelId?: string, categoryId?: string) =>
    request<any[]>('/api/blog/posts', {
      method: 'GET',
      data: undefined,
    }),

  getBlogPost: (postId: string) =>
    request<any>(`/api/blog/posts/${postId}`),

  createBlogPost: (data: {
    title: string;
    content: string;
    channelId?: string;
    categoryId?: string;
  }) =>
    request<any>('/api/blog/posts', {
      method: 'POST',
      data,
    }),

  updateBlogPost: (postId: string, data: any) =>
    request<any>(`/api/blog/posts/${postId}`, {
      method: 'PUT',
      data,
    }),

  deleteBlogPost: (postId: string) =>
    request<{ success: boolean }>(`/api/blog/posts/${postId}`, {
      method: 'DELETE',
    }),

  getBlogChannels: () =>
    request<any[]>('/api/blog/channels'),

  createBlogChannel: (data: { name: string; description: string }) =>
    request<any>('/api/blog/channels', {
      method: 'POST',
      data,
    }),

  followChannel: (channelId: string) =>
    request<any>(`/api/blog/channels/${channelId}/follow`, {
      method: 'POST',
    }),

  unfollowChannel: (channelId: string) =>
    request<any>(`/api/blog/channels/${channelId}/follow`, {
      method: 'DELETE',
    }),

  // Knowledge
  getKnowledgePages: (categoryId?: string) =>
    request<any[]>('/api/knowledge/pages', {
      method: 'GET',
      data: undefined,
    }),

  getKnowledgePage: (pageId: string) =>
    request<any>(`/api/knowledge/pages/${pageId}`),

  createKnowledgePage: (data: {
    title: string;
    content: string;
    categoryId: string;
  }) =>
    request<any>('/api/knowledge/pages', {
      method: 'POST',
      data,
    }),

  updateKnowledgePage: (pageId: string, data: any) =>
    request<any>(`/api/knowledge/pages/${pageId}`, {
      method: 'PUT',
      data,
    }),

  deleteKnowledgePage: (pageId: string) =>
    request<{ success: boolean }>('/api/knowledge/pages/${pageId}', {
      method: 'DELETE',
    }),

  getKnowledgeCategories: () =>
    request<any[]>('/api/knowledge/categories'),

  // Hiring
  getVacancies: (departmentId?: string) =>
    request<any[]>('/api/hiring/vacancies', {
      method: 'GET',
      data: undefined,
    }),

  getVacancy: (vacancyId: string) =>
    request<any>(`/api/hiring/vacancies/${vacancyId}`),

  applyVacancy: (vacancyId: string, data: {
    coverLetter: string;
    resumeUrl: string;
  }) =>
    request<any>(`/api/hiring/vacancies/${vacancyId}/apply`, {
      method: 'POST',
      data,
    }),

  getMyApplications: () =>
    request<any[]>('/api/hiring/applications/me'),

  getDepartments: () =>
    request<any[]>('/api/hiring/departments'),

  // Admin
  // Тик. 1797932025: query-параметры раньше не передавались (GET без строки
  // запроса) — поиск, фильтр и пагинация в админке не работали. Сервер ждёт q.
  getAdminUsers: (params?: { page?: number; limit?: number; search?: string; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.search) qs.set('q', params.search);
    if (params?.status) qs.set('status', params.status);
    const query = qs.toString();
    return request<any>(`/api/admin/users${query ? `?${query}` : ''}`);
  },

  banUser: (userId: string, data: { reason: string; expiresAt?: string }) =>
    request<any>(`/api/admin/users/${userId}/ban`, {
      method: 'POST',
      data,
    }),

  unbanUser: (userId: string) =>
    request<any>(`/api/admin/users/${userId}/unban`, {
      method: 'POST',
    }),

  suspendUser: (userId: string, data: { reason: string; duration: number }) =>
    request<any>(`/api/admin/users/${userId}/suspend`, {
      method: 'POST',
      data,
    }),

  deleteUser: (userId: string) =>
    request<any>(`/api/admin/users/${userId}/delete`, {
      method: 'POST',
    }),

  // Тик. 1797932025: сервер отдаёт { reports, pagination } — тип any, а не
  // any[], иначе у вызывающих data.reports сужается до never (tsc).
  getReports: (status?: string) => {
    const qs = new URLSearchParams();
    if (status) qs.set('status', status);
    const query = qs.toString();
    return request<any>(`/api/admin/reports${query ? `?${query}` : ''}`);
  },

  resolveReport: (reportId: string, data: { action: string; comment: string }) =>
    request<any>(`/api/admin/reports/${reportId}/resolve`, {
      method: 'POST',
      data,
    }),

  // Тик. 1797932025: сервер отдаёт { bans, pagination } — тип any.
  getBans: (type?: string) =>
    request<any>('/api/admin/bans', {
      method: 'GET',
      data: undefined,
    }),

  getAnnouncements: () =>
    request<any[]>('/api/admin/announcements'),

  createAnnouncement: (data: {
    title: string;
    content: string;
    targetAudience: string;
    activeFrom: string;
    activeUntil?: string;
  }) =>
    request<any>('/api/admin/announcements', {
      method: 'POST',
      data,
    }),

  getFeatureFlags: () =>
    request<any[]>('/api/admin/feature-flags'),

  toggleFeatureFlag: (flagId: string) =>
    request<any>(`/api/admin/feature-flags/${flagId}/toggle`, {
      method: 'POST',
    }),

  getMetrics: () =>
    request<any>('/api/admin/metrics'),

  getAuditLogs: (params?: { page?: number; limit?: number; adminId?: string }) => {
    const qs = new URLSearchParams();
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.adminId) qs.set('adminId', params.adminId);
    const query = qs.toString();
    return request<any>(`/api/admin/audit-logs${query ? `?${query}` : ''}`);
  },

  // Contacts
  getContacts: () =>
    request<any[]>('/api/users/contacts', {
      method: 'GET',
      data: undefined,
    }),

  addContact: (userId: string) =>
    request<{ success: boolean }>(`/api/users/contacts/${userId}`, {
      method: 'POST',
    }),

  removeContact: (userId: string) =>
    request<{ success: boolean }>(`/api/users/contacts/${userId}`, {
      method: 'DELETE',
    }),

  // Public profile
  getUserPublicProfile: (username: string) =>
    request<any>(`/api/users/${username}`, {
      method: 'GET',
      data: undefined,
    }),

  // Devices
  getMyDevices: () =>
    request<{ devices: any[] }>('/api/devices', {
      method: 'GET',
      data: undefined,
    }),

  removeDevice: (deviceId: string) =>
    request<{ success: boolean }>(`/api/devices/${deviceId}`, {
      method: 'DELETE',
    }),

  // Payments — двухрежимный модуль донатов (анонимный СБП / ЮKassa)
  getPaymentConfig: () =>
    request<any>('/api/payments/config'),

  createDonation: (data: { tierId?: string; amount: number; currency?: string }) =>
    request<any>('/api/payments/donate', {
      method: 'POST',
      data,
    }),

  getDonationTiers: () =>
    request<{ tiers: any[] }>('/api/payments/tiers'),

  getUserDonations: (params?: { page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const query = qs.toString();
    return request<any>(`/api/payments/me/donations${query ? `?${query}` : ''}`);
  },

  // Admin: payment config
  getAdminPaymentConfig: () =>
    request<{ config: any }>('/api/payments/admin/config'),

  updateAdminPaymentConfig: (data: any) =>
    request<any>('/api/payments/admin/config', {
      method: 'PUT',
      data,
    }),

  getAdminDonations: (params?: { page?: number; limit?: number; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.status) qs.set('status', params.status);
    const query = qs.toString();
    return request<any>(`/api/payments/admin/donations${query ? `?${query}` : ''}`);
  },

  confirmDonation: (donationId: string) =>
    request<any>(`/api/payments/admin/confirm/${donationId}`, {
      method: 'POST',
    }),

  // History (узел 05) — тикет №56
  getHistoryVersions: (params?: { status?: string; page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const query = qs.toString();
    return request<any>(`/api/history/versions${query ? `?${query}` : ''}`);
  },

  getHistoryVersion: (idOrVersion: string) =>
    request<any>(`/api/history/versions/${idOrVersion}`),

  getHistoryVersionNeighbors: (idOrVersion: string) =>
    request<any>(`/api/history/versions/${idOrVersion}/neighbors`),

  compareHistoryVersions: (v1: string, v2: string) =>
    request<any>(`/api/history/compare?v1=${encodeURIComponent(v1)}&v2=${encodeURIComponent(v2)}`),

  // Downloads (узел 06) — тикет №57
  getDownloads: () =>
    request<{ desktop: Record<string, any[]>; mobile: Record<string, any[]> }>(
      '/api/downloads'
    ),

  getDesktopPackages: () =>
    request<{ desktop: Record<string, any[]> }>('/api/downloads/desktop'),

  getDesktopPackagesByPlatform: (platform: string) =>
    request<{ platform: string; packages: any[] }>(
      `/api/downloads/desktop/${platform}`
    ),

  getPlatformDownloads: (platform: string) =>
    request<{ platform: string; packages: any[] }>(
      `/api/downloads/${platform}`
    ),

  getDownloadUrl: (id: string) =>
    request<{ id: string; url: string; version: string; checksum: string; size: string }>(
      `/api/downloads/${id}/url`
    ),

  recordDownload: (id: string) =>
    request<{ success: boolean; id: string }>(
      `/api/downloads/${id}/download`,
      { method: 'POST' }
    ),

  // Docs (узел 07) — тикет №58
  getDocsEndpoints: () =>
    request<{
      baseUrl: string;
      wsUrl: string;
      version: string;
      modules: any[];
      totalEndpoints: number;
    }>('/api/docs/endpoints'),

  getDocsEndpointDetail: (methodPath: string) =>
    request<any>(`/api/docs/endpoints/${encodeURIComponent(methodPath)}`),

  getDocsSpec: () =>
    request<any>('/api/docs/spec'),

  getDocsWebSocket: () =>
    request<{
      url: string;
      clientToServer: any[];
      serverToClient: any[];
    }>('/api/docs/ws'),

  getDocsErrors: () =>
    request<any[]>('/api/docs/errors'),

  getDocsQuickStart: () =>
    request<any[]>('/api/docs/quick-start'),

  // Specs (узел 10) — тикет №59
  getSpecs: () =>
    request<{
      totalNodes: number;
      totalScreens: number;
      nodes: any[];
    }>('/api/specs'),

  getSpec: (nodeId: string, screenId: string) =>
    request<any>(`/api/specs/${nodeId}/${screenId}`),

  // Blog Landing (узел 11) — тикет №60
  getBlogLandingFeatured: () =>
    request<{ posts: any[] }>('/api/blog-landing/featured'),

  getBlogLandingPosts: (params?: {
    page?: number;
    limit?: number;
    categoryId?: string;
    channelId?: string;
    sort?: 'recent' | 'popular';
  }) => {
    const qs = new URLSearchParams();
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.categoryId) qs.set('categoryId', params.categoryId);
    if (params?.channelId) qs.set('channelId', params.channelId);
    if (params?.sort) qs.set('sort', params.sort);
    const query = qs.toString();
    return request<{ posts: any[]; total: number; page: number; limit: number; hasMore: boolean }>(
      `/api/blog-landing/posts${query ? `?${query}` : ''}`
    );
  },

  getBlogLandingPost: (id: string) =>
    request<{ post: any; related: any[] }>(`/api/blog-landing/posts/${id}`),

  getBlogLandingCategories: () =>
    request<{ categories: any[] }>('/api/blog-landing/categories'),

  getBlogLandingChannels: () =>
    request<{ channels: any[] }>('/api/blog-landing/channels'),

  subscribeBlogNewsletter: (email: string) =>
    request<{ success: boolean; message: string }>('/api/blog-landing/subscribe', {
      method: 'POST',
      data: { email },
    }),

  searchBlogLanding: (params: { q: string; channelId?: string; page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    qs.set('q', params.q);
    if (params.channelId) qs.set('channelId', params.channelId);
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    return request<{ posts: any[]; total: number; page: number; limit: number; hasMore: boolean }>(
      `/api/blog-landing/search?${qs.toString()}`
    );
  },

  // Groups — missing methods
  createGroup: async (data: { name: string; description?: string; type: string; memberIds?: string[] }) => {
    const res = await request<any>('/api/chats', { method: 'POST', data: { ...data, type: 'group' } });
    logUserAction('chat_created');
    return res;
  },

  updateGroup: (chatId: string, data: { name?: string; description?: string; avatarUrl?: string }) =>
    request<any>(`/api/chats/${chatId}`, { method: 'PUT', data }),

  updateMemberRole: (chatId: string, userId: string, role: string) =>
    request<any>(`/api/chats/${chatId}/members/${userId}/role`, { method: 'PUT', data: { role } }),

  exportGroupSettings: (chatId: string) =>
    request<any>(`/api/chats/${chatId}/export`),

  // Chat settings (ticket 1796458062 G2): GET for any member,
  // PATCH requires owner/admin (chatService.updateChatSettings).
  getChatSettings: (chatId: string) =>
    request<any>(`/api/chats/${chatId}/settings`),

  updateChatSettings: (chatId: string, patch: Record<string, unknown>) =>
    request<any>(`/api/chats/${chatId}/settings`, { method: 'PATCH', data: patch }),

  deleteGroup: (chatId: string) =>
    request<any>(`/api/chats/${chatId}`, { method: 'DELETE' }),

  // Blocked users — missing methods
  unblockChannel: (channelId: string) =>
    request<any>(`/api/blocked/channels/${channelId}`, { method: 'DELETE' }),

  // Notification settings — missing methods
  updateNotificationSettings: (settings: Record<string, any>) =>
    request<any>('/api/users/me/notifications', { method: 'PUT', data: settings }),

  /**
   * Настройки уведомлений (тик. 1796458062 C1). PUT — partial-merge: сервер
   * берёт только известные ключи, остальное оставляет как было.
   */
  getNotificationPrefs: () =>
    request<{ prefs: Record<string, unknown> }>('/api/notifications/prefs'),

  updateNotificationPrefs: (patch: Record<string, unknown>) =>
    request<{ prefs: Record<string, unknown> }>('/api/notifications/prefs', {
      method: 'PUT',
      data: patch,
    }),

  /** Mute чата (тик. 1796458062 C4): пишет UserChat.muted на сервере. */
  setChatMuted: (chatId: string, muted: boolean) =>
    request<{ chatId: string; muted: boolean }>(`/api/chats/${chatId}/mute`, {
      method: 'PATCH',
      data: { muted },
    }),

  // Channels — missing method
  createChannel: (data: { name: string; description?: string; type: string; memberIds?: string[] }) =>
    request<any>('/api/chats', { method: 'POST', data: { ...data, type: 'channel' } }),

  getChannel: (chatId: string) =>
    request<any>(`/api/chats/${chatId}`),

  updateChannel: (chatId: string, data: { name?: string; description?: string; avatarUrl?: string }) =>
    request<any>(`/api/chats/${chatId}`, { method: 'PUT', data }),

  deleteChannel: (chatId: string) =>
    request<{ success: boolean }>(`/api/chats/${chatId}`, { method: 'DELETE' }),

  removeChannelAdmin: (chatId: string, adminId: string) =>
    request<{ success: boolean }>(`/api/chats/${chatId}/admins/${adminId}`, { method: 'DELETE' }),

  updateChannelAdminRole: (chatId: string, adminId: string, role: string) =>
    request<any>(`/api/chats/${chatId}/admins/${adminId}/role`, { method: 'PUT', data: { role } }),

  // Hiring — Application type extension
  // (interview field is handled via separate API endpoints)

  // ============================================================
  // Desktop-specific APIs (Archive, Devices, Reports, Calls)
  // ============================================================

  // Archive
  getArchived: (page?: number, limit?: number) =>
    request<any>(`/api/archive?page=${page || 1}&limit=${limit || 20}`),
  restoreArchivedChat: (chatId: string) =>
    request<any>(`/api/archive/${chatId}/restore`, { method: 'POST' }),
  deleteArchivedChat: (chatId: string) =>
    request<any>(`/api/archive/${chatId}`, { method: 'DELETE' }),
  archiveChat: (chatId: string) =>
    request<any>(`/api/archive/${chatId}`, { method: 'POST' }),

  // Accounts — мультиаккаунт (тик. 1792124252, макет accounts.html)
  getAccounts: () =>
    request<{ accounts: any[] }>('/api/accounts'),
  switchAccount: (userId: string) =>
    request<{ message: string; user: any }>('/api/accounts/switch', { method: 'POST', data: { userId } }),
  unlinkAccount: (userId: string) =>
    request<{ message: string }>(`/api/accounts/${userId}`, { method: 'DELETE' }),
  setAccountNotifications: (userId: string, enabled: boolean) =>
    request<{ pushEnabled: boolean }>(`/api/accounts/${userId}/notifications`, { method: 'PATCH', data: { enabled } }),

  // Devices
  // Тик. 1798490803 (вопрос 3а): GET /api/devices больше не заглушка — отдаёт
  // реальные строки devices + активные сессии (sessions) и признак текущего
  // устройства. Типы описаны здесь же, чтобы экран не гадал по `any`.
  getDevices: () =>
    request<{
      devices: DeviceListItem[];
      currentDeviceId: string | null;
    }>('/api/devices'),
  // Отзыв сессии: принимается id сессии, familyId сессии или id устройства
  // (тогда отзываются все его сессии). Сервер гасит access/refresh-токены
  // этой выдачи — следующий запрос с ними получает 401 token_revoked.
  endSession: (sessionId: string) =>
    request<{ message: string; revoked: number }>(`/api/devices/${sessionId}`, { method: 'DELETE' }),
  endAllSessions: () =>
    request<{ message: string; revoked: number }>('/api/devices/end-all', { method: 'POST' }),

  // Reports
  createReport: (data: { messageId?: string; reportedUserId?: string; reason: string; comment?: string; chatId?: string }) =>
    request<any>('/api/reports', { method: 'POST', data }),
  getUserReports: (page?: number, limit?: number) =>
    request<any>(`/api/reports?page=${page || 1}&limit=${limit || 20}`),

  // Calls
  getCallHistory: (filter?: string, page?: number, limit?: number) =>
    request<any>(`/api/calls?filter=${filter || 'all'}&page=${page || 1}&limit=${limit || 50}`),

  // Support — чат с техподдержкой (тикет 1790572800-01)
  getSupportChat: () =>
    request<any>('/api/support/chat'),

  sendSupportMessage: (text: string) =>
    request<any>('/api/support/chat', { method: 'POST', data: { text } }),

  getSupportStatus: () =>
    request<any>('/api/support/status'),

  // Support — админский контур (ответ В-33: страница в дашборде админки)
  getSupportTickets: (params?: { status?: string; page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const query = qs.toString();
    return request<any>(`/api/admin/support/tickets${query ? `?${query}` : ''}`);
  },

  getSupportTicket: (ticketId: string) =>
    request<any>(`/api/admin/support/tickets/${ticketId}`),

  replySupportTicket: (ticketId: string, text: string, isInternal = false) =>
    request<any>(`/api/admin/support/tickets/${ticketId}/reply`, {
      method: 'POST',
      data: { text, isInternal },
    }),

  // Отчёты о багах — админский контур (тик. 1796805236)
  getBugReports: (params?: { status?: string; page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const query = qs.toString();
    return request<any>(`/api/admin/bug-reports${query ? `?${query}` : ''}`);
  },

  getBugReport: (id: string) => request<any>(`/api/admin/bug-reports/${id}`),

  setBugReportStatus: (id: string, status: string) =>
    request<any>(`/api/admin/bug-reports/${id}`, { method: 'PATCH', data: { status } }),

  // Онбординг (тик. 1792160014)
  getOnboardingSteps: () =>
    request<any[]>('/api/onboarding/steps'),

  completeOnboarding: () =>
    request<any>('/api/users/me/onboarding', { method: 'PATCH' }),

  // Звонки (тик. 1792160015)
  startCall: async (calleeId: string, type: 'audio' | 'video' = 'audio') => {
    const res = await request<any>('/api/calls', { method: 'POST', data: { calleeId, type } });
    logUserAction('call_started');
    return res;
  },

  endCall: (callId: string) =>
    request<any>(`/api/calls/${callId}/end`, { method: 'POST' }),

  // Отмена звонка инициатором до ответа (тик. 1797603501 п.5, ответ 39)
  cancelCall: (callId: string) =>
    request<any>(`/api/calls/${callId}/cancel`, { method: 'POST' }),

  // Групповые звонки (тик. 1797603508, решения 37.1–37.6 от 19.12.2026)
  startGroupCall: (chatId: string, type: 'audio' | 'video' = 'audio', replaceActive = false) =>
    request<any>('/api/calls/group', { method: 'POST', data: { chatId, type, replaceActive } }),
  getActiveGroupCall: (chatId: string) =>
    request<any>(`/api/calls/group/active/${encodeURIComponent(chatId)}`),
  getGroupCall: (callId: string) =>
    request<any>(`/api/calls/group/${encodeURIComponent(callId)}`),
  joinGroupCall: (callId: string) =>
    request<any>(`/api/calls/group/${encodeURIComponent(callId)}/join`, { method: 'POST' }),
  leaveGroupCall: (callId: string) =>
    request<any>(`/api/calls/group/${encodeURIComponent(callId)}/leave`, { method: 'POST' }),
  muteGroupParticipant: (callId: string, userId: string, muted = true) =>
    request<any>(
      `/api/calls/group/${encodeURIComponent(callId)}/participants/${encodeURIComponent(userId)}/mute`,
      { method: 'POST', data: { muted } }
    ),
  endGroupCall: (callId: string) =>
    request<any>(`/api/calls/group/${encodeURIComponent(callId)}/end`, { method: 'POST' }),

  // Медиастек группового звонка (SFU mediasoup, тик. 1798282000).
  // Возможности роутера + активные потоки участников.
  getGroupCallMedia: (callId: string) =>
    request<any>(`/api/calls/group/${encodeURIComponent(callId)}/media`),
  // WebRTC-транспорт участника (send — публикация, recv — потребление).
  createGroupCallTransport: (callId: string, direction: 'send' | 'recv') =>
    request<any>(`/api/calls/group/${encodeURIComponent(callId)}/transports`, {
      method: 'POST',
      data: { direction },
    }),
  // DTLS-рукопожатие транспорта.
  connectGroupCallTransport: (
    callId: string,
    transportId: string,
    dtlsParameters: unknown
  ) =>
    request<any>(
      `/api/calls/group/${encodeURIComponent(callId)}/transports/${encodeURIComponent(transportId)}/connect`,
      { method: 'POST', data: { dtlsParameters } }
    ),
  // Опубликовать свой поток (микрофон/камера/демонстрация экрана).
  produceGroupCall: (
    callId: string,
    transportId: string,
    data: { kind: 'audio' | 'video'; rtpParameters: unknown; appData?: unknown }
  ) =>
    request<any>(
      `/api/calls/group/${encodeURIComponent(callId)}/transports/${encodeURIComponent(transportId)}/produce`,
      { method: 'POST', data }
    ),
  // Подписаться на поток участника.
  consumeGroupCall: (
    callId: string,
    transportId: string,
    data: { producerId: string; rtpCapabilities: unknown }
  ) =>
    request<any>(
      `/api/calls/group/${encodeURIComponent(callId)}/transports/${encodeURIComponent(transportId)}/consume`,
      { method: 'POST', data }
    ),
  // Возобновить потребление (трек примонтирован в DOM).
  resumeGroupCallConsumer: (callId: string, consumerId: string) =>
    request<any>(
      `/api/calls/group/${encodeURIComponent(callId)}/consumers/${encodeURIComponent(consumerId)}/resume`,
      { method: 'POST' }
    ),
  // Закрыть свой producer.
  closeGroupCallProducer: (callId: string, producerId: string) =>
    request<any>(
      `/api/calls/group/${encodeURIComponent(callId)}/producers/${encodeURIComponent(producerId)}/close`,
      { method: 'POST' }
    ),

  // История звонков (тик. 1797603507): сервер отдаёт { calls, pagination }
  getCalls: (filter = 'all', page = 1, limit = 50) =>
    request<any>(`/api/calls?filter=${encodeURIComponent(filter)}&page=${page}&limit=${limit}`),

  // Приглашения (тик. 1792160016, 1795270823)
  getInvites: () =>
    request<any[]>('/api/invites'),

  // Публичный предпросмотр приглашения по коду (без авторизации)
  previewInvite: (code: string) =>
    request<any>(`/api/invites/preview/${encodeURIComponent(code)}`),

  // Принятие приглашения по коду (авторизованный пользователь)
  acceptInviteByCode: (code: string) =>
    request<any>(`/api/invites/accept/${encodeURIComponent(code)}`, { method: 'POST' }),

  createInvite: (data: {
    chatId: string;
    groupIds?: string[];
    addToContacts?: boolean;
    message?: string;
    ttlType?: string;
    maxUses?: number | null;
    expiresAt?: number | null;
    /** Настройки QR-оформления (тик. 1798208484) */
    qrSettings?: InviteQrSettings | null;
  }) =>
    request<any>('/api/invites', { method: 'POST', data }),

  // Обновление приглашения: настройки QR (тик. 1798208484)
  updateInvite: (inviteId: string, data: { qrSettings?: InviteQrSettings | null }) =>
    request<any>(`/api/invites/${encodeURIComponent(inviteId)}`, { method: 'PATCH', data }),

  deleteInvite: (inviteId: string) =>
    request<any>(`/api/invites/${inviteId}`, { method: 'DELETE' }),

  // «Я присоединил к Balloo» — рефералы (тик. 1795270823)
  getReferrals: () =>
    request<{ total: number; referrals: any[] }>('/api/invites/referrals'),

  // Боты (тик. 1792160017)
  // Тик. 1798401132 (шаг 3): groupId обязателен — бот = группа, привязка 1:1.
  // Сервер: 403 (не owner/admin группы), 409 (бот к группе уже привязан),
  // 400 (нет name/groupId или direct-чат). Токен — только в ответе 201.
  getBots: () =>
    request<any[]>('/api/bots'),

  createBot: (data: { name: string; description?: string; webhookUrl?: string; groupId: string }) =>
    request<any>('/api/bots', { method: 'POST', data }),

  deleteBot: (botId: string) =>
    request<any>(`/api/bots/${botId}`, { method: 'DELETE' }),

  // Группы контактов (тик. 1794850879)
  getContactGroups: () =>
    request<any[]>('/api/users/contact-groups'),

  createContactGroup: (data: { name: string; emoji?: string; description?: string; memberIds?: string[] }) =>
    request<any>('/api/users/contact-groups', { method: 'POST', data }),

  updateContactGroup: (groupId: string, data: { name?: string; emoji?: string; description?: string }) =>
    request<any>(`/api/users/contact-groups/${groupId}`, { method: 'PATCH', data }),

  deleteContactGroup: (groupId: string) =>
    request<any>(`/api/users/contact-groups/${groupId}`, { method: 'DELETE' }),

  addMemberToGroup: (groupId: string, memberId: string) =>
    request<any>(`/api/users/contact-groups/${groupId}/members`, { method: 'POST', data: { memberId } }),

  removeMemberFromGroup: (groupId: string, memberId: string) =>
    request<any>(`/api/users/contact-groups/${groupId}/members/${memberId}`, { method: 'DELETE' }),

  // Устройства (тик. 1792160018) — getDevices уже есть выше
  renameDevice: (deviceId: string, name: string) =>
    request<any>(`/api/devices/${deviceId}`, { method: 'PATCH', data: { name } }),

  stopSession: (sessionId: string) =>
    request<any>(`/api/devices/${sessionId}`, { method: 'DELETE' }),

  stopAllOtherSessions: () =>
    request<any>('/api/devices/end-all', { method: 'POST' }),

  // Вложения чата (тик. 1792160019)
  getChatAttachments: (chatId: string, type: string, query?: string) =>
    request<any[]>(`/api/chats/${chatId}/attachments?type=${type}${query ? `&q=${encodeURIComponent(query)}` : ''}`),

  // Жалобы (тик. 1792160020) — createReport уже есть выше

  // Донаты (тик. 1792160021)
  // Сервер отвечает { donations: [...], total, page, limit }
  // (packages/server/src/services/paymentService.ts:473)
  getMyDonations: () =>
    request<{ donations: any[]; total: number; page: number; limit: number }>('/api/payments/me/donations'),

  // Сервер: packages/server/src/routes/users.ts:86 — путь /api/users/me/subscriptions,
  // ответ обёрнут в { subscriptions: [...] }
  getMySubscriptions: () =>
    request<{ subscriptions: any[] }>('/api/users/me/subscriptions'),

  // Редактор сообщения (тик. 1792160022) — updateMessage/deleteMessage уже есть выше
  getMessageHistory: (messageId: string) =>
    request<any[]>(`/api/messages/${messageId}/history`),

  // Уведомления (тик. 1795677854): список + отметка прочтения.
  // Ответ: { items: Notification[], unread: number }
  getNotifications: (limit = 30) =>
    request<{
      items: Array<{
        id: string;
        type: string;
        preview: string;
        isRead: boolean;
        payload: any;
        createdAt: number;
      }>;
      unread: number;
    }>(`/api/notifications?limit=${limit}`),
  readNotification: (id: string) =>
    request<{ success: boolean }>(`/api/notifications/${id}/read`, { method: 'POST' }),

  // Реакции чата/канала (тик. 1797324754): набор для пикера и управление
  // набором (право reactions.manage; owner — всегда).
  getChatReactions: (chatId: string) =>
    request<ChatReactionsResponse>(`/api/chats/${chatId}/reactions`),
  addChatReaction: (chatId: string, emoji: string) =>
    request<ChatReactionItem>(`/api/chats/${chatId}/reactions`, {
      method: 'POST',
      data: { emoji },
    }),
  deleteChatReaction: (chatId: string, reactionId: string) =>
    request<{ emoji: string }>(`/api/chats/${chatId}/reactions/${reactionId}`, {
      method: 'DELETE',
    }),
  getChatReactionStats: (chatId: string, period: ReactionPeriod = 'day') =>
    request<{ period: ReactionPeriod; items: ReactionStatItem[] }>(
      `/api/chats/${chatId}/reactions/stats?period=${period}`
    ),
  getChatReactionAdmins: (chatId: string) =>
    request<{ admins: ChatReactionAdmin[]; modules: string[] }>(
      `/api/chats/${chatId}/reactions/admins`
    ),
  setChatReactionAdminPermissions: (chatId: string, userId: string, permissions: string[]) =>
    request<{ chatId: string; userId: string; permissions: string[] }>(
      `/api/chats/${chatId}/reactions/admins/${userId}`,
      { method: 'PUT', data: { permissions } }
    ),

  // Баны и обжалование (тик. 1797663656, C-3). Контракт — mockups/shared/ban-appeal.md §API
  // и mockups/shared/error-555.md §API; DTO — @balloo/shared (BanStatusDto / BanAppealStatusDto).
  // Серверная часть реализована: packages/server/src/routes/bans.ts (GET /me,
  // GET /appeal/status, POST /appeal); при отсутствии бана/апелляции сервер
  // возвращает { ban: null } / { appeal: null } — экраны не показывают выдуманных данных.
  getMyBan: () => request<BanStatusDto | { ban: BanStatusDto } | null>('/api/bans/me'),

  getBanAppealStatus: () =>
    request<BanAppealStatusDto | { appeal: BanAppealStatusDto } | null>('/api/bans/appeal/status'),

  submitBanAppeal: (text: string) =>
    request<BanAppealStatusDto>('/api/bans/appeal', {
      method: 'POST',
      data: { text },
    }),
};

// Реакции (тик. 1797324754)
export type ReactionPeriod = 'day' | 'week' | 'month' | 'year' | 'all';

export interface ChatReactionItem {
  id: string;
  emoji: string;
  position: number;
  usageCount: number;
}

export interface ChatReactionsResponse {
  source: 'chat' | 'global';
  emojis: ChatReactionItem[];
  canManage: boolean;
  myPermissions: string[];
  myRole: string;
}

export interface ReactionStatItem {
  emoji: string;
  count: number;
  growth: number;
}

export interface ChatReactionAdmin {
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  role: string;
  permissions: string[];
}
