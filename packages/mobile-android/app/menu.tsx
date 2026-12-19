// Route: /menu — правое меню шапки (тик. 1797663659, G-2/G-3)

import React from 'react';
import HeaderMenuScreen from '../src/screens/HeaderMenuScreen';
import { useExpoNavigation } from '../src/router/expoNavigation';

export default function HeaderMenuRoute() {
  const navigation = useExpoNavigation();
  return <HeaderMenuScreen navigation={navigation} />;
}