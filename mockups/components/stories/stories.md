# Компонент: Stories — Сторис

> Концепция исправлена решением владельца 13.12.2026
> (`with_lord/РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` §29; тикет `DBG___-stories-koncepciya-kadry`).
> История = 1–5 кадров; страница публичная (без авторизации); MVP2 — реакции
> и комментарии, платные кадры (3 балла/кадр сверх базы) и ссылка (5 баллов).

## Описание
Компонент сторис: панель с аватарками пользователей (с кольцом просмотра) и полноэкранный просмотрщик **кадров** с прогресс-барами (по кадрам), навигацией и вложениями кадра (текст под кадром, контакт, ссылка, ссылка на групповой чат).

## Props / Атрибуты

| Параметр | Тип | Описание | По умолчанию |
|---|---|---|---|
| `stories` | `StoryItem[]` | Список историй | `[]` |
| `myStory` | `StoryItem \| null` | Моя история | `null` |
| `viewerOpen` | `boolean` | Открыт ли просмотрщик | `false` |
| `onCreate` | `() => void` | Создать историю | — |
| `onView` | `(storyId: string) => void` | Открыть просмотр | — |
| `onClose` | `() => void` | Закрыть просмотрщик | — |

## Сущность StoryItem

```typescript
interface StoryItem {
  id: string;
  userId: string;
  userName: string;
  userAvatar?: string;
  viewed: boolean;
  createdAt: bigint;
  /** Кадры истории: от 1 до 5 (базово) */
  frames: StoryFrame[];
}

interface StoryFrame {
  id: string;
  order: number;              // 0..4
  /** Основа кадра — квадрат */
  mediaType: 'image' | 'video';
  mediaUrl: string;
  /** Музыка кадра; при её наличии звук кадра отключается */
  musicUrl?: string;
  /** Текст под кадром: только контрастные пары цвет/фон */
  textColor?: string;
  bgColor?: string;
  /** Вложение: контакт Balloo */
  contactUserId?: string;
  /** Вложение: ссылка (MVP2 — 5 баллов) */
  linkUrl?: string;
  /** Вложение: ссылка на групповой чат Балло (всегда бесплатна) */
  groupChatId?: string;
}
```

## События

| Событие | Описание |
|---|---|
| `storyCreate` | Создание сторис |
| `storyView` | Просмотр начат |
| `storyClose` | Просмотр закрыт |
| `storyReply` | Ответ на сторис |

## Визуальные элементы

- **Кольцо** — `--octagon-clip-stories` (диагональные стороны в 3 раза короче), 64×64px
- **Непрочитано** — зелёное кольцо `--accent`
- **Прочитано** — полупрозрачное, `opacity: 0.5`
- **Прогресс** — полоски 2px, анимация 5 секунд
- **Просмотрщик** — полноэкранный оверлей с тёмным фоном

## Стилизация

Использует дизайн-систему из `common.css`:
- `--octagon-clip-stories` для сторис
- CSS-переменные

## Пример использования

```html
<div class="stories-bar">
  <div class="story-item" onclick="onCreate()">
    <div class="story-item__add">+</div>
    <div class="story-item__name">Ваша история</div>
  </div>
  <div class="story-item" onclick="onView('s1')">
    <div class="story-item__ring story-item__ring--border">
      <div class="story-item__avatar" style="background:var(--accent);color:#fff;">ИИ</div>
    </div>
    <div class="story-item__name">Иван</div>
  </div>
</div>
```

## Связанные экраны
- `stories.html` (1_01_16) — экран сторис
