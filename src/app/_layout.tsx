import {
  DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, DMSans_700Bold,
} from '@expo-google-fonts/dm-sans';
import { InstrumentSerif_400Regular } from '@expo-google-fonts/instrument-serif';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, router, usePathname } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, Text as RNText } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { AuthProvider, useAuth } from '@/lib/auth';
import { PreferencesProvider, usePreferences } from '@/lib/preferences';
import { PdfViewerProvider } from '@/lib/PdfViewerModal';
import { getItem, setItem } from '@/lib/storage';
import { ToastProvider } from '@/lib/Toast';
import { View } from '@/lib/ThemeUI';

const TEMPLE_INDEX_KEY = 'r2k.launch.templeIdx';
const MIN_LAUNCH_MS = 2200;

const TEMPLES = [
  {
    name: 'Thiruvannamalai',
    sub: 'Arunachaleswarar Temple',
    source: require('../../assets/images/temples/thiruvannamalai.jpg'),
  },
  {
    name: 'Melmalayanur',
    sub: 'Sri Angala Parameswari Temple',
    source: require('../../assets/images/temples/melmalayanur.jpg'),
  },
  {
    name: 'Tirupati',
    sub: 'Sri Venkateswara Temple',
    source: require('../../assets/images/temples/tirupati.jpg'),
  },
] as const;

const RAINBOW_BRAND: { ch: string; color: string }[] = [
  { ch: 'R', color: '#22C59B' },
  { ch: '2', color: '#22B8CF' },
  { ch: 'K', color: '#4C82FB' },
  { ch: ' ', color: 'transparent' },
  { ch: 'O', color: '#9C5CFF' },
  { ch: 'n', color: '#EC4899' },
  { ch: 'e', color: '#FFA928' },
];
const RAINBOW_LINE = ['#22C59B', '#22B8CF', '#4C82FB', '#9C5CFF', '#EC4899', '#FFA928'] as const;

function LaunchTemplate({
  templeIdx,
  message,
}: {
  templeIdx: number | null;
  message: string;
}) {
  const bar = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const breathe = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bar, { toValue: 1, duration: 1150, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
        Animated.timing(bar, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    pulse.start();
    return () => {
      loop.stop();
      pulse.stop();
    };
  }, [bar, breathe]);

  useEffect(() => {
    if (templeIdx !== null) {
      Animated.timing(fade, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    }
  }, [templeIdx, fade]);

  const tx = bar.interpolate({ inputRange: [0, 1], outputRange: [-110, 210] });
  const scale = breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.028] });
  const temple = templeIdx !== null ? TEMPLES[templeIdx % TEMPLES.length] : null;

  return (
    <View style={styles.splash}>
      <StatusBar style="light" />

      {/* Centered Sacred Temple Skeleton Artwork (80–90% width & height) */}
      {temple && (
        <Animated.View style={[styles.templeStage, { opacity: fade, transform: [{ scale }] }]} pointerEvents="none">
          <Image
            source={temple.source}
            style={styles.templeImg}
            resizeMode="contain"
          />
        </Animated.View>
      )}

      {/* Subtle top & bottom emerald vignette fades for seamless edge blending */}
      <LinearGradient
        colors={['rgba(14,32,25,0.92)', 'rgba(14,32,25,0.35)', 'rgba(14,32,25,0)']}
        style={styles.topFade}
        pointerEvents="none"
      />
      <LinearGradient
        colors={['rgba(14,32,25,0)', 'rgba(14,32,25,0.78)', 'rgba(14,32,25,0.98)']}
        style={styles.botFade}
        pointerEvents="none"
      />

      {/* Top Sacred Temple Caption */}
      {temple && (
        <Animated.View style={[styles.topCaption, { opacity: fade }]} pointerEvents="none">
          <RNText style={styles.templeOverline}>{temple.name.toUpperCase()}</RNText>
          <RNText style={styles.templeSub}>{temple.sub}</RNText>
        </Animated.View>
      )}

      {/* Bottom R2K One Branding + Progress */}
      <View style={styles.botOverlay}>
        <View style={styles.wordmarkRow}>
          {RAINBOW_BRAND.map((b, i) => (
            <RNText key={i} style={[styles.wordmarkCh, { color: b.color }]}>{b.ch}</RNText>
          ))}
        </View>
        <LinearGradient
          colors={[...RAINBOW_LINE]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.rainbowRule}
        />
        <View style={styles.progressTrack}>
          <Animated.View style={[styles.progressThumb, { transform: [{ translateX: tx }] }]} />
        </View>
        <RNText style={styles.launchMsg}>{message}</RNText>
        <RNText style={styles.launchFootTxt}>Rishika 2K Enterprises</RNText>
      </View>
    </View>
  );
}

SplashScreen.preventAutoHideAsync();

function Gate() {
  const { ready, session } = useAuth();
  const { isDark, colors: prefColors } = usePreferences();

  /* Rotate temple index (0 → 1 → 2 → 0) once per cold app open */
  const [templeIdx, setTempleIdx] = useState<number | null>(null);
  const [minDelayDone, setMinDelayDone] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const raw = await getItem(TEMPLE_INDEX_KEY);
        const prev = raw !== null ? Number(raw) : -1;
        const next = Number.isFinite(prev) ? (prev + 1) % TEMPLES.length : 0;
        if (alive) setTempleIdx(next);
        await setItem(TEMPLE_INDEX_KEY, String(next));
      } catch {
        if (alive) setTempleIdx(0);
      }
    })();
    const t = setTimeout(() => { if (alive) setMinDelayDone(true); }, MIN_LAUNCH_MS);
    return () => { alive = false; clearTimeout(t); };
  }, []);

  /* Theme is only meaningful inside the app — login page always uses light defaults. */
  const effectiveDark   = !!session && isDark;
  const effectiveCanvas = session ? prefColors.canvas : '#0E2019';
  const pathname = usePathname();
  const isPublic = pathname === '/login' || pathname === '/signup';
  const redirecting = ready && ((!session && !isPublic) || (!!session && isPublic));

  /* App fonts load ONCE at the root — every entry path (login or straight to
     the app via a saved session) gets the R2K typefaces. */
  const [fontsLoaded] = useFonts({
    InstrumentSerif_400Regular,
    DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, DMSans_700Bold,
  });

  /* Release the native splash once auth bootstrap and fonts are both done. */
  useEffect(() => {
    if (ready && fontsLoaded) SplashScreen.hideAsync().catch(() => {});
  }, [ready, fontsLoaded]);

  /* Login and signup are the only doors into the app: any screen hit without a session is
     sent back to login; a signed-in user never sits on the login screen. */
  useEffect(() => {
    if (!ready) return;
    if (!session && !isPublic) router.replace('/login');
    if (session && isPublic) router.replace('/(tabs)');
  }, [ready, session, isPublic]);

  const showLaunch = !ready || !fontsLoaded || redirecting || !minDelayDone;

  // App default; screens with their own header colour override it via ScreenStatusBar
  const statusStyle: 'dark' | 'light' = (showLaunch || !session)
    ? 'light'
    : prefColors.statusBar;

  /* Hold the rotating sacred temple launch screen until fonts, auth check,
     initial route redirect, AND minimum display window complete. */
  if (showLaunch) {
    return (
      <LaunchTemplate
        templeIdx={templeIdx}
        message={!ready || !fontsLoaded ? 'Starting R2K One…' : (session ? 'Opening dashboard…' : 'Preparing sign in…')}
      />
    );
  }

  return (
    <ThemeProvider value={effectiveDark ? DarkTheme : DefaultTheme}>
      <StatusBar style={statusStyle} animated />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: effectiveCanvas } }}>
        <Stack.Screen name="login" />
        <Stack.Screen name="signup" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="product/[uid]" options={{ headerShown: true, title: 'Item', headerBackTitle: 'Stock' }} />
      </Stack>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ToastProvider>
        <AuthProvider>
          <PreferencesProvider>
            <PdfViewerProvider>
              <Gate />
            </PdfViewerProvider>
          </PreferencesProvider>
        </AuthProvider>
      </ToastProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0E2019',
    overflow: 'hidden',
  },
  templeStage: {
    position: 'absolute',
    width: '90%',
    height: '86%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  templeImg: {
    width: '100%',
    height: '100%',
  },
  topFade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 150,
  },
  botFade: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 220,
  },
  topCaption: {
    position: 'absolute',
    top: 56,
    left: 20,
    right: 20,
    alignItems: 'center',
  },
  templeOverline: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 3.2,
    color: '#E8C97A',
  },
  templeSub: {
    fontSize: 11.5,
    color: 'rgba(255,255,255,0.62)',
    letterSpacing: 0.4,
    marginTop: 4,
  },
  botOverlay: {
    position: 'absolute',
    bottom: 36,
    left: 24,
    right: 24,
    alignItems: 'center',
  },
  wordmarkRow: { flexDirection: 'row', alignItems: 'center' },
  wordmarkCh: { fontSize: 27, fontWeight: '800', letterSpacing: 1.4 },
  rainbowRule: { width: 132, height: 2.5, borderRadius: 2, marginTop: 8, opacity: 0.9 },
  progressTrack: {
    width: 170,
    height: 3.5,
    borderRadius: 2,
    marginTop: 14,
    backgroundColor: 'rgba(255,255,255,0.12)',
    overflow: 'hidden',
  },
  progressThumb: { width: 84, height: '100%', borderRadius: 2, backgroundColor: '#34D399' },
  launchMsg: { fontSize: 12, color: 'rgba(255,255,255,0.72)', marginTop: 8, letterSpacing: 0.2 },
  launchFootTxt: { fontSize: 10.5, color: 'rgba(200,169,107,0.70)', letterSpacing: 0.5, marginTop: 6 },
});
