/**
 * Shared quiet-luxury UI building blocks for R2K One mobile screens.
 *
 * Single source of truth: modify a component here (e.g. ModuleHeader,
 * SearchFilterRow, StatsRibbon, FilterSheet) and every module screen in the
 * app updates immediately.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated, Dimensions, Easing, KeyboardAvoidingView, Modal, PanResponder, Platform, StyleSheet,
} from 'react-native';

import { font, lux, luxShadow } from '@/lib/appTheme';
import { compactInr } from '@/lib/invoiceKit';
import { ScreenStatusBar } from '@/lib/ScreenStatusBar';
import { FOOT, sheetCurve } from '@/lib/sheetCurve';
import { T } from '@/lib/T';
import { useKeyboardHeight } from '@/lib/useKeyboardHeight';
import { AnimatedView, Ionicons, KEEP_DARK, KEEP_GOLD, Pressable, SafeAreaView, ScrollView, TextInput, View } from '@/lib/ThemeUI';

/* ── Shared status pill colors ── */
export function statusPillTone(label: string): { bg: string; fg: string; dot: string } {
  const s = label.trim().toLowerCase();
  if (s === 'paid' || s === 'received') return { bg: lux.sageTint, fg: lux.emeraldDeep, dot: lux.emerald };
  if (s === 'partial' || s === 'partially paid') return { bg: lux.amberTint, fg: lux.amber, dot: '#D97706' };
  if (s === 'issued' || s === 'open' || s === 'sent') return { bg: lux.slateTint, fg: lux.slate, dot: lux.slate };
  if (s === 'pending' || s === 'unpaid') return { bg: lux.redTint, fg: lux.red, dot: lux.red };
  if (s === 'cancelled' || s === 'rejected') return { bg: '#F1F3F2', fg: lux.inkMuted, dot: '#94A3B8' };
  return { bg: '#F1F3F2', fg: lux.inkSoft, dot: '#94A3B8' };
}

/* ── 1. Unified Curved Forest-Emerald Module Header ── */
export type ModuleHeaderProps = {
  title: string;
  subtitle?: string;
  dotColor?: string;
  showBack?: boolean;
  onBack?: () => void;
  backFallback?: string;
  /** Gold right-side primary action button (e.g. "+ New" or "Edit"). */
  actionLabel?: string;
  actionIcon?: string;
  onAction?: () => void;
  actionAccessibilityLabel?: string;
  /** Optional subtle icon badge on the right when there is no action button. */
  badgeIcon?: string;
  onBadgePress?: () => void;
  badgeAccessibilityLabel?: string;
  /** Custom right slot overriding action/badge if needed. */
  right?: React.ReactNode;
};

export function ModuleHeader({
  title,
  subtitle,
  dotColor = lux.emeraldBright,
  showBack = true,
  onBack,
  backFallback = '/hub',
  actionLabel,
  actionIcon,
  onAction,
  actionAccessibilityLabel,
  badgeIcon,
  onBadgePress,
  badgeAccessibilityLabel,
  right,
}: ModuleHeaderProps) {
  const handleBack = () => {
    if (onBack) return onBack();
    if (router.canGoBack()) router.back();
    else router.replace(backFallback as any);
  };

  return (
    <LinearGradient
      colors={[lux.heroTop, lux.heroMid, lux.heroBot]}
      locations={[0, 0.6, 1]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={st.heroHeader}
    >
        <ScreenStatusBar style="light" />
      <View style={st.heroGlow} pointerEvents="none" />
      <SafeAreaView edges={['top']}>
        <View style={st.head}>
          {showBack && (
            <Pressable
              onPress={handleBack}
              style={st.backBtn}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <Ionicons name="chevron-back" size={20} color="#FFFFFF" />
            </Pressable>
          )}

          <View style={st.titleWrap}>
            <T style={st.title} numberOfLines={1}>{title}</T>
            {!!subtitle && (
              <View style={st.titleMetaRow}>
                <View style={[st.titleMetaDot, { backgroundColor: dotColor }]} />
                <T style={st.titleMeta} numberOfLines={1}>{subtitle}</T>
              </View>
            )}
          </View>

          {right ? (
            right
          ) : onAction && actionLabel ? (
            <Pressable
              onPress={onAction}
              style={({ pressed }) => [st.actionBtn, pressed && { opacity: 0.88, transform: [{ scale: 0.97 }] }]}
              accessibilityRole="button"
              accessibilityLabel={actionAccessibilityLabel ?? actionLabel}
            >
              {!!actionIcon && <Ionicons name={actionIcon as never} size={16} color={KEEP_DARK} />}
              <T style={st.actionTxt}>{actionLabel}</T>
            </Pressable>
          ) : badgeIcon ? (
            onBadgePress ? (
              <Pressable
                onPress={onBadgePress}
                style={({ pressed }) => [st.modIconBadge, pressed && { opacity: 0.85 }]}
                accessibilityRole="button"
                accessibilityLabel={badgeAccessibilityLabel ?? title}
              >
                <Ionicons name={badgeIcon as never} size={18} color={lux.gold} />
              </Pressable>
            ) : (
              <View style={st.modIconBadge}>
                <Ionicons name={badgeIcon as never} size={18} color={lux.gold} />
              </View>
            )
          ) : null}
        </View>
      </SafeAreaView>
    </LinearGradient>
  );
}

/* ── 2. Search Input + Filter Button with Active Count Badge ── */
export type SearchFilterRowProps = {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  activeCount?: number;
  onOpenFilter?: () => void;
  accessibilityLabel?: string;
};

export function SearchFilterRow({
  value,
  onChangeText,
  placeholder,
  activeCount = 0,
  onOpenFilter,
  accessibilityLabel = 'Search records',
}: SearchFilterRowProps) {
  return (
    <View style={st.searchRow}>
      <View style={st.search}>
        <Ionicons name="search-outline" size={18} color={lux.inkMuted} />
        <TextInput
          style={st.searchInput}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={lux.inkFaint}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel={accessibilityLabel}
        />
        {!!value && (
          <Pressable onPress={() => onChangeText('')} hitSlop={10} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={lux.inkFaint} />
          </Pressable>
        )}
      </View>

      {onOpenFilter && (
        <Pressable
          onPress={onOpenFilter}
          style={({ pressed }) => [
            st.filterBtn,
            activeCount > 0 && st.filterBtnOn,
            pressed && { opacity: 0.88, transform: [{ scale: 0.96 }] },
          ]}
          accessibilityRole="button"
          accessibilityLabel={`Open filters${activeCount > 0 ? `, ${activeCount} active` : ''}`}
        >
          <Ionicons name="options-outline" size={20} color={activeCount > 0 ? '#FFFFFF' : lux.emerald} />
          {activeCount > 0 && (
            <View style={st.filterBadge}>
              <T style={st.filterBadgeTxt}>{String(activeCount)}</T>
            </View>
          )}
        </Pressable>
      )}
    </View>
  );
}

/* ── 3. Dismissible Active Filter Pills Strip ── */
export type ActiveFilterPill = {
  key: string;
  label: string;
  onRemove: () => void;
  maxWidth?: number;
};

export function ActiveFilterBar({
  pills,
  onClearAll,
}: {
  pills: ActiveFilterPill[];
  onClearAll: () => void;
}) {
  if (pills.length === 0) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginTop: 9, flexGrow: 0 }}
      contentContainerStyle={st.activeRow}
    >
      {pills.map((p) => (
        <Pressable key={p.key} onPress={p.onRemove} style={st.activePill}>
          <T style={[st.activePillTxt, p.maxWidth ? { maxWidth: p.maxWidth } : null]} numberOfLines={1}>
            {p.label}
          </T>
          <Ionicons name="close" size={12} color={lux.emerald} />
        </Pressable>
      ))}
      <Pressable onPress={onClearAll} hitSlop={8} style={st.clearAllBtn}>
        <T style={st.clearAllTxt}>Clear all</T>
      </Pressable>
    </ScrollView>
  );
}

/* ── 4. Ultra-Compact Single-Row Stats Ribbon + Health Bar ── */
export type StatsRibbonItem<K extends string = string> = {
  key: K;
  label: string;
  dot: string;
  /** Primary middle value (e.g. count or formatted net amount). */
  value: string;
  /** Bottom compact subtext (e.g. formatted rupee amount). */
  sub: string;
  /** Accessibility label override. */
  accessibilityLabel?: string;
};

export type StatsBarSegment = {
  value: number;
  color: string;
};

export function StatsRibbon<K extends string = string>({
  items,
  activeKey,
  loaded = true,
  onSelect,
  segments,
  marginTop = 10,
}: {
  items: StatsRibbonItem<K>[];
  activeKey: K;
  loaded?: boolean;
  onSelect: (key: K) => void;
  segments?: StatsBarSegment[];
  marginTop?: number;
}) {
  const segTotal = segments ? Math.max(1, segments.reduce((a, b) => a + Math.max(0, b.value), 0)) : 1;

  return (
    <View style={[st.ribbon, { marginTop }]}>
      <View style={st.ribbonRow}>
        {items.map((s, idx) => {
          const on = activeKey === s.key;
          const showSep = idx > 0 && !on && activeKey !== items[idx - 1].key;
          return (
            <Pressable
              key={s.key}
              onPress={() => onSelect(s.key)}
              style={({ pressed }) => [
                st.ribbonCell,
                showSep && st.ribbonSep,
                on && st.ribbonCellOn,
                pressed && { opacity: 0.85 },
              ]}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={s.accessibilityLabel ?? `${s.label}: ${s.value}`}
            >
              <View style={st.ribbonTop}>
                <View style={[st.ribbonDot, { backgroundColor: s.dot }]} />
                <T style={[st.ribbonLbl, on && st.ribbonLblOn]} numberOfLines={1}>{s.label}</T>
              </View>
              <T style={[st.ribbonCount, on && st.ribbonCountOn]} numberOfLines={1}>
                {loaded ? s.value : '…'}
              </T>
              <T style={[st.ribbonAmt, on && st.ribbonAmtOn]} numberOfLines={1}>
                {loaded ? s.sub : '—'}
              </T>
            </Pressable>
          );
        })}
      </View>

      {segments && segments.length > 0 && (
        <View style={st.healthTrack}>
          {segments.map((seg, i) =>
            seg.value > 0 ? (
              <View key={i} style={[st.healthSeg, { flex: seg.value / segTotal, backgroundColor: seg.color }]} />
            ) : null,
          )}
        </View>
      )}
    </View>
  );
}

/** Convenience helper to build a count+amount StatsRibbonItem. */
export function countAmtRibbonItem<K extends string>(
  key: K,
  label: string,
  dot: string,
  count: number,
  amount: number,
): StatsRibbonItem<K> {
  return {
    key,
    label,
    dot,
    value: String(count),
    sub: compactInr(amount),
    accessibilityLabel: `${key}: ${count}`,
  };
}

/* ── 5. Soft-Sage Separated Filter Bottom Sheet ── */
export type FilterSheetProps = {
  visible: boolean;
  title: string;
  subtitle: string;
  onClose: () => void;
  onReset: () => void;
  onApply: () => void;
  applyLabel?: string;
  children: React.ReactNode;
};

const SHEET_HIDE_Y = Math.max(Dimensions.get('window').height, 760);

/**
 * Shared animated bottom-sheet controller (open, close, and Android-safe swipe-down).
 *
 * Uses `modalVisible` internally so close animations (swipe down, × button,
 * backdrop tap, Back button) finish smoothly before the native Modal unmounts.
 */
export function useBottomSheetMotion(visible: boolean, onClose: () => void) {
  const [modalVisible, setModalVisible] = useState(visible);
  const translateY = useRef(new Animated.Value(SHEET_HIDE_Y)).current;
  const backdrop = useRef(new Animated.Value(0)).current;
  const closingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (visible) {
      closingRef.current = false;
      setModalVisible(true);
      translateY.setValue(SHEET_HIDE_Y);
      backdrop.setValue(0);
      Animated.parallel([
        Animated.timing(translateY, {
          toValue: 0,
          duration: 280,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(backdrop, {
          toValue: 1,
          duration: 240,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start();
    } else if (modalVisible && !closingRef.current) {
      closingRef.current = true;
      Animated.parallel([
        Animated.timing(translateY, {
          toValue: SHEET_HIDE_Y,
          duration: 220,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(backdrop, {
          toValue: 0,
          duration: 200,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start(() => {
        closingRef.current = false;
        setModalVisible(false);
      });
    }
  }, [visible, modalVisible, translateY, backdrop]);

  const dismiss = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: SHEET_HIDE_Y,
        duration: 230,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(backdrop, {
        toValue: 0,
        duration: 210,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start(() => {
      closingRef.current = false;
      setModalVisible(false);
      onCloseRef.current();
    });
  }, [translateY, backdrop]);

  const panResponder = useRef(
    PanResponder.create({
      // Claim the initial touch on the handle/header band so Android never drops the drag.
      // Child Pressables (like the × close button) still intercept their own taps first.
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponder: (_, g) => g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
      onMoveShouldSetPanResponderCapture: (_, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderMove: (_, g) => {
        const y = Math.max(0, g.dy);
        translateY.setValue(y);
        backdrop.setValue(Math.max(0, 1 - y / 420));
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > 75 || g.vy > 0.55) {
          dismiss();
        } else {
          Animated.parallel([
            Animated.spring(translateY, {
              toValue: 0,
              damping: 22,
              stiffness: 260,
              mass: 0.9,
              useNativeDriver: true,
            }),
            Animated.timing(backdrop, {
              toValue: 1,
              duration: 160,
              useNativeDriver: true,
            }),
          ]).start();
        }
      },
      onPanResponderTerminate: () => {
        Animated.parallel([
          Animated.spring(translateY, { toValue: 0, damping: 22, stiffness: 260, useNativeDriver: true }),
          Animated.timing(backdrop, { toValue: 1, duration: 160, useNativeDriver: true }),
        ]).start();
      },
    }),
  ).current;

  const sheetScale = translateY.interpolate({
    inputRange: [0, 420],
    outputRange: [1, 0.955],
    extrapolate: 'clamp',
  });

  return {
    modalVisible,
    dismiss,
    panHandlers: panResponder.panHandlers,
    backdropStyle: { opacity: backdrop },
    sheetStyle: {
      transform: [{ translateY }, { scale: sheetScale }],
    },
  };
}

export function FilterSheet({
  visible,
  title,
  subtitle,
  onClose,
  onReset,
  onApply,
  applyLabel = 'Apply Filters',
  children,
}: FilterSheetProps) {
  const { modalVisible, dismiss, panHandlers, backdropStyle, sheetStyle } = useBottomSheetMotion(visible, onClose);

  return (
    <Modal visible={modalVisible} transparent animationType="none" statusBarTranslucent onRequestClose={dismiss}>
      <View style={st.modalOverlay}>
        <Animated.View style={[StyleSheet.absoluteFill, st.modalBackdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} />
        </Animated.View>
        <AnimatedView style={[st.filterSheet, st.fsSheetCurved, sheetStyle]}>
          <View style={[st.fsHeadBand, sheetCurve.head]} collapsable={false} {...panHandlers}>
            <View style={st.sheetHandle} />
            <View style={st.fsHead}>
              <View style={st.fsHeadLeft}>
                <View style={st.fsHeadIcon}>
                  <Ionicons name="options-outline" size={18} color={lux.emerald} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T style={st.fsTitle}>{title}</T>
                  <T style={st.fsSub} numberOfLines={1}>{subtitle}</T>
                </View>
              </View>
              <Pressable onPress={dismiss} style={st.fsClose} hitSlop={8} accessibilityLabel="Close filters">
                <Ionicons name="close" size={18} color={lux.inkSoft} />
              </Pressable>
            </View>
          </View>

          <ScrollView style={st.fsScroll} contentContainerStyle={st.fsBody} showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>

          <SafeAreaView edges={['bottom']} style={[st.fsFootBand, sheetCurve.foot]}>
            <View style={st.fsFoot}>
              <Pressable onPress={onReset} style={st.fsResetBtn}>
                <T style={st.fsResetTxt}>Reset</T>
              </Pressable>
              <Pressable onPress={onApply} style={st.fsApplyBtn}>
                <T style={st.fsApplyTxt}>{applyLabel}</T>
              </Pressable>
            </View>
          </SafeAreaView>
        </AnimatedView>
      </View>
    </Modal>
  );
}

/* ── Filter Sheet Shared Sub-components ── */
export function FilterSectionLabel({
  title,
  actionLabel,
  onAction,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  if (actionLabel && onAction) {
    return (
      <View style={st.fsLabelRow}>
        <T style={[st.fsLabel, { marginTop: 0, marginBottom: 0 }]}>{title}</T>
        <Pressable onPress={onAction} hitSlop={8}>
          <T style={st.fsMoreLink}>{actionLabel}</T>
        </Pressable>
      </View>
    );
  }
  return <T style={st.fsLabel}>{title}</T>;
}

export function FilterPill({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[st.fsPill, active && st.fsPillOn]}>
      <T style={[st.fsPillTxt, active && st.fsPillTxtOn]}>{label}</T>
    </Pressable>
  );
}

/** Invoice-style dropdown picker row reused across all FilterSheets. */
export function FilterPickerRow({
  icon,
  value,
  placeholder,
  onPress,
  onClear,
}: {
  icon: string;
  value?: string | null;
  placeholder: string;
  onPress: () => void;
  onClear?: () => void;
}) {
  const hasValue = !!value;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [st.fsPickerRow, pressed && { opacity: 0.85 }]}
      accessibilityRole="button"
      accessibilityLabel={value || placeholder}
    >
      <View style={st.fsPickerIcon}>
        <Ionicons name={icon as never} size={17} color={lux.emerald} />
      </View>
      <T style={[st.fsPickerTxt, !hasValue && { color: lux.inkSoft }]} numberOfLines={1}>
        {hasValue ? value : placeholder}
      </T>
      {hasValue && onClear ? (
        <Pressable onPress={onClear} hitSlop={10} accessibilityLabel="Clear selection">
          <Ionicons name="close-circle" size={18} color={lux.inkSoft} />
        </Pressable>
      ) : (
        <Ionicons name="chevron-forward" size={16} color={lux.inkSoft} />
      )}
    </Pressable>
  );
}

/* ── 6. Generic Form Bottom Sheet ── */
export type FormSheetProps = {
  visible: boolean;
  title: string;
  subtitle?: string;
  /** Ionicons icon name shown in the header. */
  icon?: string;
  iconColor?: string;
  iconBg?: string;
  onClose: () => void;
  onSave: () => void;
  saveLabel?: string;
  saving?: boolean;
  children: React.ReactNode;
};

/**
 * Common animated bottom-sheet for any in-app form (Bank/UPI, address, notes, etc.).
 * Same swipe-to-dismiss motion as FilterSheet; footer is Cancel + Save instead of Reset + Apply.
 */
export function FormSheet({
  visible, title, subtitle,
  icon = 'pencil-outline', iconColor, iconBg,
  onClose, onSave, saveLabel = 'Save', saving = false,
  children,
}: FormSheetProps) {
  const { modalVisible, dismiss, panHandlers, backdropStyle, sheetStyle } = useBottomSheetMotion(visible, onClose);
  const keyboard = useKeyboardHeight();

  return (
    <Modal visible={modalVisible} transparent animationType="none" statusBarTranslucent onRequestClose={dismiss}>
      {/* iOS is handled by KeyboardAvoidingView; Android needs the padding itself */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[st.modalOverlay, Platform.OS === 'android' && { paddingBottom: keyboard }]}
      >
        <Animated.View style={[StyleSheet.absoluteFill, st.modalBackdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} />
        </Animated.View>
        <AnimatedView style={[st.formSheet, sheetStyle]}>
          <View style={[st.fsHeadBand, sheetCurve.head]} collapsable={false} {...panHandlers}>
            <View style={st.sheetHandle} />
            <View style={st.fsHead}>
              <View style={st.fsHeadLeft}>
                <View style={[st.fsHeadIcon, iconBg ? { backgroundColor: iconBg, borderColor: 'transparent' } : null]}>
                  <Ionicons name={icon as never} size={18} color={iconColor ?? lux.emerald} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T style={st.fsTitle}>{title}</T>
                  {!!subtitle && <T style={st.fsSub} numberOfLines={1}>{subtitle}</T>}
                </View>
              </View>
              <Pressable onPress={dismiss} disabled={saving} style={st.fsClose} hitSlop={8} accessibilityLabel="Close">
                <Ionicons name="close" size={18} color={lux.inkSoft} />
              </Pressable>
            </View>
          </View>
          <ScrollView
            style={st.fsScroll}
            contentContainerStyle={st.fsFormBody}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
          <SafeAreaView edges={['bottom']} style={[st.fsFootBand, sheetCurve.foot]}>
            <View style={st.fsFoot}>
              <Pressable onPress={dismiss} disabled={saving} style={st.fsResetBtn}>
                <T style={st.fsResetTxt}>Cancel</T>
              </Pressable>
              <Pressable onPress={onSave} disabled={saving} style={[st.fsApplyBtn, saving && { opacity: 0.55 }]}>
                <T style={st.fsApplyTxt}>{saving ? 'Saving…' : saveLabel}</T>
              </Pressable>
            </View>
          </SafeAreaView>
        </AnimatedView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/* ── 6. Reusable Empty State ── */
export function ModuleEmptyState({
  icon,
  title,
  subtitle = 'Try a different search or date range',
  actionLabel,
  onAction,
}: {
  icon: string;
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={st.empty}>
      <View style={st.emptyIcon}>
        <Ionicons name={icon as never} size={26} color={lux.emerald} />
      </View>
      <T style={st.emptyTxt}>{title}</T>
      <T style={st.emptySub}>{subtitle}</T>
      {actionLabel && onAction && (
        <Pressable onPress={onAction} style={st.retryBtn}>
          <T style={st.retryTxt}>{actionLabel}</T>
        </Pressable>
      )}
    </View>
  );
}

export const moduleStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: lux.canvas },
  pad: { paddingHorizontal: 16 },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  listBody: { paddingHorizontal: 16, paddingBottom: 118 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  errTxt: { color: lux.red, textAlign: 'center', marginBottom: 12, fontFamily: font.med },
  retryBtn: { marginTop: 12, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 12, backgroundColor: lux.emerald },
  retryTxt: { color: '#FFFFFF', fontFamily: font.bold, fontSize: 13 },
  footerLoader: { paddingVertical: 16, alignItems: 'center' },
  footerEnd: { textAlign: 'center', paddingVertical: 16, fontSize: 11.5, color: lux.inkFaint, fontFamily: font.med },
});

const st = StyleSheet.create({
  /* ModuleHeader */
  heroHeader: {
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
    paddingHorizontal: 16,
    paddingBottom: 12,
    overflow: 'hidden',
    borderBottomWidth: 1,
    borderBottomColor: lux.heroBorder,
    elevation: 8,
  },
  heroGlow: {
    position: 'absolute',
    top: -40,
    right: -30,
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: 'rgba(52, 211, 153, 0.14)',
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingTop: 6 },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: { flex: 1, minWidth: 0 },
  title: { fontFamily: font.serif, fontSize: 26, lineHeight: 30, color: '#FFFFFF', letterSpacing: -0.4 },
  titleMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1 },
  titleMetaDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: lux.emeraldBright },
  titleMeta: { fontFamily: font.med, fontSize: 11.5, color: lux.gold, letterSpacing: 0.2 },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    height: 34,
    borderRadius: 17,
    backgroundColor: KEEP_GOLD,
  },
  actionTxt: { fontFamily: font.bold, fontSize: 12.5, color: KEEP_DARK },
  modIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: 'rgba(200, 169, 107, 0.14)',
    borderWidth: 1,
    borderColor: lux.heroBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* SearchFilterRow */
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 },
  search: {
    flex: 1,
    height: 48,
    borderRadius: 15,
    backgroundColor: lux.white,
    borderWidth: 1,
    borderColor: lux.lineWarm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    ...luxShadow,
  },
  searchInput: { flex: 1, fontFamily: font.med, fontSize: 13.5, color: lux.ink, padding: 0, height: '100%' },
  filterBtn: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: lux.white,
    borderWidth: 1,
    borderColor: lux.lineWarm,
    alignItems: 'center',
    justifyContent: 'center',
    ...luxShadow,
  },
  filterBtnOn: { backgroundColor: lux.emerald, borderColor: lux.emerald },
  filterBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: KEEP_GOLD,
    borderWidth: 2,
    borderColor: lux.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBadgeTxt: { fontFamily: font.bold, fontSize: 9.5, color: KEEP_DARK },

  /* ActiveFilterBar */
  activeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 16 },
  activePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: lux.sageTint,
    borderWidth: 1,
    borderColor: '#C5D8CD',
  },
  activePillTxt: { fontFamily: font.semi, fontSize: 11.5, color: lux.emeraldDeep },
  clearAllBtn: { paddingHorizontal: 6, paddingVertical: 4 },
  clearAllTxt: { fontFamily: font.bold, fontSize: 11.5, color: lux.red },

  /* StatsRibbon */
  ribbon: {
    backgroundColor: lux.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E7E3',
    overflow: 'hidden',
    ...luxShadow,
  },
  ribbonRow: { flexDirection: 'row', alignItems: 'stretch', padding: 3 },
  ribbonCell: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 2,
    borderRadius: 10,
  },
  ribbonSep: {
    borderLeftWidth: 1,
    borderLeftColor: '#EDF1EE',
    borderTopLeftRadius: 0,
    borderBottomLeftRadius: 0,
  },
  ribbonCellOn: { backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.emerald },
  ribbonTop: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  ribbonDot: { width: 5, height: 5, borderRadius: 2.5 },
  ribbonLbl: { fontFamily: font.semi, fontSize: 9.5, color: '#586B61' },
  ribbonLblOn: { fontFamily: font.bold, color: lux.emeraldDeep },
  ribbonCount: { fontFamily: font.bold, fontSize: 13.5, lineHeight: 16, color: lux.ink, marginTop: 2 },
  ribbonCountOn: { color: lux.emeraldDeep },
  ribbonAmt: { fontFamily: font.med, fontSize: 9.5, lineHeight: 11, color: lux.inkMuted, marginTop: 1 },
  ribbonAmtOn: { fontFamily: font.semi, color: lux.emerald },
  healthTrack: { flexDirection: 'row', height: 3, backgroundColor: '#EDF1EE' },
  healthSeg: { height: '100%' },

  /* FilterSheet / FormSheet */
  modalOverlay: { flex: 1, justifyContent: 'flex-end' },
  modalBackdrop: { backgroundColor: 'rgba(17, 29, 23, 0.42)' },
  filterSheet: { backgroundColor: '#FAF9F6', borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '82%', overflow: 'hidden' },
  formSheet: { backgroundColor: '#FAF9F6', borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '90%', flexShrink: 1, overflow: 'hidden' },
  fsFormBody: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 20 },
  fsSheetCurved: { backgroundColor: '#FAF9F6' },
  fsHeadBand: { backgroundColor: lux.sageBand, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: lux.sageLine },
  sheetHandle: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, backgroundColor: '#B9CBC0', marginBottom: 12 },
  fsHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  fsHeadLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 11, minWidth: 0 },
  fsHeadIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#DCEAE2', borderWidth: 1, borderColor: '#C5D8CD', alignItems: 'center', justifyContent: 'center' },
  fsTitle: { fontFamily: font.serif, fontSize: 24, lineHeight: 28, color: lux.ink, letterSpacing: -0.3 },
  fsSub: { fontFamily: font.reg, fontSize: 12, color: '#586E62', marginTop: 1 },
  fsClose: { width: 34, height: 34, borderRadius: 17, backgroundColor: lux.white, borderWidth: 1, borderColor: lux.sageLine, alignItems: 'center', justifyContent: 'center' },
  fsScroll: { backgroundColor: '#FAF9F6' },
  fsBody: { paddingHorizontal: 20, paddingBottom: 18 },
  fsLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18, marginBottom: 9 },
  fsLabel: { fontFamily: font.bold, fontSize: 10.5, letterSpacing: 0.9, color: '#5C7065', marginTop: 18, marginBottom: 9 },
  fsMoreLink: { fontFamily: font.semi, fontSize: 12, color: lux.emerald },
  fsPill: { paddingHorizontal: 14, paddingVertical: 8.5, borderRadius: 999, backgroundColor: lux.white, borderWidth: 1, borderColor: '#E1E6E2' },
  fsPillOn: { backgroundColor: lux.sageTint, borderColor: lux.emerald, borderWidth: 1.5 },
  fsPillTxt: { fontFamily: font.semi, fontSize: 12.5, color: lux.inkSoft },
  fsPillTxtOn: { color: lux.emeraldDeep, fontFamily: font.bold },
  fsPickerRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DFE5E1',
    borderRadius: 14, paddingHorizontal: 12, paddingVertical: 11,
  },
  fsPickerIcon: {
    width: 32, height: 32, borderRadius: 10, backgroundColor: '#E6F1EB',
    alignItems: 'center', justifyContent: 'center',
  },
  fsPickerTxt: { flex: 1, fontFamily: font.semi, fontSize: 13.5, color: '#183024' },
  fsFootBand: { backgroundColor: lux.sageBand, borderTopWidth: 1, borderTopColor: lux.sageLine },
  fsFoot: { flexDirection: 'row', gap: 10, paddingHorizontal: FOOT.padX, paddingTop: FOOT.padTop, paddingBottom: FOOT.padBottom },
  fsResetBtn: { height: FOOT.btn, paddingHorizontal: 22, borderRadius: FOOT.radius, backgroundColor: lux.white, borderWidth: 1, borderColor: '#C6D4CB', alignItems: 'center', justifyContent: 'center' },
  fsResetTxt: { fontFamily: font.bold, fontSize: 14, color: '#354B40' },
  fsApplyBtn: { flex: 1, height: FOOT.btn, borderRadius: FOOT.radius, backgroundColor: lux.emerald, alignItems: 'center', justifyContent: 'center' },
  fsApplyTxt: { fontFamily: font.bold, fontSize: 14, color: '#FFFFFF' },

  /* EmptyState */
  empty: { alignItems: 'center', paddingTop: 64, gap: 6 },
  emptyIcon: { width: 54, height: 54, borderRadius: 18, backgroundColor: lux.sageTint, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  emptyTxt: { fontSize: 16, fontFamily: font.bold, color: lux.ink },
  emptySub: { fontSize: 12.5, fontFamily: font.med, color: lux.inkMuted },
  retryBtn: { marginTop: 12, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 12, backgroundColor: lux.emerald },
  retryTxt: { color: '#FFFFFF', fontFamily: font.bold, fontSize: 13 },
});
