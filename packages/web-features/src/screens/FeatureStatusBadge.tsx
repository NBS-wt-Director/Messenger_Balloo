// FeatureStatusBadge — бейдж статуса фич-реквеста
//
// U4 (тик. 1795683301): три статуса по требованиям владельца —
//   done        → «Реализовано» (протестировано)
//   in_progress → «В процессе»  (реализовано, но не протестировано)
//   planned     → «В плане»     + «волна N»
// Старые значения (idea/considering/rejected) сохранены для совместимости:
// пользовательские предложения приходят со статусом idea.
//
// Тик. 1797603534 (ответы 54, 58 «б»): подписи статусов и волны берутся из
// i18n (20 языков), а не хардкодятся; старые статусы — без перевода
// (совместимость, ключей нет).

import { useI18n } from '@balloo/ui';

interface Props {
  status: string;
  /** Номер волны для статуса planned (U4). */
  wave?: number | null;
  size?: 'sm' | 'md';
}

const statusMap: Record<
  string,
  {
    i18nKey?: 'info.status.done' | 'info.status.in_progress' | 'info.status.planned';
    label: string;
    chipClass: string;
  }
> = {
  done: { i18nKey: 'info.status.done', label: '✅ Реализовано', chipClass: 'chip--accent' },
  in_progress: { i18nKey: 'info.status.in_progress', label: '🔄 В процессе', chipClass: 'chip--info' },
  planned: { i18nKey: 'info.status.planned', label: '📌 В плане', chipClass: 'chip--warning' },
  // Совместимость со старыми/пользовательскими статусами
  idea: { label: '💡 Идея', chipClass: '' },
  considering: { label: 'Рассматривается', chipClass: 'chip--warning' },
  rejected: { label: 'Отклонено', chipClass: 'chip--danger' },
};

export function FeatureStatusBadge({ status, wave, size = 'sm' }: Props) {
  const { t } = useI18n();
  const config = statusMap[status] || { label: status, chipClass: '' };
  const fontSize = size === 'sm' ? '10px' : '11px';
  // Эмодзи-префикс остаётся в UI-слое; переводится только подпись.
  const icon = config.label.split(' ')[0] + ' ';
  const label = config.i18nKey ? `${icon}${t(config.i18nKey)}` : config.label;

  return (
    <>
      <span className={`chip ${config.chipClass}`} style={{ fontSize }}>
        {label}
      </span>
      {status === 'planned' && wave != null && (
        <span className="chip chip--warning" style={{ fontSize }} title="Запланированная волна реализации">
          {t('info.wave', { n: wave })}
        </span>
      )}
    </>
  );
}
