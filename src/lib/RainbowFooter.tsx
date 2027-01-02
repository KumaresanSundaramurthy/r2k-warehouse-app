import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { router, usePathname } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Keyboard, Platform, StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { font } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { T } from '@/lib/T';
import { canViewModule } from '@/lib/useModuleAccess';
import { Ionicons, Pressable, View } from '@/lib/ThemeUI';

type FooterTab = {
  key: string;
  label: string;
  icon: string;
  iconOff: string;
  href: string;
  match: (path: string) => boolean;
};

const LEFT_TABS: FooterTab[] = [
  {
    key: 'index',
    label: 'Home',
    icon: 'home',
    iconOff: 'home-outline',
    href: '/',
    match: (p) => p === '/' || p === '/index' || p === '/(tabs)' || p === '/(tabs)/index',
  },
  {
    key: 'invoices',
    label: 'Invoices',
    icon: 'receipt',
    iconOff: 'receipt-outline',
    href: '/modules/invoices',
    match: (p) => p.startsWith('/modules/invoices'),
  },
];

const RIGHT_TABS: FooterTab[] = [
  {
    key: 'products',
    label: 'Products',
    icon: 'pricetag',
    iconOff: 'pricetag-outline',
    href: '/modules/products',
    match: (p) => p.startsWith('/modules/products') || p.startsWith('/product') || p.startsWith('/stock'),
  },
  {
    key: 'me',
    label: 'Account',
    icon: 'person',
    iconOff: 'person-outline',
    href: '/me',
    match: (p) => p.startsWith('/me'),
  },
];

/* Option A — Jewel/Silk Rainbow flowing smoothly left → right */
const RAINBOW_COLORS = ['#0F5132', '#0D7A6F', '#1D4ED8', '#6D28D9', '#BE185D', '#B45309'] as const;
const RAINBOW_LOCATIONS = [0, 0.2, 0.42, 0.64, 0.84, 1] as const;

/* Hide footer on full-screen create/edit forms so the keyboard & Save CTA stay clear. */
function isHiddenRoute(pathname: string): boolean {
  return (
    pathname.endsWith('/new')
    || pathname.endsWith('-new')
    || pathname.includes('/edit')
    || pathname.endsWith('-edit')
    || /\/modules\/[^/]+\/\d+(\/|$)/.test(pathname)
  );
}

export default function RainbowFooter({ activeTabName }: { activeTabName?: string }) {
  const { session } = useAuth();
  const insets = useSafeAreaInsets();
  const pathname = usePathname() || '/';
  const [bootTick, setBootTick] = useState(0);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardOpen(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardOpen(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  if (isHiddenRoute(pathname) || keyboardOpen) return null;

  const hubFocused = activeTabName
    ? activeTabName === 'hub'
    : pathname.startsWith('/hub')
      || (pathname.startsWith('/modules/')
        && !pathname.startsWith('/modules/invoices')
        && !pathname.startsWith('/modules/products'));

  const isFocused = (t: FooterTab) => (activeTabName ? activeTabName === t.key : t.match(pathname));
  const bottomPad = Math.max(insets.bottom, 6);

  const onTabPress = (tab: FooterTab) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (pathname === tab.href) return; // already here — no-op
    router.navigate(tab.href as any); // navigate() pops to existing screen; push() duplicates
  };

  const onHubPage = activeTabName
    ? activeTabName === 'hub'
    : pathname === '/hub' || pathname === '/(tabs)/hub' || pathname.startsWith('/hub/');

  const onCenterPress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setBootTick((t) => t + 1);
    router.navigate((onHubPage ? '/' : '/hub') as any);
  };

  return (
    <View pointerEvents="box-none" style={st.outer}>
      <View style={[st.barShell, { paddingBottom: bottomPad }]}>
        <LinearGradient
          colors={[...RAINBOW_COLORS]}
          locations={[...RAINBOW_LOCATIONS]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={['rgba(255,255,255,0.18)', 'rgba(255,255,255,0.03)', 'rgba(0,0,0,0.22)']}
          locations={[0, 0.35, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={st.topHighlight} pointerEvents="none" />

        <View style={st.row}>
          {LEFT_TABS.filter((t) => (t.key === 'invoices' ? canViewModule(session, ['invoices', 'sales']) : true)).map((t) => (
            <NavItem key={t.key} tab={t} focused={isFocused(t)} onPress={() => onTabPress(t)} />
          ))}

          <Pressable
            onPress={onCenterPress}
            style={st.centerSlot}
            accessibilityRole="tab"
            accessibilityLabel="Menus"
            accessibilityState={{ selected: hubFocused }}
          >
            <T style={[st.centerLabel, hubFocused && st.labelActive]}>Menus</T>
          </Pressable>

          {RIGHT_TABS.filter((t) => (t.key === 'products' ? canViewModule(session, ['products', 'inventory']) : true)).map((t) => (
            <NavItem key={t.key} tab={t} focused={isFocused(t)} onPress={() => onTabPress(t)} />
          ))}
        </View>
      </View>

      <CenterMedallion focused={hubFocused} bootTick={bootTick} onPress={onCenterPress} />
    </View>
  );
}

function NavItem({ tab, focused, onPress }: { tab: FooterTab; focused: boolean; onPress: () => void }) {
  const scale = useRef(new Animated.Value(1)).current;
  const pop = (to: number) =>
    Animated.spring(scale, { toValue: to, friction: 6, tension: 130, useNativeDriver: true }).start();

  return (
    <Pressable
      onPressIn={() => pop(0.92)}
      onPressOut={() => pop(1)}
      onPress={onPress}
      style={st.itemTouch}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={tab.label}
    >
      <Animated.View style={[st.itemInner, { transform: [{ scale }, { translateY: focused ? -1.5 : 0 }] }]}>
        <View style={st.iconPill}>
          <Ionicons
            name={(focused ? tab.icon : tab.iconOff) as never}
            size={focused ? 22 : 20}
            color={focused ? '#FFFFFF' : 'rgba(255,255,255,0.68)'}
          />
        </View>
        <T style={[st.label, focused && st.labelActive]} numberOfLines={1}>
          {tab.label}
        </T>
        <View style={[st.activeBar, focused && st.activeBarOn]} />
      </Animated.View>
    </Pressable>
  );
}

const BOOT_COLORS = [
  '#22C59B', '#22B8CF', '#4C82FB',
  '#34D399', '#FDE68A', '#9C5CFF',
  '#60A5FA', '#EC4899', '#FFA928',
] as const;

const BOOT_DELAYS = [
  0, 45, 90,
  45, 90, 135,
  90, 135, 180,
] as const;

function CenterMedallion({ focused, bootTick, onPress }: { focused: boolean; bootTick: number; onPress: () => void }) {
  const pressScale = useRef(new Animated.Value(1)).current;
  const gridSpin = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const tiles = useRef(Array.from({ length: 9 }, () => new Animated.Value(0))).current;
  const glowTiles = useRef(Array.from({ length: 9 }, () => new Animated.Value(0))).current;

  const playBoot = useCallback(() => {
    gridSpin.setValue(0);
    pulse.setValue(0);
    tiles.forEach((v) => v.setValue(0));
    glowTiles.forEach((v) => v.setValue(0));

    Animated.parallel([
      Animated.timing(pulse, {
        toValue: 1,
        duration: 560,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(gridSpin, {
        toValue: 1,
        duration: 520,
        easing: Easing.out(Easing.back(1.25)),
        useNativeDriver: true,
      }),
      ...tiles.map((val, i) =>
        Animated.sequence([
          Animated.delay(BOOT_DELAYS[i]),
          Animated.timing(val, {
            toValue: 1,
            duration: 130,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(val, {
            toValue: 0,
            duration: 240,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      ),
      ...glowTiles.map((val, i) =>
        Animated.sequence([
          Animated.delay(BOOT_DELAYS[i]),
          Animated.timing(val, {
            toValue: 1,
            duration: 110,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(val, {
            toValue: 0,
            duration: 300,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
      ),
    ]).start(() => {
      gridSpin.setValue(0);
      pulse.setValue(0);
    });
  }, [gridSpin, pulse, tiles, glowTiles]);

  useEffect(() => {
    if (bootTick > 0) playBoot();
  }, [bootTick, playBoot]);

  const pop = (to: number) =>
    Animated.spring(pressScale, { toValue: to, friction: 6, tension: 120, useNativeDriver: true }).start();

  const rotate = gridSpin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] });
  const ringScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.55] });
  const ringOpacity = pulse.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.85, 0] });

  return (
    <View pointerEvents="box-none" style={st.medallionWrap}>
      {/* Expanding Windows-boot halo pulse ring */}
      <Animated.View
        pointerEvents="none"
        style={[
          st.bootRing,
          {
            opacity: ringOpacity,
            transform: [{ scale: ringScale }],
          },
        ]}
      />

      <Pressable
        onPressIn={() => pop(0.92)}
        onPressOut={() => pop(1)}
        onPress={onPress}
        accessibilityRole="tab"
        accessibilityLabel="Menus"
        accessibilityState={{ selected: focused }}
      >
        <Animated.View style={[st.medallionHalo, { transform: [{ scale: pressScale }] }]}>
          <LinearGradient
            colors={focused ? ['#15603A', '#0F5132', '#0B3E26'] : ['#163226', '#0E2019', '#091510']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[st.medallion, focused && st.medallionActive]}
          >
            <Animated.View style={[st.bootGrid, { transform: [{ rotate }] }]}>
              {[0, 1, 2].map((row) => (
                <View key={row} style={st.bootRow}>
                  {[0, 1, 2].map((col) => {
                    const idx = row * 3 + col;
                    const tileScale = tiles[idx].interpolate({
                      inputRange: [0, 0.45, 1],
                      outputRange: [1, 0.35, 1.24],
                    });
                    return (
                      <Animated.View
                        key={col}
                        style={[
                          st.bootTile,
                          focused && idx === 4 && st.bootTileCenterOn,
                          { transform: [{ scale: tileScale }] },
                        ]}
                      >
                        <Animated.View
                          style={[
                            StyleSheet.absoluteFill,
                            st.bootTileFill,
                            {
                              backgroundColor: BOOT_COLORS[idx],
                              opacity: glowTiles[idx],
                            },
                          ]}
                        />
                      </Animated.View>
                    );
                  })}
                </View>
              ))}
            </Animated.View>
          </LinearGradient>
        </Animated.View>
      </Pressable>
    </View>
  );
}

const barShadow = Platform.select({
  default: {
    shadowColor: '#0E2019',
    shadowOpacity: 0.24,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -6 },
    elevation: 16,
  },
  android: { elevation: 16 },
}) as object;

const medallionShadow = Platform.select({
  default: {
    shadowColor: '#0E2019',
    shadowOpacity: 0.34,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 18,
  },
  android: { elevation: 18 },
}) as object;

const st = StyleSheet.create({
  outer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 50,
  },
  barShell: {
    width: '100%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
    paddingTop: 6,
    ...barShadow,
  },
  topHighlight: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.30)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    height: 50,
  },

  itemTouch: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 2 },
  itemInner: { alignItems: 'center', justifyContent: 'center', gap: 3 },
  iconPill: {
    width: 36,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: font.med,
    fontSize: 10.5,
    color: 'rgba(255, 255, 255, 0.72)',
    letterSpacing: 0.15,
  },
  labelActive: {
    fontFamily: font.bold,
    color: '#FFFFFF',
  },
  activeBar: {
    width: 16,
    height: 2.5,
    borderRadius: 99,
    backgroundColor: 'transparent',
    marginTop: 2,
  },
  activeBarOn: {
    backgroundColor: '#FDE68A',
  },

  centerSlot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 5,
    height: 50,
  },
  centerLabel: {
    fontFamily: font.semi,
    fontSize: 10.5,
    color: 'rgba(255, 255, 255, 0.90)',
    letterSpacing: 0.2,
  },

  medallionWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: -20,
    alignItems: 'center',
  },
  medallionHalo: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#F6F4EE',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
    ...medallionShadow,
  },
  medallion: {
    width: '100%',
    height: '100%',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#C8A96B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  medallionActive: {
    borderColor: '#FDE68A',
    borderWidth: 2,
  },
  bootRing: {
    position: 'absolute',
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: 2.5,
    borderColor: '#FDE68A',
  },
  bootGrid: {
    width: 22,
    height: 22,
    justifyContent: 'space-between',
  },
  bootRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  bootTile: {
    width: 5.5,
    height: 5.5,
    borderRadius: 1.6,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  bootTileCenterOn: {
    backgroundColor: '#FDE68A',
  },
  bootTileFill: {
    borderRadius: 1.6,
  },
});
