/**
 * Global R2K One Toast Notification System (single source of truth).
 *
 * - Auto-dismisses after 5 seconds (with a slim animated countdown bar)
 * - Manual close `×` button so users can dismiss immediately
 * - Safe-area aware floating top pill (never collides with keyboard or Rainbow Footer)
 * - Use `useToast()` anywhere: `toast.success('...')`, `toast.error('...')`, `toast.info('...')`
 */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  Animated, Easing, Platform, StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { font, lux } from '@/lib/appTheme';
import { T } from '@/lib/T';
import { Ionicons, Pressable, View } from '@/lib/ThemeUI';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

type ToastPayload = {
  id: number;
  type: ToastType;
  message: string;
  durationMs: number;
};

type ToastApi = {
  show: (message: string, type?: ToastType, durationMs?: number) => void;
  success: (message: string, durationMs?: number) => void;
  error: (message: string, durationMs?: number) => void;
  info: (message: string, durationMs?: number) => void;
  warning: (message: string, durationMs?: number) => void;
  hide: () => void;
};

const DEFAULT_DURATION_MS = 5000;

const TOAST_THEME: Record<ToastType, { bg: string; border: string; icon: string; iconColor: string; bar: string; txt: string }> = {
  success: {
    bg: '#0E2019',
    border: 'rgba(52, 211, 153, 0.45)',
    icon: 'checkmark-circle',
    iconColor: '#34D399',
    bar: '#34D399',
    txt: '#FFFFFF',
  },
  error: {
    bg: '#3B0A17',
    border: 'rgba(251, 113, 133, 0.48)',
    icon: 'alert-circle',
    iconColor: '#FB7185',
    bar: '#FB7185',
    txt: '#FFFFFF',
  },
  warning: {
    bg: '#382105',
    border: 'rgba(251, 191, 36, 0.48)',
    icon: 'warning',
    iconColor: '#FBBF24',
    bar: '#FBBF24',
    txt: '#FFFFFF',
  },
  info: {
    bg: '#10243A',
    border: 'rgba(96, 165, 250, 0.45)',
    icon: 'information-circle',
    iconColor: '#60A5FA',
    bar: '#60A5FA',
    txt: '#FFFFFF',
  },
};

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastPayload | null>(null);
  const seqRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slideAnim = useRef(new Animated.Value(0)).current;
  const barScale = useRef(new Animated.Value(1)).current;

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const hide = useCallback(() => {
    clearTimer();
    barScale.stopAnimation();
    Animated.timing(slideAnim, {
      toValue: 0,
      duration: 200,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setToast(null);
    });
  }, [clearTimer, slideAnim, barScale]);

  const show = useCallback((message: string, type: ToastType = 'info', durationMs = DEFAULT_DURATION_MS) => {
    const clean = message.trim();
    if (!clean) return;
    clearTimer();
    const id = ++seqRef.current;
    setToast({ id, type, message: clean, durationMs });

    slideAnim.setValue(0);
    barScale.setValue(1);

    Animated.spring(slideAnim, {
      toValue: 1,
      friction: 8,
      tension: 95,
      useNativeDriver: true,
    }).start();

    Animated.timing(barScale, {
      toValue: 0,
      duration: durationMs,
      easing: Easing.linear,
      useNativeDriver: true,
    }).start();

    timerRef.current = setTimeout(() => {
      if (seqRef.current === id) hide();
    }, durationMs);
  }, [clearTimer, slideAnim, barScale, hide]);

  useEffect(() => () => clearTimer(), [clearTimer]);

  const api: ToastApi = {
    show,
    success: (m, ms) => show(m, 'success', ms),
    error: (m, ms) => show(m, 'error', ms),
    info: (m, ms) => show(m, 'info', ms),
    warning: (m, ms) => show(m, 'warning', ms),
    hide,
  };

  const theme = toast ? TOAST_THEME[toast.type] : null;
  const translateY = slideAnim.interpolate({ inputRange: [0, 1], outputRange: [-90, 0] });
  const opacity = slideAnim.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 1] });
  const topOffset = Math.max(insets.top, 12) + 8;

  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast && theme && (
        <View pointerEvents="box-none" style={[st.host, { top: topOffset }]}>
          <Animated.View
            style={[
              st.pill,
              {
                backgroundColor: theme.bg,
                borderColor: theme.border,
                opacity,
                transform: [{ translateY }],
              },
            ]}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            <View style={st.row}>
              <Ionicons name={theme.icon as never} size={19} color={theme.iconColor} />
              <T style={[st.msg, { color: theme.txt }]} numberOfLines={3}>
                {toast.message}
              </T>
              <Pressable
                onPress={hide}
                hitSlop={10}
                style={st.closeBtn}
                accessibilityRole="button"
                accessibilityLabel="Close notification"
              >
                <Ionicons name="close" size={16} color="rgba(255,255,255,0.82)" />
              </Pressable>
            </View>
            <View style={st.barTrack}>
              <Animated.View
                style={[
                  st.barFill,
                  {
                    backgroundColor: theme.bar,
                    transform: [{ scaleX: barScale }],
                  },
                ]}
              />
            </View>
          </Animated.View>
        </View>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    const noop = () => {};
    return { show: noop, success: noop, error: noop, info: noop, warning: noop, hide: noop };
  }
  return ctx;
}

const st = StyleSheet.create({
  host: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 99999,
    elevation: 99999,
    alignItems: 'center',
  },
  pill: {
    width: '100%',
    maxWidth: 460,
    borderRadius: 15,
    borderWidth: 1,
    overflow: 'hidden',
    ...Platform.select({
      default: {
        shadowColor: '#000000',
        shadowOpacity: 0.28,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 6 },
        elevation: 18,
      },
      android: { elevation: 18 },
    }),
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 13,
    paddingVertical: 12,
  },
  msg: {
    flex: 1,
    fontFamily: font.semi,
    fontSize: 13,
    lineHeight: 18,
  },
  closeBtn: {
    width: 26,
    height: 26,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  barTrack: {
    height: 2.5,
    backgroundColor: 'rgba(255,255,255,0.12)',
    width: '100%',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    width: '100%',
  },
});
