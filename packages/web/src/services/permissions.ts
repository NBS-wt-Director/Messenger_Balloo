// Права браузера/PWA (тик. 1798105300, решение владельца 24.12.2026,
// РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §35).
//
// ПРАВИЛО (зафиксировано владельцем):
//   1. При каждом запуске приложения проверяем все права из WEB_PERMISSIONS;
//      если какого-то не хватает — предлагаем выдать (запрос — по жесту).
//   2. При запуске функции, требующей конкретного права (микрофон, камера,
//      геолокация, буфер обмена, уведомления), запрашиваем это право, если
//      оно ещё не предоставлено (ensurePermission).
//   3. Список прав расширяемый: добавил право — обнови WEB_PERMISSIONS и
//      раздел «Права» в docs/05-frontend-spec.md.
//
// Если право уже запрещено (`denied`), браузер повторно не спросит —
// показываем инструкцию «Разрешить в настройках сайта».

import { usePermissionRequestStore } from '@/store/permissionRequestStore';

export type WebPermissionName =
  | 'notifications'
  | 'microphone'
  | 'camera'
  | 'geolocation'
  | 'clipboard-read';

export interface WebPermission {
  name: WebPermissionName;
  label: string;
  /** Что даёт право — для понятной модалки. */
  purpose: string;
}

// Единый список прав (расширять здесь + docs/05-frontend-spec.md).
export const WEB_PERMISSIONS: WebPermission[] = [
  { name: 'notifications', label: 'Уведомления', purpose: 'Новые сообщения, звонки и упоминания' },
  { name: 'microphone', label: 'Микрофон', purpose: 'Голосовые сообщения и звонки' },
  { name: 'camera', label: 'Камера', purpose: 'Видеозвонки и сканирование QR' },
  { name: 'geolocation', label: 'Геолокация', purpose: 'Офисы и функции по местоположению' },
  { name: 'clipboard-read', label: 'Буфер обмена', purpose: 'Вставка текста и файлов из буфера' },
];

export type PermissionState =
  | 'granted'
  | 'denied'
  | 'prompt'
  | 'busy'
  | 'unsupported';

const hasPermissionsApi = (): boolean =>
  typeof navigator !== 'undefined' && !!navigator.permissions?.query;

/** Текущее состояние права без запроса пользователю. */
export async function queryPermission(name: WebPermissionName): Promise<PermissionState> {
  if (name === 'notifications') {
    if (typeof Notification === 'undefined') return 'unsupported';
    if (Notification.permission === 'granted') return 'granted';
    if (Notification.permission === 'denied') return 'denied';
    return 'prompt';
  }
  if (!hasPermissionsApi()) return 'unsupported';
  try {
    const res = await navigator.permissions.query({ name: name as PermissionName });
    return res.state as PermissionState;
  } catch {
    return 'unsupported';
  }
}

/** Запрос права — должен вызываться из жеста пользователя (клик/тап). */
export async function requestPermission(name: WebPermissionName): Promise<PermissionState> {
  try {
    if (name === 'notifications') {
      if (typeof Notification === 'undefined') return 'unsupported';
      if (Notification.permission === 'granted') return 'granted';
      if (Notification.permission === 'denied') return 'denied';
      const res = await Notification.requestPermission();
      return res as PermissionState;
    }
    if (name === 'microphone' || name === 'camera') {
      if (!navigator.mediaDevices?.getUserMedia) return 'unsupported';
      const constraints: MediaStreamConstraints =
        name === 'microphone' ? { audio: true } : { video: true };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      stream.getTracks().forEach((t) => t.stop());
      return 'granted';
    }
    if (name === 'geolocation') {
      if (!navigator.geolocation) return 'unsupported';
      return await new Promise<PermissionState>((resolve) => {
        navigator.geolocation.getCurrentPosition(
          () => resolve('granted'),
          (err) => resolve(err.code === 1 ? 'denied' : 'prompt'),
          { timeout: 10000 }
        );
      });
    }
    if (name === 'clipboard-read') {
      if (!navigator.clipboard?.readText) return 'unsupported';
      await navigator.clipboard.readText();
      return 'granted';
    }
    return 'unsupported';
  } catch (err: any) {
    // Тик. 1798197418: занятое устройство — НЕ «запрещено». На мобильном
    // повторное открытие камеры/микрофона (их держит другое приложение или
    // предыдущая сессия) даёт NotReadableError/TrackStartError; раньше это
    // классифицировалось как 'denied' и пользователь видел «Запрещено в
    // браузере» вместо «устройство занято».
    if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') return 'denied';
    if (
      err?.name === 'NotReadableError' ||
      err?.name === 'TrackStartError' ||
      err?.name === 'OverconstrainedError'
    ) {
      return 'busy';
    }
    if (err?.name === 'NotFoundError' || err?.name === 'NotSupportedError') return 'unsupported';
    return 'denied';
  }
}

/**
 * Правило «при запуске функции, требующей права»: убедиться, что право
 * выдано; если нет — запросить (из жеста/действия пользователя).
 */
export async function ensurePermission(name: WebPermissionName): Promise<PermissionState> {
  const state = await queryPermission(name);
  if (state === 'granted' || state === 'unsupported') return state;
  if (state === 'denied') return 'denied';
  return requestPermission(name);
}

/**
 * Человекочитаемая причина, почему право не выдано (тик. 1798197418).
 * Для занятого устройства текст объясняет, что делать, а не отправляет
 * проверять настройки сайта.
 */
export function permissionFailureMessage(
  name: WebPermissionName,
  state: PermissionState
): string | null {
  const label = name === 'microphone' ? 'микрофон' : name === 'camera' ? 'камера' : name;
  if (state === 'granted') return null;
  if (state === 'busy') {
    return `${label} занят другим приложением или устройством. Закройте его и повторите.`;
  }
  if (state === 'denied') {
    return `Доступ к ${label} запрещён. Разрешите его в настройках сайта (значок слева от адреса).`;
  }
  if (state === 'unsupported') {
    return `Браузер не поддерживает запрос права (${label}).`;
  }
  return null;
}

/** Проверка всех прав при запуске приложения. */
export async function checkAllPermissions(): Promise<
  Array<{ permission: WebPermission; state: PermissionState }>
> {
  return Promise.all(
    WEB_PERMISSIONS.map(async (permission) => ({
      permission,
      state: await queryPermission(permission.name),
    }))
  );
}

/**
 * Открыть общую форму прав (тик. 1798208484). Вызывается функцией, которой
 * при запуске не хватает права; недостающее право выделяется рамкой.
 * Форму рисует <PermissionRequestModal /> (смонтирована в App.tsx).
 */
export function openPermissionRequest(names?: WebPermissionName[]): void {
  usePermissionRequestStore.getState().openRequest(names ?? []);
}

/**
 * Проверка прав перед запуском функции (тик. 1798208484). Если чего-то не
 * хватает (prompt/denied/busy) — открывает общую форму с недостающими правами
 * (они выделяются рамкой) и возвращает false; иначе true.
 */
export async function ensurePermissionsOrForm(
  names: WebPermissionName[]
): Promise<boolean> {
  const missing: WebPermissionName[] = [];
  for (const name of names) {
    const state = await queryPermission(name);
    if (state !== 'granted' && state !== 'unsupported') missing.push(name);
  }
  if (missing.length === 0) return true;
  openPermissionRequest(missing);
  return false;
}
