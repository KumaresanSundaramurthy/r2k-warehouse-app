import React from 'react';
import { StyleProp, StyleSheet, ViewStyle } from 'react-native';

import { lux } from '@/lib/appTheme';
import { SafeAreaView, View } from '@/lib/ThemeUI';

/* Footer of every full-page form: light, curved like an upside-down header.
   Change its colour, border or curve here. */
export function FormFooter({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <SafeAreaView edges={['bottom']} style={[st.foot, style]}>
      <View style={st.glow} pointerEvents="none" />
      {children}
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  foot: {
    backgroundColor: lux.sageTint,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1.5,
    borderColor: '#A9BEB1',
    overflow: 'hidden',
    elevation: 12,
    shadowColor: '#111D17',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: -4 },
  },
  /* Mirror of the header glow: bottom-left instead of top-right */
  glow: { position: 'absolute', bottom: -90, left: -40, width: 160, height: 160, borderRadius: 80, backgroundColor: 'rgba(52, 211, 153, 0.14)' },
});
