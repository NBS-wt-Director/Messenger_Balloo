// Route: /create-group — создание группы (тик. 1797663659, G-2)

import React from 'react';
import CreateGroupScreen from '../src/screens/CreateGroupScreen';
import { useExpoNavigation } from '../src/router/expoNavigation';

export default function CreateGroupRoute() {
  const navigation = useExpoNavigation();
  return <CreateGroupScreen navigation={navigation} />;
}