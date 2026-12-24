# Компонент: Group Create — Создание группы

## Описание
Компонент формы создания группы. Содержит поля для названия, описания, загрузки аватара, выбора участников из списка и настроек прав.

## Props / Атрибуты

| Параметр | Тип | Описание | По умолчанию |
|---|---|---|---|
| `onCreate` | `(data: GroupData) => void` | Callback при создании | — |
| `onCancel` | `() => void` | Callback при отмене | — |
| `availableMembers` | `User[]` | Доступные участники для выбора | `[]` |
| `selectedMembers` | `string[]` | ID выбранных участников | `[]` |

## Сущность GroupData

```typescript
interface GroupData {
  name: string;
  description?: string;
  avatarUrl?: string;
  members: string[];  // userId[]
  adminOnly: boolean;
  // Срок действия ссылки-приглашения (решение владельца 23.12.2026, тик. 1798026591)
  inviteLinkExpiry?: 'permanent' | 'timed' | 'onetime';
  inviteLinkDurationDays?: number;  // 1–90, только для 'timed'
}
```

## События

| Событие | Описание |
|---|---|
| `groupCreated` | Группа создана |
| `groupCancel` | Создание отменено |
| `memberToggle` | Изменён список участников |

## Визуальные элементы

- **Аватар** — загрузка через октагон 72×72px, пунктирная рамка; обложка и авто-генерация аватара (решение владельца 23.12.2026, тик. 1798026591)
- **Тип группы** — выпадающий список (4 типа в MVP1; «Тема» — v2) (решение владельца 23.12.2026, тик. 1798026591)
- **Срок действия ссылки-приглашения** — select: бессрочный / срочный (1–90 дней) / единоразовый; настраивается при создании группы, в «Приглашениях» и в настройках группы; только slug-ссылка (решение владельца 23.12.2026, тик. 1798026591)
- **Чипсы участников** — `--bg-tertiary`, с кнопкой удаления
- **Список участников** — строки с чекбоксами, выделение `--accent`
- **Чекбокс** — админ-права

## Стилизация

Использует дизайн-систему из `common.css`:
- Прямые углы, без border-radius
- CSS-переменные для всех цветов

## Пример использования

```html
<div class="group-create-form">
  <div class="avatar-upload">📷</div>
  <input class="form-input" type="text" placeholder="Название группы">
  <textarea class="form-input" placeholder="Описание"></textarea>
  <div class="member-chips">
    <div class="member-chip">Иван Иванов <span class="remove">✕</span></div>
  </div>
  <div class="checkbox-row">
    <input type="checkbox" id="admin-only" checked>
    <label for="admin-only">Только админ может отправлять</label>
  </div>
  <button class="btn btn--primary btn--block" onclick="onCreate()">Создать группу</button>
</div>
```

## Связанные экраны
- `group-create.html` (1_01_07) — экран создания группы
