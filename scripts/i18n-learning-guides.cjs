#!/usr/bin/env node
/**
 * Одноразовый трансформер Ф1 (тик. 1798401130, вопрос 7а):
 * переносит русские строки learningGuides.ts в словарь @balloo/shared
 * под ключами guide.<id>.title / guide.<id>.hint<N> и заменяет их в коде.
 *
 * Значения добавляются для ВСЕХ 20 локалей с русским текстом (текущая
 * практика проекта: не-ru — русская заглушка до вычитки носителем, Ф6).
 *
 * Запуск: node scripts/i18n-learning-guides.cjs
 * Идемпотентность: повторный запуск ничего не меняет (строк уже нет).
 */
const fs = require('fs');

const GUIDE = 'packages/web/src/components/chrome/learningGuides.ts';
const DICT = 'packages/shared/src/i18n/translations.ts';

const LOCALES = ['ru','en','tt','ba','ce','cv','av','dar','udm','lez','kbd','chm','os','sah','bua','uk','zh','hi','be','fr'];

let src = fs.readFileSync(GUIDE, 'utf8');

// --- 1. Найти все guide-блоки: id, title, hints (по порядку) ---
const entries = []; // { id, title, hints: [text...] }
const guideRe = /id:\s*'([a-z0-9-]+)'[\s\S]*?title:\s*'([^']*)'[\s\S]*?hints:\s*\[([\s\S]*?)\]\s*,?\s*\n\s*\},/g;
let m;
while ((m = guideRe.exec(src)) !== null) {
  const id = m[1];
  const title = m[2];
  const hints = [...m[3].matchAll(/text:\s*'([^']*)'/g)].map((h) => h[1]);
  entries.push({ id, title, hints });
}
if (entries.length === 0) {
  console.log('Русских guide-блоков не найдено — правка уже выполнена. Выход.');
  process.exit(0);
}
const totalStrings = entries.reduce((n, e) => n + 1 + e.hints.length, 0);
console.log(`Найдено ${entries.length} гидов, ${totalStrings} строк`);

// --- 2. Сгенерировать ключи ---
const newKeys = []; // { key, ru }
const map = new Map(); // рус. текст -> ключ
for (const e of entries) {
  for (const [text, key] of [[e.title, `guide.${e.id}.title`], ...e.hints.map((h, i) => [h, `guide.${e.id}.hint${i + 1}`])]) {
    if (map.has(text)) continue; // одинаковый текст в разных гидах — один ключ
    map.set(text, key);
    newKeys.push({ key, ru: text });
  }
}

// --- 3. Заменить в learningGuides.ts (от длинных к коротким) ---
for (const [text, key] of [...map.entries()].sort((a, b) => b[0].length - a[0].length)) {
  src = src.split(`title: '${text}'`).join(`titleKey: '${key}'`);
  src = src.split(`text: '${text}'`).join(`textKey: '${key}'`);
}
// Интерфейс LearningGuide: title -> titleKey, text -> textKey
src = src.replace(
  /export interface LearningGuide \{\n([\s\S]*?)\n\}/,
  (block) => block.replace('title: string;', "titleKey: string;").replace('text: string', 'textKey: string')
);
fs.writeFileSync(GUIDE, src);

// --- 4. Словарь: union + записи ---
let dict = fs.readFileSync(DICT, 'utf8');

const unionBlock = newKeys.map((k) => `  | '${k.key}'`).join('\n');
dict = dict.replace(
  /export type TranslationKey =\n/,
  `export type TranslationKey =\n${unionBlock}\n`
);

const entriesBlock = newKeys
  .map((k) => {
    const lines = LOCALES.map((l) => `    ${l}: ${JSON.stringify(k.ru)},`).join('\n');
    return `  // guide: learningGuides (тик. 1798401130, Ф1/7а; вычитка носителем — Ф6)\n  '${k.key}': {\n${lines}\n  },`;
  })
  .join('\n');

// Вставить перед последней закрывающей скобкой объекта translations
const anchor = dict.lastIndexOf('\n};');
dict = dict.slice(0, anchor) + '\n' + entriesBlock + dict.slice(anchor);
fs.writeFileSync(DICT, dict);

console.log(`Готово: ${newKeys.length} ключей добавлено в словарь, learningGuides.ts переключён на titleKey/textKey`);
