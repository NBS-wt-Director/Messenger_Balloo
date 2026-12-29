// API Service — Mobile HTTP client
// Uses fetch with JWT token management adapted for React Native

import AsyncStorage from '@react-native-async-storage/async-storage';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3100';

// ============================================================
// Хранение токенов (мобильные клиенты: Bearer-заголовок + AsyncStorage)
// ============================================================

export async function saveAuthTokens(tokens: AuthTokens): Promise<void> {
  await AsyncStorage.setItem('balloo-accessToken', tokens.accessToken);
  await AsyncStorage.setItem('balloo-refreshToken', tokens.refreshToken);
}

export async function clearAuthTokens(): Promise<void> {
  await AsyncStorage.multiRemove([
    'balloo-accessToken',
    'balloo-refreshToken',
  ]);
}

export async function getAccessToken(): Promise<string | null> {
  return AsyncStorage.getItem('balloo-accessToken');
}

interface ApiOptions extends RequestInit {
  data?: unknown;
}

async function request<T>(
  endpoint: string,
  options: ApiOptions = {}
): Promise<T> {
  const { data, headers: customHeaders, ...rest } = options;

  const token = await AsyncStorage.getItem('balloo-accessToken');
  const refreshToken = await AsyncStorage.getItem('balloo-refreshToken');

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(customHeaders as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const config: RequestInit = {
    ...rest,
    headers,
  };

  if (data) {
    config.body = JSON.stringify(data);
  }

  let response = await fetch(`${API_BASE}${endpoint}`, config);

  // If 401, try refresh token (mobile clients: tokens returned in body)
  if (response.status === 401 && refreshToken) {
    try {
      const refreshResponse = await fetch(`${API_BASE}/api/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${refreshToken}`,
        },
        body: JSON.stringify({ client: 'mobile' }),
      });

      if (refreshResponse.ok) {
        const refreshed = await refreshResponse.json();
        const { accessToken, refreshToken: newRefresh } = refreshed.tokens || {};
        if (accessToken && newRefresh) {
          await AsyncStorage.setItem('balloo-accessToken', accessToken);
          await AsyncStorage.setItem('balloo-refreshToken', newRefresh);

          // Retry original request with new token
          headers['Authorization'] = `Bearer ${accessToken}`;
          response = await fetch(`${API_BASE}${endpoint}`, {
            ...rest,
            headers,
            body: data ? JSON.stringify(data) : undefined,
          });
        }
      }
    } catch {
      // Refresh failed — clear tokens
      await AsyncStorage.multiRemove([
        'balloo-accessToken',
        'balloo-refreshToken',
      ]);
    }
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({
      message: response.statusText,
    }));
    throw new Error(error.message || 'API Error');
  }

  return response.json();
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResponse {
  user: any;
  // Токены возвращаются в body только для мобильных клиентов (deviceInfo.type=mobile)
  tokens?: AuthTokens;
  needs2FA?: boolean;
}

export const api = {
  // Auth
  // deviceInfo.type должен совпадать с Prisma-enum DeviceType: web | desktop | android | ios
  login: (email: string, password: string) =>
    request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      data: { email, password, deviceInfo: { type: 'android', name: 'Android' } },
    }),

  register: (data: {
    email: string;
    password: string;
    username: string;
    displayName?: string;
  }) =>
    request<AuthResponse>('/api/auth/register', {
      method: 'POST',
      data: { ...data, deviceInfo: { type: 'android', name: 'Android' } },
    }),

  // Верификация 2FA после логина (needs2FA=true)
  verify2FALogin: (email: string, code: string) =>
    request<AuthResponse>('/api/auth/2fa/verify', {
      method: 'POST',
      data: { email, code, deviceInfo: { type: 'android', name: 'Android' } },
    }),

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

  resetPassword: (token: string, password: string) =>
    request<{ success: boolean }>('/api/auth/reset-password', {
      method: 'POST',
      data: { token, password },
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

  logout: () =>
    request<{ success: boolean }>('/api/auth/logout', { method: 'POST' }),

  getMe: () => request<any>('/api/users/me'),

  updateMe: (data: Partial<any>) =>
    request<any>('/api/users/me', { method: 'PUT', data }),

  // 2FA
  enable2FA: () =>
    request<{ qrCode: string; secret: string; backupCodes: string[] }>(
      '/api/auth/2fa/enable',
      { method: 'POST' }
    ),

  verify2FA: (code: string) =>
    request<{ success: boolean; backupCodes?: string[] }>(
      '/api/auth/2fa/verify',
      { method: 'POST', data: { code } }
    ),

  disable2FA: (password: string) =>
    request<{ success: boolean }>('/api/auth/2fa/disable', {
      method: 'POST',
      data: { password },
    }),

  // ============================================================
  // 2FA из настроек (тик. 1797663659, G-6).
  // Сервер (packages/server/src/routes/auth.ts:103-109) умеет:
  //   POST /api/auth/2fa/enable        → { secret, qrCodeUrl, backupCodes }
  //   POST /api/auth/2fa/verify-enable → { enabled: true }
  //   POST /api/auth/2fa/disable       → { message }
  // Статуса «включено ли» отдельным эндпоинтом нет — он приходит только в
  // выгрузке данных GET /api/users/me/export → twoFactor[].enabled.
  // ============================================================

  verify2FAEnable: (code: string) =>
    request<{ enabled: boolean }>('/api/auth/2fa/verify-enable', {
      method: 'POST',
      data: { code },
    }),

  getMyExport: () => request<any>('/api/users/me/export'),

  // Users
  searchUsers: (query: string) =>
    request<any[]>('/api/users/search', { method: 'GET' }),

  blockUser: (userId: string) =>
    request<{ success: boolean }>(`/api/users/${userId}/block`, {
      method: 'POST',
    }),

  unblockUser: (userId: string) =>
    request<{ success: boolean }>(`/api/users/${userId}/block`, {
      method: 'DELETE',
    }),

  getBlockedUsers: () => request<{ blocked: any[] }>('/api/users/me/blocked'),

  // Chats
  // Сервер возвращает { chats: [...], pagination } — тип any, маппинг на клиенте
  getChats: (cursor?: string, limit = 50) =>
    request<any>('/api/chats', { method: 'GET' }),

  createChat: (data: { type: string; name: string; description?: string }) =>
    request<any>('/api/chats', { method: 'POST', data }),

  getChatInfo: (chatId: string) => request<any>(`/api/chats/${chatId}`),

  updateChat: (chatId: string, data: any) =>
    request<any>(`/api/chats/${chatId}`, { method: 'PUT', data }),

  deleteChat: (chatId: string) =>
    request<{ success: boolean }>(`/api/chats/${chatId}`, { method: 'DELETE' }),

  addMember: (chatId: string, userId: string, role?: string) =>
    request<any>(`/api/chats/${chatId}/members`, {
      method: 'POST',
      data: { userId, role },
    }),

  removeMember: (chatId: string, userId: string) =>
    request<{ success: boolean }>(`/api/chats/${chatId}/members/${userId}`, {
      method: 'DELETE',
    }),

  joinByInvite: (code: string) =>
    request<any>(`/api/chats/invite/${code}`, { method: 'POST' }),

  createInviteLink: (chatId: string, maxUses?: number, expiresAt?: string) =>
    request<any>(`/api/chats/${chatId}/invite`, {
      method: 'POST',
      data: { maxUses, expiresAt },
    }),

  leaveChat: (chatId: string) =>
    request<{ success: boolean }>(`/api/chats/${chatId}/leave`, {
      method: 'POST',
    }),

  // Messages
  // Сервер возвращает { messages: [...], pagination } — тип any, маппинг на клиенте
  getMessages: (chatId: string, cursor?: string, limit = 50) =>
    request<any>(`/api/chats/${chatId}/messages`, { method: 'GET' }),

  sendMessage: (
    chatId: string,
    data: { type: string; content: string; replyToId?: string; attachments?: any[] }
  ) =>
    request<any>(`/api/chats/${chatId}/messages`, { method: 'POST', data }),

  updateMessage: (messageId: string, content: string) =>
    request<any>(`/api/messages/${messageId}`, {
      method: 'PUT',
      data: { content },
    }),

  deleteMessage: (messageId: string) =>
    request<{ success: boolean }>(`/api/messages/${messageId}`, {
      method: 'DELETE',
    }),

  reactToMessage: (messageId: string, emoji: string) =>
    request<any>(`/api/messages/${messageId}/reactions`, {
      method: 'POST',
      data: { emoji },
    }),

  getMessageReadStatus: (messageId: string) =>
    request<any>(`/api/messages/${messageId}/read`),

  // Upload
  uploadAvatar: (file: any) => {
    const formData = new FormData();
    formData.append('file', file);
    return request<any>('/api/upload/avatar', {
      method: 'POST',
      body: formData,
      headers: {},
    });
  },

  uploadFile: (file: any) => {
    const formData = new FormData();
    formData.append('file', file);
    return request<any>('/api/upload/file', {
      method: 'POST',
      body: formData,
      headers: {},
    });
  },

  // Stories
  createStory: (media: any, type: string) => {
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
    request<any[]>('/api/stories', { method: 'GET' }),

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
  createPoll: (
    chatId: string,
    data: {
      question: string;
      options: string[];
      allowsMultiple: boolean;
      expiresAt?: string;
    }
  ) =>
    request<any>(`/api/polls/chats/${chatId}`, { method: 'POST', data }),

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
  getBlogPosts: (cursor?: string, limit = 20) =>
    request<any[]>('/api/blog/posts', { method: 'GET' }),

  getBlogPost: (postId: string) => request<any>(`/api/blog/posts/${postId}`),

  createBlogPost: (data: {
    title: string;
    content: string;
    channelId?: string;
    categoryId?: string;
  }) => request<any>('/api/blog/posts', { method: 'POST', data }),

  updateBlogPost: (postId: string, data: any) =>
    request<any>(`/api/blog/posts/${postId}`, { method: 'PUT', data }),

  deleteBlogPost: (postId: string) =>
    request<{ success: boolean }>(`/api/blog/posts/${postId}`, {
      method: 'DELETE',
    }),

  getBlogChannels: () => request<any[]>('/api/blog/channels'),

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
    request<any[]>('/api/knowledge/pages', { method: 'GET' }),

  getKnowledgePage: (pageId: string) =>
    request<any>(`/api/knowledge/pages/${pageId}`),

  createKnowledgePage: (data: {
    title: string;
    content: string;
    categoryId: string;
  }) => request<any>('/api/knowledge/pages', { method: 'POST', data }),

  updateKnowledgePage: (pageId: string, data: any) =>
    request<any>(`/api/knowledge/pages/${pageId}`, { method: 'PUT', data }),

  deleteKnowledgePage: (pageId: string) =>
    request<{ success: boolean }>(`/api/knowledge/pages/${pageId}`, {
      method: 'DELETE',
    }),

  getKnowledgeCategories: () => request<any[]>('/api/knowledge/categories'),

  // Hiring
  getVacancies: (departmentId?: string) =>
    request<any[]>('/api/hiring/vacancies', { method: 'GET' }),

  getVacancy: (vacancyId: string) =>
    request<any>(`/api/hiring/vacancies/${vacancyId}`),

  applyVacancy: (
    vacancyId: string,
    data: { coverLetter: string; resumeUrl: string }
  ) =>
    request<any>(`/api/hiring/vacancies/${vacancyId}/apply`, {
      method: 'POST',
      data,
    }),

  getMyApplications: () => request<any[]>('/api/hiring/applications/me'),

  getDepartments: () => request<any[]>('/api/hiring/departments'),

  // Admin
  getAdminUsers: (params?: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
  }) => request<any>('/api/admin/users', { method: 'GET' }),

  banUser: (userId: string, data: { reason: string; expiresAt?: string }) =>
    request<any>(`/api/admin/users/${userId}/ban`, {
      method: 'POST',
      data,
    }),

  unbanUser: (userId: string) =>
    request<any>(`/api/admin/users/${userId}/unban`, { method: 'POST' }),

  getReports: (status?: string) =>
    request<any[]>('/api/admin/reports', { method: 'GET' }),

  resolveReport: (reportId: string, data: { action: string; comment: string }) =>
    request<any>(`/api/admin/reports/${reportId}/resolve`, {
      method: 'POST',
      data,
    }),

  getBans: (type?: string) =>
    request<any[]>('/api/admin/bans', { method: 'GET' }),

  getAnnouncements: () => request<any[]>('/api/admin/announcements'),

  createAnnouncement: (data: {
    title: string;
    content: string;
    targetAudience: string;
    activeFrom: string;
    activeUntil?: string;
  }) => request<any>('/api/admin/announcements', { method: 'POST', data }),

  getFeatureFlags: () => request<any[]>('/api/admin/feature-flags'),

  toggleFeatureFlag: (flagId: string) =>
    request<any>(`/api/admin/feature-flags/${flagId}/toggle`, {
      method: 'POST',
    }),

  getMetrics: () => request<any>('/api/admin/metrics'),

  getAuditLogs: (params?: {
    page?: number;
    limit?: number;
    adminId?: string;
  }) => request<any>('/api/admin/audit-logs', { method: 'GET' }),

  // Contacts
  getContacts: () => request<any[]>('/api/users/contacts'),

  addContact: (userId: string) =>
    request<{ success: boolean }>(`/api/users/contacts/${userId}`, {
      method: 'POST',
    }),

  removeContact: (userId: string) =>
    request<{ success: boolean }>(`/api/users/contacts/${userId}`, {
      method: 'DELETE',
    }),

  getUserPublicProfile: (username: string) =>
    request<any>(`/api/users/${username}`, { method: 'GET' }),

  // GET /api/devices — реальный список устройств аккаунта (тик. 1798490803).
  // Раньше это была серверная заглушка (одно «Текущее устройство»), теперь
  // deviceService отдаёт строки devices + активные сессии из sessions.
  // GET /api/auth/devices — тот же список (алиас маршрута auth).
  getMyDevices: () => request<{ devices: any[]; currentDeviceId: string | null }>('/api/devices'),

  // Реальный список устройств аккаунта (все платформы: web/desktop/android/ios)
  getAuthDevices: () => request<{ devices: any[]; currentDeviceId: string | null }>('/api/auth/devices'),

  // Отзыв сессии устройства. DELETE /api/devices/:id принимает id сессии,
  // familyId сессии или id устройства; сервер гасит access/refresh-токены
  // этой выдачи (отзыв по familyId в Redis + revoked у refresh-токенов в БД).
  revokeDeviceSession: (deviceId: string) =>
    request<{ message: string; revoked: number }>(`/api/devices/${deviceId}`, {
      method: 'DELETE',
    }),

  // (устаревшее имя, оставлено для совместимости вызовов) — отзыв через
  // реальный эндпоинт /api/devices/:id вместо /api/auth/devices/:id
  revokeAuthDevice: (deviceId: string) =>
    request<{ message: string; revoked: number }>(`/api/auth/devices/${deviceId}`, {
      method: 'DELETE',
    }),

  // Переименование устройства (PATCH /api/devices/:id, deviceController.ts:193)
  renameDevice: (deviceId: string, name: string) =>
    request<any>(`/api/devices/${deviceId}`, { method: 'PATCH', data: { name } }),

  removeDevice: (deviceId: string) =>
    request<{ success: boolean }>(`/api/devices/${deviceId}`, {
      method: 'DELETE',
    }),

  getDonationTiers: () => request<any[]>('/api/payments/tiers'),

  registerPushToken: (data: { deviceId: string; platform: 'android' | 'ios'; token: string }) =>
    request<{ message: string }>('/api/devices/push-token', { method: 'POST', data }),

  // ============================================================
  // Channels (мессенджер-каналы)
  // ============================================================

  getChannel: (channelId: string) =>
    request<any>(`/api/channels/${channelId}`, { method: 'GET' }),

  subscribeToChannel: (channelId: string) =>
    request<any>(`/api/channels/${channelId}/subscribe`, {
      method: 'POST',
    }),

  unsubscribeFromChannel: (channelId: string) =>
    request<any>(`/api/channels/${channelId}/unsubscribe`, {
      method: 'POST',
    }),

  // ============================================================
  // Search (глобальный поиск)
  // ============================================================

  globalSearch: (query: string, filters?: {
    chats?: boolean;
    contacts?: boolean;
    messages?: boolean;
    channels?: boolean;
  }) =>
    request<any>('/api/search', {
      method: 'GET',
      data: { q: query, ...filters },
    }),

  // ============================================================
  // Stories (расширенная лента)
  // ============================================================

  getStoriesFeed: () =>
    request<any[]>('/api/stories/feed', { method: 'GET' }),

  getStoryDetail: (storyId: string) =>
    request<any>(`/api/stories/${storyId}`, { method: 'GET' }),

  markStoryViewed: (storyId: string) =>
    request<{ success: boolean }>(`/api/stories/${storyId}/view`, {
      method: 'POST',
    }),

  // ============================================================
  // Calls (история звонков)
  // ============================================================

  getCallHistory: (filter?: string, page?: number, limit?: number) =>
    request<any>(`/api/calls?filter=${filter || 'all'}&page=${page || 1}&limit=${limit || 50}`, {
      method: 'GET',
    }),

  // ============================================================
  // Device pairing (QR / код)
  // ============================================================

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

  // Подтверждение входа с авторизованного устройства (тик. 1792311338):
  // POST /api/devices/pair/confirm, тело { token, deviceType, deviceName }
  confirmPair: (token: string, deviceType?: string, deviceName?: string) =>
    request<{ message: string; deviceId: string }>('/api/devices/pair/confirm', {
      method: 'POST',
      data: { token, deviceType, deviceName },
    }),

  // ============================================================
  // Payments / Donations
  // ============================================================

  getPaymentConfig: () =>
    request<any>('/api/payments/config'),

  createDonation: (data: { tierId?: string; amount: number; currency?: string }) =>
    request<any>('/api/payments/donate', {
      method: 'POST',
      data,
    }),

  // ============================================================
  // Chat Attachments (вложения чата)
  // ============================================================

  getChatAttachments: (chatId: string, type: string, query?: string) =>
    request<any[]>(`/api/chats/${chatId}/attachments?type=${type}${query ? `&q=${encodeURIComponent(query)}` : ''}`),

  // ============================================================
  // Archive (архив чатов) — packages/server/src/routes/archive.ts
  // ============================================================

  getArchived: (page?: number, limit?: number) =>
    request<any>(`/api/archive?page=${page || 1}&limit=${limit || 20}`),

  restoreArchivedChat: (chatId: string) =>
    request<any>(`/api/archive/${chatId}/restore`, { method: 'POST' }),

  deleteArchivedChat: (chatId: string) =>
    request<any>(`/api/archive/${chatId}`, { method: 'DELETE' }),

  archiveChat: (chatId: string) =>
    request<any>(`/api/archive/${chatId}`, { method: 'POST' }),

  // ============================================================
  // Reports (жалобы)
  // ============================================================

  createReport: (data: { messageId?: string; reportedUserId?: string; reason: string; comment?: string; chatId?: string }) =>
    request<any>('/api/reports', { method: 'POST', data }),

  // ============================================================
  // My Donations (история донатов)
  // ============================================================

  // GET /api/payments/me/donations — { donations: [...], total, page, limit }
  getMyDonations: () =>
    request<{ donations: any[]; total: number; page: number; limit: number }>('/api/payments/me/donations'),
};