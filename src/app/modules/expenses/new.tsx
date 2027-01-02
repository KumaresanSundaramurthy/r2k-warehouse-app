/**
 * Quick Create Expense screen — quiet-luxury layout built on `@/lib/ModuleUI`.
 */
import * as Haptics from 'expo-haptics';
import { Stack, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, KeyboardAvoidingView, Platform, StyleSheet,
} from 'react-native';

import {
  ApiError, ExpenseCategory, InvoicePaymentType, getExpenseCreateData, saveExpense,
} from '@/lib/api';
import { font, lux, luxShadow } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { CalendarSheet, OptionSheet, fmtInvoiceDate, todayYmd } from '@/lib/invoiceKit';
import { ModuleHeader } from '@/lib/ModuleUI';
import { BrandLoader } from '@/lib/BrandLoader';
import { FormFooter } from '@/lib/FormFooter';
import { FOOT } from '@/lib/sheetCurve';
import { T } from '@/lib/T';
import { Ionicons, Pressable, SafeAreaView, ScrollView, TextInput, View } from '@/lib/ThemeUI';

function cleanDecimal(text: string): string {
  const cleaned = text.replace(/[^0-9.]/g, '');
  const i = cleaned.indexOf('.');
  if (i < 0) return cleaned;
  return cleaned.slice(0, i + 1) + cleaned.slice(i + 1).replace(/\./g, '');
}

export default function NewExpenseRoute() {
  const { session } = useAuth();

  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [payTypes, setPayTypes] = useState<InvoicePaymentType[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [category, setCategory] = useState<ExpenseCategory | null>(null);
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayYmd());
  const [isPaid, setIsPaid] = useState(true);
  const [payModeUID, setPayModeUID] = useState(0);
  const [notes, setNotes] = useState('');

  const [catOpen, setCatOpen] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setLoadError('');
    try {
      const d = await getExpenseCreateData(session);
      setCategories(d.Categories ?? []);
      setPayTypes(d.PaymentTypes ?? []);
      if (d.Categories?.length) setCategory(d.Categories[0]);
      if (d.PaymentTypes?.length) setPayModeUID(Number(d.PaymentTypes[0].PaymentTypeUID));
    } catch (e: any) {
      setLoadError(e?.message ?? 'Could not load expense categories.');
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => { load(); }, [load]);

  const submit = async () => {
    if (!session || saving) return;
    setFormError('');
    const numAmt = parseFloat(amount);
    if (!category) return setFormError('Please select an expense category.');
    if (!Number.isFinite(numAmt) || numAmt <= 0) return setFormError('Enter an amount greater than zero.');
    if (isPaid && !payModeUID) return setFormError('Select a payment mode.');

    setSaving(true);
    try {
      const res = await saveExpense(session, {
        ExpenseDate: expenseDate,
        CategoryUID: Number(category.CategoryUID),
        SimpleAmount: numAmt,
        TaxApplicable: 0,
        Notes: notes.trim(),
        IsPaid: isPaid ? 1 : 0,
        ...(isPaid ? { PaymentTypeUID: payModeUID, PaymentDate: expenseDate } : {}),
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Alert.alert(
        'Expense recorded',
        res.expenseNumber ? `${res.expenseNumber} saved successfully.` : 'Expense saved successfully.',
        [{ text: 'View list', onPress: () => router.replace('/modules/expenses' as any) }],
      );
    } catch (e: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setFormError(e instanceof ApiError ? e.message : 'Could not save expense.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={st.root}>
      <Stack.Screen options={{ headerShown: false }} />

      <ModuleHeader
        title="New Expense"
        subtitle="Quickly record business spending"
        backFallback="/modules/expenses"
      />

      {loading ? (
        <View style={st.center}>
          <BrandLoader message="Loading records…" />
          <T style={st.loadingTxt}>Loading categories…</T>
        </View>
      ) : loadError ? (
        <View style={st.center}>
          <Ionicons name="cloud-offline-outline" size={28} color={lux.red} />
          <T style={st.errTxt}>{loadError}</T>
          <Pressable onPress={load} style={st.retryBtn}><T style={st.retryTxt}>Try again</T></Pressable>
        </View>
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={st.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {!!formError && (
              <View style={st.bannerErr}>
                <Ionicons name="alert-circle" size={16} color={lux.red} />
                <T style={st.bannerErrTxt}>{formError}</T>
              </View>
            )}

            {/* Amount Hero Card */}
            <View style={st.amtCard}>
              <T style={st.overline}>AMOUNT</T>
              <View style={st.amtRow}>
                <T style={st.amtRs}>₹</T>
                <TextInput
                  value={amount}
                  onChangeText={(t) => setAmount(cleanDecimal(t))}
                  placeholder="0.00"
                  placeholderTextColor={lux.inkFaint}
                  keyboardType="decimal-pad"
                  style={st.amtInput}
                  autoFocus
                />
              </View>
            </View>

            {/* Category & Date */}
            <View style={st.card}>
              <T style={st.overline}>CATEGORY</T>
              <Pressable onPress={() => setCatOpen(true)} style={st.pickerRow}>
                <View style={st.catIcon}>
                  <Ionicons name="pricetag-outline" size={17} color={lux.red} />
                </View>
                <T style={[st.pickerTxt, !category && { color: lux.inkFaint }]} numberOfLines={1}>
                  {category ? category.CategoryName : 'Select category'}
                </T>
                <Ionicons name="chevron-forward" size={18} color={lux.inkFaint} />
              </Pressable>

              <View style={st.sep} />

              <T style={st.overline}>EXPENSE DATE</T>
              <Pressable onPress={() => setDateOpen(true)} style={st.pickerRow}>
                <View style={[st.catIcon, { backgroundColor: lux.sageTint }]}>
                  <Ionicons name="calendar-outline" size={17} color={lux.emerald} />
                </View>
                <T style={st.pickerTxt}>{fmtInvoiceDate(expenseDate)}</T>
                <Ionicons name="chevron-forward" size={18} color={lux.inkFaint} />
              </Pressable>
            </View>

            {/* Payment status */}
            <View style={st.card}>
              <Pressable onPress={() => setIsPaid((v) => !v)} style={st.paidRow}>
                <View style={{ flex: 1 }}>
                  <T style={st.paidTitle}>Paid now</T>
                  <T style={st.paidSub}>{isPaid ? 'Deducts from selected payment mode' : 'Will be saved as Pending'}</T>
                </View>
                <Ionicons
                  name={isPaid ? 'checkbox' : 'square-outline'}
                  size={24}
                  color={isPaid ? lux.emerald : lux.inkFaint}
                />
              </Pressable>

              {isPaid && payTypes.length > 0 && (
                <View style={st.modeRow}>
                  {payTypes.slice(0, 6).map((pt) => {
                    const uid = Number(pt.PaymentTypeUID);
                    const on = payModeUID === uid;
                    return (
                      <Pressable key={uid} onPress={() => setPayModeUID(uid)} style={[st.modePill, on && st.modePillOn]}>
                        <T style={[st.modeTxt, on && st.modeTxtOn]}>{pt.Name}</T>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>

            {/* Notes */}
            <View style={st.card}>
              <T style={st.overline}>NOTES</T>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder="Tea, transport, electricity bill…"
                placeholderTextColor={lux.inkFaint}
                style={st.notesInput}
                multiline
              />
            </View>
          </ScrollView>

          <FormFooter>
            <View style={st.footerRow}>
              <Pressable onPress={submit} disabled={saving} style={st.saveBtn}>
                {saving ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <T style={st.saveTxt}>{isPaid ? 'Save Paid Expense' : 'Save Pending Expense'}</T>
                )}
              </Pressable>
            </View>
          </FormFooter>
        </KeyboardAvoidingView>
      )}

      <OptionSheet
        visible={catOpen}
        title="Expense category"
        subtitle="Select what this spend is for"
        options={categories.map((c) => ({ key: String(c.CategoryUID), label: c.CategoryName }))}
        selectedKey={category ? String(category.CategoryUID) : ''}
        onSelect={(k) => {
          const found = categories.find((c) => String(c.CategoryUID) === k);
          if (found) setCategory(found);
          setCatOpen(false);
        }}
        onClose={() => setCatOpen(false)}
      />

      <CalendarSheet
        visible={dateOpen}
        title="Expense date"
        value={expenseDate}
        onClose={() => setDateOpen(false)}
        onSelect={(ymd) => setExpenseDate(ymd)}
      />
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: lux.canvas },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10 },
  loadingTxt: { fontFamily: font.med, fontSize: 13, color: lux.inkMuted },
  errTxt: { fontFamily: font.med, fontSize: 13.5, color: lux.red, textAlign: 'center' },
  retryBtn: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 12, backgroundColor: lux.emerald },
  retryTxt: { fontFamily: font.bold, fontSize: 13, color: '#FFFFFF' },
  scroll: { padding: 16, paddingBottom: 32, gap: 12 },
  bannerErr: {
    flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12,
    borderRadius: 12, backgroundColor: lux.redTint, borderWidth: 1, borderColor: 'rgba(190,18,60,0.2)',
  },
  bannerErrTxt: { flex: 1, fontFamily: font.semi, fontSize: 12.5, color: lux.red },
  amtCard: {
    backgroundColor: lux.white, borderRadius: 20, padding: 18,
    borderWidth: 1, borderColor: lux.line, gap: 6, ...luxShadow,
  },
  amtRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  amtRs: { fontFamily: font.serif, fontSize: 34, color: lux.inkMuted },
  amtInput: { flex: 1, fontFamily: font.serif, fontSize: 40, color: lux.ink, padding: 0 },
  overline: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.9, color: lux.inkMuted },
  card: {
    backgroundColor: lux.white, borderRadius: 18, padding: 14,
    borderWidth: 1, borderColor: lux.line, gap: 10, ...luxShadow,
  },
  pickerRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  catIcon: {
    width: 38, height: 38, borderRadius: 12, backgroundColor: lux.redTint,
    alignItems: 'center', justifyContent: 'center',
  },
  pickerTxt: { flex: 1, fontFamily: font.bold, fontSize: 14.5, color: lux.ink },
  sep: { height: 1, backgroundColor: lux.line, marginVertical: 2 },
  paidRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  paidTitle: { fontFamily: font.bold, fontSize: 14, color: lux.ink },
  paidSub: { fontFamily: font.med, fontSize: 11.5, color: lux.inkMuted },
  modeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 2 },
  modePill: {
    paddingHorizontal: 13, paddingVertical: 7.5, borderRadius: 999,
    backgroundColor: lux.canvas, borderWidth: 1, borderColor: lux.line,
  },
  modePillOn: { backgroundColor: lux.sageTint, borderColor: lux.emerald, borderWidth: 1.5 },
  modeTxt: { fontFamily: font.semi, fontSize: 12.5, color: lux.inkSoft },
  modeTxtOn: { fontFamily: font.bold, color: lux.emeraldDeep },
  notesInput: {
    backgroundColor: lux.canvas, borderRadius: 12, borderWidth: 1, borderColor: lux.line,
    paddingHorizontal: 12, paddingTop: 10, minHeight: 74, textAlignVertical: 'top',
    fontFamily: font.med, fontSize: 13.5, color: lux.ink,
  },
  footerRow: { paddingHorizontal: FOOT.padX, paddingTop: FOOT.padTop, paddingBottom: FOOT.padBottom },
  saveBtn: {
    height: FOOT.btn, borderRadius: FOOT.radius, backgroundColor: lux.emerald,
    alignItems: 'center', justifyContent: 'center',
  },
  saveTxt: { fontFamily: font.bold, fontSize: 14.5, color: '#FFFFFF' },
});
