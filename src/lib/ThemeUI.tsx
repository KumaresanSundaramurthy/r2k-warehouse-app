/**
 * ThemeUI — SINGLE SOURCE OF TRUTH for app-wide Theme Mode (Light / System / Dark)
 * and 7-Level Text Size (`app_text_scale`: 1..7).
 *
 * Every screen and shared component imports `View`, `Pressable`, `ScrollView`,
 * `FlatList`, `TextInput`, `SafeAreaView`, and `Ionicons` from here.
 * Changing a color token or scaling rule in THIS file immediately updates
 * every page, modal, filter sheet, card, input, and icon across the whole app.
 */
import { Ionicons as RNIonicons } from '@expo/vector-icons';
import React, { createContext, forwardRef, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  FlatList as RNFlatList,
  FlatListProps,
  Keyboard,
  Platform,
  Pressable as RNPressable,
  PressableProps,
  ScrollView as RNScrollView,
  ScrollViewProps,
  StyleProp,
  StyleSheet,
  TextInput as RNTextInput,
  TextInputProps,
  View as RNView,
  ViewProps,
} from 'react-native';
import {
  SafeAreaView as RNSafeAreaView,
  SafeAreaViewProps,
} from 'react-native-safe-area-context';

import { usePreferences } from '@/lib/preferences';

/**
 * Use this for logo backing boxes that MUST remain crisp pure white even in dark mode
 * (visually identical to #FFFFFF, intentionally excluded from dark surface mapping).
 */
export const KEEP_WHITE = '#FEFFFF';
export const KEEP_DARK = '#0E2018';
export const KEEP_GOLD = '#E8C97A';

type ColorRole = 'bg' | 'border' | 'fg';

/* ── Centralized Light → Dark color maps (single source of truth) ── */
const BG_DARK_MAP: Record<string, string> = {
  // App canvases
  '#f6f4ee': '#0D1512',
  '#faf8f5': '#0D1512',
  '#f4f6f9': '#0D1512',
  '#f9f7f4': '#0D1512',
  '#f8f7f3': '#0D1512',
  '#f7f5f0': '#0D1512',
  '#fafaf8': '#0D1512',
  '#faf9f6': '#0D1512',

  // Primary white cards / sheets / inputs
  '#ffffff': '#16221D',
  '#fff': '#16221D',

  // Soft surfaces / input wells / secondary pills
  '#f1f5f2': '#0D1512',
  '#f7faf8': '#1C2B25',
  '#f7f9f7': '#0F1A15',
  '#f8faf8': '#1A2923',
  '#f8fbf9': '#1A2923',
  '#fafbf9': '#17241F',
  '#f5f8f6': '#1A2923',
  '#f4f8f5': '#1A2923',
  '#f4f9f6': '#1A2923',
  '#f3f8f5': '#192922',
  '#f3f6f4': '#1A2923',
  '#edf1ee': '#1D2C26',
  '#ecf0ed': '#1D2C26',
  '#ecf2ee': '#20332B',
  '#edf4f0': '#1B2D25',
  '#eff3f0': '#1B2C25',
  '#eaf0ec': '#1E3028',
  '#e7efe9': '#1F322A',
  '#e3ece5': '#21362D',
  '#e3ece6': '#21362D',
  '#dceae2': '#1F382D',
  '#f0ede5': '#1D2C26',
  '#f4f0e9': '#1D2C26',
  '#f5f7f5': '#1D2C26',
  '#f1f3f2': '#1D2C26',
  '#f3f4f2': '#1D2C26',
  '#f5f3ee': '#1D2C26',
  '#f1f3f9': '#1D2C26',
  '#f1f5f9': '#1D2C26',
  '#f3f4f6': '#1D2C26',
  '#f4f5f6': '#1D2C26',
  '#f8fafc': '#182420',
  '#f9fafb': '#182420',
  '#f7f7f5': '#1D2C26',
  '#f6f8f7': '#1D2C26',
  '#f2f4f3': '#1D2C26',
  '#eceae4': '#22332C',
  '#eae7df': '#22332C',
  '#e5eae6': '#23352D',
  '#e7e3d8': '#23352D',
  '#d7e3db': '#243A30',
  '#a9beb1': '#3B5549',

  // Tinted quiet-luxury bands & badges
  '#eef4f0': '#13221C',
  '#e2f0e8': '#1A382B',
  '#e6f0eb': '#183026',
  '#e6f1eb': '#183026',
  '#e6f3ec': '#183026',
  '#e7f6ec': '#183026',
  '#e7f6ee': '#183026',
  '#edf8f3': '#183026',
  '#ecfdf5': '#153025',
  '#e8f5e9': '#173025',
  '#f0fdf4': '#153025',
  '#d1fae5': '#1C3F30',

  // Amber / gold tints
  '#fcf3e6': '#2E2414',
  '#fdf3e3': '#2E2414',
  '#fcf7ea': '#252116',
  '#f5e7c3': '#3B3019',
  '#f6e7c1': '#3B3019',
  '#fde68a': '#443618',
  '#fffbeb': '#2E2414',
  '#fef3c7': '#382B14',
  '#fff3e0': '#332515',
  '#fef6f3': '#331E1A',

  // Red / rose / coral tints
  '#fdf0f3': '#321922',
  '#fcebed': '#321922',
  '#fef2f2': '#321922',
  '#fee2e2': '#3A1D24',
  '#fdede9': '#351F1B',
  '#fce4ec': '#331A24',

  // Slate / blue tints
  '#eef1f7': '#1B2538',
  '#eef1fd': '#1B2538',
  '#eff6ff': '#19263B',
  '#f0f9ff': '#17283A',
  '#e0f2fe': '#1A3147',
  '#dbeafe': '#1D304A',

  // Teal tints
  '#e6f4f2': '#132B29',
  '#e4f5f2': '#132B29',
  '#ccfbf1': '#153633',

  // Violet tints
  '#f2edfd': '#241C3A',
  '#eeebfa': '#241C3A',
  '#f5f3ff': '#241C3A',
  '#ede9fe': '#2B2145',
};

const BORDER_DARK_MAP: Record<string, string> = {
  '#e1e8e3': '#263B32',
  '#eaefea': '#263B32',
  '#dde5df': '#2B4238',
  '#dce5de': '#2C4339',
  '#c5d8cd': '#2D4A3E',
  '#c6d4cb': '#30493E',
  '#e5eae6': '#24372F',
  '#e7e3d8': '#24372F',
  '#d7e3db': '#294036',
  '#e6e1d6': '#24372F',
  '#e5dfd5': '#24372F',
  '#eee8df': '#23352D',
  '#f0f3f0': '#23352D',
  '#f0ede5': '#23352D',
  '#e5e5e3': '#263830',
  '#e1e6e2': '#263830',
  '#dde4df': '#294036',
  '#e2e8f0': '#263830',
  '#e5e7eb': '#263830',
  '#f3f4f6': '#23352D',
  '#f1f5f9': '#23352D',
  '#e9edf2': '#263830',
  '#e2e6f0': '#263830',
  '#cbd5e1': '#2F453B',
  '#d1d5db': '#2F453B',
  '#ccccc8': '#2F453B',
  '#eceae4': '#24372F',
  '#ece7dc': '#24372F',
  '#ebe8e0': '#24372F',
  '#d9e2dc': '#2A4137',
  '#e0e6e2': '#263830',
  '#dfe5e1': '#263830',
  '#dcd7cc': '#2C3F36',
  '#ead9b1': '#5C4B28',
  '#f4cbd5': '#5C2938',
  '#fecaca': '#5C2938',
  '#fde68a': '#5C4A22',
  '#cfe7da': '#264E3D',
  '#bbf7d0': '#264E3D',
  '#ffffff': '#24372F',
  '#fff': '#24372F',
};

const FG_DARK_MAP: Record<string, string> = {
  // Primary dark inks → crisp off-white
  '#183024': '#F3F6F4',
  '#111d17': '#F3F6F4',
  '#0f1713': '#F3F6F4',
  '#141419': '#F3F6F4',
  '#0d0d0d': '#F3F6F4',
  '#111827': '#F3F6F4',
  '#1e293b': '#F3F6F4',
  '#0f172a': '#F3F6F4',
  '#1a202c': '#F3F6F4',
  '#1f2937': '#F3F6F4',
  // Brand forest ink reserved for text/icons on bright gold buttons (#C8A96B)
  '#0e2019': '#0E2019',
  '#132c22': '#132C22',
  '#222': '#F3F6F4',
  '#222222': '#F3F6F4',
  '#333': '#E5ECE8',
  '#333333': '#E5ECE8',
  '#000': '#F3F6F4',
  '#000000': '#F3F6F4',

  // Soft inks
  '#45574d': '#C5D2CA',
  '#586e62': '#9FB3A8',
  '#566a60': '#9FB3A8',
  '#415249': '#C5D2CA',
  '#3d3d46': '#C5D2CA',
  '#4b4b4b': '#C5D2CA',
  '#334155': '#C5D2CA',
  '#374151': '#C5D2CA',
  '#475569': '#B9C8BF',
  '#4b5563': '#B9C8BF',
  '#2d3748': '#D0DDD5',

  // Muted inks
  '#6e7e75': '#8FA398',
  '#6a7b72': '#8FA398',
  '#75757f': '#94A69C',
  '#888': '#94A69C',
  '#888888': '#94A69C',
  '#64748b': '#94A89D',
  '#6b7280': '#94A89D',
  '#6c757d': '#94A89D',

  // Faint inks
  '#96a39c': '#74897E',
  '#a8a5a0': '#7E9187',
  '#94a3b8': '#7A8F84',
  '#9ca3af': '#7A8F84',

  // Accents lifted for WCAG legibility on dark cards
  '#1b6b46': '#6EE7B7',
  '#134e34': '#6EE7B7',
  '#0f7647': '#6EE7B7',
  '#166b57': '#6EE7B7',
  '#1e9e5a': '#6EE7B7',
  '#16a34a': '#6EE7B7',
  '#b45309': '#FBBF24',
  '#d97706': '#FBBF24',
  '#be123c': '#FDA4AF',
  '#b91c1c': '#FDA4AF',
  '#d5384f': '#FDA4AF',
  '#dc2626': '#FDA4AF',
  '#3b4c7a': '#93C5FD',
  '#4f63d2': '#A5B4FC',
  '#3d50c3': '#A5B4FC',
  '#312e81': '#C7D2FE',
  '#0f766e': '#5EEAD4',
  '#0f9b8e': '#5EEAD4',
  '#6d28d9': '#C4B5FD',
  '#6d5bd0': '#C4B5FD',
  '#8a6727': '#E5C98B',
  '#9a7837': '#E5C98B',
};

const BG_KEYS = new Set(['backgroundColor']);
const BORDER_KEYS = new Set([
  'borderColor',
  'borderTopColor',
  'borderBottomColor',
  'borderLeftColor',
  'borderRightColor',
  'borderStartColor',
  'borderEndColor',
]);
const FG_KEYS = new Set(['color', 'textDecorationColor']);

function parseHexRgb(hex: string): [number, number, number] | null {
  const s = hex.trim().toLowerCase();
  if (s.length === 4 && s[0] === '#') {
    const r = parseInt(s[1] + s[1], 16);
    const g = parseInt(s[2] + s[2], 16);
    const b = parseInt(s[3] + s[3], 16);
    return Number.isNaN(r + g + b) ? null : [r, g, b];
  }
  if (s.length === 7 && s[0] === '#') {
    const r = parseInt(s.slice(1, 3), 16);
    const g = parseInt(s.slice(3, 5), 16);
    const b = parseInt(s.slice(5, 7), 16);
    return Number.isNaN(r + g + b) ? null : [r, g, b];
  }
  return null;
}

function toHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/**
 * Deterministic luminance/hue fallback so ANY light background, light border,
 * or dark text color anywhere in the app automatically adapts to dark mode.
 */
function autoDarkColor(role: ColorRole, key: string): string | null {
  const rgb = parseHexRgb(key);
  if (!rgb) return null;
  const [r, g, b] = rgb;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max === 0 ? 0 : (max - min) / max;

  if (role === 'bg') {
    if (lum <= 0.78) return null; // preserve dark/brand saturated buttons & headers
    if (sat < 0.14) {
      if (lum >= 0.965) return '#16221D';
      if (lum >= 0.925) return '#1B2923';
      if (lum >= 0.86) return '#21322A';
      return '#263B32';
    }
    // Tinted pastel badge/banner → dark translucent same-hue surface
    return toHex(19 * 0.78 + r * 0.22, 32 * 0.78 + g * 0.22, 27 * 0.78 + b * 0.22);
  }

  if (role === 'border') {
    if (lum <= 0.65) return null;
    if (sat < 0.16) return '#283D34';
    return toHex(28 * 0.68 + r * 0.32, 43 * 0.68 + g * 0.32, 37 * 0.68 + b * 0.32);
  }

  // fg (text & icons): keep light/white text crisp, lift dark text/accents cleanly
  if (lum >= 0.45) return null;
  if (sat < 0.20) {
    if (lum < 0.18) return '#F3F6F4';
    if (lum < 0.30) return '#C9D6CE';
    return '#9BB0A5';
  }
  // Saturated dark accent → lift brightness while keeping original hue
  return toHex(r * 0.52 + 255 * 0.48, g * 0.52 + 255 * 0.48, b * 0.52 + 255 * 0.48);
}

export function mapColor(role: ColorRole, value: unknown, isDark: boolean): any {
  if (!isDark || typeof value !== 'string') return value;
  const key = value.trim().toLowerCase();
  if (
    key === KEEP_WHITE.toLowerCase()
    || key === KEEP_DARK.toLowerCase()
    || key === KEEP_GOLD.toLowerCase()
  ) return value;
  if (role === 'bg') return BG_DARK_MAP[key] ?? autoDarkColor('bg', key) ?? value;
  if (role === 'border') return BORDER_DARK_MAP[key] ?? autoDarkColor('border', key) ?? value;
  if (Object.prototype.hasOwnProperty.call(FG_DARK_MAP, key)) return FG_DARK_MAP[key];
  return autoDarkColor('fg', key) ?? value;
}

/**
 * Recursively maps a React Native style prop for the active theme (and optional
 * text scaling for `TextInput`). In Light mode with default scale, returns the
 * original reference untouched for zero runtime overhead.
 */
export function mapStyle<T>(style: StyleProp<T>, isDark: boolean, textScale = 1): StyleProp<T> {
  if (!style || (!isDark && textScale === 1)) return style;

  if (Array.isArray(style)) {
    let changed = false;
    const next = style.map((item) => {
      const mapped = mapStyle(item as StyleProp<T>, isDark, textScale);
      if (mapped !== item) changed = true;
      return mapped;
    });
    return (changed ? next : style) as StyleProp<T>;
  }

  if (typeof style !== 'object') {
    // Registered numeric style ID (legacy): flatten only when modifying.
    if (typeof style === 'number') {
      const flat = StyleSheet.flatten(style as StyleProp<any>);
      return mapStyle(flat, isDark, textScale) as StyleProp<T>;
    }
    return style;
  }

  const obj = style as Record<string, any>;
  let next: Record<string, any> | null = null;

  const ensureCopy = () => {
    if (!next) next = { ...obj };
    return next;
  };

  if (isDark) {
    for (const k of Object.keys(obj)) {
      const v = obj[k];
      if (typeof v !== 'string') continue;
      if (BG_KEYS.has(k)) {
        const mapped = mapColor('bg', v, true);
        if (mapped !== v) ensureCopy()[k] = mapped;
      } else if (BORDER_KEYS.has(k)) {
        const mapped = mapColor('border', v, true);
        if (mapped !== v) ensureCopy()[k] = mapped;
      } else if (FG_KEYS.has(k)) {
        const mapped = mapColor('fg', v, true);
        if (mapped !== v) ensureCopy()[k] = mapped;
      }
    }
  }

  if (textScale !== 1) {
    if (typeof obj.fontSize === 'number' && Number.isFinite(obj.fontSize)) {
      ensureCopy().fontSize = Math.round(obj.fontSize * textScale * 10) / 10;
    }
    if (typeof obj.lineHeight === 'number' && Number.isFinite(obj.lineHeight)) {
      ensureCopy().lineHeight = Math.round(obj.lineHeight * textScale * 10) / 10;
    }
  }

  return (next ?? style) as StyleProp<T>;
}

/* ── Drop-in Themed Primitives (single import across the entire app) ── */

export const AnimatedView = forwardRef<any, React.ComponentProps<typeof Animated.View>>(function ThemedAnimatedView(
  { style, ...rest },
  ref,
) {
  const { isDark } = usePreferences();
  return <Animated.View ref={ref} {...rest} style={isDark ? mapStyle(style as any, true) : style} />;
});

export const View = forwardRef<any, ViewProps>(function ThemedView({ style, ...rest }, ref) {
  const { isDark } = usePreferences();
  return <RNView ref={ref} {...rest} style={isDark ? mapStyle(style, true) : style} />;
}) as typeof RNView;

export const Pressable = forwardRef<any, PressableProps>(function ThemedPressable({ style, ...rest }, ref) {
  const { isDark } = usePreferences();
  if (!isDark || !style) return <RNPressable ref={ref} {...rest} style={style} />;
  if (typeof style === 'function') {
    return <RNPressable ref={ref} {...rest} style={(state) => mapStyle(style(state), true)} />;
  }
  return <RNPressable ref={ref} {...rest} style={mapStyle(style, true)} />;
}) as typeof RNPressable;

/* ── Global Smart Keyboard Auto-Scroll Bridge (single source of truth) ──
 * Connects every vertical ThemeUI ScrollView with any TextInput inside it:
 * - Zero extra paddingBottom (hard stop at the last field — no blank empty space)
 * - Only scrolls when the focused field is actually covered by the keyboard
 * - Leaves just a small light gap (~14px) below the focused field
 * - Clamps scroll target to real content height; keeps position on keyboard close
 */
type ScrollKBBridge = {
  registerFocus: (inputNode: any) => void;
  registerBlur: (inputNode: any) => void;
};

const ScrollKBCtx = createContext<ScrollKBBridge | null>(null);

function assignRef(ref: any, value: any) {
  if (!ref) return;
  if (typeof ref === 'function') ref(value);
  else ref.current = value;
}

function resolveKeyboardTop(
  restWindowHeight: number,
  keyboardHeight: number,
  keyboardScreenY?: number,
): number {
  const screenH = Dimensions.get('screen').height;
  // On edge-to-edge Android (window height matches screen height), screenY shares
  // the same origin as measureInWindow and is exact across gesture/3-button nav modes.
  const useScreenY = typeof keyboardScreenY === 'number'
    && keyboardScreenY > 0
    && restWindowHeight >= screenH - 2;
  return useScreenY ? keyboardScreenY : (restWindowHeight - keyboardHeight);
}

/**
 * Pure, testable scroll calculation (all coordinates in window space!).
 * Never mixes `screenY` with `measureInWindow` when Android already resized the viewport.
 */
export function computeKeyboardScrollTarget(params: {
  scrollTop: number;
  scrollHeight: number;
  fieldTop: number;
  fieldHeight: number;
  restWindowHeight: number;
  keyboardHeight: number;
  keyboardScreenY?: number;
  currentOffset: number;
  contentHeight: number;
  comfortGap?: number;
}): number | null {
  const {
    scrollTop, scrollHeight, fieldTop, fieldHeight,
    restWindowHeight, keyboardHeight, keyboardScreenY, currentOffset, contentHeight,
    comfortGap = 14,
  } = params;

  if (keyboardHeight <= 0 || scrollHeight <= 0 || fieldHeight <= 0) return null;

  // Use the RESTING (pre-resize) window height so Android adjustResize never subtracts the keyboard twice!
  const scrollBottom = scrollTop + scrollHeight;
  const estWindowKbTop = resolveKeyboardTop(restWindowHeight, keyboardHeight, keyboardScreenY);
  const alreadyResized = scrollBottom <= estWindowKbTop + 48;
  const visibleBottom = (alreadyResized ? scrollBottom : Math.min(scrollBottom, estWindowKbTop)) - comfortGap;

  const fieldBottom = fieldTop + fieldHeight;
  const delta = fieldBottom - visibleBottom;

  // Field is already cleanly visible above the keyboard → NEVER scroll
  if (delta <= 6) return null;

  // Never scroll past the real end of content (zero empty space below the last field)
  const maxOffset = contentHeight > 0 ? Math.max(0, contentHeight - scrollHeight) : Number.POSITIVE_INFINITY;

  // Never push the focused field above the top of the ScrollView
  const maxUp = Math.max(0, Math.floor(fieldTop - scrollTop - 12));
  const scrollBy = Math.min(Math.ceil(delta), maxUp > 0 ? maxUp : Math.ceil(delta));
  const targetY = Math.min(maxOffset, Math.max(0, currentOffset + scrollBy));

  return targetY > currentOffset + 2 ? targetY : null;
}

export const ScrollView = Object.assign(
  forwardRef<any, ScrollViewProps>(function ThemedScrollView(
    { style, contentContainerStyle, onScroll, onLayout, onContentSizeChange, scrollEventThrottle, children, ...rest },
    ref,
  ) {
    const { isDark } = usePreferences();
    const isHorizontal = !!rest.horizontal;
    const innerRef = useRef<any>(null);
    const offsetRef = useRef(0);
    const viewHeightRef = useRef(0);
    const contentHeightRef = useRef(0);
    const baseContentHeightRef = useRef(0);
    const restWinHRef = useRef(Dimensions.get('window').height);
    const focusedRef = useRef<any>(null);
    const kbHeightRef = useRef(0);
    const kbScreenYRef = useRef<number | undefined>(undefined);
    const kbOverlapRef = useRef(0);
    const pendingScrollRef = useRef(false);
    const [kbOverlap, setKbOverlap] = useState(0);
    const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const setRefs = useCallback((node: any) => {
      innerRef.current = node;
      assignRef(ref, node);
    }, [ref]);

    const ensureVisible = useCallback((node: any, kbHeight: number, kbScreenY?: number, allowExpand = true) => {
      if (isHorizontal || !node || kbHeight <= 0 || typeof node.measureInWindow !== 'function') return;
      const scrollNode = innerRef.current;
      const restWinH = restWinHRef.current || Dimensions.get('window').height;

      const runWithBounds = (scrollTop: number, scrollHeight: number) => {
        // On edge-to-edge Android (where adjustResize doesn't shrink the ScrollView),
        // add a temporary bottom inset equal to the exact keyboard overlap ONLY while
        // the keyboard is open, so bottom fields (e.g. Description) can actually scroll
        // above the keyboard with zero blank space once the keyboard closes.
        const scrollBottom = scrollTop + scrollHeight;
        const estWindowKbTop = resolveKeyboardTop(restWinH, kbHeight, kbScreenY);
        const rawOverlap = Math.ceil(scrollBottom - estWindowKbTop);
        const neededOverlap = rawOverlap > 12 ? rawOverlap : 0;

        if (allowExpand && neededOverlap > kbOverlapRef.current + 4) {
          kbOverlapRef.current = neededOverlap;
          pendingScrollRef.current = true;
          setKbOverlap(neededOverlap);
          // Fallback in case onContentSizeChange doesn't fire promptly
          if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
          scrollTimerRef.current = setTimeout(() => {
            if (pendingScrollRef.current) {
              pendingScrollRef.current = false;
              ensureVisible(node, kbHeight, kbScreenY, false);
            }
          }, 160);
          return;
        }

        const effectiveContentH = kbOverlapRef.current > 0
          ? Math.max(contentHeightRef.current, baseContentHeightRef.current + kbOverlapRef.current)
          : contentHeightRef.current;

        node.measureInWindow((_x: number, fieldTop: number, _w: number, fieldHeight: number) => {
          if (!Number.isFinite(fieldTop) || !Number.isFinite(fieldHeight)) return;
          const targetY = computeKeyboardScrollTarget({
            scrollTop,
            scrollHeight,
            fieldTop,
            fieldHeight,
            restWindowHeight: restWinH,
            keyboardHeight: kbHeight,
            keyboardScreenY: kbScreenY,
            currentOffset: offsetRef.current,
            contentHeight: effectiveContentH,
            comfortGap: 14,
          });
          if (targetY !== null) {
            innerRef.current?.scrollTo?.({ y: targetY, animated: true });
          }
        });
      };

      if (scrollNode && typeof scrollNode.measureInWindow === 'function') {
        scrollNode.measureInWindow((_sx: number, sy: number, _sw: number, sh: number) => {
          if (Number.isFinite(sy) && Number.isFinite(sh) && sh > 0) {
            runWithBounds(sy, sh);
          } else {
            runWithBounds(0, viewHeightRef.current || restWinH);
          }
        });
      } else {
        runWithBounds(0, viewHeightRef.current || restWinH);
      }
    }, [isHorizontal]);

    useEffect(() => {
      if (isHorizontal) return;
      const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
      const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
      const showSub = Keyboard.addListener(showEvt, (e) => {
        const h = e?.endCoordinates?.height ?? 0;
        const sy = e?.endCoordinates?.screenY;
        // Keep the largest observed window height as the true un-shrunk resting height
        const curWinH = Dimensions.get('window').height;
        if (kbHeightRef.current === 0 && curWinH > restWinHRef.current) {
          restWinHRef.current = curWinH;
        }
        kbHeightRef.current = h;
        kbScreenYRef.current = typeof sy === 'number' && sy > 0 ? sy : undefined;
        if (!focusedRef.current) return;
        if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = setTimeout(() => {
          ensureVisible(focusedRef.current, h, kbScreenYRef.current, true);
        }, 120);
      });
      const hideSub = Keyboard.addListener(hideEvt, () => {
        kbHeightRef.current = 0;
        kbScreenYRef.current = undefined;
        pendingScrollRef.current = false;
        restWinHRef.current = Dimensions.get('window').height;
        if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
        if (kbOverlapRef.current !== 0) {
          kbOverlapRef.current = 0;
          setKbOverlap(0);
        }
      });
      return () => {
        showSub.remove();
        hideSub.remove();
        if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
        if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
      };
    }, [isHorizontal, ensureVisible]);

    const bridge = useMemo<ScrollKBBridge>(() => ({
      registerFocus: (inputNode: any) => {
        if (blurTimerRef.current) {
          clearTimeout(blurTimerRef.current);
          blurTimerRef.current = null;
        }
        focusedRef.current = inputNode;
        if (kbHeightRef.current > 0) {
          if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
          scrollTimerRef.current = setTimeout(() => {
            ensureVisible(inputNode, kbHeightRef.current, kbScreenYRef.current, true);
          }, 120);
        }
      },
      registerBlur: (inputNode: any) => {
        if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
        blurTimerRef.current = setTimeout(() => {
          if (focusedRef.current === inputNode) focusedRef.current = null;
        }, 120);
      },
    }), [ensureVisible]);

    const mappedStyle = isDark ? mapStyle(style, true) : style;
    const baseContent = isDark ? mapStyle(contentContainerStyle, true) : contentContainerStyle;
    const resolvedContent = useMemo(() => {
      if (isHorizontal || kbOverlap <= 0) return baseContent;
      const flat = StyleSheet.flatten(baseContent) as Record<string, any> | undefined;
      const basePadBottom = typeof flat?.paddingBottom === 'number'
        ? flat.paddingBottom
        : typeof flat?.paddingVertical === 'number'
          ? flat.paddingVertical
          : typeof flat?.padding === 'number'
            ? flat.padding
            : 0;
      return [baseContent, { paddingBottom: basePadBottom + kbOverlap }];
    }, [isHorizontal, kbOverlap, baseContent]);

    const handleScroll = useCallback((e: any) => {
      offsetRef.current = e?.nativeEvent?.contentOffset?.y ?? 0;
      onScroll?.(e);
    }, [onScroll]);

    const handleLayout = useCallback((e: any) => {
      viewHeightRef.current = e?.nativeEvent?.layout?.height ?? 0;
      onLayout?.(e);
    }, [onLayout]);

    const handleContentSizeChange = useCallback((w: number, h: number) => {
      contentHeightRef.current = h;
      if (kbOverlapRef.current === 0) {
        baseContentHeightRef.current = h;
      }
      if (pendingScrollRef.current && focusedRef.current && kbHeightRef.current > 0) {
        pendingScrollRef.current = false;
        if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = setTimeout(() => {
          ensureVisible(focusedRef.current, kbHeightRef.current, kbScreenYRef.current, false);
        }, 16);
      }
      onContentSizeChange?.(w, h);
    }, [onContentSizeChange, ensureVisible]);

    const el = (
      <RNScrollView
        ref={setRefs}
        {...rest}
        style={mappedStyle}
        contentContainerStyle={resolvedContent}
        onScroll={isHorizontal ? onScroll : handleScroll}
        onLayout={isHorizontal ? onLayout : handleLayout}
        onContentSizeChange={isHorizontal ? onContentSizeChange : handleContentSizeChange}
        scrollEventThrottle={isHorizontal ? scrollEventThrottle : (scrollEventThrottle ?? 16)}
      >
        {children}
      </RNScrollView>
    );

    // Horizontal ScrollViews keep forwarding TextInputs to their parent vertical ScrollView
    if (isHorizontal) return el;
    return <ScrollKBCtx.Provider value={bridge}>{el}</ScrollKBCtx.Provider>;
  }),
  { Context: RNScrollView.Context },
) as typeof RNScrollView;

export const SafeAreaView = forwardRef<any, SafeAreaViewProps>(function ThemedSafeAreaView(
  { style, ...rest },
  ref,
) {
  const { isDark } = usePreferences();
  return <RNSafeAreaView ref={ref} {...rest} style={isDark ? mapStyle(style, true) : style} />;
}) as typeof RNSafeAreaView;

export const TextInput = Object.assign(
  forwardRef<any, TextInputProps>(function ThemedTextInput(
    { style, placeholderTextColor, cursorColor, selectionColor, onFocus, onBlur, ...rest },
    ref,
  ) {
    const { isDark, textScale, colors } = usePreferences();
    const kbBridge = useContext(ScrollKBCtx);
    const inputRef = useRef<any>(null);

    const setRefs = useCallback((node: any) => {
      inputRef.current = node;
      assignRef(ref, node);
    }, [ref]);

    const mappedStyle = mapStyle(style, isDark, textScale);
    const flat = (textScale !== 1 || isDark) && style ? (StyleSheet.flatten(style) as Record<string, any> | undefined) : undefined;
    const needsDefaultFont = textScale !== 1 && !(typeof flat?.fontSize === 'number' && Number.isFinite(flat.fontSize));
    const finalStyle = needsDefaultFont ? [{ fontSize: Math.round(14 * textScale * 10) / 10 }, mappedStyle] : mappedStyle;

    return (
      <RNTextInput
        ref={setRefs}
        {...rest}
        onFocus={(e) => {
          kbBridge?.registerFocus(inputRef.current);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          kbBridge?.registerBlur(inputRef.current);
          onBlur?.(e);
        }}
        style={[isDark && !flat?.color ? { color: colors.ink } : null, finalStyle]}
        placeholderTextColor={
          placeholderTextColor
            ? mapColor('fg', placeholderTextColor, isDark)
            : (isDark ? colors.inkMuted : undefined)
        }
        cursorColor={cursorColor ? mapColor('fg', cursorColor, isDark) : cursorColor}
        selectionColor={selectionColor ? mapColor('fg', selectionColor, isDark) : selectionColor}
      />
    );
  }),
  { State: RNTextInput.State },
) as typeof RNTextInput;

type ThemedFlatListComponent = <ItemT = any>(
  props: FlatListProps<ItemT> & { ref?: React.Ref<RNFlatList<ItemT>> },
) => React.ReactElement | null;

const ThemedFlatListInner = forwardRef<RNFlatList<any>, FlatListProps<any>>(function ThemedFlatList(
  { style, contentContainerStyle, ...rest },
  ref,
) {
  const { isDark } = usePreferences();
  if (!isDark) {
    return <RNFlatList ref={ref} {...rest} style={style} contentContainerStyle={contentContainerStyle} />;
  }
  return (
    <RNFlatList
      ref={ref}
      {...rest}
      style={mapStyle(style, true)}
      contentContainerStyle={mapStyle(contentContainerStyle, true)}
    />
  );
});

export const FlatList = ThemedFlatListInner as unknown as ThemedFlatListComponent;

export type IoniconsProps = React.ComponentProps<typeof RNIonicons>;

export const Ionicons = Object.assign(
  function ThemedIonicons({ color, style, ...rest }: IoniconsProps) {
    const { isDark } = usePreferences();
    const mappedColor = color ? mapColor('fg', color, isDark) : (isDark ? '#F3F6F4' : color);
    return <RNIonicons {...rest} color={mappedColor} style={isDark && style ? mapStyle(style, true) : style} />;
  },
  { glyphMap: RNIonicons.glyphMap },
);
