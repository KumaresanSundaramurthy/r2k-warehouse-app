/**
 * Shared quiet-luxury read-only Detail View for all transaction modules
 * (Quotations, Sales Orders, Purchase Orders, Purchase, Sales Return,
 *  Purchase Return, Delivery Challan, Proforma).
 *
 * Uses `GET api/transactions/getTransactionDetail?PrintType=view` and shared
 * `ModuleHeader`, `statusPillTone`, `lux`, `luxShadow` from our single-source-of-truth kit.
 */
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, Image, Linking, Modal, RefreshControl, StyleSheet,
} from 'react-native';

import {
  ApiError, TransactionDetailData, getTransactionDetail, getTransactionPdfBase64, postTransactionAction,
} from '@/lib/api';
import { font, lux, luxShadow } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { DocPrintPdfSheet, printPdfBase64, saveBase64File } from '@/lib/exportClient';
import { avatarTone, fmtInvoiceDate, fmtQty, initialsOf, inr2, todayYmd } from '@/lib/invoiceKit';
import { FormField, FormSectionCard, MasterFormSheet } from '@/lib/MasterFormSheet';
import { ModuleHeader, moduleStyles as ms, statusPillTone } from '@/lib/ModuleUI';
import { BrandLoader } from '@/lib/BrandLoader';
import { FOOT, sheetCurve } from '@/lib/sheetCurve';
import { isPdfUrl, usePdfViewer } from '@/lib/PdfViewerModal';
import { T } from '@/lib/T';
import { useToast } from '@/lib/Toast';
import { useModuleAccess } from '@/lib/useModuleAccess';
import { Ionicons, Pressable, SafeAreaView, ScrollView, View } from '@/lib/ThemeUI';

/* Exact NestJS endpoints mapped by ModuleUID — single source of truth for all 8 modules */
const MOD_ACTIONS: Record<number, {
  deletePath?: string;
  statusPath?: string;
  convertPath?: string;
  paymentPath?: string;
}> = {
  101: { deletePath: 'api/quotations/deleteQuotation', statusPath: 'api/quotations/updateQuotationStatus', convertPath: 'api/quotations/convertQuotationToInvoice' },
  102: { deletePath: 'api/sales-orders/deleteSalesOrder', statusPath: 'api/sales-orders/updateSalesOrderStatus', convertPath: 'api/sales-orders/convertSalesOrderToInvoice' },
  104: { deletePath: 'api/purchase-orders/deletePurchaseOrder', statusPath: 'api/purchase-orders/updatePurchaseOrderStatus' },
  105: { deletePath: 'api/purchases/deletePurchase', statusPath: 'api/purchases/updatePurchaseStatus', paymentPath: 'api/purchases/recordPurchasePayment' },
  106: { deletePath: 'api/sales-returns/deleteSalesReturn', statusPath: 'api/sales-returns/updateSalesReturnStatus' },
  108: { deletePath: 'api/purchase-returns/deletePurchaseReturn', statusPath: 'api/purchase-returns/updatePurchaseReturnStatus' },
  112: { deletePath: 'api/delivery-challans/deleteDeliveryChallan', statusPath: 'api/delivery-challans/updateDeliveryChallanStatus', convertPath: 'api/delivery-challans/convertChallanToInvoice' },
  113: { deletePath: 'api/proforma-invoices/deleteProFormaInvoice', statusPath: 'api/proforma-invoices/updateProFormaStatus', convertPath: 'api/proforma-invoices/convertProFormaToInvoice' },
};

export type TransDetailConfig = {
  moduleUID: number;
  noun: string;
  partyLabel: 'Customer' | 'Vendor';
  dueLabel: string;
  fallbackRoute: string;
};

function pickUrl(obj: Record<string, any>): string {
  const candidates = [
    obj.FileUrl, obj.Url, obj.AttachmentUrl, obj.SignedUrl,
    obj.ImageUrl, obj.ImagePath, obj.FilePath, obj.Path, obj.StoragePath,
  ];
  for (const c of candidates) {
    const s = String(c ?? '').trim();
    if (/^https?:\/\//i.test(s)) return s;
  }
  for (const c of candidates) {
    const s = String(c ?? '').trim();
    if (s) return s;
  }
  return '';
}

function isImageAttachment(obj: Record<string, any>, url: string): boolean {
  const mime = String(obj.MimeType ?? obj.ContentType ?? obj.FileType ?? '').toLowerCase();
  if (mime.startsWith('image/')) return true;
  const name = String(obj.FileName ?? obj.OriginalName ?? url).toLowerCase();
  return /\.(jpe?g|png|webp|gif|bmp|heic)(\?.*)?$/.test(name);
}

function joinAddress(h: Record<string, any>): string {
  const parts = [
    h.PartyLine1 ?? h.BillingLine1 ?? h.Line1,
    h.PartyLine2 ?? h.BillingLine2 ?? h.Line2,
    h.PartyCity ?? h.BillingCity ?? h.City,
    h.PartyState ?? h.BillingState ?? h.State,
    h.PartyPincode ?? h.BillingPincode ?? h.Pincode,
  ]
    .map((x) => String(x ?? '').trim())
    .filter(Boolean);
  return parts.join(', ');
}

export default function TransDetailScreen({ config }: { config: TransDetailConfig }) {
  const { uid } = useLocalSearchParams<{ uid: string }>();
  const transUID = Number(uid);
  const { session } = useAuth();
  const toast = useToast();
  const pdfViewer = usePdfViewer();
  const access = useModuleAccess(session, config.moduleUID);
  const canEdit = access.canAction('edit');
  const canDelete = access.canAction('delete');
  const actions = MOD_ACTIONS[config.moduleUID] ?? {};

  const [data, setData] = useState<TransactionDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [previewImg, setPreviewImg] = useState<{ url: string; name: string } | null>(null);

  /* Print / PDF / Actions */
  const [docSheetOpen, setDocSheetOpen] = useState(false);
  const [docBusy, setDocBusy] = useState<'print' | 'pdf' | null>(null);
  const [busy, setBusy] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [payAmt, setPayAmt] = useState('');
  const [payTypeUID, setPayTypeUID] = useState(1);
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [paySaving, setPaySaving] = useState(false);
  const [payErr, setPayErr] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!session || !Number.isFinite(transUID) || transUID <= 0) {
      setError(`Invalid ${config.noun.toLowerCase()} reference.`);
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    setError('');
    try {
      const res = await getTransactionDetail(session, config.moduleUID, transUID);
      setData(res);
    } catch (e: any) {
      setError(e?.message ?? `Failed to load ${config.noun.toLowerCase()} details.`);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [session, config.moduleUID, config.noun, transUID]);

  useFocusEffect(useCallback(() => {
    load(false);
  }, [load]));

  const h = data?.Header ?? {};
  const items = data?.Items ?? [];
  const payments = data?.Payments ?? [];
  const rawAttachments = data?.Attachments ?? [];

  const docNum = String(h.UniqueNumber ?? '').trim() || `#${transUID}`;
  const docStatus = String(h.DocStatus ?? h.Status ?? 'Draft').trim() || 'Draft';
  const badge = statusPillTone(docStatus);
  const transDate = h.TransDate ? fmtInvoiceDate(String(h.TransDate).slice(0, 10)) : '—';
  const rawDue = h.ValidityDate ?? h.DueDate ?? h.BillDueDate ?? h.ExpectedDeliveryDate ?? '';
  const dueDate = rawDue ? fmtInvoiceDate(String(rawDue).slice(0, 10)) : '—';

  const netAmt = Number(h.NetAmount ?? 0) || 0;
  const paidAmt = Number(data?.PaidTotal ?? h.PaidAmount ?? 0) || 0;
  const balAmt = Math.max(0, netAmt - paidAmt);
  const paidRatio = netAmt > 0 ? Math.min(1, paidAmt / netAmt) : (docStatus === 'Paid' || docStatus === 'Closed' ? 1 : 0);

  const subTotal = Number(h.SubTotal ?? 0) || 0;
  const discAmt = Number(h.DiscountAmount ?? 0) || 0;
  const chargesTotal = Number(h.AdditionalChargesTotal ?? 0) || 0;
  const cgstAmt = Number(h.CgstAmount ?? 0) || 0;
  const sgstAmt = Number(h.SgstAmount ?? 0) || 0;
  const igstAmt = Number(h.IgstAmount ?? 0) || 0;
  const taxAmt = Number(h.TaxAmount ?? 0) || 0;
  const roundOff = Number(h.RoundOff ?? 0) || 0;
  const reference = String(h.ReferenceDetails ?? h.SupplierInvoiceNo ?? '').trim();
  const notes = String(h.Notes ?? h.TransNotes ?? '').trim();
  const terms = String(h.TermsConditions ?? h.TransTermsCond ?? '').trim();
  const amountWords = String(h.AmountInWords ?? '').trim();

  const partyName = String(h.PartyName ?? h.CustomerName ?? h.VendorName ?? config.partyLabel).trim() || config.partyLabel;
  const partyMobile = String(h.PartyMobile ?? h.MobileNumber ?? h.ContactNumber ?? '').trim();
  const partyEmail = String(h.PartyEmail ?? h.EmailAddress ?? '').trim();
  const partyGstin = String(h.PartyGSTIN ?? h.GSTIN ?? '').trim();
  const addrStr = joinAddress(h);
  const av = avatarTone(partyName, docStatus === 'Cancelled' || docStatus === 'Rejected');

  const { images, docs } = useMemo(() => {
    const imgs: Array<{ key: string; url: string; name: string }> = [];
    const files: Array<{ key: string; url: string; name: string }> = [];
    rawAttachments.forEach((a, i) => {
      const url = pickUrl(a);
      if (!url) return;
      const name = String(a.OriginalName ?? a.FileName ?? `Attachment ${i + 1}`).trim();
      const entry = { key: `${a.AttachmentUID ?? a.FileUID ?? i}`, url, name };
      if (isImageAttachment(a, url)) imgs.push(entry);
      else files.push(entry);
    });
    return { images: imgs, docs: files };
  }, [rawAttachments]);

  const openCall = () => {
    if (!partyMobile) return;
    Linking.openURL(`tel:${partyMobile.replace(/[^\d+]/g, '')}`).catch(() => {});
  };

  const openWhatsApp = () => {
    if (!partyMobile) return;
    const digits = partyMobile.replace(/\D/g, '');
    const waPhone = digits.length === 10 ? `91${digits}` : digits;
    const msg = encodeURIComponent(
      `Hi ${partyName}, sharing details for ${config.noun.toLowerCase()} ${docNum} of ${inr2(netAmt)}.`,
    );
    Linking.openURL(`https://wa.me/${waPhone}?text=${msg}`).catch(() => {});
  };

  const openEmail = () => {
    if (!partyEmail) return;
    const subject = encodeURIComponent(`${config.noun} ${docNum}`);
    const body = encodeURIComponent(
      `Hi ${partyName},\n\nSharing details for ${config.noun.toLowerCase()} ${docNum} of ${inr2(netAmt)}.${balAmt > 0 ? ` Pending balance: ${inr2(balAmt)}.` : ''}`,
    );
    Linking.openURL(`mailto:${partyEmail}?subject=${subject}&body=${body}`).catch(() => {});
  };

  const handlePrintPdf = async (mode: 'print' | 'pdf') => {
    if (!session || docBusy || !transUID) return;
    setDocBusy(mode);
    try {
      const pdf = await getTransactionPdfBase64(session, config.moduleUID, transUID, 'A4');
      if (!pdf.base64) throw new Error('Empty PDF returned.');
      if (mode === 'print') {
        setDocSheetOpen(false);
        await printPdfBase64({ fileName: pdf.filename, base64: pdf.base64 });
      } else {
        const res = await saveBase64File({ fileName: pdf.filename, mime: 'application/pdf', base64: pdf.base64 });
        if (!res.cancelled) {
          setDocSheetOpen(false);
          toast.success(`PDF ready: ${res.fileName}`);
        }
      }
    } catch (e: any) {
      toast.error(e instanceof ApiError ? e.message : (e?.message ?? `Failed to ${mode} PDF.`));
    } finally { setDocBusy(null); }
  };

  const handleCancel = () => {
    if (!session || !actions.statusPath || busy) return;
    Alert.alert(`Cancel ${config.noun}`, `Mark ${docNum} as Cancelled?`, [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel Document', style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await postTransactionAction(session, actions.statusPath!, { TransUID: transUID, Status: 'Cancelled', CancelReason: 'Cancelled from mobile app' });
            toast.success(`${docNum} cancelled.`);
            load(true);
          } catch (e: any) { toast.error(e instanceof ApiError ? e.message : 'Cancel failed.'); }
          finally { setBusy(false); }
        },
      },
    ]);
  };

  const handleDelete = () => {
    if (!session || !actions.deletePath || busy) return;
    Alert.alert(`Delete ${config.noun}`, `Delete ${docNum}? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await postTransactionAction(session, actions.deletePath!, { TransUID: transUID });
            toast.success(`${docNum} deleted.`);
            router.back();
          } catch (e: any) { toast.error(e instanceof ApiError ? e.message : 'Delete failed.'); }
          finally { setBusy(false); }
        },
      },
    ]);
  };

  const handleConvertToInvoice = () => {
    if (!session || !actions.convertPath || busy) return;
    Alert.alert('Convert to Invoice', `Create a new invoice from ${docNum}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Convert',
        onPress: async () => {
          setBusy(true);
          try {
            const res = await postTransactionAction(session, actions.convertPath!, { TransUID: transUID });
            const newUID = Number(res.InvoiceUID ?? res.TransUID ?? res.NewTransUID ?? 0);
            toast.success(`${docNum} converted to invoice.`);
            if (newUID > 0) router.replace(`/modules/invoices/${newUID}` as any);
            else load(true);
          } catch (e: any) { toast.error(e instanceof ApiError ? e.message : 'Conversion failed.'); }
          finally { setBusy(false); }
        },
      },
    ]);
  };

  const handleRecordPay = async () => {
    if (!session || !actions.paymentPath || paySaving) return;
    const amt = Number(payAmt);
    setPayErr('');
    if (!Number.isFinite(amt) || amt <= 0) { setPayErr('Enter a valid amount greater than zero.'); return; }
    setPaySaving(true);
    try {
      await postTransactionAction(session, actions.paymentPath, {
        TransUID: transUID,
        PaymentTypeUID: payTypeUID,
        Amount: amt,
        PaymentDate: todayYmd(),
        ReferenceNo: payRef.trim() || undefined,
        Notes: payNotes.trim() || undefined,
      });
      toast.success(`Payment of ${inr2(amt)} recorded.`);
      setPayOpen(false);
      load(true);
    } catch (e: any) {
      const msg = e instanceof ApiError ? e.message : 'Could not record payment.';
      setPayErr(msg); toast.error(msg);
    } finally { setPaySaving(false); }
  };

  const canConvert = !!actions.convertPath && docStatus !== 'Cancelled' && docStatus !== 'Converted' && docStatus !== 'Rejected';
  const canPay = !!actions.paymentPath && docStatus !== 'Paid' && docStatus !== 'Cancelled' && docStatus !== 'Draft' && balAmt > 0.01;
  const showBar = !loading && !error && transUID > 0 && (
    (canDelete && !!actions.deletePath) || (canEdit && !!actions.statusPath && docStatus !== 'Cancelled') || canConvert || canPay
  );

  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />

      <ModuleHeader
        title={docNum}
        subtitle={`${docStatus}  ·  ${transDate}`}
        dotColor={docStatus === 'Paid' || docStatus === 'Closed' || docStatus === 'Converted' ? lux.emeraldBright : lux.gold}
        backFallback={config.fallbackRoute}
        right={!loading && !error && transUID > 0 ? (
          <Pressable
            onPress={() => setDocSheetOpen(true)}
            style={({ pressed }) => [st.hdrExportBtn, pressed && { opacity: 0.8 }]}
            accessibilityRole="button"
            accessibilityLabel="Print or PDF"
          >
            <Ionicons name="print-outline" size={16} color="#FFFFFF" />
            <T style={st.hdrExportTxt}>Export</T>
          </Pressable>
        ) : undefined}
      />

      {loading ? (
        <View style={ms.center}><BrandLoader message={`Loading ${config.noun.toLowerCase()}…`} /></View>
      ) : error ? (
        <View style={ms.center}>
          <Ionicons name="cloud-offline-outline" size={28} color={lux.red} />
          <T style={[ms.errTxt, { marginTop: 8 }]}>{error}</T>
          <Pressable onPress={() => load(false)} style={ms.retryBtn}><T style={ms.retryTxt}>Retry</T></Pressable>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={st.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(true); }} tintColor={lux.emerald} colors={[lux.emerald]} />}
        >
          {/* 1. Financial Summary Hero Card */}
          <View style={st.card}>
            <View style={st.summaryTop}>
              <View style={{ flex: 1 }}>
                <T style={st.overline}>TOTAL AMOUNT</T>
                <T style={st.netAmount}>{inr2(netAmt)}</T>
              </View>
              <View style={[st.statusBadge, { backgroundColor: badge.bg }]}>
                <View style={[st.statusDot, { backgroundColor: badge.dot }]} />
                <T style={[st.statusTxt, { color: badge.fg }]}>{docStatus}</T>
              </View>
            </View>

            <View style={st.progressTrack}>
              <View style={[st.progressFill, { width: `${Math.round(paidRatio * 100)}%` }]} />
            </View>
            <T style={st.progressMeta}>
              {Math.round(paidRatio * 100)}% settled{reference ? `  ·  Ref: ${reference}` : ''}
            </T>

            <View style={st.kpiSplit}>
              <View style={st.kpiCell}>
                <T style={st.kpiLbl}>Paid</T>
                <T style={[st.kpiVal, { color: lux.emerald }]} numberOfLines={1}>{inr2(paidAmt)}</T>
              </View>
              <View style={[st.kpiCell, st.kpiCellMid]}>
                <T style={st.kpiLbl}>Balance</T>
                <T style={[st.kpiVal, { color: balAmt > 0.01 ? lux.red : lux.inkSoft }]} numberOfLines={1}>{inr2(balAmt)}</T>
              </View>
              <View style={st.kpiCell}>
                <T style={st.kpiLbl}>{config.dueLabel}</T>
                <T style={st.kpiVal} numberOfLines={1}>{dueDate}</T>
              </View>
            </View>

            {!!amountWords && <T style={st.wordsTxt}>{amountWords}</T>}
          </View>

          {/* 2. Party Card */}
          <View style={st.card}>
            <View style={st.secHead}>
              <T style={st.secTitle}>{config.partyLabel}</T>
              {!!partyGstin && (
                <View style={st.gstPill}><T style={st.gstTxt}>GST {partyGstin}</T></View>
              )}
            </View>

            <View style={st.partyRow}>
              <View style={[st.avatar, { backgroundColor: av.bg }]}>
                <T style={[st.avatarTxt, { color: av.fg }]}>{initialsOf(partyName)}</T>
              </View>
              <View style={st.partyMid}>
                <T style={st.partyName} numberOfLines={1}>{partyName}</T>
                {!!partyMobile && <T style={st.partySub}>{partyMobile}</T>}
                {!!partyEmail && <T style={st.partySub} numberOfLines={1}>{partyEmail}</T>}
                {!!addrStr && <T style={st.partySub} numberOfLines={2}>{addrStr}</T>}
              </View>
              {!!(partyMobile || partyEmail) && (
                <View style={st.contactActions}>
                  {!!partyMobile && (
                    <Pressable onPress={openCall} style={st.iconAction} accessibilityLabel={`Call ${config.partyLabel.toLowerCase()}`}>
                      <Ionicons name="call-outline" size={16} color={lux.emerald} />
                    </Pressable>
                  )}
                  {!!partyMobile && (
                    <Pressable onPress={openWhatsApp} style={[st.iconAction, st.waAction]} accessibilityLabel={`WhatsApp ${config.partyLabel.toLowerCase()}`}>
                      <Ionicons name="logo-whatsapp" size={16} color="#15803D" />
                    </Pressable>
                  )}
                  {!!partyEmail && (
                    <Pressable onPress={openEmail} style={[st.iconAction, st.mailAction]} accessibilityLabel={`Email ${config.partyLabel.toLowerCase()}`}>
                      <Ionicons name="mail-outline" size={16} color={lux.teal} />
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          </View>

          {/* 3. Line Items & Tax Breakdown */}
          <View style={st.card}>
            <View style={st.secHead}>
              <T style={st.secTitle}>Items</T>
              <View style={st.countBadge}>
                <T style={st.countBadgeTxt}>{items.length} {items.length === 1 ? 'item' : 'items'}</T>
              </View>
            </View>

            {items.map((it, idx) => {
              const qty = Number(it.Quantity) || 0;
              const rate = Number(it.UnitPrice ?? it.SellingPrice) || 0;
              const lineTotal = Number(it.NetAmount ?? qty * rate) || 0;
              const unit = String(it.PrimaryUnitName ?? '').trim();
              const taxPct = Number(it.TaxPercentage) || 0;
              const disc = Number(it.DiscountAmount) || 0;
              const itemImg = pickUrl(it);

              return (
                <View key={`${it.TransProdUID ?? idx}`} style={[st.itemRow, idx > 0 && st.rowDivided]}>
                  {itemImg && /^https?:\/\//i.test(itemImg) ? (
                    <Pressable onPress={() => setPreviewImg({ url: itemImg, name: String(it.ProductName ?? 'Item') })}>
                      <Image source={{ uri: itemImg }} style={st.itemThumb} resizeMode="cover" />
                    </Pressable>
                  ) : (
                    <View style={st.itemIndex}><T style={st.itemIndexTxt}>{idx + 1}</T></View>
                  )}
                  <View style={st.itemMid}>
                    <T style={st.itemName} numberOfLines={2}>{String(it.ProductName ?? 'Item')}</T>
                    <T style={st.itemMeta}>
                      {fmtQty(qty)}{unit ? ` ${unit}` : ''} × {inr2(rate)}
                      {taxPct > 0 ? `  ·  GST ${taxPct}%` : ''}
                      {disc > 0 ? `  ·  −${inr2(disc)}` : ''}
                    </T>
                  </View>
                  <T style={st.itemAmt}>{inr2(lineTotal)}</T>
                </View>
              );
            })}

            <View style={st.totalsBox}>
              {subTotal > 0 && <TotalRow label="Subtotal" value={inr2(subTotal)} />}
              {discAmt > 0 && <TotalRow label="Discount" value={`− ${inr2(discAmt)}`} color={lux.emerald} />}
              {chargesTotal > 0 && <TotalRow label="Additional Charges" value={inr2(chargesTotal)} />}
              {cgstAmt > 0 && <TotalRow label="CGST" value={inr2(cgstAmt)} />}
              {sgstAmt > 0 && <TotalRow label="SGST" value={inr2(sgstAmt)} />}
              {igstAmt > 0 && <TotalRow label="IGST" value={inr2(igstAmt)} />}
              {cgstAmt === 0 && sgstAmt === 0 && igstAmt === 0 && taxAmt > 0 && (
                <TotalRow label="Tax" value={inr2(taxAmt)} />
              )}
              {Math.abs(roundOff) > 0.005 && <TotalRow label="Round Off" value={inr2(roundOff)} />}
              <View style={[st.totRow, st.grandRow]}>
                <T style={st.grandLbl}>Grand Total</T>
                <T style={st.grandVal}>{inr2(netAmt)}</T>
              </View>
            </View>
          </View>

          {/* 4. Payment History */}
          {payments.length > 0 && (
            <View style={st.card}>
              <View style={st.secHead}>
                <T style={st.secTitle}>Payments</T>
                <View style={st.countBadge}>
                  <T style={st.countBadgeTxt}>{payments.length} {payments.length === 1 ? 'txn' : 'txns'}</T>
                </View>
              </View>
              {payments.map((p, idx) => (
                <View key={`${p.PaymentUID ?? idx}`} style={[st.payRow, idx > 0 && st.rowDivided]}>
                  <View style={st.payIcon}>
                    <Ionicons name="card-outline" size={16} color={lux.emerald} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <T style={st.itemName} numberOfLines={1}>{String(p.PaymentTypeName ?? p.PaymentMode ?? 'Payment')}</T>
                    <T style={st.itemMeta}>
                      {[
                        p.PaymentDate ? fmtInvoiceDate(String(p.PaymentDate).slice(0, 10)) : '',
                        String(p.ReferenceNo ?? p.BankName ?? '').trim(),
                      ].filter(Boolean).join(' · ') || 'Recorded'}
                    </T>
                  </View>
                  <T style={[st.itemAmt, { color: lux.emerald }]}>{inr2(Number(p.Amount ?? 0))}</T>
                </View>
              ))}
            </View>
          )}

          {/* 5. Attachments Gallery */}
          {(images.length > 0 || docs.length > 0) && (
            <View style={st.card}>
              <T style={st.secTitle}>Attachments</T>
              {images.length > 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.imgStrip}>
                  {images.map((img) => (
                    <Pressable
                      key={img.key}
                      onPress={() => setPreviewImg({ url: img.url, name: img.name })}
                      style={({ pressed }) => [st.imgTile, pressed && { opacity: 0.85 }]}
                    >
                      <Image source={{ uri: img.url }} style={st.imgThumb} resizeMode="cover" />
                      <View style={st.imgOverlay}><Ionicons name="expand-outline" size={13} color="#FFFFFF" /></View>
                    </Pressable>
                  ))}
                </ScrollView>
              )}
              {docs.length > 0 && (
                <View style={[st.docList, images.length > 0 && { marginTop: 10 }]}>
                  {docs.map((doc) => (
                    <Pressable
                      key={doc.key}
                      onPress={() => {
                        if (isPdfUrl(doc.url, null, doc.name)) pdfViewer.open({ url: doc.url, title: doc.name });
                        else Linking.openURL(doc.url).catch(() => {});
                      }}
                      style={st.docChip}
                    >
                      <Ionicons name="document-text-outline" size={16} color={lux.emerald} />
                      <T style={st.docName} numberOfLines={1}>{doc.name}</T>
                      <Ionicons name="open-outline" size={14} color={lux.inkFaint} />
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          )}

          {/* 6. Notes & Terms */}
          {(!!notes || !!terms) && (
            <View style={st.card}>
              {!!notes && (
                <View style={terms ? { marginBottom: 10 } : undefined}>
                  <T style={st.overline}>NOTES</T>
                  <T style={st.notesTxt}>{notes}</T>
                </View>
              )}
              {!!terms && (
                <View>
                  <T style={st.overline}>TERMS &amp; CONDITIONS</T>
                  <T style={st.notesTxt}>{terms}</T>
                </View>
              )}
            </View>
          )}
        </ScrollView>
      )}

      {/* Floating Bottom Action Bar */}
      {showBar && (
        <SafeAreaView edges={['bottom']} style={[st.actionBarWrap, sheetCurve.foot]}>
          <View style={st.actionBar}>
            {canDelete && !!actions.deletePath && (
              <Pressable onPress={handleDelete} disabled={busy} style={st.actIconDanger} accessibilityLabel={`Delete ${config.noun}`}>
                <Ionicons name="trash-outline" size={18} color={lux.red} />
              </Pressable>
            )}
            {canEdit && !!actions.statusPath && docStatus !== 'Cancelled' && (
              <Pressable onPress={handleCancel} disabled={busy} style={st.actIcon} accessibilityLabel={`Cancel ${config.noun}`}>
                <Ionicons name="ban-outline" size={18} color={lux.amber} />
              </Pressable>
            )}
            {canConvert && (
              <Pressable onPress={handleConvertToInvoice} disabled={busy} style={st.actPrimaryBtn}>
                {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : (
                  <>
                    <Ionicons name="swap-horizontal-outline" size={16} color="#FFFFFF" />
                    <T style={st.actPrimaryTxt}>To Invoice</T>
                  </>
                )}
              </Pressable>
            )}
            {canPay && (
              <Pressable
                onPress={() => { setPayErr(''); setPayAmt(String(Number(balAmt.toFixed(2)))); setPayRef(''); setPayNotes(''); setPayOpen(true); }}
                style={st.actPrimaryBtn}
              >
                <Ionicons name="cash-outline" size={16} color="#FFFFFF" />
                <T style={st.actPrimaryTxt}>Record Pay</T>
              </Pressable>
            )}
          </View>
        </SafeAreaView>
      )}

      <DocPrintPdfSheet
        visible={docSheetOpen}
        title={`Export ${config.noun}`}
        subtitle={`${docNum} · ${partyName}`}
        busy={docBusy}
        onPrint={() => handlePrintPdf('print')}
        onPdf={() => handlePrintPdf('pdf')}
        onClose={() => setDocSheetOpen(false)}
      />

      <MasterFormSheet
        visible={payOpen}
        title="Record Payment"
        subtitle={`${docNum} · Balance ${inr2(balAmt)}`}
        icon="cash-outline"
        saving={paySaving}
        saveLabel="Save Payment"
        error={payErr}
        onClose={() => setPayOpen(false)}
        onSave={handleRecordPay}
      >
        <FormSectionCard title="Payment Details" subtitle="Amount, mode & reference" icon="wallet-outline" iconBg={lux.sageTint} iconColor={lux.emerald}>
          <FormField label="AMOUNT PAID" value={payAmt} onChangeText={setPayAmt} placeholder="0.00" keyboardType="decimal-pad" prefix="₹" required />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
            {[
              { id: 1, name: 'Cash' }, { id: 4, name: 'UPI' }, { id: 3, name: 'Bank Transfer' }, { id: 2, name: 'Cheque' },
            ].map((m) => (
              <Pressable key={m.id} onPress={() => setPayTypeUID(m.id)} style={[st.modeChip, payTypeUID === m.id && st.modeChipOn]}>
                <T style={[st.modeChipTxt, payTypeUID === m.id && st.modeChipTxtOn]}>{m.name}</T>
              </Pressable>
            ))}
          </View>
          <FormField label="REFERENCE NO." value={payRef} onChangeText={setPayRef} placeholder="UTR / Cheque / Ref ID" />
          <FormField label="NOTES" value={payNotes} onChangeText={setPayNotes} placeholder="Optional remarks…" multiline />
        </FormSectionCard>
      </MasterFormSheet>

      {/* Full-Screen Image Lightbox */}
      <Modal visible={!!previewImg} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setPreviewImg(null)}>
        <View style={st.lightboxOverlay}>
          <SafeAreaView style={st.lightboxSafe}>
            <View style={st.lightboxTop}>
              <T style={st.lightboxTitle} numberOfLines={1}>{previewImg?.name ?? 'Image'}</T>
              <Pressable onPress={() => setPreviewImg(null)} style={st.lightboxClose} hitSlop={10}>
                <Ionicons name="close" size={22} color="#FFFFFF" />
              </Pressable>
            </View>
            <View style={st.lightboxCenter}>
              {previewImg?.url && (
                <Image source={{ uri: previewImg.url }} style={st.lightboxImg} resizeMode="contain" />
              )}
            </View>
          </SafeAreaView>
        </View>
      </Modal>
    </View>
  );
}

function TotalRow({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={st.totRow}>
      <T style={st.totLbl}>{label}</T>
      <T style={[st.totVal, color ? { color } : undefined]}>{value}</T>
    </View>
  );
}

const st = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 120, gap: 12 },
  card: {
    backgroundColor: lux.white, borderRadius: 18, padding: 15,
    borderWidth: 1, borderColor: lux.line, gap: 10, ...luxShadow,
  },
  overline: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.9, color: lux.inkMuted },
  summaryTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  netAmount: { fontFamily: font.serif, fontSize: 34, lineHeight: 38, color: lux.ink, marginTop: 2 },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 11, paddingVertical: 5, borderRadius: 999 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusTxt: { fontFamily: font.bold, fontSize: 11.5 },
  progressTrack: { height: 5, borderRadius: 3, backgroundColor: '#EDF1EE', overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3, backgroundColor: lux.emerald },
  progressMeta: { fontFamily: font.med, fontSize: 11.5, color: lux.inkMuted, marginTop: -2 },
  kpiSplit: { flexDirection: 'row', backgroundColor: lux.canvas, borderRadius: 13, borderWidth: 1, borderColor: lux.line, overflow: 'hidden' },
  kpiCell: { flex: 1, paddingVertical: 9, paddingHorizontal: 8, alignItems: 'center', gap: 2 },
  kpiCellMid: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: lux.line },
  kpiLbl: { fontFamily: font.semi, fontSize: 10, color: lux.inkMuted },
  kpiVal: { fontFamily: font.bold, fontSize: 12.5, color: lux.ink },
  wordsTxt: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted, fontStyle: 'italic' },
  secHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  secTitle: { fontFamily: font.bold, fontSize: 14, color: lux.ink },
  gstPill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: lux.sageTint },
  gstTxt: { fontFamily: font.semi, fontSize: 10.5, color: lux.emeraldDeep },
  partyRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  avatar: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  avatarTxt: { fontFamily: font.bold, fontSize: 13.5 },
  partyMid: { flex: 1, minWidth: 0, gap: 2 },
  partyName: { fontFamily: font.bold, fontSize: 14.5, color: lux.ink },
  partySub: { fontFamily: font.med, fontSize: 12, color: lux.inkMuted },
  contactActions: { flexDirection: 'row', gap: 8 },
  iconAction: { width: 34, height: 34, borderRadius: 10, backgroundColor: lux.sageTint, alignItems: 'center', justifyContent: 'center' },
  waAction: { backgroundColor: '#E7F6EC' },
  mailAction: { backgroundColor: lux.tealTint },
  countBadge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: lux.canvas, borderWidth: 1, borderColor: lux.line },
  countBadgeTxt: { fontFamily: font.semi, fontSize: 11, color: lux.inkSoft },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  rowDivided: { borderTopWidth: 1, borderTopColor: '#EDF1EE', paddingTop: 10 },
  itemIndex: { width: 28, height: 28, borderRadius: 9, backgroundColor: lux.canvas, alignItems: 'center', justifyContent: 'center' },
  itemIndexTxt: { fontFamily: font.bold, fontSize: 11.5, color: lux.inkMuted },
  itemThumb: { width: 40, height: 40, borderRadius: 10, backgroundColor: lux.canvas },
  itemMid: { flex: 1, minWidth: 0, gap: 2 },
  itemName: { fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  itemMeta: { fontFamily: font.med, fontSize: 11.5, color: lux.inkMuted },
  itemAmt: { fontFamily: font.serif, fontSize: 17.5, color: lux.ink, flexShrink: 0 },
  totalsBox: { borderTopWidth: 1, borderTopColor: lux.line, paddingTop: 10, marginTop: 4, gap: 6 },
  totRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totLbl: { fontFamily: font.med, fontSize: 12.5, color: lux.inkMuted },
  totVal: { fontFamily: font.semi, fontSize: 13, color: lux.ink },
  hdrExportBtn: {
    height: 34, paddingHorizontal: 11, borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.20)',
    flexDirection: 'row', alignItems: 'center', gap: 5,
  },
  hdrExportTxt: { fontFamily: font.bold, fontSize: 12, color: '#FFFFFF' },
  actionBarWrap: {
    position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 20, elevation: 12,
    backgroundColor: '#FAF9F6', borderTopWidth: 1, borderTopColor: lux.sageLine,
  },
  actionBar: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: FOOT.padX, paddingTop: FOOT.padTop, paddingBottom: FOOT.padBottom },
  actIcon: {
    width: 44, height: FOOT.btn, borderRadius: FOOT.radius,
    backgroundColor: lux.amberTint, borderWidth: 1, borderColor: '#F2DDA8',
    alignItems: 'center', justifyContent: 'center',
  },
  actIconDanger: {
    width: 44, height: FOOT.btn, borderRadius: FOOT.radius,
    backgroundColor: lux.redTint, borderWidth: 1, borderColor: '#F4CBD5',
    alignItems: 'center', justifyContent: 'center',
  },
  actPrimaryBtn: {
    flex: 1, height: FOOT.btn, borderRadius: FOOT.radius,
    backgroundColor: lux.emerald,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  actPrimaryTxt: { fontFamily: font.bold, fontSize: 13.5, color: '#FFFFFF' },
  modeChip: {
    paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999,
    backgroundColor: '#F3F6F4', borderWidth: 1, borderColor: '#DCE5DE',
  },
  modeChipOn: { backgroundColor: lux.sageTint, borderColor: lux.emerald, borderWidth: 1.5 },
  modeChipTxt: { fontFamily: font.semi, fontSize: 12.5, color: lux.inkSoft },
  modeChipTxtOn: { fontFamily: font.bold, color: lux.emeraldDeep },
  grandRow: { borderTopWidth: 1, borderTopColor: lux.line, paddingTop: 8, marginTop: 2 },
  grandLbl: { fontFamily: font.bold, fontSize: 14.5, color: lux.ink },
  grandVal: { fontFamily: font.serif, fontSize: 23, color: lux.emeraldDeep },
  payRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  payIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: lux.sageTint, alignItems: 'center', justifyContent: 'center' },
  imgStrip: { gap: 10, paddingTop: 4 },
  imgTile: { width: 82, height: 82, borderRadius: 12, overflow: 'hidden', backgroundColor: lux.canvas, borderWidth: 1, borderColor: lux.line },
  imgThumb: { width: '100%', height: '100%' },
  imgOverlay: { position: 'absolute', right: 5, bottom: 5, width: 22, height: 22, borderRadius: 7, backgroundColor: 'rgba(17,29,23,0.55)', alignItems: 'center', justifyContent: 'center' },
  docList: { gap: 8 },
  docChip: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 11, backgroundColor: lux.canvas, borderWidth: 1, borderColor: lux.line },
  docName: { flex: 1, fontFamily: font.semi, fontSize: 12.5, color: lux.ink },
  notesTxt: { fontFamily: font.med, fontSize: 13, lineHeight: 19, color: lux.inkSoft, marginTop: 3 },
  lightboxOverlay: { flex: 1, backgroundColor: 'rgba(9, 21, 16, 0.96)' },
  lightboxSafe: { flex: 1 },
  lightboxTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 12 },
  lightboxTitle: { flex: 1, fontFamily: font.bold, fontSize: 14, color: '#FFFFFF', marginRight: 12 },
  lightboxClose: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  lightboxCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 12 },
  lightboxImg: { width: '100%', height: '100%' },
});
