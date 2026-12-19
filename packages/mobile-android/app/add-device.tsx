// Route: /add-device — привязка устройства по коду/QR (тик. 1797663659, G-2/G-7)

import React from 'react';
import AddDeviceScreen from '../src/screens/AddDeviceScreen';
import { useExpoNavigation } from '../src/router/expoNavigation';

export default function AddDeviceRoute() {
  const navigation = useExpoNavigation();
  return <AddDeviceScreen navigation={navigation} />;
}