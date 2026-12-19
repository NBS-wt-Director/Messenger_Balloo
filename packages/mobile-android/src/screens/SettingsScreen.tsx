// Balloo Messenger — Mobile Settings Screen
// Tabbed settings: notifications, appearance, language, privacy, storage, devices, accounts, security, cache, disk, donate, support, about

import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Switch,
  Alert,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { getThemeColors } from '../styles/theme';
import { useUIStore, SUPPORTED_LANGUAGES, Theme as ThemeType } from '../store/uiStore';
import { useAuthStore } from '../store/authStore';
import { checkForUpdates } from '../services/updateService';
import { api } from '../services/api';

interface SettingsScreenProps {
  navigation: any;
}

type SettingsTab =
  | 'notifications'
  | 'appearance'
  | 'language'
  | 'privacy'
  | 'storage'
  | 'devices'
  | 'accounts'
  | 'security'
  | 'cache'
  | 'disk'
  | 'donate'
  | 'support'
  | 'about';

const TABS: { key: SettingsTab; label: string; icon: string }[] = [
  { key: 'notifications', label: 'Уведомления', icon: '🔔' },
  { key: 'appearance', label: 'Оформление', icon: '🎨' },
  { key: 'language', label: 'Язык', icon: '🌍' },
  { key: 'privacy', label: 'Приватность', icon: '🔒' },
  { key: 'storage', label: 'Хранилище', icon: '💾' },
  { key: 'devices', label: 'Устройства', icon: '📱' },
  { key: 'accounts', label: 'Аккаунты', icon: '👤' },
  { key: 'security', label: 'Безопасность', icon: '🔐' },
  { key: 'cache', label: 'Оффлайн-кэш', icon: '💾' },
  { key: 'disk', label: 'Yandex Disk', icon: '☁️' },
  { key: 'donate', label: 'Донаты', icon: '💰' },
  { key: 'support', label: 'Поддержка', icon: '🎧' },
  { key: 'about', label: 'О Balloo', icon: 'ℹ️' },
];

export default function SettingsScreen({ navigation }: SettingsScreenProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('notifications');
  const theme = useUIStore((s) => s.theme);
  const setTheme = useUIStore((s) => s.setTheme);
  const setLanguage = useUIStore((s) => s.setLanguage);
  const language = useUIStore((s) => s.language);
  const colors = getThemeColors(theme);
  const { user, logout } = useAuthStore();

  const [switches, setSwitches] = useState<Record<string, boolean>>({
    preview: true,
    group: true,
    sound: true,
    dnd: false,
    geoDnd: false,
    interrupting: true,
    vibration: true,
    cacheMessages: true,
    autoClean: true,
    offlineQueue: true,
    cacheFiles: true,
    wifiAuto: true,
    mobileAuto: false,
  });

  const toggleSwitch = (key: string) => {
    setSwitches((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Password change state
  const [passwordChangeCodeSent, setPasswordChangeCodeSent] = useState(false);
  const [passwordChangeSuccess, setPasswordChangeSuccess] = useState(false);
  const [passwordCode, setPasswordCode] = useState('');
  const [passwordNew, setPasswordNew] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const handlePasswordChange = async () => {
    if (passwordNew !== passwordConfirm) {
      setPasswordError('Пароли не совпадают');
      return;
    }
    if (passwordNew.length < 8) {
      setPasswordError('Пароль должен быть не менее 8 символов');
      return;
    }
    setPasswordError(null);
    setPasswordLoading(true);
    try {
      await api.changePassword(passwordCode, passwordNew);
      setPasswordChangeSuccess(true);
    } catch (err: any) {
      setPasswordError(err.message || 'Ошибка смены пароля');
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleSendPasswordCode = async () => {
    setPasswordError(null);
    setPasswordLoading(true);
    try {
      await api.sendPasswordChangeCode();
      setPasswordChangeCodeSent(true);
    } catch (err: any) {
      setPasswordError(err.message || 'Ошибка отправки кода');
    } finally {
      setPasswordLoading(false);
    }
  };

  // Тик. 1797663659 (G-6): реальный список устройств и статус 2FA — без моков.
  // Устройства: GET /api/auth/devices (все платформы). 2FA: статус из
  // GET /api/users/me/export → twoFactor[]; отключение — POST /api/auth/2fa/disable.
  const [devices, setDevices] = useState<any[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(false);
  const [devicesError, setDevicesError] = useState<string | null>(null);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [twoFactorBusy, setTwoFactorBusy] = useState(false);
  const [twoFactorPassword, setTwoFactorPassword] = useState('');
  const [twoFactorError, setTwoFactorError] = useState<string | null>(null);

  const loadDevices = useCallback(async () => {
    setDevicesLoading(true);
    setDevicesError(null);
    try {
      const res = await api.getAuthDevices();
      setDevices(Array.isArray(res?.devices) ? res.devices : []);
    } catch (err: any) {
      setDevicesError(err.message || 'Не удалось загрузить устройства');
    } finally {
      setDevicesLoading(false);
    }
  }, []);

  const loadTwoFactor = useCallback(async () => {
    try {
      const res = await api.getMyExport();
      const tf = Array.isArray(res?.twoFactor) ? res.twoFactor : [];
      setTwoFactorEnabled(tf.length > 0);
    } catch {
      // Статус неизвестен — выключатель остаётся выключенным, выдумывать нельзя.
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'devices') loadDevices();
    if (activeTab === 'security') loadTwoFactor();
  }, [activeTab, loadDevices, loadTwoFactor]);

  const handleRevokeDevice = async (deviceId: string) => {
    try {
      await api.revokeAuthDevice(deviceId);
      await loadDevices();
    } catch (err: any) {
      setDevicesError(err.message || 'Не удалось завершить сессию');
    }
  };

  const handleDisable2FA = async () => {
    setTwoFactorBusy(true);
    setTwoFactorError(null);
    try {
      await api.disable2FA(twoFactorPassword);
      setTwoFactorEnabled(false);
      setTwoFactorPassword('');
    } catch (err: any) {
      setTwoFactorError(err.message || 'Не удалось отключить 2FA');
    } finally {
      setTwoFactorBusy(false);
    }
  };

  const renderTab = () => {
    switch (activeTab) {
      case 'notifications':
        return (
          <View style={styles.tabContent}>
            <Text style={[styles.tabTitle, { color: colors.textPrimary }]}>Уведомления</Text>
            <View style={[styles.card, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Push-уведомления</Text>
              <SettingsRow label="Превью текста" right={<View style={[styles.chip, { backgroundColor: colors.bgTertiary }]}><Text style={[styles.chipText, { color: colors.textSecondary }]}>20 символов</Text></View>} />
              <SettingsRow label="Группировка (до 5)" right={<Switch value={switches.group} onValueChange={() => toggleSwitch('group')} />} />
              <SettingsRow label="Звук" right={<View style={[styles.chip, { backgroundColor: colors.bgTertiary }]}><Text style={[styles.chipText, { color: colors.textSecondary }]}>Стандартный 1</Text></View>} />
            </View>
            <View style={[styles.card, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Не беспокоить (DND)</Text>
              <SettingsRow label="Включить DND" right={<Switch value={switches.dnd} onValueChange={() => toggleSwitch('dnd')} />} />
            </View>
            <View style={[styles.card, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Звонки</Text>
              <SettingsRow label="Прерывающий звонок" right={<Switch value={switches.interrupting} onValueChange={() => toggleSwitch('interrupting')} />} />
              <SettingsRow label="Вибрация" right={<Switch value={switches.vibration} onValueChange={() => toggleSwitch('vibration')} />} />
            </View>
          </View>
        );

      case 'appearance':
        return (
          <View style={styles.tabContent}>
            <Text style={[styles.tabTitle, { color: colors.textPrimary }]}>Оформление</Text>
            <View style={[styles.card, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Тема</Text>
              {(['dark', 'light', 'russian'] as ThemeType[]).map((t) => (
                <TouchableOpacity
                  key={t}
                  style={[styles.themeItem, { borderBottomColor: colors.border, backgroundColor: theme === t ? colors.accentLight : 'transparent' }]}
                  onPress={() => setTheme(t)}
                >
                  <Text style={[styles.themeItemText, { color: colors.textPrimary }]}>
                    {t === 'dark' ? '🌙 Тёмная' : t === 'light' ? '☀️ Светлая' : '🇷🇺 Российская'}
                  </Text>
                  {theme === t && <Text style={[styles.themeActive, { color: colors.accent }]}>Активна</Text>}
                </TouchableOpacity>
              ))}
            </View>
          </View>
        );

      case 'language':
        return (
          <View style={styles.tabContent}>
            <Text style={[styles.tabTitle, { color: colors.textPrimary }]}>Язык</Text>
            <View style={[styles.card, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Интерфейс</Text>
              <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>20 языков: 3 группы</Text>
              {SUPPORTED_LANGUAGES.map((lang) => (
                <TouchableOpacity
                  key={lang.code}
                  style={[styles.langItem, { borderBottomColor: colors.border, backgroundColor: language === lang.code ? colors.accentLight : 'transparent' }]}
                  onPress={() => setLanguage(lang.code as any)}
                >
                  <Text style={[styles.langItemText, { color: language === lang.code ? colors.accent : colors.textPrimary }]}>
                    {lang.nativeName}
                  </Text>
                  {language === lang.code && <Text style={{ color: colors.accent }}>✓</Text>}
                </TouchableOpacity>
              ))}
            </View>
          </View>
        );

      case 'security':
        return (
          <View style={styles.tabContent}>
            <Text style={[styles.tabTitle, { color: colors.textPrimary }]}>Безопасность</Text>

            {/* Password change card */}
            <View style={[styles.card, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Смена пароля</Text>
              {passwordChangeSuccess ? (
                <View style={{ paddingVertical: 16, alignItems: 'center' }}>
                  <Text style={{ fontSize: 32, marginBottom: 8 }}>✅</Text>
                  <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 14 }}>Пароль изменён</Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>Все прочие сессии завершены</Text>
                </View>
              ) : !passwordChangeCodeSent ? (
                <>
                  <Text style={{ color: colors.textSecondary, fontSize: 13, marginBottom: 12 }}>
                    Код подтверждения будет отправлен на вашу почту
                  </Text>
                  {passwordError && <Text style={{ color: '#e53e3e', fontSize: 12, marginBottom: 8 }}>{passwordError}</Text>}
                  <TouchableOpacity
                    style={[styles.supportBtn, { backgroundColor: colors.accent }]}
                    onPress={handleSendPasswordCode}
                    disabled={passwordLoading}
                  >
                    <Text style={styles.supportBtnText}>{passwordLoading ? 'Отправка...' : '📧 Отправить код на email'}</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: 8 }}>Код из письма</Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: colors.bgSecondary, color: colors.textPrimary, borderColor: colors.border, textAlign: 'center', letterSpacing: 6 }]}
                    value={passwordCode}
                    onChangeText={(t) => setPasswordCode(t.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6-значный код"
                    keyboardType="number-pad"
                    maxLength={6}
                  />
                  <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 12, marginBottom: 4 }}>Новый пароль</Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: colors.bgSecondary, color: colors.textPrimary, borderColor: colors.border }]}
                    value={passwordNew}
                    onChangeText={setPasswordNew}
                    placeholder="Минимум 8 символов"
                    secureTextEntry
                  />
                  <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 12, marginBottom: 4 }}>Подтверждение</Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: colors.bgSecondary, color: colors.textPrimary, borderColor: colors.border }]}
                    value={passwordConfirm}
                    onChangeText={setPasswordConfirm}
                    placeholder="Повторите пароль"
                    secureTextEntry
                  />
                  {passwordError && <Text style={{ color: '#e53e3e', fontSize: 12, marginTop: 8 }}>{passwordError}</Text>}
                  <TouchableOpacity
                    style={[styles.supportBtn, { backgroundColor: passwordCode.length === 6 ? colors.accent : colors.bgTertiary, marginTop: 12 }]}
                    onPress={handlePasswordChange}
                    disabled={passwordLoading || passwordCode.length !== 6}
                  >
                    <Text style={styles.supportBtnText}>{passwordLoading ? 'Смена...' : 'Сменить пароль'}</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>

            {/* 2FA card — тик. 1797663659 (G-6): реальный статус (GET
                /api/users/me/export → twoFactor[]) и реальное отключение
                (POST /api/auth/2fa/disable, пароль). Включение по QR-коду в
                мобильном приложении — «позже»: в зависимостях нет QR-рендерера,
                зафиксировано в тикете. */}
            <View style={[styles.card, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Двухфакторная аутентификация</Text>
              {twoFactorEnabled ? (
                <>
                  <SettingsRow
                    label="2FA включена"
                    right={<Switch value={true} onValueChange={() => {}} />}
                  />
                  <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 8, marginBottom: 4 }}>
                    Для отключения введите пароль:
                  </Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: colors.bgSecondary, color: colors.textPrimary, borderColor: colors.border }]}
                    value={twoFactorPassword}
                    onChangeText={setTwoFactorPassword}
                    placeholder="Пароль"
                    secureTextEntry
                  />
                  {twoFactorError && (
                    <Text style={{ color: '#e53e3e', fontSize: 12, marginTop: 8 }}>{twoFactorError}</Text>
                  )}
                  <TouchableOpacity
                    style={[styles.supportBtn, { backgroundColor: '#e53e3e', marginTop: 12 }]}
                    onPress={handleDisable2FA}
                    disabled={twoFactorBusy || !twoFactorPassword}
                  >
                    <Text style={styles.supportBtnText}>
                      {twoFactorBusy ? 'Отключение...' : 'Отключить 2FA'}
                    </Text>
                  </TouchableOpacity>
                </>
              ) : (
                <SettingsRow
                  label="Двухфакторная аутентификация"
                  right={
                    <Switch
                      value={false}
                      onValueChange={() =>
                        Alert.alert(
                          '2FA',
                          'Включение 2FA по QR-коду в мобильном приложении — скоро (зафиксировано в тикете 1797663659, G-6 «позже»).'
                        )
                      }
                    />
                  }
                />
              )}
            </View>
          </View>
        );

      case 'privacy':
        return (
          <View style={styles.tabContent}>
            <Text style={[styles.tabTitle, { color: colors.textPrimary }]}>Приватность</Text>
            <View style={[styles.card, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>👁 Видимость профиля</Text>
              <SettingsRow label="Кто видит профиль" right={<Text style={[styles.valueText, { color: colors.textSecondary }]}>Все</Text>} />
              <SettingsRow label="Кто видит «в сети»" right={<Text style={[styles.valueText, { color: colors.textSecondary }]}>Все</Text>} />
              <SettingsRow label="Кто может добавлять в группы" right={<Text style={[styles.valueText, { color: colors.textSecondary }]}>Все</Text>} />
            </View>
          </View>
        );

      case 'about':
        return (
          <View style={styles.tabContent}>
            <Text style={[styles.tabTitle, { color: colors.textPrimary }]}>О Balloo</Text>
            <View style={[styles.card, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
              <View style={styles.aboutLogo}>
                <Text style={styles.aboutLogoIcon}>🎈</Text>
                <Text style={[styles.aboutName, { color: colors.textPrimary }]}>Balloo Messenger</Text>
                <Text style={[styles.aboutVersion, { color: colors.textSecondary }]}>
                  Версия {Constants.expoConfig?.version ?? '1.0.0'} (сборка {Constants.expoConfig?.android?.versionCode ?? 1})
                </Text>
              </View>
              <SettingsRow label="Поддержка" right={<Text style={[styles.linkText, { color: colors.accent }]}>help@balloo.su</Text>} />
              <SettingsRow label="Лицензия" right={<Text style={[styles.linkText, { color: colors.accent }]}>MIT</Text>} />
              <TouchableOpacity
                style={[styles.supportBtn, { backgroundColor: colors.accent }]}
                onPress={() => { void checkForUpdates({ interactive: true }); }}
              >
                <Text style={styles.supportBtnText}>🔄 Проверить обновления</Text>
              </TouchableOpacity>
            </View>
          </View>
        );

      case 'support':
        return (
          <View style={styles.tabContent}>
            <Text style={[styles.tabTitle, { color: colors.textPrimary }]}>🎧 Поддержка</Text>
            <View style={[styles.card, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Чат с поддержкой</Text>
              <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>Среднее время ответа: 15 минут</Text>
              <TouchableOpacity style={[styles.supportBtn, { backgroundColor: colors.accent }]} onPress={() => navigation.navigate('ChatView', { chatId: 'support', chatName: 'Поддержка' })}>
                <Text style={styles.supportBtnText}>📤 Написать в поддержку</Text>
              </TouchableOpacity>
            </View>
          </View>
        );

      case 'donate':
        return (
          <View style={styles.tabContent}>
            <Text style={[styles.tabTitle, { color: colors.textPrimary }]}>💰 Донаты</Text>
            <View style={[styles.card, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Мои донаты</Text>
              <TouchableOpacity style={[styles.donateBtn, { backgroundColor: colors.accent }]} onPress={() => navigation.navigate('Donate')}>
                <Text style={styles.donateBtnText}>💰 Поддержать проект</Text>
              </TouchableOpacity>
            </View>
          </View>
        );

      case 'devices':
        return (
          <View style={styles.tabContent}>
            <Text style={[styles.tabTitle, { color: colors.textPrimary }]}>Мои устройства</Text>
            {/* Тик. 1797663659 (G-6): реальный список из GET /api/auth/devices
                (все платформы: web/desktop/android/ios). Прежняя фейковая
                карточка «Windows PC • Москва» удалена — моки запрещены. */}
            {devicesError && (
              <Text style={{ color: '#e53e3e', fontSize: 12, marginBottom: 8 }}>{devicesError}</Text>
            )}
            {devicesLoading ? (
              <View style={[styles.card, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
                <Text style={{ color: colors.textSecondary, fontSize: 13 }}>Загрузка…</Text>
              </View>
            ) : !devicesError && devices.length === 0 ? (
              <View style={[styles.card, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
                <Text style={{ color: colors.textSecondary, fontSize: 13 }}>Активных устройств нет</Text>
              </View>
            ) : (
              devices.map((d: any) => (
                <View
                  key={d.id}
                  style={[styles.card, { backgroundColor: colors.bgCard, borderColor: colors.border }]}
                >
                  <View style={styles.deviceInfo}>
                    <Text style={[styles.deviceName, { color: colors.textPrimary }]}>{d.name || 'Устройство'}</Text>
                    <Text style={[styles.deviceMeta, { color: colors.textSecondary }]}>
                      {[d.type, d.platform].filter(Boolean).join(' · ')}
                      {d.lastActive ? ` · активено ${new Date(d.lastActive * 1000).toLocaleDateString('ru-RU')}` : ''}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => handleRevokeDevice(d.id)}
                    style={[styles.supportBtn, { backgroundColor: colors.bgTertiary }]}
                  >
                    <Text style={[styles.supportBtnText, { color: '#e53e3e' }]}>Завершить</Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
            <TouchableOpacity
              style={[styles.supportBtn, { backgroundColor: colors.accent, marginTop: 12 }]}
              onPress={() => navigation.navigate('MyDevices')}
            >
              <Text style={styles.supportBtnText}>📱 Управление устройствами (все платформы)</Text>
            </TouchableOpacity>
          </View>
        );

      case 'storage':
      case 'cache':
        return (
          <View style={styles.tabContent}>
            <Text style={[styles.tabTitle, { color: colors.textPrimary }]}>
              {activeTab === 'storage' ? 'Хранилище' : 'Оффлайн-кэш'}
            </Text>
            <View style={[styles.card, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
              <SettingsRow label="Кэшировать сообщения" right={<Switch value={switches.cacheMessages} onValueChange={() => toggleSwitch('cacheMessages')} />} />
              <SettingsRow label="Авто-очистка" right={<Switch value={switches.autoClean} onValueChange={() => toggleSwitch('autoClean')} />} />
              <SettingsRow label="Очередь отправки (офлайн)" right={<Switch value={switches.offlineQueue} onValueChange={() => toggleSwitch('offlineQueue')} />} />
            </View>
            <View style={[styles.card, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>📊 Использование</Text>
              <View style={styles.statsRow}>
                <View style={[styles.statCard, { backgroundColor: colors.bgTertiary }]}>
                  <Text style={[styles.statLabel, { color: colors.textTertiary }]}>Использовано</Text>
                  <Text style={[styles.statValue, { color: colors.textPrimary }]}>847 МБ</Text>
                </View>
                <View style={[styles.statCard, { backgroundColor: colors.bgTertiary }]}>
                  <Text style={[styles.statLabel, { color: colors.textTertiary }]}>Лимит</Text>
                  <Text style={[styles.statValue, { color: colors.textPrimary }]}>2 ГБ</Text>
                </View>
                <View style={[styles.statCard, { backgroundColor: colors.bgTertiary }]}>
                  <Text style={[styles.statLabel, { color: colors.textTertiary }]}>Свободно</Text>
                  <Text style={[styles.statValue, { color: colors.accent }]}>1.2 ГБ</Text>
                </View>
              </View>
            </View>
          </View>
        );

      default:
        return (
          <View style={styles.tabContent}>
            <Text style={[styles.tabTitle, { color: colors.textPrimary }]}>
              {TABS.find((t) => t.key === activeTab)?.label}
            </Text>
            <Text style={[styles.placeholder, { color: colors.textSecondary }]}>
              Настройки раздела в разработке
            </Text>
          </View>
        );
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }]}>
      {/* Tabs strip */}
      <View style={[styles.tabsStrip, { borderBottomColor: colors.border }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {TABS.map((tab) => (
            <TouchableOpacity
              key={tab.key}
              style={[styles.tab, activeTab === tab.key && { borderBottomColor: colors.accent, borderBottomWidth: 2 }]}
              onPress={() => setActiveTab(tab.key)}
            >
              <Text style={[styles.tabLabel, { color: activeTab === tab.key ? colors.accent : colors.textSecondary }]}>
                {tab.icon} {tab.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Content */}
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {renderTab()}
      </ScrollView>
    </SafeAreaView>
  );
}

// Helper components
function SettingsRow({ label, right }: { label: string; right: React.ReactNode }) {
  return (
    <View style={styles.settingsRow}>
      <Text style={[styles.settingsLabel, { color: '#e6edf3' }]}>{label}</Text>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabsStrip: {
    borderBottomWidth: 1,
    paddingHorizontal: 4,
  },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabLabel: { fontSize: 12, fontWeight: '600' },
  scrollContent: { padding: 16, gap: 16, paddingBottom: 40 },
  tabContent: { gap: 16 },
  tabTitle: { fontSize: 18, fontWeight: '800' },
  card: { padding: 16, borderWidth: 1, gap: 12 },
  sectionTitle: { fontSize: 14, fontWeight: '700' },
  sectionSubtitle: { fontSize: 12 },
  chip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4 },
  chipText: { fontSize: 12 },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 0,
  },
  settingsLabel: { fontSize: 14, flex: 1 },
  valueText: { fontSize: 13 },
  linkText: { fontSize: 13 },
  themeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    paddingHorizontal: 8,
  },
  themeItemText: { fontSize: 14 },
  themeActive: { fontSize: 11, fontWeight: '600' },
  langItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    paddingHorizontal: 8,
  },
  langItemText: { fontSize: 13 },
  aboutLogo: { alignItems: 'center', marginBottom: 16 },
  aboutLogoIcon: { fontSize: 40 },
  aboutName: { fontSize: 18, fontWeight: '700', marginTop: 8 },
  aboutVersion: { fontSize: 13, marginTop: 4 },
  supportBtn: { padding: 14, alignItems: 'center', marginTop: 12 },
  supportBtnText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  donateBtn: { padding: 14, alignItems: 'center', marginTop: 12 },
  donateBtnText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  deviceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderWidth: 1,
    marginTop: 8,
  },
  deviceIcon: { fontSize: 24 },
  deviceInfo: { flex: 1 },
  deviceName: { fontSize: 14, fontWeight: '600' },
  deviceMeta: { fontSize: 12 },
  deviceChip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4 },
  deviceChipText: { color: '#fff', fontSize: 11, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    fontSize: 14,
    marginBottom: 8,
  },
  statsRow: { flexDirection: 'row', gap: 8 },
  statCard: { flex: 1, padding: 10, alignItems: 'center' },
  statLabel: { fontSize: 11 },
  statValue: { fontSize: 16, fontWeight: '800' },
  placeholder: { fontSize: 14, textAlign: 'center', marginTop: 40 },
});