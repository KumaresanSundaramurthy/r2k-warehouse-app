/**
 * Shared quiet-luxury Create screen for Transaction modules
 * (currently Quotations & Purchases — ready for Sales Orders, Purchase Orders & Proforma too).
 *
 * Built on `@/lib/ModuleUI` (`ModuleHeader`) & `@/lib/appTheme` (`lux`, `luxShadow`)
 * so changing the header or theme in one place updates every form screen automatically.
 */
import * as Haptics from 'expo-haptics';
import { Stack, router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, KeyboardAvoidingView, Platform, StyleSheet,
} from 'react-native';

import {
  findCreatedProduct,
  ApiError, InvoiceCustomer, InvoiceFormData, InvoiceProduct,
  getPurchaseFormData, getQuotationFormData, savePurchase, saveQuotation, searchVendors,
} from '@/lib/api';
import { font, lux, luxShadow } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { holdCreatedProduct, takeCreatedProduct } from '@/lib/createdProductStore';
import { MOD_UID, useModuleAccess } from '@/lib/useModuleAccess';
import {
  CalendarSheet, CustomerPickerSheet, InvoiceDraftItem, ProductPickerSheet, Sheet,
  addDaysYmd, avatarTone, computeInvoice, fmtInvoiceDate, fmtQty, initialsOf, inr2,
  previewInvoiceNumber, round2, todayYmd,
} from '@/lib/invoiceKit';
import { ModuleHeader } from '@/lib/ModuleUI';
import { BrandLoader } from '@/lib/BrandLoader';
import { BarcodeScannerSheet } from '@/lib/BarcodeScannerSheet';
import { FormFooter } from '@/lib/FormFooter';
import { FOOT } from '@/lib/sheetCurve';
import { T } from '@/lib/T';
import { FlatList, Ionicons, Pressable, SafeAreaView, ScrollView, TextInput, View } from '@/lib/ThemeUI';

export type TransFormKind = 'quotation' | 'purchase';

type KindConfig = {
  title: string;
  subtitle: string;
  listRoute: string;
  partyRole: 'customer' | 'vendor';
  partyLabel: string;
  partyPlaceholder: string;
  secondDateLabel: string;
  defaultDaysOffset: number;
  saveLabel: string;
  draftLabel: string;
  successNoun: string;
};

const CONFIGS: Record<TransFormKind, KindConfig> = {
  quotation: {
    title: 'New Quotation',
    subtitle: 'Create an estimate or sales quote',
    listRoute: '/modules/quotations',
    partyRole: 'customer',
    partyLabel: 'CUSTOMER',
    partyPlaceholder: 'Select customer',
    secondDateLabel: 'VALID UNTIL',
    defaultDaysOffset: 15,
    saveLabel: 'Save Quotation',
    draftLabel: 'Save Draft',
    successNoun: 'Quotation',
  },
  purchase: {
    title: 'New Purchase',
    subtitle: 'Record a vendor purchase bill',
    listRoute: '/modules/purchase',
    partyRole: 'vendor',
    partyLabel: 'VENDOR',
    partyPlaceholder: 'Select vendor',
    secondDateLabel: 'BILL DUE DATE',
    defaultDaysOffset: 30,
    saveLabel: 'Save Purchase',
    draftLabel: 'Save Draft',
    successNoun: 'Purchase bill',
  },
};

function cleanDecimal(text: string): string {
  const cleaned = text.replace(/[^0-9.]/g, '');
  const i = cleaned.indexOf('.');
  if (i < 0) return cleaned;
  return cleaned.slice(0, i + 1) + cleaned.slice(i + 1).replace(/\./g, '');
}

function parseNum(text: string): number {
  const n = parseFloat(String(text).replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function itemFromProduct(p: InvoiceProduct, key: string, usePurchaseRate: boolean): InvoiceDraftItem {
  const rate = usePurchaseRate && Number(p.purchasePrice) > 0
    ? Number(p.purchasePrice)
    : Number(p.unitPrice) || 0;
  return {
    key,
    productUID: p.id,
    itemName: p.itemName || p.text || 'Item',
    quantity: 1,
    unitPrice: rate,
    taxPercent: Number(p.taxPercent) || 0,
    discount: Number(p.discount) || 0,
    discountType: p.discountType || 'Percentage',
    discountTypeUID: 1,
    discountAmount: 0,
    primaryUnit: p.primaryUnit || '',
    description: p.description || '',
    partNumber: p.partNumber || '',
    categoryUID: p.categoryUID ?? null,
    categoryName: p.categoryName || '',
    purchasePrice: Number(p.purchasePrice) || 0,
    mrp: Number(p.mrp) || 0,
    hsnCode: p.hsnCode ?? null,
  };
}

export function TransFormScreen({ kind }: { kind: TransFormKind }) {
  const cfg = CONFIGS[kind];
  const { session } = useAuth();
  const isPurchase = kind === 'purchase';
  const keySeq = useRef(1);

  const [formData, setFormData] = useState<InvoiceFormData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [party, setParty] = useState<InvoiceCustomer | null>(null);
  const [transDate, setTransDate] = useState(todayYmd());
  const [secondDate, setSecondDate] = useState(addDaysYmd(todayYmd(), cfg.defaultDaysOffset));
  const [prefixUID, setPrefixUID] = useState(0);
  const [transNumber, setTransNumber] = useState(0);
  const [withoutGst, setWithoutGst] = useState(false);
  const [docSubType, setDocSubType] = useState<'Quotation' | 'Estimate'>('Quotation');
  const [supplierInvNo, setSupplierInvNo] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<InvoiceDraftItem[]>([]);

  /* Purchase optional payment */
  const [markPaid, setMarkPaid] = useState(false);
  const [payModeUID, setPayModeUID] = useState(0);

  /* Sheets */
  const [partyOpen, setPartyOpen] = useState(false);
  const [prodOpen, setProdOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const awaitingProduct = useRef(false);
  const canCreateProduct = useModuleAccess(session, MOD_UID.Products).canAction('create');
  const [dateSheet, setDateSheet] = useState<'trans' | 'second' | null>(null);
  const [saving, setSaving] = useState<null | 'save' | 'draft'>(null);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setLoadError('');
    try {
      const d = isPurchase
        ? await getPurchaseFormData(session, 0)
        : await getQuotationFormData(session, 0);
      setFormData(d);

      const prefixes = d.PrefixData ?? [];
      const defPrefix = prefixes.find((p) => Number(p.IsDefault) === 1) ?? prefixes[0];
      if (defPrefix) {
        const pUid = Number(defPrefix.PrefixUID);
        setPrefixUID(pUid);
        const nextNum = Number(d.NextNumberMap?.[String(pUid)] ?? 1);
        setTransNumber(nextNum > 0 ? nextNum : 1);
      }

      if (!isPurchase) {
        const defVal = String((d as any).DefaultValidityDate ?? '').slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(defVal)) setSecondDate(defVal);
      }
      const pTypes = d.PaymentTypes ?? [];
      if (pTypes.length > 0) setPayModeUID(Number(pTypes[0].PaymentTypeUID));
    } catch (e: any) {
      setLoadError(e?.message ?? `Could not load ${cfg.successNoun.toLowerCase()} form.`);
    } finally {
      setLoading(false);
    }
  }, [session, isPurchase, cfg.successNoun]);

  useEffect(() => { load(); }, [load]);

  const calc = useMemo(
    () => computeInvoice(items, { withoutGst, interState: false }),
    [items, withoutGst],
  );

  const activePrefix = useMemo(
    () => (formData?.PrefixData ?? []).find((p) => Number(p.PrefixUID) === prefixUID),
    [formData, prefixUID],
  );

  const previewNum = useMemo(() => {
    if (!activePrefix || !transNumber) return cfg.subtitle;
    return previewInvoiceNumber(activePrefix, transNumber, transDate);
  }, [activePrefix, transNumber, transDate, cfg.subtitle]);

  const addProduct = (p: InvoiceProduct, closePicker = true) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.productUID === p.id);
      if (existing) {
        return prev.map((i) => (i.productUID === p.id ? { ...i, quantity: round2(i.quantity + 1) } : i));
      }
      const key = `it_${keySeq.current++}`;
      return [...prev, itemFromProduct(p, key, isPurchase)];
    });
    if (closePicker) setProdOpen(false);
    setFormError('');
  };

  /* The Products page's own form, as a page; this screen stays mounted underneath */
  const createProduct = () => {
    holdCreatedProduct(null);
    awaitingProduct.current = true;
    router.push('/modules/products/new?pick=1' as any);
  };

  useFocusEffect(useCallback(() => {
    if (!awaitingProduct.current || !session) return;
    awaitingProduct.current = false;
    const created = takeCreatedProduct();
    if (created) findCreatedProduct(session, created).then(addProduct);
  }, [session]));

  const patchItemQty = (key: string, delta: number) => {
    setItems((prev) =>
      prev.map((it) => (it.key === key ? { ...it, quantity: Math.max(1, round2(it.quantity + delta)) } : it)),
    );
  };

  const patchItemRate = (key: string, text: string) => {
    const val = parseNum(cleanDecimal(text));
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, unitPrice: val } : it)));
  };

  const removeItem = (key: string) => {
    setItems((prev) => prev.filter((it) => it.key !== key));
  };

  const fail = (msg: string) => {
    setFormError(msg);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  };

  const submit = async (action: 'save' | 'draft') => {
    if (!session || saving) return;
    setFormError('');
    if (!party || !party.id) return fail(`Please select a ${cfg.partyRole}.`);
    if (items.length === 0) return fail('Add at least one item.');
    for (const it of items) {
      if (!(Number(it.quantity) > 0)) return fail(`${it.itemName}: quantity must be greater than zero.`);
      if (Number.isNaN(Number(it.unitPrice)) || Number(it.unitPrice) < 0) return fail(`${it.itemName}: enter a valid rate.`);
    }
    if (action === 'save' && (!prefixUID || !transNumber)) {
      return fail('Prefix and document number are required. Try saving as Draft or check web prefix settings.');
    }

    const isDraft = action === 'draft';
    const itemsPayload = calc.lines.map((ln, idx) => {
      const it = items[idx];
      return {
        id: it.productUID,
        itemName: it.itemName,
        quantity: round2(it.quantity),
        unitPrice: round2(it.unitPrice),
        taxPercent: withoutGst ? 0 : round2(it.taxPercent),
        cgstPercent: withoutGst ? 0 : round2(it.taxPercent / 2),
        sgstPercent: withoutGst ? 0 : round2(it.taxPercent / 2),
        igstPercent: 0,
        line_total: ln.taxable,
        net_total: ln.netTotal,
        taxAmount: ln.taxAmount,
        cgstAmount: ln.cgstAmount,
        sgstAmount: ln.sgstAmount,
        igstAmount: 0,
        discount: round2(it.discount),
        discount_amount: round2(it.discountAmount),
        discountTypeUID: it.discountTypeUID ?? 1,
        primaryUnit: it.primaryUnit || '',
        description: it.description || '',
        partNumber: it.partNumber || '',
        categoryUID: it.categoryUID ?? 0,
        categoryName: it.categoryName || '',
        purchasePrice: it.purchasePrice ?? 0,
        mrp: it.mrp ?? 0,
        hsnCode: it.hsnCode ?? '',
      };
    });

    const basePayload: Record<string, unknown> = {
      ...(isDraft ? {} : { transPrefixSelect: prefixUID, transNumber }),
      transDate,
      isInterState: 0,
      referenceDetails: reference.trim(),
      transNotes: notes.trim(),
      transTermsCond: '',
      SubTotal: calc.subtotal,
      DiscountAmount: calc.discount,
      TaxAmount: calc.tax,
      CgstAmount: calc.cgst,
      SgstAmount: calc.sgst,
      IgstAmount: 0,
      AdditionalChargesTotal: 0,
      AdditionalCharges: '[]',
      GlobalDiscPercent: 0,
      RoundOff: calc.roundOff,
      NetAmount: calc.total,
      Items: JSON.stringify(itemsPayload),
      action,
    };

    setSaving(action);
    try {
      if (isPurchase) {
        const payRows = !isDraft && markPaid && calc.total > 0 && payModeUID > 0
          ? [{
            paymentTypeUID: payModeUID,
            amount: round2(calc.total),
            bankAccountUID: null,
            paymentDate: transDate,
            referenceNo: '',
            notes: '',
          }]
          : [];
        await savePurchase(session, {
          ...basePayload,
          vendorSearch: party.id,
          billDueDate: secondDate || transDate,
          supplierInvoiceNo: supplierInvNo.trim(),
          purchaseType: withoutGst ? 'Without_GST' : 'Regular',
          RecordPayment: payRows.length > 0 ? 1 : 0,
          IsFullyPaid: payRows.length > 0 ? 1 : 0,
          PaymentRows: JSON.stringify(payRows),
        });
      } else {
        await saveQuotation(session, {
          ...basePayload,
          customerSearch: party.id,
          validityDate: secondDate || transDate,
          quotationType: docSubType,
        });
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Alert.alert(
        `${cfg.successNoun} saved`,
        isDraft ? 'Saved as a draft.' : `Your ${cfg.successNoun.toLowerCase()} has been created.`,
        [{ text: 'View list', onPress: () => router.replace(cfg.listRoute as any) }],
      );
    } catch (e: any) {
      setSaving(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      fail(e instanceof ApiError ? e.message : `Could not save ${cfg.successNoun.toLowerCase()}.`);
    }
  };

  const payTypes = formData?.PaymentTypes ?? [];

  return (
    <View style={st.root}>
      <Stack.Screen options={{ headerShown: false }} />

      <ModuleHeader
        title={cfg.title}
        subtitle={previewNum}
        backFallback={cfg.listRoute}
      />

      {loading ? (
        <View style={st.center}>
          <BrandLoader message="Loading records…" />
          <T style={st.loadingTxt}>Preparing form…</T>
        </View>
      ) : loadError ? (
        <View style={st.center}>
          <Ionicons name="cloud-offline-outline" size={28} color={lux.red} />
          <T style={st.errTxt}>{loadError}</T>
          <Pressable onPress={load} style={st.retryBtn}><T style={st.retryTxt}>Try again</T></Pressable>
        </View>
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={st.scroll}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {!!formError && (
              <View style={st.bannerErr}>
                <Ionicons name="alert-circle" size={16} color={lux.red} />
                <T style={st.bannerErrTxt}>{formError}</T>
              </View>
            )}

            {/* Document type toggle */}
            <View style={st.chipBar}>
              {isPurchase ? (
                <>
                  <Pressable onPress={() => setWithoutGst(false)} style={[st.typeChip, !withoutGst && st.typeChipOn]}>
                    <T style={[st.typeChipTxt, !withoutGst && st.typeChipTxtOn]}>With GST</T>
                  </Pressable>
                  <Pressable onPress={() => setWithoutGst(true)} style={[st.typeChip, withoutGst && st.typeChipOn]}>
                    <T style={[st.typeChipTxt, withoutGst && st.typeChipTxtOn]}>Without GST</T>
                  </Pressable>
                </>
              ) : (
                <>
                  <Pressable onPress={() => setDocSubType('Quotation')} style={[st.typeChip, docSubType === 'Quotation' && st.typeChipOn]}>
                    <T style={[st.typeChipTxt, docSubType === 'Quotation' && st.typeChipTxtOn]}>Quotation</T>
                  </Pressable>
                  <Pressable onPress={() => setDocSubType('Estimate')} style={[st.typeChip, docSubType === 'Estimate' && st.typeChipOn]}>
                    <T style={[st.typeChipTxt, docSubType === 'Estimate' && st.typeChipTxtOn]}>Estimate</T>
                  </Pressable>
                </>
              )}
            </View>

            {/* Party Card */}
            <View style={st.card}>
              <T style={st.overline}>{cfg.partyLabel}</T>
              <Pressable onPress={() => setPartyOpen(true)} style={st.partyRow}>
                {party ? (
                  <>
                    <View style={[st.avatar, { backgroundColor: avatarTone(party.name).bg }]}>
                      <T style={[st.avatarTxt, { color: avatarTone(party.name).fg }]}>{initialsOf(party.name)}</T>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T style={st.partyName} numberOfLines={1}>{party.name}</T>
                      {!!party.area && <T style={st.partySub} numberOfLines={1}>{party.area}</T>}
                    </View>
                  </>
                ) : (
                  <>
                    <View style={st.partyEmptyIcon}>
                      <Ionicons name={isPurchase ? 'storefront-outline' : 'person-outline'} size={18} color={lux.emerald} />
                    </View>
                    <T style={st.partyPlaceholder}>{cfg.partyPlaceholder}</T>
                  </>
                )}
                <Ionicons name="chevron-forward" size={18} color={lux.inkFaint} />
              </Pressable>
            </View>

            {/* Dates & Reference */}
            <View style={st.card}>
              <View style={st.dateGrid}>
                <Pressable onPress={() => setDateSheet('trans')} style={st.dateBox}>
                  <T style={st.overline}>DATE</T>
                  <View style={st.dateValRow}>
                    <Ionicons name="calendar-outline" size={15} color={lux.emerald} />
                    <T style={st.dateVal}>{fmtInvoiceDate(transDate)}</T>
                  </View>
                </Pressable>
                <Pressable onPress={() => setDateSheet('second')} style={st.dateBox}>
                  <T style={st.overline}>{cfg.secondDateLabel}</T>
                  <View style={st.dateValRow}>
                    <Ionicons name="time-outline" size={15} color={lux.amber} />
                    <T style={st.dateVal}>{fmtInvoiceDate(secondDate)}</T>
                  </View>
                </Pressable>
              </View>

              {isPurchase && (
                <View style={st.inputGroup}>
                  <T style={st.overline}>SUPPLIER BILL #</T>
                  <TextInput
                    value={supplierInvNo}
                    onChangeText={setSupplierInvNo}
                    placeholder="Optional vendor invoice no."
                    placeholderTextColor={lux.inkFaint}
                    style={st.input}
                  />
                </View>
              )}

              <View style={st.inputGroup}>
                <T style={st.overline}>REFERENCE</T>
                <TextInput
                  value={reference}
                  onChangeText={setReference}
                  placeholder="PO #, project or reference (optional)"
                  placeholderTextColor={lux.inkFaint}
                  style={st.input}
                />
              </View>
            </View>

            {/* Items */}
            <View style={st.card}>
              <View style={st.secHead}>
                <T style={st.overline}>{`ITEMS (${items.length})`}</T>
                <View style={st.secActions}>
                  <Pressable
                    onPress={() => setScanOpen(true)}
                    style={st.scanItemBtn}
                    accessibilityLabel="Scan product barcode"
                  >
                    <Ionicons name="scan-outline" size={14} color="#FFFFFF" />
                    <T style={st.scanItemTxt}>Scan</T>
                  </Pressable>
                  {canCreateProduct && (
                    <Pressable onPress={createProduct} style={st.addItemBtn} accessibilityLabel="Create a new item">
                      <Ionicons name="add" size={15} color={lux.emeraldDeep} />
                      <T style={st.addItemTxt}>Add item</T>
                    </Pressable>
                  )}
                </View>
              </View>

              {items.length === 0 ? (
                <View style={st.emptyItems}>
                  <Ionicons name="cube-outline" size={22} color={lux.emerald} />
                  <T style={st.emptyItemsTxt}>Search or scan barcode to add products</T>
                  <View style={st.emptyBtnsRow}>
                    <Pressable onPress={() => setProdOpen(true)} style={st.emptySearchBtn}>
                      <Ionicons name="search-outline" size={14} color={lux.emeraldDeep} />
                      <T style={st.addItemTxt}>Search</T>
                    </Pressable>
                    <Pressable onPress={() => setScanOpen(true)} style={st.emptyScanBtn}>
                      <Ionicons name="scan-outline" size={14} color="#FFFFFF" />
                      <T style={st.scanItemTxt}>Scan barcode</T>
                    </Pressable>
                  </View>
                </View>
              ) : (
                items.map((it, idx) => {
                  const ln = calc.lines[idx];
                  return (
                    <View key={it.key} style={[st.itemRow, idx > 0 && st.itemDivider]}>
                      <View style={st.itemTop}>
                        <T style={st.itemName} numberOfLines={1}>{it.itemName}</T>
                        <Pressable onPress={() => removeItem(it.key)} hitSlop={8}>
                          <Ionicons name="trash-outline" size={16} color={lux.red} />
                        </Pressable>
                      </View>
                      <View style={st.itemControls}>
                        <View style={st.qtyBox}>
                          <Pressable onPress={() => patchItemQty(it.key, -1)} style={st.qtyBtn}>
                            <Ionicons name="remove" size={15} color={lux.ink} />
                          </Pressable>
                          <T style={st.qtyVal}>{fmtQty(it.quantity)}</T>
                          <Pressable onPress={() => patchItemQty(it.key, 1)} style={st.qtyBtn}>
                            <Ionicons name="add" size={15} color={lux.ink} />
                          </Pressable>
                        </View>
                        <View style={st.rateBox}>
                          <T style={st.ratePrefix}>₹</T>
                          <TextInput
                            value={String(it.unitPrice)}
                            onChangeText={(t) => patchItemRate(it.key, t)}
                            keyboardType="decimal-pad"
                            style={st.rateInput}
                          />
                        </View>
                        <T style={st.lineTotal}>{inr2(ln?.netTotal ?? 0)}</T>
                      </View>
                    </View>
                  );
                })
              )}
              {items.length > 0 && (
                <View style={st.addAnotherRow}>
                  <Pressable onPress={() => setProdOpen(true)} style={[st.addAnother, { flex: 1 }]}>
                    <Ionicons name="add" size={15} color={lux.emeraldDeep} />
                    <T style={st.addItemTxt}>Add another item</T>
                  </Pressable>
                  <Pressable onPress={() => setScanOpen(true)} style={st.scanRowBtn} accessibilityLabel="Scan product barcode">
                    <Ionicons name="scan-outline" size={15} color="#FFFFFF" />
                    <T style={st.scanItemTxt}>Scan</T>
                  </Pressable>
                </View>
              )}
            </View>

            {/* Purchase quick payment toggle */}
            {isPurchase && payTypes.length > 0 && (
              <View style={st.card}>
                <Pressable onPress={() => setMarkPaid((v) => !v)} style={st.payToggle}>
                  <View style={{ flex: 1 }}>
                    <T style={st.payToggleTitle}>Mark paid now</T>
                    <T style={st.payToggleSub}>Record full payment against this bill</T>
                  </View>
                  <Ionicons
                    name={markPaid ? 'checkbox' : 'square-outline'}
                    size={24}
                    color={markPaid ? lux.emerald : lux.inkFaint}
                  />
                </Pressable>
                {markPaid && (
                  <View style={st.modeRow}>
                    {payTypes.slice(0, 5).map((pt) => {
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
            )}

            {/* Notes */}
            <View style={st.card}>
              <T style={st.overline}>NOTES</T>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder="Optional note or remark…"
                placeholderTextColor={lux.inkFaint}
                style={[st.input, { minHeight: 68, textAlignVertical: 'top', paddingTop: 10 }]}
                multiline
              />
            </View>

            {/* Totals Summary */}
            <View style={st.card}>
              <View style={st.totRow}><T style={st.totLbl}>Subtotal</T><T style={st.totVal}>{inr2(calc.subtotal)}</T></View>
              {!withoutGst && calc.tax > 0 && (
                <View style={st.totRow}><T style={st.totLbl}>GST</T><T style={st.totVal}>{inr2(calc.tax)}</T></View>
              )}
              {Math.abs(calc.roundOff) > 0.001 && (
                <View style={st.totRow}><T style={st.totLbl}>Round off</T><T style={st.totVal}>{inr2(calc.roundOff)}</T></View>
              )}
              <View style={[st.totRow, st.grandRow]}>
                <T style={st.grandLbl}>Grand Total</T>
                <T style={st.grandVal}>{inr2(calc.total)}</T>
              </View>
            </View>
          </ScrollView>

          {/* Pinned Footer Actions */}
          <FormFooter>
            <View style={st.footerRow}>
              <Pressable
                onPress={() => submit('draft')}
                disabled={!!saving}
                style={st.draftBtn}
              >
                {saving === 'draft' ? <ActivityIndicator size="small" color={lux.ink} /> : <T style={st.draftTxt}>{cfg.draftLabel}</T>}
              </Pressable>
              <Pressable
                onPress={() => submit('save')}
                disabled={!!saving}
                style={st.saveBtn}
              >
                {saving === 'save' ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <T style={st.saveTxt}>{`${cfg.saveLabel} · ${inr2(calc.total)}`}</T>
                )}
              </Pressable>
            </View>
          </FormFooter>
        </KeyboardAvoidingView>
      )}

      {/* Party pickers */}
      {!!session && !isPurchase && (
        <CustomerPickerSheet
          visible={partyOpen}
          onClose={() => setPartyOpen(false)}
          onSelect={(c) => { setParty(c); setPartyOpen(false); setFormError(''); }}
          selectedId={party?.id}
          session={session}
        />
      )}
      {!!session && isPurchase && (
        <VendorPickerSheet
          visible={partyOpen}
          onClose={() => setPartyOpen(false)}
          onSelect={(v) => { setParty(v); setPartyOpen(false); setFormError(''); }}
          selectedId={party?.id}
          session={session}
        />
      )}

      {!!session && (
        <ProductPickerSheet
          visible={prodOpen}
          onClose={() => setProdOpen(false)}
          onSelect={addProduct}
          session={session}
        />
      )}
      {!!session && (
        <BarcodeScannerSheet
          visible={scanOpen}
          session={session}
          cartCount={items.reduce((s, it) => s + (Number(it.quantity) || 0), 0)}
          cartTotal={calc.total}
          priceMode={isPurchase ? 'purchase' : 'sale'}
          getItemQty={(uid) => items.find((i) => i.productUID === uid)?.quantity ?? 0}
          onAddProduct={(p) => addProduct(p, false)}
          onClose={() => setScanOpen(false)}
        />
      )}

      <CalendarSheet
        visible={dateSheet === 'trans'}
        title="Document date"
        value={transDate}
        onClose={() => setDateSheet(null)}
        onSelect={(ymd) => setTransDate(ymd)}
      />
      <CalendarSheet
        visible={dateSheet === 'second'}
        title={isPurchase ? 'Bill due date' : 'Valid until'}
        value={secondDate}
        onClose={() => setDateSheet(null)}
        onSelect={(ymd) => setSecondDate(ymd)}
      />
    </View>
  );
}

/* ── Searchable Vendor Picker Sheet ── */
function VendorPickerSheet({ visible, onClose, onSelect, selectedId, session }: {
  visible: boolean;
  onClose: () => void;
  onSelect: (v: InvoiceCustomer) => void;
  selectedId?: number;
  session: any;
}) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<InvoiceCustomer[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await searchVendors(session, q);
        if (alive) setRows(res);
      } catch {
        if (alive) setRows([]);
      } finally {
        if (alive) setLoading(false);
      }
    }, 200);
    return () => { alive = false; clearTimeout(t); };
  }, [visible, q, session]);

  return (
    <Sheet visible={visible} title="Select vendor" subtitle="Search supplier name or area" onClose={onClose}>
      <View style={st.vpSearch}>
        <Ionicons name="search-outline" size={17} color={lux.inkMuted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search vendors…"
          placeholderTextColor={lux.inkFaint}
          style={st.vpInput}
          autoCorrect={false}
        />
      </View>
      {loading ? (
        <View style={{ paddingVertical: 28, alignItems: 'center' }}>
          <BrandLoader message="Searching vendors…" size={44} />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => String(item.id)}
          style={{ maxHeight: 340 }}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: lux.line }} />}
          ListEmptyComponent={<T style={{ textAlign: 'center', color: lux.inkMuted, paddingVertical: 24, fontFamily: font.med }}>No vendors found</T>}
          renderItem={({ item }) => {
            const on = selectedId === item.id;
            const av = avatarTone(item.name);
            return (
              <Pressable onPress={() => onSelect(item)} style={[st.vpRow, on && { backgroundColor: lux.sageTint }]}>
                <View style={[st.avatar, { backgroundColor: av.bg }]}>
                  <T style={[st.avatarTxt, { color: av.fg }]}>{initialsOf(item.name)}</T>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T style={st.partyName} numberOfLines={1}>{item.name}</T>
                  {!!item.area && <T style={st.partySub} numberOfLines={1}>{item.area}</T>}
                </View>
                {on && <Ionicons name="checkmark-circle" size={20} color={lux.emerald} />}
              </Pressable>
            );
          }}
        />
      )}
    </Sheet>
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
  chipBar: { flexDirection: 'row', gap: 8 },
  typeChip: {
    flex: 1, height: 38, borderRadius: 12, backgroundColor: lux.white,
    borderWidth: 1, borderColor: lux.line, alignItems: 'center', justifyContent: 'center',
  },
  typeChipOn: { backgroundColor: lux.sageTint, borderColor: lux.emerald, borderWidth: 1.5 },
  typeChipTxt: { fontFamily: font.semi, fontSize: 13, color: lux.inkSoft },
  typeChipTxtOn: { fontFamily: font.bold, color: lux.emeraldDeep },
  card: {
    backgroundColor: lux.white, borderRadius: 18, padding: 14,
    borderWidth: 1, borderColor: lux.line, gap: 10, ...luxShadow,
  },
  overline: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.9, color: lux.inkMuted },
  partyRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  avatar: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  avatarTxt: { fontFamily: font.bold, fontSize: 13 },
  partyEmptyIcon: {
    width: 40, height: 40, borderRadius: 13, backgroundColor: lux.sageTint,
    alignItems: 'center', justifyContent: 'center',
  },
  partyName: { fontFamily: font.bold, fontSize: 14.5, color: lux.ink },
  partySub: { fontFamily: font.med, fontSize: 12, color: lux.inkMuted },
  partyPlaceholder: { flex: 1, fontFamily: font.semi, fontSize: 14, color: lux.inkMuted },
  dateGrid: { flexDirection: 'row', gap: 10 },
  dateBox: {
    flex: 1, backgroundColor: lux.canvas, borderRadius: 13, padding: 11,
    borderWidth: 1, borderColor: lux.line, gap: 4,
  },
  dateValRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dateVal: { fontFamily: font.bold, fontSize: 13, color: lux.ink },
  inputGroup: { gap: 5 },
  input: {
    backgroundColor: lux.canvas, borderRadius: 12, borderWidth: 1, borderColor: lux.line,
    paddingHorizontal: 12, height: 44, fontFamily: font.med, fontSize: 13.5, color: lux.ink,
  },
  secHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  secActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  scanItemBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999,
    backgroundColor: lux.emeraldDeep,
  },
  scanItemTxt: { fontFamily: font.bold, fontSize: 12, color: '#FFFFFF' },
  addItemBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999,
    backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine,
  },
  addItemTxt: { fontFamily: font.bold, fontSize: 12, color: lux.emeraldDeep },
  addAnotherRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  addAnother: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: 40,
    borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: '#C5D8CD', backgroundColor: '#F8FBF9',
  },
  scanRowBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    height: 40, paddingHorizontal: 14, borderRadius: 12, backgroundColor: lux.emeraldDeep,
  },
  emptyBtnsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  emptySearchBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 11,
    backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine,
  },
  emptyScanBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 11,
    backgroundColor: lux.emeraldDeep,
  },
  emptyItems: {
    paddingVertical: 20, borderRadius: 13, borderWidth: 1, borderStyle: 'dashed',
    borderColor: '#C5D8CD', backgroundColor: '#F8FBF9', alignItems: 'center', gap: 6,
  },
  emptyItemsTxt: { fontFamily: font.semi, fontSize: 12.5, color: lux.emeraldDeep },
  itemRow: { gap: 8, paddingVertical: 4 },
  itemDivider: { borderTopWidth: 1, borderTopColor: '#EDF1EE', paddingTop: 10 },
  itemTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  itemName: { flex: 1, fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  itemControls: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  qtyBox: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: lux.canvas,
    borderRadius: 10, borderWidth: 1, borderColor: lux.line,
  },
  qtyBtn: { width: 30, height: 32, alignItems: 'center', justifyContent: 'center' },
  qtyVal: { minWidth: 26, textAlign: 'center', fontFamily: font.bold, fontSize: 13, color: lux.ink },
  rateBox: {
    flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: lux.canvas,
    borderRadius: 10, borderWidth: 1, borderColor: lux.line, paddingHorizontal: 8, height: 34,
  },
  ratePrefix: { fontFamily: font.semi, fontSize: 12.5, color: lux.inkMuted, marginRight: 3 },
  rateInput: { flex: 1, fontFamily: font.bold, fontSize: 13, color: lux.ink, padding: 0 },
  lineTotal: { fontFamily: font.serif, fontSize: 17, color: lux.ink, minWidth: 74, textAlign: 'right' },
  payToggle: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  payToggleTitle: { fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  payToggleSub: { fontFamily: font.med, fontSize: 11.5, color: lux.inkMuted },
  modeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 4 },
  modePill: {
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999,
    backgroundColor: lux.canvas, borderWidth: 1, borderColor: lux.line,
  },
  modePillOn: { backgroundColor: lux.sageTint, borderColor: lux.emerald, borderWidth: 1.5 },
  modeTxt: { fontFamily: font.semi, fontSize: 12, color: lux.inkSoft },
  modeTxtOn: { fontFamily: font.bold, color: lux.emeraldDeep },
  totRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totLbl: { fontFamily: font.med, fontSize: 13, color: lux.inkMuted },
  totVal: { fontFamily: font.semi, fontSize: 13.5, color: lux.ink },
  grandRow: { borderTopWidth: 1, borderTopColor: lux.line, paddingTop: 10, marginTop: 2 },
  grandLbl: { fontFamily: font.bold, fontSize: 15, color: lux.ink },
  grandVal: { fontFamily: font.serif, fontSize: 25, color: lux.emeraldDeep },
  footerRow: { flexDirection: 'row', gap: 10, paddingHorizontal: FOOT.padX, paddingTop: FOOT.padTop, paddingBottom: FOOT.padBottom },
  draftBtn: {
    height: FOOT.btn, paddingHorizontal: 16, borderRadius: FOOT.radius, backgroundColor: lux.white,
    borderWidth: 1, borderColor: '#C5D8CD', alignItems: 'center', justifyContent: 'center',
  },
  draftTxt: { fontFamily: font.bold, fontSize: 13, color: lux.ink },
  saveBtn: {
    flex: 1, height: FOOT.btn, borderRadius: FOOT.radius, backgroundColor: lux.emerald,
    alignItems: 'center', justifyContent: 'center',
  },
  saveTxt: { fontFamily: font.bold, fontSize: 14, color: '#FFFFFF' },
  vpSearch: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: lux.white,
    borderRadius: 12, borderWidth: 1, borderColor: lux.line, paddingHorizontal: 12,
    height: 44, marginBottom: 10,
  },
  vpInput: { flex: 1, fontFamily: font.med, fontSize: 13.5, color: lux.ink, padding: 0 },
  vpRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 10, paddingHorizontal: 6, borderRadius: 10 },
});
