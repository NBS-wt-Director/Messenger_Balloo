// HeaderMenuScreen — правое меню шапки (мобильная панель)
// Макет: mockups/mobile/right-menu.md (1_08_24)
//
// Тикет 1797663659 (G-3): состав приведён к макету — подменю «Язык» и «Темы»
// (с ✓ у активного), блок ссылок «Техподдержка»/«Приватность», блок аккаунта
// (Профиль/Настройки/Выйти). Язык и тема применяются на клиенте
// (uiStore.setLanguage / setTheme) — как в макете, панель при этом не закрывается.
// Приватность и техподдержка ведут на вкладки экрана настроек.
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getThemeColors } from '../styles/theme';
import { useUIStore, SUPPORTED_LANGUAGES, Theme as ThemeType } from '../store/uiStore';
import { useAuthStore } from '../store/authStore';
import { api } from '../services/api';

type MenuAction = 'toggleTheme' | 'logout' | 'language' | 'themes' | 'screen';

interface MenuItem {
  icon: string;
  label: string;
  screen?: string;
  params?: Record<string, string>;
  action?: MenuAction;
  danger?: boolean;
  divider?: boolean;
}

// screen обязан совпадать с именем экрана в src/router/expoNavigation.ts
const menuItems: MenuItem[] = [
  { icon: '🌐', label: 'Язык', action: 'language' },
  { icon: '🎨', label: 'Темы', action: 'themes' },

  { icon: '🛠️', label: 'Техподдержка', screen: 'SettingsTab', params: { tab: 'support' }, divider: true },
  { icon: '🔒', label: 'Приватность', screen: 'SettingsTab', params: { tab: 'privacy' } },

  { icon: '👤', label: 'Мой профиль', screen: 'Profile', divider: true },
  { icon: '⚙️', label: 'Настройки', screen: 'SettingsTab' },
  { icon: '📁', label: 'Архив', screen: 'Archive' },
  { icon: '📞', label: 'Звонки', screen: 'CallHistory' },
  { icon: '💻', label: 'Мои устройства', screen: 'Devices' },
  { icon: '💰', label: 'Мои донаты', screen: 'MyDonates' },
  { icon: '💚', label: 'Поддержать', screen: 'Donate' },

  { icon: '🚪', label: 'Выйти', action: 'logout', danger: true, divider: true },
];

const THEMES: { key: ThemeType; icon: string; label: string }[] = [
  { key: 'dark', icon: '🌙', label: 'Тёмная' },
  { key: 'light', icon: '☀️', label: 'Светлая' },
  { key: 'russian', icon: '🇷🇺', label: 'Наша' },
];

export default function HeaderMenuScreen({ navigation }: any) {
  const theme = useUIStore((s) => s.theme);
  const setTheme = useUIStore((s) => s.setTheme);
  const language = useUIStore((s) => s.language);
  const setLanguage = useUIStore((s) => s.setLanguage);
  const colors = getThemeColors(theme);
  const logout = useAuthStore((s) => s.logout);
  const [loggingOut, setLoggingOut] = useState(false);
  // Подменю раскрываются по одному: открытое язык/темы закрывает другое
  const [openSubmenu, setOpenSubmenu] = useState<'language' | 'themes' | null>(null);

  const handleLogout = () => {
    Alert.alert('Выйти из аккаунта?', 'Сессия на этом устройстве будет завершена.', [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Выйти',
        style: 'destructive',
        onPress: async () => {
          try {
            setLoggingOut(true);
            // Сервер отзывает refresh-токен; ошибка сети не должна мешать локальному выходу
            await api.logout().catch(() => undefined);
          } finally {
            logout();
            setLoggingOut(false);
          }
        },
      },
    ]);
  };

  const handlePress = (item: MenuItem) => {
    if (item.action === 'language' || item.action === 'themes') {
      setOpenSubmenu((prev) => (prev === item.action ? null : (item.action as 'language' | 'themes')));
      return;
    }
    if (item.action === 'logout') {
      handleLogout();
      return;
    }
    if (item.screen) {
      navigation?.navigate?.(item.screen, item.params);
    }
  };

  const activeThemeLabel = THEMES.find((t) => t.key === theme)?.label ?? 'Тёмная';
  const activeLangLabel =
    SUPPORTED_LANGUAGES.find((l) => l.code === language)?.nativeName ?? 'Русский';

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.bgPrimary }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation?.goBack?.()} style={s.backBtn}>
          <Text style={{ color: colors.textPrimary, fontSize: 20 }}>←</Text>
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[s.title, { color: colors.textPrimary }]}>☰ Меню</Text>
          <Text style={[s.subtitle, { color: colors.textSecondary }]}>
            {activeLangLabel} · {activeThemeLabel}
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={s.scroll}>
        {menuItems.map((item, idx) => (
          <View key={item.label}>
            {item.divider && idx > 0 && (
              <View style={[s.divider, { backgroundColor: colors.border }]} />
            )}
            <TouchableOpacity
              style={[s.row, { borderBottomColor: colors.border }]}
              onPress={() => handlePress(item)}
              disabled={loggingOut}
            >
              <Text style={{ fontSize: 20, marginRight: 12 }}>{item.icon}</Text>
              <Text
                style={{
                  flex: 1,
                  color: item.danger ? colors.danger : colors.textPrimary,
                  fontSize: 15,
                  fontWeight: '500',
                }}
              >
                {item.label}
              </Text>
              {(item.action === 'language' || item.action === 'themes') && (
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                  {openSubmenu === item.action ? '▴' : '▾'}
                </Text>
              )}
              {item.action === 'logout' && loggingOut && (
                <ActivityIndicator color={colors.accent} />
              )}
            </TouchableOpacity>

            {/* Подменю языка: активный язык с ✓, панель не закрывается (макет) */}
            {item.action === 'language' && openSubmenu === 'language' && (
              <View style={[s.submenu, { backgroundColor: colors.bgSecondary }]}>
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <TouchableOpacity
                    key={lang.code}
                    style={s.submenuItem}
                    onPress={() => setLanguage(lang.code)}
                  >
                    <Text
                      style={{
                        flex: 1,
                        fontSize: 14,
                        color:
                          language === lang.code ? colors.accent : colors.textPrimary,
                      }}
                    >
                      {lang.nativeName}
                    </Text>
                    {language === lang.code && (
                      <Text style={{ color: colors.accent, fontWeight: '700' }}>✓</Text>
                    )}
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {/* Подменю тем: 3 темы из макета, активная с ✓ */}
            {item.action === 'themes' && openSubmenu === 'themes' && (
              <View style={[s.submenu, { backgroundColor: colors.bgSecondary }]}>
                {THEMES.map((t) => (
                  <TouchableOpacity
                    key={t.key}
                    style={s.submenuItem}
                    onPress={() => setTheme(t.key)}
                  >
                    <Text
                      style={{
                        flex: 1,
                        fontSize: 14,
                        color: theme === t.key ? colors.accent : colors.textPrimary,
                      }}
                    >
                      {t.icon} {t.label}
                    </Text>
                    {theme === t.key && (
                      <Text style={{ color: colors.accent, fontWeight: '700' }}>✓</Text>
                    )}
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12 },
  backBtn: { padding: 4 },
  title: { fontSize: 20, fontWeight: '700' },
  subtitle: { fontSize: 12, marginTop: 2 },
  scroll: { paddingBottom: 32 },
  divider: { height: 1, marginVertical: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  submenu: { paddingVertical: 4 },
  submenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 48,
  },
});
