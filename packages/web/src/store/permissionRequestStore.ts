// permissionRequestStore — глобальная форма запроса прав (тик. 1798208484).
//
// Требование владельца 25.12.2026: каждая функция, которой при запуске не
// хватает права, вызывает общую форму; недостающее право выделяется рамкой.
// Форму рисует <PermissionRequestModal /> (смонтирована в App.tsx), открытие —
// через openPermissionRequest(...) из services/permissions.ts.
import { create } from 'zustand';
import type { WebPermissionName } from '@/services/permissions';

interface PermissionRequestState {
  open: boolean;
  /** Права, которых не хватает — выделяются рамкой. */
  highlight: WebPermissionName[];
  openRequest: (highlight?: WebPermissionName[]) => void;
  close: () => void;
}

export const usePermissionRequestStore = create<PermissionRequestState>((set) => ({
  open: false,
  highlight: [],
  openRequest: (highlight = []) => set({ open: true, highlight }),
  close: () => set({ open: false, highlight: [] }),
}));
