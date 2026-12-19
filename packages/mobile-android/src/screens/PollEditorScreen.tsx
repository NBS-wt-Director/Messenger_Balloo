// PollEditorScreen — создание интерактива в чате
// Макет: mockups/mobile/poll-editor.md (1_08_05)
//
// Тикет 1797663659 (G-4): реализованы ВСЕ 5 типов интерактивов из макета
// (эталон — web: packages/web/src/components/chat/attachmentTypes.ts и
// AttachmentFormModal.tsx):
//   📊 Опрос           poll          — вопрос + варианты + «несколько вариантов»
//   🎯 Квиз            quiz          — то же + отметка верного варианта
//   ✅ Активный список list_active   — заголовок + пункты (отметки ставятся в чате)
//   📋 Пассивный список list_passive — заголовок + пункты (без отметок)
//   👤 Персонали       personal      — заголовок + пункты + «несколько пунктов»
//
// Отправка — через существующий API сообщений: POST /api/chats/:chatId/messages
// с type=<тип> и attachments=[{ type, url: '', data }]
// (packages/server/src/controllers/messageController.ts:42 — эти типы в
// MESSAGE_TYPES; форма data совпадает с web PollData/ListData).
//
// Отдельная сущность Poll (POST /api/polls/chats/:chatId) умеет только
// «опрос с вариантами» (в Prisma-модели Poll нет поля типа —
// packages/shared/prisma/schema.prisma:804), поэтому 5 типов возможны именно
// через вложения сообщения.
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Switch,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getThemeColors } from '../styles/theme';
import { useUIStore } from '../store/uiStore';
import { api } from '../services/api';

type PollType = 'poll' | 'quiz' | 'list_active' | 'list_passive' | 'personali';

const MIN_OPTIONS = 2;
const MAX_OPTIONS = 10;

const POLL_TYPES: { id: PollType; icon: string; title: string; description: string }[] = [
  { id: 'poll', icon: '📊', title: 'Опрос', description: 'Голосование за варианты' },
  { id: 'quiz', icon: '🎯', title: 'Квиз', description: 'Викторина с верным ответом' },
  {
    id: 'list_active',
    icon: '✅',
    title: 'Активный список',
    description: 'Список с отметками выполнения',
  },
  {
    id: 'list_passive',
    icon: '📋',
    title: 'Пассивный список',
    description: 'Список для чтения, без отметок',
  },
  { id: 'personali', icon: '👤', title: 'Персонали', description: 'Выбор персоны/варианта' },
];

const isPollLike = (t: PollType) => t === 'poll' || t === 'quiz';
const isListLike = (t: PollType) => t === 'list_active' || t === 'list_passive';

export default function PollEditorScreen({ route, navigation }: any) {
  const colors = getThemeColors(useUIStore((s) => s.theme));
  const chatId: string | undefined = route?.params?.chatId ?? route?.params?.id;
  const [pollType, setPollType] = useState<PollType>('poll');
  const [title, setTitle] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [multiple, setMultiple] = useState(false);
  const [correctIndex, setCorrectIndex] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pollLike = isPollLike(pollType);
  const listLike = isListLike(pollType);

  const updateOption = (i: number, v: string) =>
    setOptions((prev) => prev.map((o, idx) => (idx === i ? v : o)));

  const filled = options.map((o) => o.trim()).filter(Boolean);

  const handleCreate = async () => {
    if (!chatId) {
      setError('Чат не выбран');
      return;
    }
    if (!title.trim()) {
      setError(pollLike ? 'Укажите вопрос' : 'Укажите заголовок');
      return;
    }

    const minCount = pollLike ? MIN_OPTIONS : 1;
    if (filled.length < minCount) {
      setError(
        pollLike ? `Нужно минимум ${MIN_OPTIONS} варианта` : 'Добавьте хотя бы один пункт'
      );
      return;
    }
    if (pollType === 'quiz' && correctIndex < 0) {
      setError('Отметьте верный ответ');
      return;
    }

    // Форма data — как в web (PollData / ListData, attachmentTypes.ts:65-78)
    const data: Record<string, unknown> = pollLike
      ? { question: title.trim(), options: filled, multiple }
      : { title: title.trim(), items: filled, ...(pollType === 'personali' ? { multiple } : {}) };

    if (pollType === 'quiz') {
      // Верный вариант храним текстом и индексом: индекс может сместиться,
      // если часть вариантов пуста, текст — стабильный ключ.
      data.correctIndex = filled.indexOf(options[correctIndex]?.trim() ?? '');
      data.correctAnswer = options[correctIndex]?.trim() ?? '';
    }

    try {
      setLoading(true);
      setError(null);
      await api.sendMessage(chatId, {
        type: pollType,
        content: '',
        attachments: [{ type: pollType, url: '', data }],
      });
      Alert.alert('Готово', 'Интерактив отправлен в чат', [
        { text: 'ОК', onPress: () => navigation?.goBack?.() },
      ]);
    } catch (e: any) {
      setError(e?.message || 'Не удалось создать интерактив');
    } finally {
      setLoading(false);
    }
  };

  const activeType = POLL_TYPES.find((t) => t.id === pollType)!;

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.bgPrimary }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation?.goBack?.()} style={s.backBtn}>
          <Text style={{ color: colors.textPrimary, fontSize: 20 }}>←</Text>
        </TouchableOpacity>
        <Text style={[s.title, { color: colors.textPrimary, flex: 1 }]}>
          📊 Создать интерактив
        </Text>
      </View>

      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        {/* Типы интерактивов — 5 табов, горизонтальный скролл (макет) */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.typeRow}>
          {POLL_TYPES.map((t) => {
            const active = pollType === t.id;
            return (
              <TouchableOpacity
                key={t.id}
                style={[
                  s.typeCard,
                  {
                    borderColor: active ? colors.accent : colors.border,
                    backgroundColor: active ? colors.accentLight : colors.bgCard,
                  },
                ]}
                onPress={() => {
                  setPollType(t.id);
                  setError(null);
                  // Верный ответ сбрасывается при смене типа
                  setCorrectIndex(-1);
                }}
              >
                <Text style={{ fontSize: 20 }}>{t.icon}</Text>
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: '700',
                    marginTop: 4,
                    color: active ? colors.accent : colors.textPrimary,
                  }}
                >
                  {t.title}
                </Text>
                <Text
                  style={{
                    fontSize: 11,
                    marginTop: 2,
                    color: colors.textSecondary,
                    maxWidth: 120,
                  }}
                >
                  {t.description}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <Text style={[s.fieldLabel, { color: colors.textSecondary }]}>
          {pollLike ? 'Вопрос' : 'Заголовок'}
        </Text>
        <TextInput
          value={title}
          onChangeText={(t) => {
            setTitle(t);
            setError(null);
          }}
          placeholder={pollLike ? 'Например: Когда встречаемся?' : 'Например: Что берём с собой'}
          placeholderTextColor={colors.textSecondary}
          style={[
            s.input,
            {
              backgroundColor: colors.bgSecondary,
              color: colors.textPrimary,
              borderColor: colors.border,
            },
          ]}
        />

        <Text style={[s.fieldLabel, { color: colors.textSecondary }]}>
          {pollLike ? 'Варианты ответа' : 'Пункты списка'}
          {pollType === 'quiz' ? ' (◉ — верный ответ)' : ''}
        </Text>
        {options.map((o, i) => (
          <View key={i} style={s.optionRow}>
            {pollType === 'quiz' && (
              <TouchableOpacity
                onPress={() => setCorrectIndex(i)}
                style={[
                  s.radio,
                  { borderColor: correctIndex === i ? colors.accent : colors.border },
                ]}
              >
                {correctIndex === i && <View style={[s.radioDot, { backgroundColor: colors.accent }]} />}
              </TouchableOpacity>
            )}
            <TextInput
              value={o}
              onChangeText={(v) => updateOption(i, v)}
              placeholder={pollLike ? `Вариант ${i + 1}` : `Пункт ${i + 1}`}
              placeholderTextColor={colors.textSecondary}
              style={[
                s.input,
                {
                  flex: 1,
                  marginBottom: 0,
                  backgroundColor: colors.bgSecondary,
                  color: colors.textPrimary,
                  borderColor: colors.border,
                },
              ]}
            />
            {options.length > 1 && (
              <TouchableOpacity
                onPress={() => {
                  setOptions((prev) => prev.filter((_, idx) => idx !== i));
                  if (correctIndex === i) setCorrectIndex(-1);
                }}
              >
                <Text style={{ color: colors.danger, fontSize: 16 }}>✕</Text>
              </TouchableOpacity>
            )}
          </View>
        ))}
        {options.length < MAX_OPTIONS && (
          <TouchableOpacity
            style={s.addOption}
            onPress={() => setOptions((prev) => [...prev, ''])}
          >
            <Text style={{ color: colors.accent, fontWeight: '600' }}>+ Добавить</Text>
          </TouchableOpacity>
        )}

        {/* Настройки: «несколько» — только там, где их поддерживает сервер/web */}
        {(pollType === 'poll' || pollType === 'personali') && (
          <View style={s.switchRow}>
            <Switch
              value={multiple}
              onValueChange={setMultiple}
              trackColor={{ true: colors.accent, false: colors.bgTertiary }}
            />
            <Text style={{ color: colors.textPrimary, fontSize: 14, flex: 1 }}>
              {pollType === 'poll'
                ? 'Можно выбрать несколько вариантов'
                : 'Можно выбрать несколько пунктов'}
            </Text>
          </View>
        )}

        {listLike && (
          <Text style={[s.hint, { color: colors.textSecondary }]}>
            {pollType === 'list_active'
              ? 'Участники смогут отмечать пункты выполненными.'
              : 'Пункты доступны только для чтения — отметки недоступны.'}
          </Text>
        )}

        {error && <Text style={{ color: colors.danger, fontSize: 12 }}>{error}</Text>}

        <View style={s.footer}>
          <TouchableOpacity
            style={[s.btnSecondary, { borderColor: colors.border }]}
            onPress={() => navigation?.goBack?.()}
          >
            <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>Отмена</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.btn, { backgroundColor: colors.accent, opacity: loading ? 0.6 : 1 }]}
            onPress={handleCreate}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={s.btnText}>Создать · {activeType.icon} {activeType.title}</Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12 },
  backBtn: { padding: 4 },
  title: { fontSize: 18, fontWeight: '700' },
  scroll: { padding: 16, paddingBottom: 40 },
  typeRow: { marginBottom: 16 },
  typeCard: {
    width: 140,
    padding: 12,
    borderWidth: 1,
    marginRight: 8,
  },
  fieldLabel: { fontSize: 12, fontWeight: '600', marginBottom: 6, marginTop: 8 },
  input: { borderWidth: 1, padding: 12, fontSize: 14, marginBottom: 8 },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  radio: {
    width: 22,
    height: 22,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 10, height: 10 },
  addOption: { paddingVertical: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  hint: { fontSize: 12, marginTop: 12, lineHeight: 18 },
  footer: { flexDirection: 'row', gap: 10, marginTop: 24 },
  btn: { flex: 1, padding: 14, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '600' },
  btnSecondary: { paddingVertical: 14, paddingHorizontal: 18, borderWidth: 1, alignItems: 'center' },
});
