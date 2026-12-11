// ThemeSwitcher — компактный переключатель тем для шапки.
// С тик. 1796969460 рисует ту же сетку 3×3, что и остальные места выбора темы
// (единый UI по решению владельца 11.12.2026): старая полоска из четырёх
// иконок удалена, чтобы выбор темы нигде не выглядел по-разному.
// API переключения прежнее — setTheme из общего стора @balloo/ui.

import React from 'react';
import { ThemePickerGrid } from './ThemePickerGrid';

export function ThemeSwitcher() {
  return (
    <div className="theme-switcher">
      <ThemePickerGrid compact />
    </div>
  );
}
