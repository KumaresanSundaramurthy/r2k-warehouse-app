import { StyleSheet } from 'react-native';

import { lux } from '@/lib/appTheme';

/* The one header / footer curve used by sheets and detail pages. Add after the band's own style;
   colours stay with each band. */
export const sheetCurve = StyleSheet.create({
  head: { borderBottomLeftRadius: 22, borderBottomRightRadius: 22, borderWidth: 1, borderColor: lux.sageLine, overflow: 'hidden' },
  foot: { borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, borderColor: lux.sageLine, overflow: 'hidden' },
});

/* The one size for every footer with action buttons (forms, detail views, filters). */
export const FOOT = { btn: 40, radius: 12, padX: 16, padTop: 9, padBottom: 5 } as const;
