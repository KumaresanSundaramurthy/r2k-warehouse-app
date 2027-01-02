import * as Haptics from 'expo-haptics';
import { Stack, router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet,
} from 'react-native';

import {
  findCreatedProduct,
  ApiError, InvoiceCustomer, InvoiceFormData, InvoiceProduct, getInvoiceFormData, saveInvoice,
  LocalUploadFile, TransSignature, getGeneralSettingsData, getTransSignatures,
} from '@/lib/api';
import { app, font, lux } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { BankPicker, SignaturePicker } from '@/lib/InvoiceExtras';
import { ExistingAttachment, PartyAttachmentsSection } from '@/lib/PartyBankAndAttach';
import { holdCreatedProduct, takeCreatedProduct } from '@/lib/createdProductStore';
import { MOD_UID, useModuleAccess } from '@/lib/useModuleAccess';
import {
  CalendarSheet, CustomerPickerSheet, INVOICE_TONE, InvoiceDraftItem, ProductPickerSheet, Sheet,
  addDaysYmd, addressLine, avatarTone, computeInvoice, daysBetweenYmd, fmtInvoiceDate, fmtMoneySmart, fmtQty,
  fmtRate, gstCodeForState, initialsOf, inr2, inrSmart, payChipLabel, previewInvoiceNumber, relativeDay, round2,
  todayYmd,
} from '@/lib/invoiceKit';
import { BrandLoader } from '@/lib/BrandLoader';
import { BarcodeScannerSheet } from '@/lib/BarcodeScannerSheet';
import { ModuleHeader } from '@/lib/ModuleUI';
import { FormFooter } from '@/lib/FormFooter';
import { FOOT } from '@/lib/sheetCurve';
import { T } from '@/lib/T';
import { Ionicons, Pressable, SafeAreaView, ScrollView, TextInput, View } from '@/lib/ThemeUI';

const ITEM_TONES = [
  { bg: app.coralTint, fg: app.coralDeep },
  { bg: app.violetTint, fg: app.violet },
  { bg: app.tealTint, fg: app.teal },
];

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

function itemFromProduct(p: InvoiceProduct, key: string): InvoiceDraftItem {
  return {
    key,
    productUID: p.id,
    itemName: p.itemName || p.text || 'Item',
    quantity: 1,
    unitPrice: Number(p.unitPrice) || 0,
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

/** Invoice create / edit form — matches the approved New Invoice mockups. */
export function InvoiceFormScreen({ transUID = 0 }: { transUID?: number }) {
  const { session } = useAuth();
  const isEdit = transUID > 0;

  /* server data */
  const [formData, setFormData] = useState<InvoiceFormData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  /* invoice fields */
  const [withoutGst, setWithoutGst] = useState(false);
  const [customer, setCustomer] = useState<InvoiceCustomer | null>(null);
  const [invoiceDate, setInvoiceDate] = useState(todayYmd());
  const [dueDate, setDueDate] = useState(todayYmd());
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [terms, setTerms] = useState('');
  const [items, setItems] = useState<InvoiceDraftItem[]>([]);
  const [amountReceived, setAmountReceived] = useState('');
  const [payModeUID, setPayModeUID] = useState<number>(0);
  const [autoPayFull, setAutoPayFull] = useState(false);

  /* edit-mode context */
  const [invData, setInvData] = useState<Record<string, any> | null>(null);
  const [prefixUID, setPrefixUID] = useState<number>(0);
  const [transNumber, setTransNumber] = useState<number>(0);
  const [existingPaid, setExistingPaid] = useState(0);
  const [interState, setInterState] = useState(false);
  const [placeOfSupply, setPlaceOfSupply] = useState<{ code: string; name: string }>({ code: '', name: '' });
  const [dispatchFrom, setDispatchFrom] = useState('');
  const [signatureUID, setSignatureUID] = useState(0);
  const [signatures, setSignatures] = useState<TransSignature[] | null>(null);
  const [signatureError, setSignatureError] = useState('');
  const signaturePicked = useRef(false);
  const [bankUID, setBankUID] = useState(0);
  const [attached, setAttached] = useState<ExistingAttachment[]>([]);
  const [removedAttachIDs, setRemovedAttachIDs] = useState<number[]>([]);
  const [newFiles, setNewFiles] = useState<LocalUploadFile[]>([]);
  const [costCenterUID, setCostCenterUID] = useState(0);
  const [orgStateName, setOrgStateName] = useState('');

  /* ui */
  const [custPicker, setCustPicker] = useState(false);
  const [prodPicker, setProdPicker] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const awaitingProduct = useRef(false);
  const canCreateProduct = useModuleAccess(session, MOD_UID.Products).canAction('create');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [dateSheet, setDateSheet] = useState<'invoice' | 'due' | null>(null);
  const [saving, setSaving] = useState<null | 'save' | 'draft'>(null);
  const [formError, setFormError] = useState('');
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const keySeq = useRef(1);

  /* ── load form data ── */
  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setLoadError('');
    try {
      const d = await getInvoiceFormData(session, transUID);
      setFormData(d);

      const pts = d.PaymentTypes ?? [];
      const defaultPt = pts.find((p) => /upi/i.test(String(p.Name))) ?? pts[0];
      setPayModeUID(Number(defaultPt?.PaymentTypeUID ?? 0));

      const dispatch = d.DispatchAddress ?? d.DispatchAddresses?.[0] ?? null;
      const orgState = String(dispatch?.StateText ?? '').trim();
      setOrgStateName(orgState);

      if (d.IsEditMode && d.InvData) {
        const inv = d.InvData;
        setInvData(inv);
        const addr = {
          Line1: inv.BillLine1 ?? '',
          Line2: inv.BillLine2 ?? '',
          City: inv.BillCity ?? '',
          State: inv.BillState ?? '',
          Pincode: inv.BillPincode ?? '',
        };
        setCustomer({
          id: Number(inv.PartyUID ?? 0) || 0,
          name: String(inv.PartyName ?? '').trim() || 'Customer',
          gstin: String(inv.PartyGSTIN ?? ''),
          area: String(inv.PartyArea ?? ''),
          mobile: String(inv.PartyMobile ?? ''),
          address: addr,
        });
        const tDate = String(inv.TransDate ?? '').slice(0, 10) || todayYmd();
        setInvoiceDate(tDate);
        setDueDate(String(inv.ValidityDate ?? '').slice(0, 10) || tDate);
        setReference(String(inv.Reference ?? ''));
        setNotes(String(inv.Notes ?? ''));
        setTerms(String(inv.TermsConditions ?? ''));
        setExistingPaid(Number(inv.PaidAmount ?? 0) || 0);
        const pUid = Number(inv.PrefixUID ?? d.PrefixData?.[0]?.PrefixUID ?? 0) || 0;
        setPrefixUID(pUid);
        setTransNumber(Number(inv.TransNumber ?? 0) || Number(d.NextNumberMap?.[String(pUid)] ?? 0) || 1);
        const docType = String(inv.DocType ?? inv.InvoiceType ?? '');
        setWithoutGst(docType === 'Without_GST' || docType === 'WithoutGst');
        const billState = String(inv.BillState ?? '').trim();
        setInterState(!!orgState && !!billState && billState.toLowerCase() !== orgState.toLowerCase());
        setPlaceOfSupply({
          code: String(inv.PlaceOfSupplyCode ?? '') || gstCodeForState(inv.PlaceOfSupplyName || orgState),
          name: String(inv.PlaceOfSupplyName ?? '') || String(inv.BillState ?? '') || orgState,
        });
        setDispatchFrom(String(inv.DispatchFrom ?? dispatch?.OrgAddressUID ?? ''));
        setSignatureUID(Number(inv.SignatureUID ?? 0) || 0);
        setAttached((d.InvAttachments ?? []).map((a) => ({
          uid: Number(a.AttachUID),
          url: String(a.Url ?? ''),
          name: String(a.FileName ?? 'File'),
          size: Number(a.FileSize ?? 0),
          mime: String(a.FileType ?? ''),
        })));
        setRemovedAttachIDs([]);
        setCostCenterUID(Number(inv.CostCenterUID ?? 0) || 0);
        const its: InvoiceDraftItem[] = (d.InvItems ?? []).map((it, idx) => ({
          key: `e-${it.TransProdUID ?? idx}-${it.ProductUID ?? idx}`,
          productUID: Number(it.ProductUID ?? 0) || 0,
          itemName: String(it.ProductName ?? '').trim() || 'Item',
          quantity: Number(it.Quantity ?? 0) || 1,
          unitPrice: Number(it.UnitPrice ?? 0) || 0,
          taxPercent: Number(it.TaxPercentage ?? 0) || 0,
          discount: Number(it.Discount ?? 0) || 0,
          discountType: String(it.DiscountType ?? 'Percentage'),
          discountTypeUID: Number(it.DiscountTypeUID ?? 1) || 1,
          discountAmount: Number(it.DiscountAmount ?? 0) || 0,
          primaryUnit: String(it.PrimaryUnitName ?? ''),
          description: String(it.Description ?? ''),
          partNumber: String(it.PartNumber ?? ''),
          categoryUID: it.CategoryUID ? Number(it.CategoryUID) : null,
          categoryName: String(it.CategoryName ?? ''),
          purchasePrice: Number(it.PurchasePrice ?? 0) || 0,
          mrp: Number(it.MRP ?? 0) || 0,
          hsnCode: it.HSNCode ?? null,
        }));
        setItems(its);
      } else {
        const prefixes = d.PrefixData ?? [];
        const def = prefixes.find((p) => Number(p.IsDefault) === 1) ?? prefixes[0];
        const pUid = Number(def?.PrefixUID ?? 0) || 0;
        setPrefixUID(pUid);
        setTransNumber(Number(d.NextNumberMap?.[String(pUid)] ?? 0) || 1);
        const today = todayYmd();
        setInvoiceDate(today);
        const defaultDue = String(d.DefaultDueDate ?? '').slice(0, 10);
        const dueDays = Number(d.DefaultDueDays ?? d.InvoiceDueDays ?? 7) || 7;
        setDueDate(/^\d{4}-\d{2}-\d{2}$/.test(defaultDue) ? defaultDue : addDaysYmd(today, dueDays));
        setDispatchFrom(String(dispatch?.OrgAddressUID ?? ''));
        if (orgState) setPlaceOfSupply({ code: gstCodeForState(orgState), name: orgState });
        setInvData(null);
        setWithoutGst(false);
        setExistingPaid(0);
        setInterState(false);
        setCostCenterUID(0);
        setItems([]);
      }
    } catch (e: any) {
      setLoadError(e instanceof ApiError ? e.message : 'Could not load the invoice form.');
    } finally {
      setLoading(false);
    }
  }, [session, transUID]);

  useEffect(() => { load(); }, [load]);

  const loadSignatures = useCallback(() => {
    if (!session) return;
    setSignatureError('');
    getTransSignatures(session)
      .then(setSignatures)
      .catch((e: any) => setSignatureError(e instanceof ApiError ? e.message : 'Could not load signatures.'));
  }, [session]);

  useEffect(() => { loadSignatures(); }, [loadSignatures]);

  /* A new invoice starts with the default signature and the default terms, as on the web */
  useEffect(() => {
    if (transUID || loading || !signatures || signaturePicked.current) return;
    const def = signatures.find((s) => Number(s.IsDefault) === 1);
    if (def) setSignatureUID(Number(def.SignatureUID));
  }, [transUID, loading, signatures]);

  useEffect(() => {
    if (transUID || !session) return;
    getGeneralSettingsData(session)
      .then((d) => setTerms((prev) => prev || String(d.trans.TermsAndConditions ?? '')))
      .catch(() => {}); // the field simply starts empty
  }, [session, transUID]);

  /* ── derived data ── */
  const calc = useMemo(
    () => computeInvoice(items, { withoutGst, interState }),
    [items, withoutGst, interState],
  );

  const received = Math.max(0, round2(parseNum(amountReceived)));
  const paidSoFar = round2(existingPaid + received);
  const balance = Math.max(0, round2(calc.total - paidSoFar));
  const remainingToPay = Math.max(0, round2(calc.total - existingPaid));

  const payState: 'Paid' | 'Partial' | 'Pending' = calc.total > 0 && balance <= 0.004
    ? 'Paid'
    : paidSoFar > 0
      ? 'Partial'
      : 'Pending';
  const payTone = payState === 'Paid' ? INVOICE_TONE.Paid : payState === 'Partial' ? INVOICE_TONE.Partial : INVOICE_TONE.Issued;

  useEffect(() => {
    if (autoPayFull) setAmountReceived(String(round2(remainingToPay)));
  }, [autoPayFull, remainingToPay]);

  const prefixRow = useMemo(
    () => (formData?.PrefixData ?? []).find((p) => Number(p.PrefixUID) === prefixUID) ?? formData?.PrefixData?.[0],
    [formData, prefixUID],
  );
  const previewNumber = previewInvoiceNumber(prefixRow, transNumber, invoiceDate);
  const isDraftDoc = !!invData && String(invData.DocStatus ?? '') === 'Draft';
  const numberLabel = isEdit && invData
    ? (String(invData.UniqueNumber ?? '').trim() || (isDraftDoc ? 'Draft' : previewNumber))
    : previewNumber;

  const availableSlabs = useMemo(() => {
    const list = formData?.TaxList ?? [];
    const present = [0, 5, 12, 18, 28].filter((p) => list.some((t) => Math.abs(Number(t.Percentage) - p) < 0.001));
    return present.length > 0 ? present : [0, 5, 12, 18, 28];
  }, [formData]);

  const taxDetailsUIDFor = useCallback((taxPercent: number): number => {
    const list = formData?.TaxList ?? [];
    const exact = list.find((t) => Math.abs(Number(t.Percentage) - taxPercent) < 0.001);
    if (exact) return Number(exact.TaxDetailsUID) || 0;
    const zero = list.find((t) => Number(t.Percentage) === 0);
    return zero ? Number(zero.TaxDetailsUID) || 0 : 1;
  }, [formData]);

  const banks = (formData?.BankAccounts ?? []).filter((b) => Number(b.IsCash) !== 1);
  const selectedBankUID = bankUID || Number((banks.find((b) => Number(b.IsDefault) === 1) ?? banks[0])?.BankAccountUID ?? 0);
  const payModeType = (formData?.PaymentTypes ?? []).find((p) => Number(p.PaymentTypeUID) === payModeUID);
  const needsBank = !!payModeType && Number(payModeType.IsCash) !== 1;

  const dueNetDays = daysBetweenYmd(invoiceDate, dueDate);
  const dueRel = !dueDate
    ? 'Select date'
    : dueNetDays > 0
      ? `Net ${dueNetDays} ${dueNetDays === 1 ? 'day' : 'days'}`
      : dueNetDays === 0
        ? 'Due today'
        : 'Due before invoice';

  const netDaysDefault = Number(formData?.DefaultDueDays ?? formData?.InvoiceDueDays ?? 7) || 7;

  const fail = (message: string) => {
    setFormError(message);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  };

  /* ── handlers ── */
  const changeInvoiceDate = (next: string) => {
    const gap = daysBetweenYmd(invoiceDate, dueDate);
    setInvoiceDate(next);
    if (!dueDate || !String(dueDate).trim()) setDueDate(addDaysYmd(next, netDaysDefault));
    else if (gap >= 0) setDueDate(addDaysYmd(next, gap));
  };

  const selectCustomer = (c: InvoiceCustomer) => {
    setCustomer(c);
    setCustPicker(false);
    setFormError('');
    const custState = String(c.address?.State ?? '').trim();
    if (orgStateName && custState) {
      setInterState(custState.toLowerCase() !== orgStateName.toLowerCase());
      setPlaceOfSupply({ code: gstCodeForState(custState) || gstCodeForState(orgStateName), name: custState });
    } else {
      setPlaceOfSupply((prev) => (prev.name ? prev : { code: gstCodeForState(orgStateName), name: orgStateName }));
    }
  };

  const addProduct = (p: InvoiceProduct, closePicker = true) => {
    if (closePicker) setProdPicker(false);
    setFormError('');
    setItems((prev) => {
      const existing = prev.find((i) => i.productUID === p.id);
      if (existing) {
        return prev.map((i) => (i.productUID === p.id ? { ...i, quantity: round2(i.quantity + 1) } : i));
      }
      return [...prev, itemFromProduct(p, `n-${p.id}-${keySeq.current++}`)];
    });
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

  const patchItem = (key: string, patch: Partial<InvoiceDraftItem>) => {
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  };

  const removeItem = (key: string) => {
    setItems((prev) => prev.filter((i) => i.key !== key));
    setEditingKey((k) => (k === key ? null : k));
  };

  const editingItem = editingKey ? items.find((i) => i.key === editingKey) ?? null : null;

  const payFull = () => {
    setAutoPayFull(true);
    setAmountReceived(String(round2(remainingToPay)));
  };

  const buildItemsPayload = () => calc.lines.map((line) => {
    const it = line.item;
    const taxPct = line.taxPercent;
    return {
      id: it.productUID,
      productUID: it.productUID,
      itemName: it.itemName,
      quantity: line.quantity,
      unitPrice: it.unitPrice,
      taxPercent: taxPct,
      cgstPercent: line.cgstPercent,
      sgstPercent: line.sgstPercent,
      igstPercent: line.igstPercent,
      taxDetailsUID: withoutGst ? 0 : taxDetailsUIDFor(taxPct),
      discount: it.discount ?? 0,
      discountType: it.discountType || 'Percentage',
      discountTypeUID: it.discountTypeUID ?? 1,
      discountAmount: line.discountAmount,
      discount_amount: line.discountAmount,
      line_total: line.taxable,
      taxableAmount: line.taxable,
      sellingPrice: round2(it.unitPrice * (1 + taxPct / 100)),
      cgstAmount: line.cgstAmount,
      sgstAmount: line.sgstAmount,
      igstAmount: line.igstAmount,
      taxAmount: line.taxAmount,
      net_total: line.netTotal,
      primaryUnit: it.primaryUnit || '',
      description: it.description || '',
      partNumber: it.partNumber || '',
      categoryUID: it.categoryUID ?? 0,
      categoryName: it.categoryName || '',
      purchasePrice: it.purchasePrice ?? 0,
      purchasePriceIsIncl: true,
      mrp: it.mrp ?? 0,
      hsnCode: it.hsnCode ?? '',
    };
  });

  const submit = async (action: 'save' | 'draft') => {
    if (!session || saving) return;
    setFormError('');

    if (!customer || !customer.id) return fail('Select a customer for this invoice.');
    if (items.length === 0) return fail('Add at least one item to the invoice.');
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!(Number(it.quantity) > 0)) return fail(`Item ${i + 1} (${it.itemName}): quantity must be greater than zero.`);
      if (Number.isNaN(Number(it.unitPrice)) || Number(it.unitPrice) < 0) return fail(`Item ${i + 1} (${it.itemName}): enter a valid rate.`);
      if (it.discountAmount > it.quantity * it.unitPrice + 0.001) return fail(`Item ${i + 1} (${it.itemName}): discount cannot exceed the line total.`);
      if (!withoutGst && ![0, 5, 12, 18, 28].includes(Number(it.taxPercent))) {
        return fail(`Item ${i + 1} (${it.itemName}): ${fmtQty(it.taxPercent)}% is not a valid GST slab (0, 5, 12, 18 or 28).`);
      }
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate)) return fail('Enter a valid invoice date.');
    if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return fail('Enter a valid due date.');
    if (action === 'save') {
      if (!(Number(transNumber) > 0)) return fail('Transaction number must be greater than zero.');
      if (!(Number(prefixUID) > 0)) return fail('Select an invoice prefix.');
      if (received > 0 && !(payModeUID > 0)) return fail('Choose a payment mode for the amount received.');
    }
    if (reference.trim().length > 100) return fail('Reference cannot exceed 100 characters.');
    if (notes.length > 500) return fail('Notes cannot exceed 500 characters.');
    if (terms.length > 1000) return fail('Terms & Conditions cannot exceed 1000 characters.');

    const isDraft = action === 'draft';
    const paymentRows = !isDraft && received > 0
      ? [{
        paymentTypeUID: payModeUID,
        amount: round2(received),
        bankAccountUID: needsBank ? selectedBankUID || null : null,
        paymentDate: invoiceDate,
        referenceNo: '',
        notes: '',
      }]
      : [];

    const payload: Record<string, unknown> = {
      customerSearch: customer.id,
      ...(isDraft ? {} : { transPrefixSelect: Number(prefixUID), transNumber: Number(transNumber) }),
      transDate: invoiceDate,
      dueDate: dueDate || invoiceDate,
      invoiceType: withoutGst ? 'Without_GST' : 'Regular',
      isInterState: interState ? 1 : 0,
      placeOfSupplyCode: placeOfSupply.code || '',
      placeOfSupplyName: placeOfSupply.name || '',
      dispatchFrom: dispatchFrom || '',
      referenceDetails: reference.trim(),
      transNotes: notes.trim(),
      transTermsCond: terms || '',
      SubTotal: calc.subtotal,
      DiscountAmount: calc.discount,
      TaxAmount: calc.tax,
      CgstAmount: calc.cgst,
      SgstAmount: calc.sgst,
      IgstAmount: calc.igst,
      AdditionalChargesTotal: 0,
      AdditionalCharges: '[]',
      GlobalDiscPercent: 0,
      RoundOff: calc.roundOff,
      NetAmount: calc.total,
      Items: JSON.stringify(buildItemsPayload()),
      SignatureUID: signatureUID || 0,
      ...(removedAttachIDs.length ? { RemovedAttachIDs: removedAttachIDs.join(',') } : {}),
      // Not editable here (the web form owns cost centres), but an edit must carry the stored value back,
      // otherwise saving from the app would clear a cost centre set on the web.
      costCenterUID: costCenterUID || 0,
      action,
      CreditNoteUID: 0,
      PaymentRows: JSON.stringify(paymentRows),
      IsFullyPaid: !isDraft && calc.total > 0 && paidSoFar >= calc.total ? 1 : 0,
      RecordPayment: !isDraft && received > 0 ? 1 : 0,
    };

    setSaving(action);
    try {
      await saveInvoice(session, payload, isEdit ? transUID : undefined, newFiles);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (router.canGoBack()) router.back();
      else router.replace('/modules/invoices' as any);
    } catch (e: any) {
      setSaving(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      fail(e instanceof ApiError ? e.message : 'Could not save the invoice. Please try again.');
    }
  };

  const customerName = customer?.name ?? 'Select customer';
  const customerAvatar = customer
    ? (() => { const t = avatarTone(customer.name); return { bg: t.bg, fg: t.fg, initials: initialsOf(customer.name) }; })()
    : { bg: app.coralTint, fg: app.coralDeep, initials: '' };
  const custAddress = customer ? addressLine(customer.address) : '';
  /* Core modes first (Cash, UPI, Card, Bank) then the rest, so the primary
     row reads like the design: Cash / UPI / Card / Bank. */
  const payments = useMemo(() => {
    const list = [...(formData?.PaymentTypes ?? [])];
    const rank = (name: string): number => {
      const l = name.toLowerCase();
      if (l === 'cash') return 0;
      if (l === 'upi') return 1;
      if (l === 'credit card') return 2;
      if (l.includes('bank') || l === 'neft / rtgs' || l === 'neft' || l === 'rtgs') return 3;
      return 4;
    };
    return list
      .map((p, i) => ({ p, i, r: rank(String(p.Name ?? '')) }))
      .sort((a, b) => a.r - b.r || a.i - b.i)
      .map((x) => x.p);
  }, [formData]);
  const canDraft = !isEdit || isDraftDoc;
  const saveLabel = isEdit ? (isDraftDoc ? 'Save invoice' : 'Update invoice') : 'Save invoice';

  return (
    <View style={st.root}>
      <Stack.Screen options={{ headerShown: false }} />

      <ModuleHeader
        title={isEdit ? 'Edit Invoice' : 'New Invoice'}
        subtitle={numberLabel || (isEdit ? 'Update invoice details' : 'Create a new sales invoice')}
        backFallback="/modules/invoices"
      />

      <View style={{ flex: 1 }}>

        {loading ? (
          <View style={st.center}>
            <BrandLoader message="Loading invoice…" />
          </View>
        ) : loadError ? (
          <View style={st.center}>
            <View style={[st.errIcon, { backgroundColor: app.redTint }]}>
              <Ionicons name="cloud-offline-outline" size={24} color={app.red} />
            </View>
            <T style={st.errTitle}>Couldn’t open the invoice</T>
            <T style={st.errSub}>{loadError}</T>
            <Pressable onPress={load} style={st.retryBtn} accessibilityRole="button" accessibilityLabel="Try again">
              <Ionicons name="refresh" size={15} color="#fff" />
              <T style={st.retryTxt}>Try again</T>
            </Pressable>
          </View>
        ) : (
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView
              ref={scrollRef}
              style={{ flex: 1 }}
              contentContainerStyle={st.scroll}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {!!formError && (
                <View style={st.errorBanner} accessibilityRole="alert">
                  <Ionicons name="alert-circle" size={16} color={app.red} />
                  <T style={st.errorTxt}>{formError}</T>
                  <Pressable onPress={() => setFormError('')} hitSlop={10} accessibilityLabel="Dismiss error">
                    <Ionicons name="close" size={16} color={app.red} />
                  </Pressable>
                </View>
              )}

              {/* Regular GST / Without GST */}
              <View style={st.seg}>
                <Pressable
                  onPress={() => { setWithoutGst(false); }}
                  style={[st.segItem, !withoutGst && st.segItemOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: !withoutGst }}
                  accessibilityLabel="Regular GST invoice"
                >
                  <T style={[st.segTxt, !withoutGst && st.segTxtOn]}>
                    Regular< T style={[st.segSub, !withoutGst && { color: app.ink4 }]}> GST</T>
                  </T>
                </Pressable>
                <Pressable
                  onPress={() => { setWithoutGst(true); }}
                  style={[st.segItem, withoutGst && st.segItemOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: withoutGst }}
                  accessibilityLabel="Without GST invoice"
                >
                  <T style={[st.segTxt, withoutGst && st.segTxtOn]}>Without GST</T>
                </Pressable>
              </View>

              {/* BILL TO */}
              <Pressable
                onPress={() => setCustPicker(true)}
                style={({ pressed }) => [st.card, pressed && { opacity: 0.9 }]}
                accessibilityRole="button"
                accessibilityLabel={customer ? `Change customer, currently ${customerName}` : 'Select customer'}
              >
                <T style={st.overline}>Bill to</T>
                <View style={st.billRow}>
                  <View style={[st.avatar, { backgroundColor: customerAvatar.bg }]}>
                    {customer
                      ? <T style={[st.avatarTxt, { color: customerAvatar.fg }]}>{customerAvatar.initials}</T>
                      : <Ionicons name="person-add-outline" size={18} color={customerAvatar.fg} />}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T style={[st.billName, !customer && { color: app.ink3 }]} numberOfLines={1}>{customerName}</T>
                    <T style={st.billSub} numberOfLines={1}>
                      {customer
                        ? (customer.gstin ? `GSTIN ${customer.gstin}` : (customer.area ? `${customer.area}${customer.mobile ? ` · ${customer.mobile}` : ''}` : 'Tap to change customer'))
                        : 'Tap to search customer & GSTIN'}
                    </T>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={app.ink4} />
                </View>
                <View style={st.addr}>
                  <Ionicons name="location-outline" size={14} color={app.ink3} />
                  <T style={[st.addrTxt, !custAddress && { color: app.ink4 }]} numberOfLines={2}>
                    {custAddress || 'Billing address appears here'}
                  </T>
                  <Ionicons name="pencil" size={13} color={app.coral} style={{ marginLeft: 'auto' }} />
                </View>
              </Pressable>

              {/* dates */}
              <View style={st.dates}>
                <Pressable
                  onPress={() => setDateSheet('invoice')}
                  style={({ pressed }) => [st.dateCard, pressed && { opacity: 0.88 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Invoice date ${fmtInvoiceDate(invoiceDate)}. Change date`}
                >
                  <View style={[st.dateIc, { backgroundColor: app.coralTint }]}>
                    <Ionicons name="calendar-outline" size={17} color={app.coralDeep} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T style={st.dateOv}>Invoice date</T>
                    <T style={st.dateVal} numberOfLines={1}>{fmtInvoiceDate(invoiceDate)}</T>
                    <T style={st.dateRel}>{relativeDay(invoiceDate)}</T>
                  </View>
                </Pressable>
                <Pressable
                  onPress={() => setDateSheet('due')}
                  style={({ pressed }) => [st.dateCard, pressed && { opacity: 0.88 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Due date ${fmtInvoiceDate(dueDate)}. Change date`}
                >
                  <View style={[st.dateIc, { backgroundColor: app.violetTint }]}>
                    <Ionicons name="calendar-outline" size={17} color={app.violet} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T style={st.dateOv}>Due date</T>
                    <T style={st.dateVal} numberOfLines={1}>{fmtInvoiceDate(dueDate)}</T>
                    <T style={st.dateRel}>{dueRel}</T>
                  </View>
                </Pressable>
              </View>

              {/* reference */}
              <View style={st.ref}>
                <T style={st.overlineSm}>Reference</T>
                <TextInput
                  value={reference}
                  onChangeText={setReference}
                  placeholder="PO number or reference…"
                  placeholderTextColor={app.ink4}
                  style={st.refInput}
                  maxLength={100}
                  accessibilityLabel="Reference"
                />
              </View>

              {/* ITEMS header */}
              <View style={st.secHead}>
                <T style={st.secTitle}>Items</T>
                <View style={st.cntChip}>
                  <T style={st.cntTxt}>{items.length}</T>
                </View>
                <View style={st.secActions}>
                  <Pressable
                    onPress={() => setScanOpen(true)}
                    style={({ pressed }) => [st.scanChip, pressed && { opacity: 0.82 }]}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel="Scan product barcode"
                  >
                    <Ionicons name="scan-outline" size={14} color={lux.emeraldDeep} />
                    <T style={st.scanChipTxt}>Scan</T>
                  </Pressable>
                  {canCreateProduct && (
                    <Pressable
                      onPress={createProduct}
                      style={st.addBtn}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="Create a new item"
                    >
                      <Ionicons name="add" size={15} color={app.coral} />
                      <T style={st.addTxt}>Add item</T>
                    </Pressable>
                  )}
                </View>
              </View>

              <View style={st.itemsWrap}>
                {items.length === 0 ? (
                  <View style={st.emptyItems}>
                    <View style={st.emptyItemsIc}>
                      <Ionicons name="cube-outline" size={20} color={app.coralDeep} />
                    </View>
                    <T style={st.emptyItemsTitle}>No items yet</T>
                    <T style={st.emptyItemsSub}>Search a product or scan its barcode to add it straight to the cart.</T>
                    <View style={st.emptyBtnsRow}>
                      <Pressable
                        onPress={() => setProdPicker(true)}
                        style={({ pressed }) => [st.emptySearchBtn, pressed && { opacity: 0.85 }]}
                        accessibilityRole="button"
                        accessibilityLabel="Add your first item"
                      >
                        <Ionicons name="search-outline" size={14} color={app.coralDeep} />
                        <T style={st.emptySearchTxt}>Search</T>
                      </Pressable>
                      <Pressable
                        onPress={() => setScanOpen(true)}
                        style={({ pressed }) => [st.emptyScanBtn, pressed && { opacity: 0.85 }]}
                        accessibilityRole="button"
                        accessibilityLabel="Scan barcode to add item"
                      >
                        <Ionicons name="scan-outline" size={14} color="#FFFFFF" />
                        <T style={st.emptyScanTxt}>Scan barcode</T>
                      </Pressable>
                    </View>
                  </View>
                ) : items.map((it, idx) => {
                  const line = calc.lines[idx];
                  const tone = ITEM_TONES[idx % ITEM_TONES.length];
                  const taxLabel = withoutGst ? 'No GST' : `GST ${fmtQty(line?.taxPercent ?? it.taxPercent)}%`;
                  return (
                    <View key={it.key} style={st.item}>
                      <Pressable
                        onPress={() => setEditingKey(it.key)}
                        style={({ pressed }) => [st.itemTap, pressed && { opacity: 0.82 }]}
                        accessibilityRole="button"
                        accessibilityLabel={`Edit ${it.itemName}`}
                      >
                        <View style={[st.itemIc, { backgroundColor: tone.bg }]}>
                          <Ionicons name="cube-outline" size={17} color={tone.fg} />
                        </View>
                        <View style={st.itemMid}>
                          <T style={st.itemName} numberOfLines={1}>{it.itemName}</T>
                          <View style={st.itemSub}>
                            <T style={st.itemSubTxt} numberOfLines={1}>
                              <T style={st.itemSubB}>{fmtQty(it.quantity)}</T>
                              {' × ₹' + fmtRate(it.unitPrice)}
                            </T>
                            <View style={st.taxBadge}>
                              <T style={st.taxBadgeTxt}>{taxLabel}</T>
                            </View>
                          </View>
                        </View>
                      </Pressable>
                      <T style={st.itemAmt}>{fmtMoneySmart(line ? line.taxable : 0)}</T>
                      <Pressable
                        onPress={() => removeItem(it.key)}
                        hitSlop={10}
                        style={st.trashBtn}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${it.itemName}`}
                      >
                        <Ionicons name="trash-outline" size={16} color={app.ink4} />
                      </Pressable>
                    </View>
                  );
                })}
              </View>

              <View style={st.addRowPair}>
                <Pressable
                  onPress={() => setProdPicker(true)}
                  style={({ pressed }) => [st.addRow, { flex: 1 }, pressed && { opacity: 0.85 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Add another item"
                >
                  <Ionicons name="add" size={15} color={app.coralDeep} />
                  <T style={st.addRowTxt}>Add another item</T>
                </Pressable>
                <Pressable
                  onPress={() => setScanOpen(true)}
                  style={({ pressed }) => [st.scanRowBtn, pressed && { opacity: 0.85 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Scan product barcode"
                >
                  <Ionicons name="scan-outline" size={16} color="#FFFFFF" />
                  <T style={st.scanRowTxt}>Scan</T>
                </Pressable>
              </View>

              {/* PAYMENT */}
              <View style={[st.card, { marginTop: 18 }]}>
                <View style={st.payHead}>
                  <T style={st.overline}>Payment</T>
                  {calc.total <= 0 ? null : remainingToPay > 0 ? (
                    <Pressable
                      onPress={payFull}
                      hitSlop={8}
                      style={st.payAction}
                      accessibilityRole="button"
                      accessibilityLabel={`Pay full ${inrSmart(remainingToPay)}`}
                    >
                      <T style={st.payFull}>Pay full {inrSmart(remainingToPay)}</T>
                    </Pressable>
                  ) : (
                    <T style={st.payFullDone}>Fully paid</T>
                  )}
                </View>
                <View style={st.payField}>
                  <View style={st.payLblRow}>
                    <T style={st.payLbl}>Amount received</T>
                    {existingPaid > 0 && <T style={st.payPrev}>Already paid {inrSmart(existingPaid)}</T>}
                  </View>
                  <View style={st.payAmtRow}>
                    <T style={st.payRs}>₹</T>
                    <TextInput
                      value={amountReceived}
                      onChangeText={(t) => { setAutoPayFull(false); setAmountReceived(cleanDecimal(t)); }}
                      placeholder="0"
                      placeholderTextColor={app.ink4}
                      keyboardType="decimal-pad"
                      style={st.payInput}
                      accessibilityLabel="Amount received"
                    />
                  </View>
                </View>
                {payments.length > 0 && (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={{ marginTop: 11, flexGrow: 0 }}
                    contentContainerStyle={st.payModes}
                    keyboardShouldPersistTaps="handled"
                  >
                    {payments.map((p) => {
                      const uid = Number(p.PaymentTypeUID);
                      const on = payModeUID === uid;
                      return (
                        <Pressable
                          key={String(p.PaymentTypeUID)}
                          onPress={() => setPayModeUID(uid)}
                          style={[st.pm, on && st.pmOn]}
                          accessibilityRole="button"
                          accessibilityState={{ selected: on }}
                          accessibilityLabel={`Pay by ${p.Name}`}
                        >
                          {on && <Ionicons name="checkmark" size={13} color="#fff" />}
                          <T style={[st.pmTxt, on && st.pmTxtOn]}>{payChipLabel(p.Name)}</T>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                )}
                {needsBank && <BankPicker banks={banks} selected={selectedBankUID} onSelect={setBankUID} />}
              </View>

              {/* BILL SUMMARY */}
              <View style={[st.card, { marginTop: 12 }]}>
                <T style={st.overline}>Bill summary</T>
                <View style={{ height: 6 }} />
                <View style={st.sumRow}>
                  <T style={st.sumL}>Subtotal</T>
                  <T style={st.sumV}>{inr2(calc.subtotal)}</T>
                </View>
                {calc.discount > 0 && (
                  <View style={st.sumRow}>
                    <T style={st.sumL}>Discount</T>
                    <T style={[st.sumV, { color: app.green }]}>{`− ${inr2(calc.discount)}`}</T>
                  </View>
                )}
                <View style={st.sumRow}>
                  <T style={st.sumL}>Taxable value</T>
                  <T style={st.sumV}>{inr2(calc.taxable)}</T>
                </View>
                {!withoutGst && (
                  <View style={st.sumRow}>
                    <T style={st.sumL}>{calc.gstLabel}</T>
                    <T style={st.sumV}>{inr2(calc.tax)}</T>
                  </View>
                )}
                <View style={st.sumRow}>
                  <T style={st.sumL}>Round off</T>
                  <T style={st.sumV}>
                    {`${calc.roundOff > 0 ? '+ ' : calc.roundOff < 0 ? '− ' : ''}${inr2(Math.abs(calc.roundOff))}`}
                  </T>
                </View>
                <View style={st.sumHr} />
                <View style={st.totalRow}>
                  <T style={st.totalL}>Total</T>
                  <View style={st.totalVR}>
                    <T style={st.totalRs}>₹</T>
                    <T style={st.totalV}>{fmtMoneySmart(calc.total)}</T>
                  </View>
                </View>
                <View style={[st.bal, { backgroundColor: payState === 'Paid' ? app.greenTint : app.amberTint }]}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T style={[st.balL, { color: payState === 'Paid' ? '#17804A' : '#B8761B' }]}>Balance due</T>
                    <T style={[st.balS, { color: payState === 'Paid' ? '#4E9B73' : '#B98A4A' }]}>
                      {payState === 'Paid'
                        ? 'Paid in full'
                        : `Due ${fmtInvoiceDate(dueDate)}`}
                    </T>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <T style={[st.balAmt, { color: payState === 'Paid' ? '#176C3C' : '#8F5A12' }]}>{inrSmart(balance)}</T>
                    <View style={st.balPill}>
                      <View style={[st.balDot, { backgroundColor: payTone.fg }]} />
                      <T style={[st.balPillTxt, { color: payTone.fg }]}>{payState}</T>
                    </View>
                  </View>
                </View>
              </View>

              {/* notes and terms */}
              <View style={st.card}>
                <T style={st.overline}>Notes</T>
                <TextInput
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="Enter notes or anything else"
                  placeholderTextColor={app.ink4}
                  style={st.textArea}
                  multiline
                  maxLength={500}
                  accessibilityLabel="Notes"
                />
                <T style={[st.overline, { marginTop: 14 }]}>Terms & conditions</T>
                <TextInput
                  value={terms}
                  onChangeText={setTerms}
                  placeholder="Payment, delivery or return terms"
                  placeholderTextColor={app.ink4}
                  style={[st.textArea, st.textAreaTall]}
                  multiline
                  maxLength={1000}
                  accessibilityLabel="Terms and conditions"
                />
              </View>

              <View style={{ marginTop: 12 }}>
                <PartyAttachmentsSection
                  title="Attach Files"
                  emptyText="Tap to attach photos or documents (max 5, 3 MB each)"
                  maxCount={5}
                  maxFileBytes={3 * 1024 * 1024}
                  maxTotalBytes={15 * 1024 * 1024}
                  allowDocuments
                  defaultExpanded
                  existing={attached}
                  pending={newFiles}
                  onRemoveExisting={(uid) => {
                    setAttached((prev) => prev.filter((a) => a.uid !== uid));
                    setRemovedAttachIDs((prev) => [...prev, uid]);
                  }}
                  onAddPending={(files) => setNewFiles((prev) => [...prev, ...files])}
                  onRemovePending={(idx) => setNewFiles((prev) => prev.filter((_, i) => i !== idx))}
                />
              </View>

              <View style={st.card}>
                <T style={st.overline}>Signature</T>
                <SignaturePicker
                  signatures={signatures}
                  error={signatureError}
                  selected={signatureUID}
                  onSelect={(uid) => { signaturePicked.current = true; setSignatureUID(uid); }}
                  onRetry={loadSignatures}
                />
              </View>
            </ScrollView>

            {/* sticky save bar */}
            <FormFooter style={st.saveDock}>
            <View style={st.saveBar}>
              <View style={{ flexShrink: 0 }}>
                <T style={st.saveOv}>Total</T>
                <View style={st.saveTotRow}>
                  <T style={st.saveRs}>₹</T>
                  <T style={st.saveTot} numberOfLines={1}>{fmtMoneySmart(calc.total)}</T>
                </View>
              </View>
              {canDraft && (
                <Pressable
                  onPress={() => submit('draft')}
                  disabled={!!saving}
                  style={({ pressed }) => [st.draftBtn, !canDraft && { marginLeft: 'auto' }, pressed && { opacity: 0.8 }, !!saving && { opacity: 0.55 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Save as draft"
                >
                  {saving === 'draft'
                    ? <ActivityIndicator size="small" color={app.ink2} />
                    : <T style={st.draftTxt}>Draft</T>}
                </Pressable>
              )}
              <Pressable
                onPress={() => submit('save')}
                disabled={!!saving}
                style={({ pressed }) => [st.saveBtn, !canDraft && { marginLeft: 'auto' }, pressed && { opacity: 0.9 }, !!saving && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityLabel={saveLabel}
              >
                {saving === 'save'
                  ? <ActivityIndicator size="small" color="#fff" />
                  : <Ionicons name="checkmark" size={18} color="#fff" />}
                <T style={st.saveBtnTxt}>{saving === 'save' ? 'Saving…' : (saving === 'draft' ? 'Drafting…' : saveLabel)}</T>
              </Pressable>
            </View>
            </FormFooter>
          </KeyboardAvoidingView>
        )}
      </View>

      {/* sheets */}
      {!!session && (
        <CustomerPickerSheet
          visible={custPicker}
          onClose={() => setCustPicker(false)}
          onSelect={selectCustomer}
          selectedId={customer?.id ? Number(customer.id) : undefined}
          session={session}
        />
      )}
      {!!session && (
        <ProductPickerSheet
          visible={prodPicker}
          onClose={() => setProdPicker(false)}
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
          priceMode="sale"
          getItemQty={(uid) => items.find((i) => i.productUID === uid)?.quantity ?? 0}
          onAddProduct={(p) => addProduct(p, false)}
          onClose={() => setScanOpen(false)}
        />
      )}
      <CalendarSheet
        visible={dateSheet === 'invoice'}
        title="Invoice date"
        value={invoiceDate}
        onClose={() => setDateSheet(null)}
        onSelect={changeInvoiceDate}
      />
      <CalendarSheet
        visible={dateSheet === 'due'}
        title="Due date"
        value={dueDate || invoiceDate}
        onClose={() => setDateSheet(null)}
        onSelect={(ymd) => setDueDate(ymd)}
      />
      <ItemEditSheet
        visible={!!editingItem}
        item={editingItem}
        withoutGst={withoutGst}
        interState={interState}
        slabs={availableSlabs}
        onPatch={(patch) => { if (editingKey) patchItem(editingKey, patch); }}
        onRemove={() => { if (editingKey) removeItem(editingKey); }}
        onClose={() => setEditingKey(null)}
      />
    </View>
  );
}

/* ── Item editor sheet (qty, rate, discount, GST slab) ── */
function ItemEditSheet({ visible, item, withoutGst, interState, slabs, onPatch, onRemove, onClose }: {
  visible: boolean;
  item: InvoiceDraftItem | null;
  withoutGst: boolean;
  interState: boolean;
  slabs: number[];
  onPatch: (patch: Partial<InvoiceDraftItem>) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [qtyStr, setQtyStr] = useState('1');
  const [rateStr, setRateStr] = useState('0');
  const [discStr, setDiscStr] = useState('0');
  const itemKey = item?.key ?? '';

  useEffect(() => {
    if (visible && item) {
      setQtyStr(String(item.quantity));
      setRateStr(String(round2(item.unitPrice)));
      setDiscStr(String(round2(item.discountAmount)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, itemKey]);

  if (!item) return <Sheet visible={false} title="" onClose={onClose}><View /></Sheet>;

  const previewItem: InvoiceDraftItem = {
    ...item,
    quantity: parseNum(qtyStr),
    unitPrice: parseNum(rateStr),
    discountAmount: parseNum(discStr),
  };
  const one = computeInvoice([previewItem], { withoutGst, interState }).lines[0];
  const slabList = slabs.includes(Number(item.taxPercent)) || withoutGst
    ? slabs
    : [...slabs, Number(item.taxPercent)].sort((a, b) => a - b);
  const stepQty = (delta: number) => {
    const next = Math.max(1, round2(parseNum(qtyStr) + delta));
    setQtyStr(String(next));
    onPatch({ quantity: next });
  };

  return (
    <Sheet visible={visible} title="Edit item" subtitle={item.itemName} onClose={onClose}>
      <ScrollView
        style={{ maxHeight: 500 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 6, gap: 12 }}
      >
        {/* qty + rate */}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T style={st.fieldLbl}>Quantity</T>
            <View style={st.stepBox}>
              <Pressable onPress={() => stepQty(-1)} style={st.stepBtn} hitSlop={6} accessibilityLabel="Decrease quantity">
                <Ionicons name="remove" size={17} color={app.ink2} />
              </Pressable>
              <TextInput
                value={qtyStr}
                onChangeText={(t) => {
                  const clean = cleanDecimal(t);
                  setQtyStr(clean);
                  onPatch({ quantity: parseNum(clean) });
                }}
                keyboardType="decimal-pad"
                style={st.stepInput}
                accessibilityLabel="Quantity"
              />
              <Pressable onPress={() => stepQty(1)} style={st.stepBtn} hitSlop={6} accessibilityLabel="Increase quantity">
                <Ionicons name="add" size={17} color={app.ink2} />
              </Pressable>
            </View>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T style={st.fieldLbl}>Rate (₹, excl. GST)</T>
            <View style={st.inputBox}>
              <TextInput
                value={rateStr}
                onChangeText={(t) => {
                  const clean = cleanDecimal(t);
                  setRateStr(clean);
                  onPatch({ unitPrice: parseNum(clean) });
                }}
                keyboardType="decimal-pad"
                style={st.boxInput}
                accessibilityLabel="Rate"
              />
            </View>
          </View>
        </View>

        {/* discount */}
        <View>
          <T style={st.fieldLbl}>Line discount (₹)</T>
          <View style={st.inputBox}>
            <TextInput
              value={discStr}
              onChangeText={(t) => {
                const clean = cleanDecimal(t);
                setDiscStr(clean);
                onPatch({ discountAmount: parseNum(clean) });
              }}
              keyboardType="decimal-pad"
              style={st.boxInput}
              accessibilityLabel="Discount amount"
            />
          </View>
        </View>

        {/* GST slab */}
        <View>
          <T style={st.fieldLbl}>GST rate</T>
          {withoutGst ? (
            <View style={st.noGstNote}>
              <Ionicons name="information-circle-outline" size={15} color={app.amber} />
              <T style={st.noGstTxt}>Without GST — no tax is charged on this invoice.</T>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
              {slabList.map((pct) => {
                const on = Math.abs(Number(item.taxPercent) - pct) < 0.001;
                return (
                  <Pressable
                    key={pct}
                    onPress={() => onPatch({ taxPercent: pct })}
                    style={[st.slabChip, on && st.slabChipOn]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`GST ${pct} percent`}
                  >
                    <T style={[st.slabTxt, on && st.slabTxtOn]}>{pct}%</T>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        {/* line preview */}
        <View style={st.linePreview}>
          <View style={st.lineRow}>
            <T style={st.lineL}>Taxable</T>
            <T style={st.lineV}>{inr2(one?.taxable ?? 0)}</T>
          </View>
          {!withoutGst && (
            <View style={st.lineRow}>
              <T style={st.lineL}>{`GST ${fmtQty(one?.taxPercent ?? 0)}%`}</T>
              <T style={st.lineV}>{inr2(one?.taxAmount ?? 0)}</T>
            </View>
          )}
          <View style={[st.lineRow, { marginTop: 2 }]}>
            <T style={[st.lineL, { color: app.ink, fontFamily: font.bold }]}>Line total</T>
            <T style={st.lineTotal}>{inrSmart(one?.netTotal ?? 0)}</T>
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable
            onPress={() => { onRemove(); }}
            style={({ pressed }) => [st.removeBtn, pressed && { opacity: 0.8 }]}
            accessibilityRole="button"
            accessibilityLabel="Remove item"
          >
            <Ionicons name="trash-outline" size={16} color={app.red} />
            <T style={st.removeTxt}>Remove</T>
          </Pressable>
          <Pressable
            onPress={onClose}
            style={({ pressed }) => [st.doneBtn, pressed && { opacity: 0.9 }]}
            accessibilityRole="button"
            accessibilityLabel="Done editing item"
          >
            <Ionicons name="checkmark" size={17} color="#fff" />
            <T style={st.doneTxt}>Done</T>
          </Pressable>
        </View>
      </ScrollView>
    </Sheet>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: app.canvas },
  heroHeader: {
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
    paddingHorizontal: 16,
    paddingBottom: 18,
    overflow: 'hidden',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(200, 169, 107, 0.30)',
    shadowColor: '#0E2019',
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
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
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 10 },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: font.serif, fontSize: 28, letterSpacing: -0.4, lineHeight: 32, color: '#FFFFFF', flexShrink: 1 },
  titleMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  titleMetaDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#34D399' },
  titleMeta: { fontFamily: font.med, fontSize: 11.5, color: '#C8A96B', letterSpacing: 0.2 },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, gap: 8 },
  centerTxt: { fontSize: 12.5, fontFamily: font.med, color: app.ink3 },
  errIcon: { width: 54, height: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  errTitle: { fontFamily: font.serif, fontSize: 24, color: app.ink, letterSpacing: -0.3 },
  errSub: { fontSize: 12.5, fontFamily: font.med, color: app.ink3, textAlign: 'center', lineHeight: 18 },
  retryBtn: {
    marginTop: 10, height: 42, borderRadius: 14, backgroundColor: app.ink, paddingHorizontal: 18,
    flexDirection: 'row', alignItems: 'center', gap: 6,
  },
  retryTxt: { fontSize: 12.5, fontFamily: font.bold, color: '#fff' },

  scroll: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 150 },

  errorBanner: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 7, backgroundColor: app.redTint,
    borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12, marginTop: 4,
  },
  errorTxt: { flex: 1, fontSize: 12, fontFamily: font.semi, color: app.red, lineHeight: 17 },

  seg: {
    marginTop: 14, backgroundColor: app.surfaceSunken, borderRadius: 15, padding: 4,
    flexDirection: 'row', gap: 4,
  },
  segItem: { flex: 1, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row' },
  segItemOn: {
    backgroundColor: app.surface,
    shadowColor: '#2A1F1A', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2,
  },
  segTxt: { fontSize: 13, fontFamily: font.bold, color: app.ink3 },
  segTxtOn: { color: app.ink },
  segSub: { fontSize: 10.5, fontFamily: font.med, color: app.ink4 },

  card: {
    marginTop: 12, backgroundColor: app.surface, borderRadius: 22, padding: 15,
    borderWidth: 1, borderColor: 'rgba(238,232,223,0.7)',
    shadowColor: '#2A1F1A', shadowOpacity: 0.06, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 3,
  },
  overline: { fontSize: 10.5, fontFamily: font.bold, letterSpacing: 1.15, textTransform: 'uppercase', color: app.ink3 },
  overlineSm: { fontSize: 9.5, fontFamily: font.bold, letterSpacing: 0.9, textTransform: 'uppercase', color: app.ink3 },

  billRow: { flexDirection: 'row', alignItems: 'center', gap: 11, marginTop: 11 },
  avatar: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  avatarTxt: { fontSize: 13, fontFamily: font.bold, letterSpacing: 0.2 },
  billName: { fontSize: 14.5, fontFamily: font.bold, color: app.ink, letterSpacing: -0.1 },
  billSub: { fontSize: 11, fontFamily: font.med, color: app.ink4, marginTop: 2, letterSpacing: 0.2 },
  addr: {
    marginTop: 12, backgroundColor: app.surfaceSunken, borderRadius: 13,
    paddingVertical: 9, paddingHorizontal: 11, flexDirection: 'row', alignItems: 'center', gap: 7,
  },
  addrTxt: { flex: 1, fontSize: 11.5, fontFamily: font.med, color: app.ink2, lineHeight: 16 },

  dates: { flexDirection: 'row', gap: 10, marginTop: 12 },
  dateCard: {
    flex: 1, backgroundColor: app.surface, borderRadius: 18, borderWidth: 1, borderColor: 'rgba(238,232,223,0.7)',
    paddingVertical: 11, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 10,
    shadowColor: '#2A1F1A', shadowOpacity: 0.06, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 3,
  },
  dateIc: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  dateOv: { fontSize: 9.5, fontFamily: font.bold, letterSpacing: 0.9, textTransform: 'uppercase', color: app.ink3 },
  dateVal: { fontSize: 13.5, fontFamily: font.bold, color: app.ink, marginTop: 3 },
  dateRel: { fontSize: 10, fontFamily: font.semi, color: app.ink4, marginTop: 1 },

  ref: {
    marginTop: 12, backgroundColor: app.surface, borderRadius: 18, borderWidth: 1, borderColor: 'rgba(238,232,223,0.7)',
    paddingVertical: 10, paddingHorizontal: 14,
    shadowColor: '#2A1F1A', shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2,
  },
  refInput: { fontSize: 13.5, fontFamily: font.semi, color: app.ink2, marginTop: 3, padding: 0 },

  secHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 18 },
  secTitle: { fontSize: 10.5, fontFamily: font.bold, letterSpacing: 1.15, textTransform: 'uppercase', color: app.ink3 },
  cntChip: { backgroundColor: app.surfaceSunken, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  cntTxt: { fontSize: 10, fontFamily: font.bold, color: app.ink3 },
  secActions: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 10 },
  scanChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 4.5, borderRadius: 999,
    backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine,
  },
  scanChipTxt: { fontSize: 11.5, fontFamily: font.bold, color: lux.emeraldDeep },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  addTxt: { fontSize: 12.5, fontFamily: font.bold, color: app.coral },

  itemsWrap: { marginTop: 10, gap: 8 },
  emptyItems: {
    backgroundColor: 'rgba(255,255,255,0.6)', borderRadius: 19, borderWidth: 1.5, borderStyle: 'dashed',
    borderColor: '#EBC9BF', alignItems: 'center', justifyContent: 'center', paddingVertical: 22, paddingHorizontal: 18,
  },
  emptyItemsIc: {
    width: 42, height: 42, borderRadius: 14, backgroundColor: app.coralTint,
    alignItems: 'center', justifyContent: 'center', marginBottom: 8,
  },
  emptyItemsTitle: { fontSize: 13.5, fontFamily: font.bold, color: app.ink },
  emptyItemsSub: { fontSize: 11.5, fontFamily: font.med, color: app.ink3, marginTop: 3, textAlign: 'center' },
  emptyBtnsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 },
  emptySearchBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12,
    backgroundColor: app.coralTint, borderWidth: 1, borderColor: '#EBC9BF',
  },
  emptySearchTxt: { fontSize: 12, fontFamily: font.bold, color: app.coralDeep },
  emptyScanBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12,
    backgroundColor: lux.emeraldDeep,
  },
  emptyScanTxt: { fontSize: 12, fontFamily: font.bold, color: '#FFFFFF' },

  item: {
    backgroundColor: app.surface, borderRadius: 19, paddingVertical: 12, paddingHorizontal: 14,
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderWidth: 1, borderColor: 'rgba(238,232,223,0.7)',
    shadowColor: '#2A1F1A', shadowOpacity: 0.06, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 3,
  },
  itemTap: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  itemIc: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  itemMid: { flex: 1, minWidth: 0 },
  itemName: { fontSize: 13, fontFamily: font.bold, color: app.ink, letterSpacing: -0.1 },
  itemSub: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3, flexWrap: 'nowrap' },
  itemSubTxt: { fontSize: 11, fontFamily: font.med, color: app.ink4, flexShrink: 1 },
  itemSubB: { color: app.ink2, fontFamily: font.semi },
  taxBadge: { backgroundColor: app.surfaceSunken, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1.5 },
  taxBadgeTxt: { fontSize: 9, fontFamily: font.bold, color: app.ink3 },
  itemAmt: { fontFamily: font.serif, fontSize: 20, color: app.ink, letterSpacing: -0.2, flexShrink: 0 },
  trashBtn: { padding: 4, marginRight: -4 },

  addRowPair: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  addRow: {
    height: 44, borderRadius: 17, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#EBC9BF',
    backgroundColor: '#FEF6F3', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 5,
  },
  addRowTxt: { fontSize: 12.5, fontFamily: font.bold, color: app.coralDeep },
  scanRowBtn: {
    height: 44, paddingHorizontal: 16, borderRadius: 17,
    backgroundColor: lux.emeraldDeep, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6,
  },
  scanRowTxt: { fontSize: 12.5, fontFamily: font.bold, color: '#FFFFFF' },

  payHead: { flexDirection: 'row', alignItems: 'center' },
  payAction: { marginLeft: 'auto' },
  payFull: { fontSize: 11.5, fontFamily: font.bold, color: app.coral },
  payFullDone: { marginLeft: 'auto', fontSize: 11.5, fontFamily: font.bold, color: app.green },
  payField: { marginTop: 11, backgroundColor: app.surfaceSunken, borderRadius: 16, paddingTop: 11, paddingBottom: 12, paddingHorizontal: 15 },
  payLblRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  payLbl: { fontSize: 10, fontFamily: font.bold, letterSpacing: 0.8, textTransform: 'uppercase', color: app.ink3 },
  payPrev: { fontSize: 10, fontFamily: font.semi, color: app.ink4 },
  payAmtRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  payRs: { fontFamily: font.semi, fontSize: 20, color: app.ink3, marginRight: 3, marginTop: 6 },
  payInput: {
    flex: 1, fontFamily: font.serif, fontSize: 36, lineHeight: 42, color: app.ink, letterSpacing: -0.5,
    paddingVertical: 0, paddingHorizontal: 0, margin: 0,
  },
  payModes: { gap: 7, paddingRight: 4 },
  pm: {
    height: 36, minWidth: 66, paddingHorizontal: 12, borderRadius: 11, backgroundColor: app.surface,
    borderWidth: 1, borderColor: app.hair, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
  },
  pmOn: {
    backgroundColor: app.coral, borderColor: app.coral,
    shadowColor: app.coral, shadowOpacity: 0.28, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 4,
  },
  pmTxt: { fontSize: 12, fontFamily: font.bold, color: app.ink2 },
  pmTxtOn: { color: '#fff' },

  sumRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 5 },
  sumL: { fontSize: 13, fontFamily: font.med, color: app.ink3 },
  sumV: { fontSize: 13, fontFamily: font.semi, color: app.ink, fontVariant: ['tabular-nums'] },
  sumHr: { height: 1, backgroundColor: app.hair, marginTop: 8, marginBottom: 4 },
  totalRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingTop: 4 },
  totalL: { fontSize: 14, fontFamily: font.bold, color: app.ink },
  totalVR: { flexDirection: 'row', alignItems: 'baseline' },
  totalRs: { fontFamily: font.semi, fontSize: 18, color: app.ink3, marginRight: 3 },
  totalV: { fontFamily: font.serif, fontSize: 36, lineHeight: 40, color: app.ink, letterSpacing: -0.6 },
  bal: { marginTop: 10, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  balL: { fontSize: 12, fontFamily: font.bold },
  balS: { fontSize: 10, fontFamily: font.semi, marginTop: 1 },
  balAmt: { fontSize: 15, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
  balPill: {
    marginTop: 2, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#fff',
    borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2, alignSelf: 'flex-end',
  },
  balDot: { width: 5, height: 5, borderRadius: 3 },
  balPillTxt: { fontSize: 9.5, fontFamily: font.bold, letterSpacing: 0.1 },

  textArea: {
    marginTop: 8, minHeight: 76, maxHeight: 160, borderRadius: 14, borderWidth: 1, borderColor: app.line,
    backgroundColor: app.surface, paddingHorizontal: 12, paddingVertical: 10, textAlignVertical: 'top',
    fontSize: 13, lineHeight: 19, fontFamily: font.med, color: app.ink,
  },
  textAreaTall: { minHeight: 132, maxHeight: 240 },

  saveDock: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  saveBar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: FOOT.padX, paddingTop: FOOT.padTop, paddingBottom: FOOT.padBottom },
  saveOv: { fontSize: 9.5, fontFamily: font.bold, letterSpacing: 1, textTransform: 'uppercase', color: app.ink3 },
  saveTotRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 1 },
  saveRs: { fontFamily: font.semi, fontSize: 14, color: app.ink3, marginRight: 2 },
  saveTot: { fontFamily: font.serif, fontSize: 21, lineHeight: 24, color: app.ink, letterSpacing: -0.4, maxWidth: 118 },
  draftBtn: {
    marginLeft: 'auto', height: FOOT.btn, paddingHorizontal: 13, borderRadius: FOOT.radius, borderWidth: 1, borderColor: app.line,
    backgroundColor: app.surface, alignItems: 'center', justifyContent: 'center',
  },
  draftTxt: { fontSize: 12.5, fontFamily: font.bold, color: app.ink2 },
  saveBtn: {
    height: FOOT.btn, paddingLeft: 14, paddingRight: 17, borderRadius: FOOT.radius, backgroundColor: app.coral,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    shadowColor: app.coral, shadowOpacity: 0.34, shadowRadius: 22, shadowOffset: { width: 0, height: 10 }, elevation: 8,
  },
  saveBtnTxt: { fontSize: 13.5, fontFamily: font.bold, color: '#fff' },

  /* item edit sheet */
  fieldLbl: { fontSize: 10, fontFamily: font.bold, letterSpacing: 0.8, textTransform: 'uppercase', color: app.ink3, marginBottom: 6 },
  stepBox: {
    height: 46, borderRadius: 14, backgroundColor: app.surfaceSunken, flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 4,
  },
  stepBtn: {
    width: 34, height: 34, flexShrink: 0, borderRadius: 10, backgroundColor: app.surface,
    alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: app.hair,
  },
  stepInput: {
    flex: 1, minWidth: 0, textAlign: 'center', fontSize: 15, fontFamily: font.bold, color: app.ink,
    padding: 0, height: '100%',
  },
  inputBox: { height: 46, borderRadius: 14, backgroundColor: app.surfaceSunken, justifyContent: 'center', paddingHorizontal: 13 },
  boxInput: { fontSize: 15, fontFamily: font.bold, color: app.ink, padding: 0, margin: 0, width: '100%', minWidth: 0 },
  noGstNote: {
    flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: app.amberTint,
    borderRadius: 12, paddingVertical: 9, paddingHorizontal: 11,
  },
  noGstTxt: { flex: 1, fontSize: 11.5, fontFamily: font.semi, color: '#8F5A12' },
  slabChip: {
    height: 36, minWidth: 58, paddingHorizontal: 12, borderRadius: 11, backgroundColor: app.surface,
    borderWidth: 1, borderColor: app.hair, alignItems: 'center', justifyContent: 'center',
  },
  slabChipOn: { backgroundColor: app.ink, borderColor: app.ink },
  slabTxt: { fontSize: 12.5, fontFamily: font.bold, color: app.ink2 },
  slabTxtOn: { color: '#fff' },
  linePreview: { backgroundColor: app.surfaceSunken, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 13 },
  lineRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 3 },
  lineL: { fontSize: 12.5, fontFamily: font.med, color: app.ink3 },
  lineV: { fontSize: 12.5, fontFamily: font.semi, color: app.ink, fontVariant: ['tabular-nums'] },
  lineTotal: { fontFamily: font.serif, fontSize: 22, color: app.ink, letterSpacing: -0.2 },
  removeBtn: {
    height: 46, paddingHorizontal: 14, borderRadius: 15, borderWidth: 1, borderColor: app.line,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: app.surface,
  },
  removeTxt: { fontSize: 12.5, fontFamily: font.bold, color: app.red },
  doneBtn: {
    flex: 1, height: 46, borderRadius: 15, backgroundColor: app.coral,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    shadowColor: app.coral, shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 7 }, elevation: 6,
  },
  doneTxt: { fontSize: 13, fontFamily: font.bold, color: '#fff' },
});
