// Route: /hiring — вакансии и отклики (тик. 1797663659, G-2)

import React from 'react';
import HiringScreen from '../src/screens/HiringScreen';
import { useExpoNavigation } from '../src/router/expoNavigation';

export default function HiringRoute() {
  const navigation = useExpoNavigation();
  return <HiringScreen navigation={navigation} />;
}