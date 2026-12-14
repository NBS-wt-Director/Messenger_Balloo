// Тик. 1797186282: карточка пользователя в сайдбаре кликабельна —
// клик по аватарке/имени открывает личный профиль.

import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { UserCard } from '@/components/sidebar/UserCard';
import type { AuthUser } from '@/store/authStore';

const user = {
  id: 'u1',
  email: 'u@test.balloo.ru',
  username: 'tester',
  displayName: 'Tester',
  status: 'online',
  language: 'ru',
  theme: 'dark',
  isAdmin: false,
  isTwoFAEnabled: false,
} as unknown as AuthUser;

afterEach(() => cleanup());

describe('UserCard — клик открывает профиль', () => {
  it('клик по карточке вызывает onClick', () => {
    const onClick = vi.fn();
    render(<UserCard user={user} onClick={onClick} />);
    const card = screen.getByRole('button');
    fireEvent.click(card);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('в свёрнутом виде карточка тоже кнопка и кликабельна', () => {
    const onClick = vi.fn();
    render(<UserCard user={user} collapsed onClick={onClick} />);
    const card = screen.getByRole('button');
    expect(card.className).toContain('sidebar-user-card');
    fireEvent.click(card);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
