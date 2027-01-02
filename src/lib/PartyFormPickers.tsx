/**
 * Reusable mobile pickers for Master Forms:
 * - `CountryPickerSheet` (phone code + ISO2)
 * - `LocationPickerSheet` (States / Cities backed by cached `api/globally/*`)
 * - `DobPickerSheet` (Year + Month + Day picker returning YYYY-MM-DD)
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  Animated, Modal, StyleSheet,
} from 'react-native';

import { CountryItem } from '@/lib/api';
import { font, lux } from '@/lib/appTheme';
import { BrandLoader } from '@/lib/BrandLoader';
import { useBottomSheetMotion } from '@/lib/ModuleUI';
import { sheetCurve } from '@/lib/sheetCurve';
import { T } from '@/lib/T';
import { AnimatedView, FlatList, Ionicons, Pressable, SafeAreaView, ScrollView, TextInput, View } from '@/lib/ThemeUI';

/* ── Shared Modal Shell ── */
function PickerShell({
  visible,
  title,
  subtitle,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const { modalVisible, dismiss, panHandlers, backdropStyle, sheetStyle } = useBottomSheetMotion(visible, onClose);
  return (
    <Modal visible={modalVisible} transparent animationType="none" statusBarTranslucent onRequestClose={dismiss}>
      <View style={st.overlay}>
        <Animated.View style={[StyleSheet.absoluteFill, st.backdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} />
        </Animated.View>
        <AnimatedView style={[st.sheet, sheetStyle]}>
          <View style={[st.headBand, sheetCurve.head]} collapsable={false} {...panHandlers}>
            <View style={st.handle} />
            <View style={st.headRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T style={st.title}>{title}</T>
                {!!subtitle && <T style={st.sub} numberOfLines={1}>{subtitle}</T>}
              </View>
              <Pressable onPress={dismiss} style={st.closeBtn} hitSlop={8}>
                <Ionicons name="close" size={18} color={lux.inkSoft} />
              </Pressable>
            </View>
          </View>
          <SafeAreaView edges={['bottom']} style={st.body}>
            {children}
          </SafeAreaView>
        </AnimatedView>
      </View>
    </Modal>
  );
}

/* ── 1. Country Picker Sheet ── */
export function CountryPickerSheet({
  visible,
  countries,
  selectedISO2,
  loading,
  onSelect,
  onClose,
}: {
  visible: boolean;
  countries: CountryItem[];
  selectedISO2: string;
  loading?: boolean;
  onSelect: (c: CountryItem) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  useEffect(() => { if (visible) setQ(''); }, [visible]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return countries;
    return countries.filter((c) =>
      c.name.toLowerCase().includes(s)
      || c.iso2.toLowerCase().includes(s)
      || c.phonecode.includes(s),
    );
  }, [countries, q]);

  return (
    <PickerShell visible={visible} title="Select Country" subtitle="Sets mobile code & address states" onClose={onClose}>
      <View style={st.searchBox}>
        <Ionicons name="search-outline" size={16} color={lux.inkMuted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search country or code (e.g. India, +91)…"
          placeholderTextColor={lux.inkFaint}
          style={st.searchIn}
          autoCorrect={false}
        />
      </View>
      {loading ? (
        <View style={st.center}><BrandLoader size={30} /></View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => String(item.id || item.iso2)}
          style={{ maxHeight: 360 }}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={() => <View style={st.sep} />}
          ListEmptyComponent={<T style={st.empty}>No countries found</T>}
          renderItem={({ item }) => {
            const on = item.iso2.toUpperCase() === selectedISO2.toUpperCase();
            const dial = item.phonecode.startsWith('+') ? item.phonecode : `+${item.phonecode}`;
            return (
              <Pressable onPress={() => { onSelect(item); onClose(); }} style={[st.row, on && st.rowOn]}>
                <T style={st.emoji}>{item.emoji || '🌐'}</T>
                <T style={[st.rowTxt, on && st.rowTxtOn]} numberOfLines={1}>{item.name}</T>
                <T style={st.codePill}>{dial}</T>
                {on && <Ionicons name="checkmark-circle" size={18} color={lux.emerald} />}
              </Pressable>
            );
          }}
        />
      )}
    </PickerShell>
  );
}

/* ── 2. Generic Location Picker Sheet (States / Cities) ── */
export type LocationOption = { id: number; name: string; iso2?: string };

export function LocationPickerSheet({
  visible,
  title,
  placeholder,
  items,
  selectedName,
  loading,
  onSelect,
  onClose,
}: {
  visible: boolean;
  title: string;
  placeholder: string;
  items: LocationOption[];
  selectedName: string;
  loading?: boolean;
  onSelect: (item: LocationOption) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  useEffect(() => { if (visible) setQ(''); }, [visible]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return items;
    return items.filter((it) =>
      it.name.toLowerCase().includes(s)
      || (it.iso2 && it.iso2.toLowerCase().includes(s)),
    );
  }, [items, q]);

  return (
    <PickerShell visible={visible} title={title} subtitle={`${items.length} available`} onClose={onClose}>
      <View style={st.searchBox}>
        <Ionicons name="search-outline" size={16} color={lux.inkMuted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={placeholder}
          placeholderTextColor={lux.inkFaint}
          style={st.searchIn}
          autoCorrect={false}
        />
      </View>
      {loading ? (
        <View style={st.center}><BrandLoader size={30} /></View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => `${item.id}-${item.name}`}
          style={{ maxHeight: 360 }}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={() => <View style={st.sep} />}
          ListEmptyComponent={<T style={st.empty}>No matches found</T>}
          renderItem={({ item }) => {
            const on = item.name.trim().toLowerCase() === selectedName.trim().toLowerCase();
            return (
              <Pressable onPress={() => { onSelect(item); onClose(); }} style={[st.row, on && st.rowOn]}>
                <T style={[st.rowTxt, on && st.rowTxtOn]} numberOfLines={1}>{item.name}</T>
                {!!item.iso2 && <T style={st.codePill}>{item.iso2}</T>}
                {on && <Ionicons name="checkmark-circle" size={18} color={lux.emerald} />}
              </Pressable>
            );
          }}
        />
      )}
    </PickerShell>
  );
}

/* ── 3. Date of Birth Picker Sheet (Year / Month / Day) ── */
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function DobPickerSheet({
  visible,
  value,
  onSelect,
  onClear,
  onClose,
}: {
  visible: boolean;
  value: string;
  onSelect: (ymd: string) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const now = useMemo(() => new Date(), []);
  const currentYear = now.getFullYear();

  const [year, setYear] = useState(1995);
  const [month, setMonth] = useState(0); // 0..11
  const [day, setDay] = useState(1);

  useEffect(() => {
    if (!visible) return;
    const m = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      setYear(Number(m[1]));
      setMonth(Number(m[2]) - 1);
      setDay(Number(m[3]));
    } else {
      setYear(Math.min(1995, currentYear - 25));
      setMonth(now.getMonth());
      setDay(now.getDate());
    }
  }, [visible, value, currentYear, now]);

  const maxDay = useMemo(() => new Date(year, month + 1, 0).getDate(), [year, month]);
  const clampedDay = Math.min(day, maxDay);

  const years = useMemo(() => {
    const out: number[] = [];
    for (let y = currentYear; y >= 1930; y--) out.push(y);
    return out;
  }, [currentYear]);

  const days = useMemo(() => Array.from({ length: maxDay }, (_, i) => i + 1), [maxDay]);

  const apply = () => {
    const ymd = `${year}-${String(month + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
    const chosen = new Date(year, month, clampedDay);
    if (chosen > new Date()) {
      const t = new Date();
      onSelect(`${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`);
    } else {
      onSelect(ymd);
    }
    onClose();
  };

  return (
    <PickerShell
      visible={visible}
      title="Date of Birth"
      subtitle={`${String(clampedDay).padStart(2, '0')} ${MONTH_NAMES[month]} ${year}`}
      onClose={onClose}
    >
      <T style={st.secLbl}>YEAR</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.pillScroll}>
        {years.map((y) => {
          const on = y === year;
          return (
            <Pressable key={y} onPress={() => setYear(y)} style={[st.dobPill, on && st.dobPillOn]}>
              <T style={[st.dobPillTxt, on && st.dobPillTxtOn]}>{y}</T>
            </Pressable>
          );
        })}
      </ScrollView>

      <T style={st.secLbl}>MONTH</T>
      <View style={st.monthGrid}>
        {MONTH_NAMES.map((mn, i) => {
          const on = i === month;
          return (
            <Pressable key={mn} onPress={() => setMonth(i)} style={[st.monthCell, on && st.dobPillOn]}>
              <T style={[st.dobPillTxt, on && st.dobPillTxtOn]}>{mn}</T>
            </Pressable>
          );
        })}
      </View>

      <T style={st.secLbl}>DAY</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.pillScroll}>
        {days.map((d) => {
          const on = d === clampedDay;
          return (
            <Pressable key={d} onPress={() => setDay(d)} style={[st.dayPill, on && st.dobPillOn]}>
              <T style={[st.dobPillTxt, on && st.dobPillTxtOn]}>{d}</T>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={st.dobFoot}>
        <Pressable onPress={() => { onClear(); onClose(); }} style={st.dobClear}>
          <T style={st.dobClearTxt}>Clear</T>
        </Pressable>
        <Pressable onPress={apply} style={st.dobSave}>
          <T style={st.dobSaveTxt}>Select Date</T>
        </Pressable>
      </View>
    </PickerShell>
  );
}

const st = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: 'rgba(9, 21, 16, 0.45)' },
  sheet: { backgroundColor: lux.canvas, borderTopLeftRadius: 26, borderTopRightRadius: 26, maxHeight: '82%', overflow: 'hidden' },
  headBand: { backgroundColor: lux.sageBand, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: '#E1EAE3' },
  handle: { alignSelf: 'center', width: 42, height: 4, borderRadius: 3, backgroundColor: '#BFD0C4', marginBottom: 10 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontFamily: font.serif, fontSize: 22, lineHeight: 25, color: lux.ink },
  sub: { fontFamily: font.med, fontSize: 11.5, color: lux.inkMuted, marginTop: 1 },
  closeBtn: { width: 34, height: 34, borderRadius: 11, backgroundColor: lux.white, borderWidth: 1, borderColor: '#DCE5DE', alignItems: 'center', justifyContent: 'center' },
  body: { padding: 14, gap: 10 },

  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: lux.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DCE5DE',
    paddingHorizontal: 12,
    height: 42,
  },
  searchIn: { flex: 1, fontFamily: font.med, fontSize: 13.5, color: lux.ink },
  center: { paddingVertical: 34, alignItems: 'center' },
  sep: { height: 1, backgroundColor: '#EDF1EE' },
  empty: { textAlign: 'center', fontFamily: font.med, fontSize: 13, color: lux.inkMuted, paddingVertical: 28 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 8, borderRadius: 10 },
  rowOn: { backgroundColor: lux.sageTint },
  emoji: { fontSize: 18 },
  rowTxt: { flex: 1, fontFamily: font.med, fontSize: 13.5, color: lux.ink },
  rowTxtOn: { fontFamily: font.bold, color: lux.emeraldDeep },
  codePill: { fontFamily: font.semi, fontSize: 11, color: lux.inkSoft, backgroundColor: '#EFF3F0', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },

  secLbl: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.7, color: lux.inkMuted, marginTop: 4 },
  pillScroll: { gap: 7, paddingVertical: 2 },
  dobPill: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 10, backgroundColor: lux.white, borderWidth: 1, borderColor: '#DCE5DE' },
  dayPill: { width: 40, height: 40, borderRadius: 10, backgroundColor: lux.white, borderWidth: 1, borderColor: '#DCE5DE', alignItems: 'center', justifyContent: 'center' },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  monthCell: { width: '23%', alignItems: 'center', paddingVertical: 9, borderRadius: 10, backgroundColor: lux.white, borderWidth: 1, borderColor: '#DCE5DE' },
  dobPillOn: { backgroundColor: lux.emerald, borderColor: lux.emerald },
  dobPillTxt: { fontFamily: font.semi, fontSize: 12.5, color: lux.inkSoft },
  dobPillTxtOn: { fontFamily: font.bold, color: '#FFFFFF' },

  dobFoot: { flexDirection: 'row', gap: 10, marginTop: 10 },
  dobClear: { height: 44, paddingHorizontal: 20, borderRadius: 12, backgroundColor: lux.white, borderWidth: 1, borderColor: '#C6D4CB', alignItems: 'center', justifyContent: 'center' },
  dobClearTxt: { fontFamily: font.bold, fontSize: 13.5, color: lux.inkSoft },
  dobSave: { flex: 1, height: 44, borderRadius: 12, backgroundColor: lux.emerald, alignItems: 'center', justifyContent: 'center' },
  dobSaveTxt: { fontFamily: font.bold, fontSize: 13.5, color: '#FFFFFF' },
});
