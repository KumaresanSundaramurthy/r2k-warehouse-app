/**
 * R2K One Branded Animated Loader & Processing Overlay.
 *
 * Single source of truth: renders the Rainbow Footprint-R mark with silky
 * 60fps native-driver dual counter-rotating emerald & champagne-gold arcs,
 * breathing glow, smooth fade-in entrance, and high-contrast backing disc on
 * light backgrounds so it looks sharp & unified on EVERY screen size.
 */
import React, { useEffect, useRef } from 'react';
import {
  Animated, Easing, StyleSheet,
} from 'react-native';

import { font, lux } from '@/lib/appTheme';
import { T } from '@/lib/T';
import { View } from '@/lib/ThemeUI';

const R2K_MARK = require('../../assets/images/r2k-logo/r2k-erp-mark.png');

export function BrandLoader({
  message,
  size = 44,
  dark = false,
}: {
  message?: string;
  size?: number;
  dark?: boolean;
}) {
  const spin = useRef(new Animated.Value(0)).current;
  const counterSpin = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const enter = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(enter, {
      toValue: 1,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();

    const spinLoop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 1250,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    const counterLoop = Animated.loop(
      Animated.timing(counterSpin, {
        toValue: 1,
        duration: 2100,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );

    spinLoop.start();
    counterLoop.start();
    pulseLoop.start();
    return () => {
      spinLoop.stop();
      counterLoop.stop();
      pulseLoop.stop();
    };
  }, [enter, spin, counterSpin, pulse]);

  /* Normalize into 2 crisp, balanced tiers (mini vs standard) — both with clean white backing disc */
  const isMini = size <= 32;
  const outer = isMini ? 48 : 66;
  const mid = isMini ? 39 : 55;
  const disc = isMini ? 33 : 45;
  const markSize = isMini ? 22 : 30;
  const outerStroke = isMini ? 2.2 : 2.5;
  const innerStroke = isMini ? 1.8 : 2.0;

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const rotateRev = counterSpin.interpolate({ inputRange: [0, 1], outputRange: ['360deg', '0deg'] });
  const markScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1.04] });
  const glowOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.06, 0.14] });
  const enterScale = enter.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] });

  return (
    <Animated.View style={[st.wrap, { opacity: enter, transform: [{ scale: enterScale }] }]}>
      <View style={{ width: outer, height: outer, alignItems: 'center', justifyContent: 'center' }}>
        {/* Ambient breathing emerald glow */}
        <Animated.View
          style={[
            st.glow,
            {
              width: outer + (isMini ? 8 : 14),
              height: outer + (isMini ? 8 : 14),
              borderRadius: (outer + (isMini ? 8 : 14)) / 2,
              backgroundColor: dark ? '#34D399' : '#1B6B46',
              opacity: glowOpacity,
              transform: [{ scale: markScale }],
            },
          ]}
        />

        {/* Outer rotating gold / emerald arc — tuned contrast for light vs dark */}
        <Animated.View
          style={[
            st.ringBase,
            {
              width: outer,
              height: outer,
              borderRadius: outer / 2,
              borderWidth: outerStroke,
              borderColor: dark ? 'rgba(200, 169, 107, 0.18)' : 'rgba(27, 107, 70, 0.10)',
              borderTopColor: dark ? lux.gold : lux.emerald,
              borderRightColor: dark ? '#34D399' : '#B69350',
              transform: [{ rotate }],
            },
          ]}
        />

        {/* Inner counter-rotating accent arc */}
        <Animated.View
          style={[
            st.ringBase,
            {
              width: mid,
              height: mid,
              borderRadius: mid / 2,
              borderWidth: innerStroke,
              borderColor: dark ? 'rgba(52, 211, 153, 0.10)' : 'rgba(182, 147, 80, 0.14)',
              borderBottomColor: dark ? '#34D399' : '#C89B3C',
              borderLeftColor: dark ? 'rgba(200, 169, 107, 0.85)' : '#2E8B63',
              transform: [{ rotate: rotateRev }],
            },
          ]}
        />

        {/* Soft circular white backing disc on EVERY background (light & dark) */}
        <View
          style={[
            st.lightDisc,
            {
              width: disc,
              height: disc,
              borderRadius: disc / 2,
            },
          ]}
        />

        {/* Center Rainbow Footprint-R mark */}
        <Animated.Image
          source={R2K_MARK}
          resizeMode="contain"
          style={[
            st.mark,
            {
              width: markSize,
              height: markSize,
              transform: [{ scale: markScale }],
            },
          ]}
        />
      </View>

      {!!message && (
        <T style={[st.msg, dark && st.msgDark]}>{message}</T>
      )}
    </Animated.View>
  );
}

/**
 * Full-screen translucent processing overlay to block double-taps
 * during Login, Save, Update, Delete, and critical API actions.
 */
export function ProcessingOverlay({
  visible,
  message = 'Processing…',
}: {
  visible: boolean;
  message?: string;
}) {
  if (!visible) return null;
  return (
    <View style={[StyleSheet.absoluteFill, st.overlay]} pointerEvents="auto">
      <BrandLoader message={message} size={54} dark />
    </View>
  );
}

const st = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  glow: {
    position: 'absolute',
  },
  ringBase: {
    position: 'absolute',
  },
  lightDisc: {
    position: 'absolute',
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderWidth: 1,
    borderColor: 'rgba(27, 107, 70, 0.08)',
    shadowColor: '#0E2019',
    shadowOpacity: 0.10,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  mark: {
    zIndex: 2,
  },
  msg: {
    fontFamily: font.semi,
    fontSize: 13,
    color: lux.inkSoft,
    letterSpacing: 0.2,
  },
  msgDark: {
    color: '#F6F4EE',
    textShadowColor: 'rgba(0, 0, 0, 0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  overlay: {
    zIndex: 9999,
    elevation: 9999,
    backgroundColor: 'rgba(15, 20, 18, 0.50)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
});
