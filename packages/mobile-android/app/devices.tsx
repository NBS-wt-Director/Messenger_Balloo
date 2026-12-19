// Route: /devices — мои устройства, все платформы (тик. 1797663659, G-2/G-6)

import React from 'react';
import MyDevicesScreen from '../src/screens/MyDevicesScreen';
import { useExpoNavigation } from '../src/router/expoNavigation';

export default function DevicesRoute() {
  const navigation = useExpoNavigation();
  return <MyDevicesScreen navigation={navigation} />;
}