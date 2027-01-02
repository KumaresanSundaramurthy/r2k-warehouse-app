import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, KeyboardAvoidingView, Platform, StyleSheet,
} from 'react-native';

import { ApiError, getStockPage, getVariantStock, stockAdjust } from '@/lib/api';
import { app, fmtNum, txt } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { ProcessingOverlay } from '@/lib/BrandLoader';
import { T } from '@/lib/T';
import { Card, Reveal, Tap } from '@/lib/ui';
import { Ionicons, Pressable, SafeAreaView, ScrollView, TextInput, View } from '@/lib/ThemeUI';

const today = () => new Date().toISOString().slice(0, 10);

/** Item detail — variant stock + one-tap Stock in / Stock out, app design system. */
export default function ProductDetail() {
  const { uid, name } = useLocalSearchParams<{ uid: string; name?: string }>();
  const { session, refresh } = useAuth();
  const productUID = Number(uid);

  const [variants, setVariants] = useState<Array<Record<string, any>>>([]);
  const [selected, setSelected] = useState<number | undefined>(undefined);
  const [mode, setMode] = useState<'IN' | 'OUT'>('IN');
  const [qty, setQty] = useState('');
  const [price, setPrice] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // The item's own stock (null until known); variant rows alone do not cover items without variants
  const [totalQty, setTotalQty] = useState<number | null>(null);

  const loadVariants = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      const [v, stock] = await Promise.all([
        getVariantStock(session, productUID).catch(() => []),
        getStockPage(session, 1, { ProductUID: [productUID] }, 1),
      ]);
      setVariants(v);
      setTotalQty(stock.rows.length ? Number(stock.rows[0].AvailableQuantity ?? 0) : null);
      if (v.length) setSelected((prev) => prev ?? Number(v[0].VariantUID));
    } catch {
      setVariants([]);
    } finally {
      setLoading(false);
    }
  }, [session, productUID]);

  useEffect(() => { loadVariants(); }, [loadVariants]);

  const submit = async () => {
    const q = Number(qty);
    if (!q || q <= 0) { Alert.alert('Enter a quantity', 'Quantity must be greater than zero.'); return; }
    const row = variants.find(v => Number(v.VariantUID ?? undefined) === selected) || variants[0];
    if (mode === 'OUT') {
      const have = row ? Number(row.AvailableQty ?? 0) : totalQty;
      if (have !== null && q > have) { Alert.alert('Not enough stock', `Only ${fmtNum(have)} available.`); return; }
    }
    if (!session) return;
    setSaving(true);
    try {
      await stockAdjust(session, mode, {
        ProductUID: productUID,
        VariantUID: selected,
        Qty: q,
        Price: price ? Number(price) : undefined,
        RecordDate: today(),
        Notes: notes.trim() || undefined,
      });
      setQty(''); setPrice(''); setNotes('');
      await loadVariants();
      await refresh();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(mode === 'IN' ? 'Stock added' : 'Stock removed', `Recorded ${fmtNum(q)} ${mode === 'IN' ? 'in' : 'out'}.`);
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert('Could not save', e instanceof ApiError ? e.message : 'Unexpected error.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={st.root}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={st.scroll} keyboardShouldPersistTaps="handled">
          <SafeAreaView edges={[]}>
            {/* head */}
            <Reveal>
              <Card style={st.head}>
                <T style={st.itemName}>{name || `Item #${productUID}`}</T>
                <View style={st.totalRow}>
                  <T style={st.totalLbl}>Total available</T>
                  {loading
                    ? <ActivityIndicator size="small" color={app.coral} />
                    : <T style={[st.totalVal, { color: (totalQty ?? 0) <= 0 ? app.red : app.green }]}>{totalQty === null ? '—' : fmtNum(totalQty)}</T>}
                </View>
              </Card>
            </Reveal>

            {/* variants */}
            {variants.length > 0 && (
              <Reveal delay={80}>
                <Card style={st.variants}>
                  <T style={txt.overline as any}>Variants</T>
                  {variants.map((v, i) => {
                    const vu = Number(v.VariantUID ?? undefined);
                    const q = Number(v.AvailableQty ?? 0);
                    const on = selected === vu;
                    const label = [v.BrandName, v.SizeName].filter(Boolean).join(' / ') || `Option ${i + 1}`;
                    return (
                      <Pressable key={String(vu ?? i)} onPress={() => { setSelected(vu); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }} style={[st.variant, on && st.variantOn]}>
                        <T style={[st.variantName, on && { color: app.ink }]}>{label}</T>
                        <T style={[st.variantQty, { color: q <= 0 ? app.red : app.green }]}>{fmtNum(q)}</T>
                        {on && <Ionicons name="checkmark-circle" size={18} color={app.coral} />}
                      </Pressable>
                    );
                  })}
                </Card>
              </Reveal>
            )}

            {/* adjustment */}
            <Reveal delay={140}>
              <Card style={st.adjust}>
                <T style={txt.overline as any}>Stock adjustment</T>
                <View style={st.seg}>
                  <Pressable onPress={() => setMode('IN')} style={[st.segBtn, mode === 'IN' && st.segBtnOn]}>
                    <T style={[st.segTxt, mode === 'IN' && st.segTxtOn]}>Stock in</T>
                  </Pressable>
                  <Pressable onPress={() => setMode('OUT')} style={[st.segBtn, mode === 'OUT' && st.segBtnOn]}>
                    <T style={[st.segTxt, mode === 'OUT' && st.segTxtOn]}>Stock out</T>
                  </Pressable>
                </View>

                <Lbl text="Quantity" />
                <Inp value={qty} onChange={setQty} placeholder="0" numeric onSubmit={submit} />
                <Lbl text={mode === 'IN' ? 'Unit price (purchase)' : 'Unit price (selling)'} />
                <Inp value={price} onChange={setPrice} placeholder="optional" numeric />
                <Lbl text="Note" />
                <Inp value={notes} onChange={setNotes} placeholder="reason / reference" />

                <Tap onPress={submit} disabled={saving || !qty} label={mode === 'IN' ? 'Add stock' : 'Remove stock'} style={{ marginTop: app.sp5 }}>
                  <View style={[st.submit, mode === 'OUT' && { backgroundColor: app.red }]}>
                    {saving
                      ? <ActivityIndicator color="#fff" />
                      : (
                        <View style={st.submitRow}>
                          <Ionicons name={mode === 'IN' ? 'add-circle-outline' : 'remove-circle-outline'} size={20} color="#fff" />
                          <T style={st.submitTxt}>{mode === 'IN' ? 'Add stock' : 'Remove stock'}</T>
                        </View>
                      )}
                  </View>
                </Tap>
              </Card>
            </Reveal>
          </SafeAreaView>
        </ScrollView>
      </KeyboardAvoidingView>
      <ProcessingOverlay visible={loading || saving} message={saving ? 'Updating stock…' : 'Loading item…'} />
    </View>
  );
}

function Lbl({ text }: { text: string }) {
  return <T style={st.lbl}>{text}</T>;
}

function Inp(p: { value: string; onChange: (t: string) => void; placeholder: string; numeric?: boolean; onSubmit?: () => void }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={[st.inp, focus && st.inpOn]}>
      <TextInput
        style={st.input}
        value={p.value}
        onChangeText={p.onChange}
        placeholder={p.placeholder}
        placeholderTextColor={app.ink4}
        keyboardType={p.numeric ? 'decimal-pad' : 'default'}
        returnKeyType="go"
        onSubmitEditing={p.onSubmit}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        accessibilityLabel={p.placeholder}
      />
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: app.canvas },
  scroll: { padding: app.sp4, paddingBottom: app.sp10, gap: app.sp3 },

  head: { padding: app.sp5 },
  itemName: { ...txt.h1 },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: app.sp3 },
  totalLbl: { ...txt.caption },
  totalVal: { fontSize: 30, fontFamily: app.serif },

  variants: { padding: app.sp4, gap: app.sp1 },
  variant: {
    flexDirection: 'row', alignItems: 'center', gap: app.sp2,
    paddingVertical: app.sp3, paddingHorizontal: app.sp2, borderRadius: 12,
  },
  variantOn: { backgroundColor: app.coralTint },
  variantName: { flex: 1, fontSize: 14, color: app.ink2, fontFamily: app.semi },
  variantQty: { fontSize: 17, fontFamily: app.serif },

  adjust: { padding: app.sp5 },
  seg: {
    flexDirection: 'row', marginTop: app.sp3, marginBottom: app.sp2,
    backgroundColor: app.surfaceSunken, borderRadius: 13, padding: 4,
  },
  segBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 10 },
  segBtnOn: { backgroundColor: app.surface, ...app.card },
  segTxt: { fontSize: 13.5, color: app.ink3, fontFamily: app.bold },
  segTxtOn: { color: app.ink },

  lbl: { ...txt.label, marginTop: app.sp3, marginBottom: 6 },
  inp: {
    height: 50, borderRadius: 14, paddingHorizontal: app.sp4,
    borderWidth: 1.5, borderColor: app.hair, backgroundColor: app.surfaceSunken,
  },
  inpOn: { borderColor: app.coral, backgroundColor: '#fff' },
  input: { flex: 1, height: '100%', fontSize: 15, color: app.ink, fontFamily: app.semi },

  submit: {
    height: 54, borderRadius: 16, backgroundColor: app.coral,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: app.coral, shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 7 }, elevation: 6,
  },
  submitRow: { flexDirection: 'row', alignItems: 'center', gap: app.sp2 },
  submitTxt: { ...txt.button },
});
