// bugSanitize.ts — обезличивание текста и техснимка отчёта о баге
// (тик. 1796805236).
//
// Используется ДВАЖДЫ: в клиенте (перед отправкой) и на сервере (повторно,
// клиенту не доверяем). Поэтому модуль лежит в shared и не зависит от DOM.
//
// Правило: маскируем то, по чему можно опознать человека или сущность.
// Содержимое сообщений и названия чатов в отчёт не собираются вообще — их
// маскирование здесь не задача (см. тикет §5).

/** Маркеры замены. Формат намеренно не похож на реальные данные. */
export const MASK = {
  email: '[email]',
  phone: '[phone]',
  username: '[username]',
  id: '[id]',
  token: '[token]',
  query: '[query]',
} as const;

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/**
 * Телефон в форматах, которые реально встречаются: +7 999 123-45-67,
 * 89991234567, (999) 123-45-67. Требуем минимум 10 цифр подряд с разделителями
 * — иначе маскировались бы годы, timings (1234) и подобное.
 */
const PHONE_RE = /(?:\+?\d[\s()-]?){10,15}\d/g;

/** @username: от 3 символов, затем буквы/цифры/подчёркивания. */
const USERNAME_RE = /@[A-Za-z0-9_]{3,32}/g;

/**
 * cuid/строковые id проекта: `cm...` длиной 25 (формат Prisma cuid),
 * а также длинные цифровые id. Короткие числа (коды 400/401, версии, размеры)
 * не трогаем — они нужны для диагностики.
 */
const CUID_RE = /\bc[a-z0-9]{24}\b/g;
const LONG_NUMERIC_ID_RE = /\b\d{12,}\b/g;

/**
 * Варианты для .test(): у глобальных регулярок lastIndex сохраняется между
 * вызовами, из-за чего второй вызов подряд даёт ложный результат.
 */
const CUID_TEST = /^c[a-z0-9]{24}$/;
const NUMERIC_ID_TEST = /^\d{6,}$/;
const isIdSegment = (seg: string): boolean =>
  CUID_TEST.test(seg) || NUMERIC_ID_TEST.test(seg);

/** Токены/секреты в тексте: JWT, длинные base64-подобные строки. */
const JWT_RE = /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g;
const LONG_SECRET_RE = /\b[A-Za-z0-9_-]{40,}\b/g;

/**
 * URL → маска query. Оставляем origin и путь (без id-сегментов), потому что
 * именно они нужны для воспроизведения, а `?token=...`, `?userId=...` — нет.
 */
export function sanitizeUrl(raw: string): string {
  if (!raw) return '';
  try {
    const isAbsolute = /^[a-z]+:\/\//i.test(raw);
    const url = new URL(raw, 'https://placeholder.invalid');
    const path = url.pathname
      // id-сегменты пути → placeholder
      .split('/')
      .map((seg) => (isIdSegment(seg) ? MASK.id : seg))
      .join('/');
    let out = isAbsolute ? `${url.origin}${path}` : path;
    if (url.search) out += MASK.query;
    // hash-роутер: query живёт внутри #, поэтому чистим и его
    if (url.hash) out += sanitizeRouteFragment(url.hash);
    return out;
  } catch {
    // Не URL — пропускаем через общий текстовый санитайзер.
    return sanitizeText(raw);
  }
}

/**
 * Hash-роут (`#/chat?userId=x`): возвращает только путь, query и id заменены.
 * Тик. 1796805236: для отчёта достаточно «на каком экране», а не «с кем».
 */
export function sanitizeRouteFragment(hash: string): string {
  if (!hash) return '';
  const [pathPart, queryPart] = hash.split('?');
  let out = pathPart
    .split('/')
    .map((seg) => (isIdSegment(seg) ? MASK.id : seg))
    .join('/');
  if (queryPart !== undefined) out += MASK.query;
  return out;
}

/** Текст: маскирование email/телефона/@username/id/токенов. */
export function sanitizeText(input: string): string {
  if (!input) return '';
  return input
    .replace(JWT_RE, MASK.token)
    .replace(EMAIL_RE, MASK.email)
    .replace(USERNAME_RE, MASK.username)
    .replace(CUID_RE, MASK.id)
    .replace(LONG_NUMERIC_ID_RE, MASK.id)
    .replace(LONG_SECRET_RE, MASK.token)
    .replace(PHONE_RE, MASK.phone);
}

const MAX_DEPTH = 8;
const MAX_STRING = 8000;

/**
 * Рекурсивное обезличивание произвольной структуры (техснимок).
 * Ключи с явно персональными данными удаляются целиком, а не маскируются.
 */
export function sanitizeDeep<T>(value: T, depth = 0): T {
  if (depth > MAX_DEPTH) return '[truncated]' as unknown as T;

  if (typeof value === 'string') {
    const clean = sanitizeText(value.length > MAX_STRING ? value.slice(0, MAX_STRING) : value);
    return clean as unknown as T;
  }

  if (Array.isArray(value)) {
    return value.slice(0, 200).map((v) => sanitizeDeep(v, depth + 1)) as unknown as T;
  }

  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      const lower = key.toLowerCase();
      // Ключи, которые не нужны для диагностики и прямо опознают человека.
      if (
        lower === 'userid' ||
        lower === 'email' ||
        lower === 'phone' ||
        lower === 'username' ||
        lower === 'displayname' ||
        lower === 'token' ||
        lower === 'accesstoken' ||
        lower === 'refreshtoken' ||
        lower === 'authorization' ||
        lower === 'cookie'
      ) {
        continue;
      }
      out[key] = sanitizeDeep(val, depth + 1);
    }
    return out as unknown as T;
  }

  return value;
}
