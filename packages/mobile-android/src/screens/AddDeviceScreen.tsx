// AddDeviceScreen — привязка нового устройства по коду/QR
// Макет: mockups/mobile/add-device.md (1_08_06)
//
// Тикет 1797663659 (G-7): экран восстановлен по макету — заголовок/подзаголовок,
// поле кода с нормализацией, карточки «Инструкция», «Как это работает»,
// «Безопасность».
//
// Реальный API: POST /api/devices/pair/confirm (packages/server/src/routes/
// devices.ts:39, тело { token, deviceType, deviceName }).
//
// Тик. 1798490804 (вопросы 5а + уточнение к 1а): блок «Скоро» заменён
// настоящим сканером — expo-camera (~15.0.x, Expo SDK 51), CameraView с
// barcodeScannerSettings. Требуется dev-build/EAS (камера — нативный модуль,
// в Expo Go не работает); разрешение — app.config.js (plugins: expo-camera,
// android.permission.CAMERA). При denied — модалка «Открыть настройки»
// (правило из РЕШЕНИЯ_ВЛАДЕЛЬЦА §35 п.1–2). Фейковых превью QR нет.
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  Linking,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { getThemeColors } from '../styles/theme';
import { useUIStore } from '../store/uiStore';
import { api } from '../services/api';

// balloo://pair/<token> — контракт pairing (packages/server/src/routes/devices.ts,
// web-кодирование: packages/web/src/screens/auth/AddDeviceScreen.tsx:57).
const PAIR_LINK_PREFIX = 'balloo://pair/';

const INSTRUCTION_STEPS = [
  'Откройте Balloo на устройстве, которое уже вошло в аккаунт',
  'Настройки → Устройства → «Добавить устройство»',
  'Скопируйте код с экрана того устройства',
  'Вставьте код в поле ниже и нажмите «Подключить»',
  'Проверьте список устройств — новое должно появиться в нём',
];

const SECURITY_NOTES = [
  'Код действует ограниченное время и одноразовый',
  'Код нельзя использовать дважды',
  'Подключение привязывает устройство к вашему аккаунту',
  'Любую сессию можно завершить в «Мои устройства»',
  'Не передавайте код третьим лицам',
];

export default function AddDeviceScreen({ navigation }: any) {
  const colors = getThemeColors(useUIStore((s) => s.theme));
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Сканер QR камерой (тик. 1798490804, часть B).
  const [scanning, setScanning] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();

  const openScanner = async () => {
    setError(null);
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        // denied — модалка «Разрешить в настройках» (без фейковых превью).
        Alert.alert(
          'Нет доступа к камере',
          'Разрешите доступ к камере в настройках устройства, чтобы отсканировать QR-код.',
          [
            { text: 'Отмена', style: 'cancel' },
            { text: 'Открыть настройки', onPress: () => Linking.openSettings() },
          ]
        );
        return;
      }
    }
    setScanning(true);
  };

  // Парсинг balloo://pair/<token>: не тот код — понятная ошибка; валидный —
  // подстановка в поле и вызов того же confirmPair, что у ручного ввода.
  const handleBarcode = (data: string) => {
    if (!data.startsWith(PAIR_LINK_PREFIX)) {
      setError('Это не код привязки Balloo. Отсканируйте QR с экрана «Добавить устройство».');
      setScanning(false);
      return;
    }
    const token = data.slice(PAIR_LINK_PREFIX.length).trim().toLowerCase();
    setScanning(false);
    setCode(token);
    if (token.length >= 4) {
      void confirmToken(token);
    }
  };

  const confirmToken = async (token: string) => {
    try {
      setLoading(true);
      setError(null);
      await api.confirmPair(token, 'android', 'Android');
      Alert.alert('Успех', 'Устройство подключено', [
        { text: 'ОК', onPress: () => navigation?.goBack?.() },
      ]);
    } catch (e: any) {
      // Просроченный/повторно использованный токен — ошибка сервера.
      setError(e?.message || 'Код просрочен или уже использован. Попробуйте снова.');
    } finally {
      setLoading(false);
    }
  };

  // POST /api/devices/pair/confirm (packages/server/src/routes/devices.ts:37).
  // Сервер ждёт токен из QR-ссылки balloo://pair/<token> — 48 hex-символов,
  // поэтому ввод нормализуется (пробелы/дефисы/регистр). Тот же путь, что у
  // сканера (confirmToken) — ручной ввод и QR равнозначны.
  const handleConnect = async () => {
    const token = code.replace(/[\s-]/g, '').toLowerCase();
    if (token.length < 4) {
      setError('Введите код');
      return;
    }
    await confirmToken(token);
  };

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.bgPrimary }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation?.goBack?.()} style={s.backBtn}>
          <Text style={{ color: colors.textPrimary, fontSize: 20 }}>←</Text>
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[s.title, { color: colors.textPrimary }]}>➕ Добавить устройство</Text>
          <Text style={[s.subtitle, { color: colors.textSecondary }]}>
            Введите код с экрана устройства, на котором уже вошли в аккаунт
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={s.scroll}>
        <View style={[s.codeCard, { borderColor: colors.border, backgroundColor: colors.bgCard }]}>
          <Text style={[s.codeLabel, { color: colors.textSecondary }]}>Код привязки</Text>
          <TextInput
            value={code}
            onChangeText={(t) => {
              setCode(t);
              setError(null);
            }}
            editable={!loading}
            placeholder="XXXX-XXXX-XXXX"
            placeholderTextColor={colors.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            style={[
              s.input,
              {
                backgroundColor: colors.bgSecondary,
                color: colors.textPrimary,
                borderColor: colors.border,
              },
            ]}
          />
          {error && <Text style={[s.error, { color: colors.danger }]}>{error}</Text>}
          <TouchableOpacity
            style={[s.btn, { backgroundColor: colors.accent, opacity: loading ? 0.6 : 1 }]}
            onPress={handleConnect}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={s.btnText}>Подключить</Text>
            )}
          </TouchableOpacity>
          {/* Сканер QR камерой (тик. 1798490804, часть B): на узких экранах
              360–412 dp кнопка во всю ширину, превью — в модалке. */}
          <TouchableOpacity
            style={[s.btnSecondary, { borderColor: colors.accent }]}
            onPress={openScanner}
            disabled={loading}
          >
            <Text style={{ color: colors.accent, fontWeight: '600' }}>📷 Сканировать QR</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.btnSecondary, { borderColor: colors.border }]}
            onPress={() => navigation?.goBack?.()}
          >
            <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>Отмена</Text>
          </TouchableOpacity>
        </View>

        <View style={[s.card, { borderColor: colors.border, backgroundColor: colors.bgCard }]}>
          <Text style={[s.cardTitle, { color: colors.textPrimary }]}>📋 Инструкция</Text>
          {INSTRUCTION_STEPS.map((step, i) => (
            <Text key={i} style={[s.cardText, { color: colors.textSecondary }]}>
              {i + 1}. {step}
            </Text>
          ))}
        </View>

        <View style={[s.card, { borderColor: colors.border, backgroundColor: colors.bgCard }]}>
          <Text style={[s.cardTitle, { color: colors.textPrimary }]}>🔄 Как это работает</Text>
          <Text style={[s.cardText, { color: colors.textSecondary }]}>
            Привязка двусторонняя: код можно получить на любом вошедшем устройстве
            (веб, десктоп, Android) и ввести здесь. Сервер выдаёт одноразовый токен
            (POST /api/devices/pair-token, TTL 60 секунд) и подтверждает его на
            авторизованном устройстве (POST /api/devices/pair/confirm).
          </Text>
        </View>

        <View style={[s.card, { borderColor: colors.danger, backgroundColor: colors.bgCard }]}>
          <Text style={[s.cardTitle, { color: colors.textPrimary }]}>🔒 Безопасность</Text>
          {SECURITY_NOTES.map((note, i) => (
            <Text key={i} style={[s.cardText, { color: colors.textSecondary }]}>
              • {note}
            </Text>
          ))}
        </View>

      </ScrollView>

      {/* Модалка сканера (тик. 1798490804): CameraView + распознавание QR.
          Фейковых превью нет; отмена — кнопка «Отмена» и back. */}
      <Modal
        visible={scanning}
        animationType="fade"
        onRequestClose={() => setScanning(false)}
      >
        <View style={s.scannerContainer}>
          <CameraView
            style={s.scannerPreview}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => handleBarcode(data)}
          />
          <View style={s.scannerFooter}>
            <Text style={s.scannerHint}>
              Наведите камеру на QR-код с экрана «Добавить устройство»
            </Text>
            <TouchableOpacity
              style={[s.scannerCancel, { borderColor: colors.border }]}
              onPress={() => setScanning(false)}
            >
              <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>Отмена</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12 },
  backBtn: { padding: 4 },
  title: { fontSize: 20, fontWeight: '700' },
  subtitle: { fontSize: 12, marginTop: 2 },
  scroll: { padding: 16, gap: 12, paddingBottom: 40 },
  codeCard: { padding: 16, borderWidth: 1, gap: 10 },
  codeLabel: { fontSize: 12, fontWeight: '600' },
  input: {
    padding: 14,
    borderWidth: 1,
    fontSize: 18,
    textAlign: 'center',
    letterSpacing: 3,
  },
  error: { fontSize: 12 },
  btn: { padding: 14, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '600' },
  btnSecondary: { padding: 12, alignItems: 'center', borderWidth: 1 },
  card: { padding: 16, borderWidth: 1, gap: 6 },
  cardTitle: { fontSize: 14, fontWeight: '700', marginBottom: 4 },
  cardText: { fontSize: 13, lineHeight: 19 },
  // Сканер (тик. 1798490804): без border-radius (правило полигонов),
  // превью во всю ширину — под узкие экраны 360–412 dp.
  scannerContainer: { flex: 1, backgroundColor: '#000' },
  scannerPreview: { flex: 1 },
  scannerFooter: {
    padding: 16,
    gap: 12,
    paddingBottom: 32,
    backgroundColor: '#000',
  },
  scannerHint: { color: '#fff', fontSize: 13, textAlign: 'center', lineHeight: 18 },
  scannerCancel: {
    padding: 14,
    alignItems: 'center',
    borderWidth: 1,
  },
});
