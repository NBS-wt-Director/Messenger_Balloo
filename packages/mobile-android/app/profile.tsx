// Route: /profile — экран профиля (тик. 1797663659, G-2)
// Тонкая обёртка над src/screens/ProfileScreen: экраны написаны под
// react-navigation, здесь они получают shim из src/router/expoNavigation.

import React from 'react';
import ProfileScreen from '../src/screens/ProfileScreen';
import { useExpoNavigation } from '../src/router/expoNavigation';

export default function ProfileRoute() {
  const navigation = useExpoNavigation();
  return <ProfileScreen navigation={navigation} />;
}