// Контрастные пары «цвет текста / фон текста» для кадра истории.
// Концепция 13.12.2026 (РЕШЕНИЯ_ВЛАДЕЛЬЦА §29, тикет
// DBG___-stories-koncepciya-kadry): «текст с выбранным цветом и фоном
// (предлагаем только контрастные цвета. отображаем под кадром)».
// Поэтому палитра ЗАКРЫТА: только контрастные пары, свободного выбора цвета нет.

export interface ContrastPair {
  textColor: string;
  bgColor: string;
}

export const CONTRAST_PAIRS: ContrastPair[] = [
  { textColor: '#FFFFFF', bgColor: '#000000' },
  { textColor: '#000000', bgColor: '#FFFFFF' },
  { textColor: '#FFD700', bgColor: '#1A1A1A' },
  { textColor: '#1A1A1A', bgColor: '#FFD700' },
  { textColor: '#FFFFFF', bgColor: '#C00000' },
  { textColor: '#C00000', bgColor: '#FFFFFF' },
  { textColor: '#FFFFFF', bgColor: '#005C97' },
  { textColor: '#005C97', bgColor: '#FFFFFF' },
  { textColor: '#FFFFFF', bgColor: '#1B5E20' },
  { textColor: '#1B5E20', bgColor: '#FFFFFF' },
  { textColor: '#FFFFFF', bgColor: '#4A148C' },
  { textColor: '#4A148C', bgColor: '#FFFFFF' },
];