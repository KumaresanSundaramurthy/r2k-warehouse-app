import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, Image, Linking, Modal, RefreshControl, StyleSheet,
} from 'react-native';

import {
  ApiError, InvoiceFormData, deleteInvoice, getInvoiceFormData, getInvoicePaymentAttachments,
  getInvoicePdfBase64, recordInvoicePayment, updateInvoiceStatus,
} from '@/lib/api';
import { font, lux, luxShadow } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { DocPrintPdfSheet, printPdfBase64, saveBase64File } from '@/lib/exportClient';
import {
  addressLine, avatarTone, fmtInvoiceDate, fmtQty, initialsOf, inr2, todayYmd,
} from '@/lib/invoiceKit';
import { FormField, FormSectionCard, MasterFormSheet } from '@/lib/MasterFormSheet';
import { ModuleHeader, statusPillTone } from '@/lib/ModuleUI';
import { BrandLoader } from '@/lib/BrandLoader';
import { BankPicker } from '@/lib/InvoiceExtras';
import { FOOT, sheetCurve } from '@/lib/sheetCurve';
import { isPdfUrl, usePdfViewer } from '@/lib/PdfViewerModal';
import { T } from '@/lib/T';
import { useToast } from '@/lib/Toast';
import { MOD_UID, useModuleAccess } from '@/lib/useModuleAccess';
import { Ionicons, KEEP_DARK, KEEP_GOLD, Pressable, SafeAreaView, ScrollView, View } from '@/lib/ThemeUI';

const cardShadow = luxShadow;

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

const statusBadgeColors = statusPillTone;

/** Read-only Luxury Invoice Detail Screen with Edit icon & image gallery lightbox. */
export default function InvoiceDetailScreen() {
  const { uid } = useLocalSearchParams<{ uid: string }>();
  const transUID = Number(uid);
  const { session } = useAuth();
  const toast = useToast();
  const pdfViewer = usePdfViewer();
  const access = useModuleAccess(session, MOD_UID.Invoices);
  const canEdit = access.canAction('edit');
  const canDelete = access.canAction('delete');

  const [data, setData] = useState<InvoiceFormData | null>(null);
  const [payAtts, setPayAtts] = useState<Array<Record<string, any>>>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [previewImg, setPreviewImg] = useState<{ url: string; name: string } | null>(null);

  /* Actions state */
  const [docSheetOpen, setDocSheetOpen] = useState(false);
  const [docBusy, setDocBusy] = useState<'print' | 'pdf' | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [payAmt, setPayAmt] = useState('');
  const [payTypeUID, setPayTypeUID] = useState(0);
  const [payBankUID, setPayBankUID] = useState(0);
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [paySaving, setPaySaving] = useState(false);
  const [payErr, setPayErr] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!session || !Number.isFinite(transUID) || transUID <= 0) {
      setError('Invalid invoice reference.');
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    setError('');
    try {
      const [res, pa] = await Promise.all([
        getInvoiceFormData(session, transUID),
        getInvoicePaymentAttachments(session, transUID).catch(() => []),
      ]);
      setData(res);
      setPayAtts(pa);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load invoice details.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [session, transUID]);

  useFocusEffect(useCallback(() => {
    load(!!data);
  }, [load]));

  const inv = data?.InvData ?? {};
  const items = Array.isArray(data?.InvItems) ? data!.InvItems : [];
  const charges = Array.isArray(data?.TransactionCharges) ? data!.TransactionCharges : [];
  const rawAttachments = Array.isArray(data?.InvAttachments) ? data!.InvAttachments : [];

  const invNum = String(inv.UniqueNumber ?? '').trim() || (transUID > 0 ? `INV-${transUID}` : 'Invoice');
  const rawStatus = String(inv.DocStatus ?? inv.Status ?? 'Draft').trim();
  const netAmt = Number(inv.NetAmount) || 0;
  const paidAmt = Number(inv.PaidAmount) || 0;
  const balAmt = Math.max(0, netAmt - paidAmt);
  const subTotal = Number(inv.SubTotal ?? inv.GrossAmount ?? 0);
  const discAmt = Number(inv.DiscountAmount ?? 0) + Number(inv.ExtraDiscAmount ?? 0);
  const cgstAmt = Number(inv.CgstAmount ?? 0);
  const sgstAmt = Number(inv.SgstAmount ?? 0);
  const igstAmt = Number(inv.IgstAmount ?? 0);
  const taxAmt = Number(inv.TaxAmount ?? (cgstAmt + sgstAmt + igstAmt));
  const roundOff = Number(inv.RoundOff ?? 0);
  const chargesTotal = Number(inv.AdditionalCharges ?? 0);

  const displayStatus = useMemo(() => {
    if (rawStatus === 'Draft' || rawStatus === 'Cancelled' || rawStatus === 'Rejected') return rawStatus;
    if (netAmt > 0 && paidAmt >= netAmt - 0.01) return 'Paid';
    if (paidAmt > 0 && balAmt > 0.01) return 'Partial';
    return rawStatus || 'Issued';
  }, [rawStatus, netAmt, paidAmt, balAmt]);

  const badge = statusBadgeColors(displayStatus);
  const paidRatio = netAmt > 0 ? Math.min(1, Math.max(0, paidAmt / netAmt)) : (displayStatus === 'Paid' ? 1 : 0);

  const transDate = fmtInvoiceDate(inv.TransDate);
  const dueDate = inv.ValidityDate ? fmtInvoiceDate(inv.ValidityDate) : '—';
  const partyName = String(inv.PartyName ?? inv.CustomerName ?? '').trim() || 'Customer';
  const partyMobile = String(inv.MobileNumber ?? inv.PartyMobile ?? '').trim();
  const partyEmail = String(inv.EmailAddress ?? inv.PartyEmail ?? '').trim();
  const partyGstin = String(inv.GSTIN ?? inv.PartyGSTIN ?? '').trim();
  const addrStr = data?.CustAddr ? addressLine(data.CustAddr) : String(inv.PartyArea ?? '').trim();
  const reference = String(inv.Reference ?? '').trim();
  const notes = String(inv.Notes ?? '').trim();
  const terms = String(inv.TermsConditions ?? '').trim();
  const av = avatarTone(partyName, displayStatus === 'Cancelled');

  /* Split attachments into image gallery + other documents */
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

  const isOverdue = useMemo(() => {
    if (displayStatus === 'Paid' || displayStatus === 'Cancelled' || displayStatus === 'Draft') return false;
    if (!inv.ValidityDate) return false;
    const dueMs = new Date(String(inv.ValidityDate).slice(0, 10)).getTime();
    return Number.isFinite(dueMs) && dueMs < Date.now() - 86400000;
  }, [displayStatus, inv.ValidityDate]);

  const openCall = () => {
    if (!partyMobile) return;
    Linking.openURL(`tel:${partyMobile.replace(/[^\d+]/g, '')}`).catch(() => {});
  };

  const openWhatsApp = () => {
    if (!partyMobile) return;
    const digits = partyMobile.replace(/\D/g, '');
    const waPhone = digits.length === 10 ? `91${digits}` : digits;
    const msg = encodeURIComponent(
      `Hi ${partyName}, sharing details for invoice ${invNum} of ${inr2(netAmt)}.${balAmt > 0 ? ` Pending balance: ${inr2(balAmt)}.` : ''}`,
    );
    Linking.openURL(`https://wa.me/${waPhone}?text=${msg}`).catch(() => {});
  };

  const openEmail = () => {
    if (!partyEmail) return;
    const subject = encodeURIComponent(`Invoice ${invNum}`);
    const body = encodeURIComponent(
      `Hi ${partyName},\n\nSharing details for invoice ${invNum} of ${inr2(netAmt)}.${balAmt > 0 ? ` Pending balance: ${inr2(balAmt)}.` : ''}`,
    );
    Linking.openURL(`mailto:${partyEmail}?subject=${subject}&body=${body}`).catch(() => {});
  };

  const paymentTypes = useMemo(() => {
    const raw = (data as any)?.PaymentTypes;
    return Array.isArray(raw) && raw.length > 0
      ? (raw as Array<{ PaymentTypeUID: number; Name: string; IsCash?: number | string }>)
      : [
          { PaymentTypeUID: 1, Name: 'Cash', IsCash: 1 },
          { PaymentTypeUID: 4, Name: 'UPI', IsCash: 0 },
          { PaymentTypeUID: 3, Name: 'Bank Transfer', IsCash: 0 },
          { PaymentTypeUID: 2, Name: 'Cheque', IsCash: 0 },
        ];
  }, [data]);

  /* Any non-cash mode has to say which bank received the money */
  const banks = (data?.BankAccounts ?? []).filter((b) => Number(b.IsCash) !== 1);
  const selectedBankUID = payBankUID || Number((banks.find((b) => Number(b.IsDefault) === 1) ?? banks[0])?.BankAccountUID ?? 0);
  const payMode = paymentTypes.find((p) => p.PaymentTypeUID === payTypeUID);
  const needsBank = !!payMode && Number(payMode.IsCash) !== 1;

  const maxPay = Math.round(balAmt * 1000) / 1000;

  /** Digits and one decimal point only, never above the pending balance. */
  const changePayAmt = (text: string) => {
    const [whole, ...rest] = text.replace(/[^\d.]/g, '').split('.');
    const clean = rest.length ? `${whole}.${rest.join('')}` : whole;
    const over = Number(clean) > maxPay;
    setPayAmt(over ? String(maxPay) : clean);
    setPayErr(over ? `Amount cannot exceed the pending balance of ${inr2(balAmt)}.` : '');
  };

  const handlePrintPdf = async (mode: 'print' | 'pdf') => {
    if (!session || docBusy || !transUID) return;
    setDocBusy(mode);
    try {
      const pdf = await getInvoicePdfBase64(session, transUID, 'A4');
      if (!pdf.base64) throw new Error('Empty PDF returned.');
      if (mode === 'print') {
        setDocSheetOpen(false);
        await printPdfBase64({ fileName: pdf.filename, base64: pdf.base64 });
      } else {
        const res = await saveBase64File({ fileName: pdf.filename, mime: 'application/pdf', base64: pdf.base64 });
        if (!res.cancelled) {
          setDocSheetOpen(false);
          toast.success(`Saved ${res.fileName}`);
        }
      }
    } catch (e: any) {
      toast.error(e instanceof ApiError ? e.message : (e?.message ?? `Failed to ${mode === 'print' ? 'print' : 'download'} PDF.`));
    } finally {
      setDocBusy(null);
    }
  };

  const openRecordPayment = () => {
    setPayErr('');
    setPayAmt(maxPay > 0 ? String(maxPay) : '');
    setPayBankUID(0);
    setPayTypeUID(paymentTypes[0]?.PaymentTypeUID ?? 1);
    setPayRef('');
    setPayNotes('');
    setPayOpen(true);
  };

  const handleSavePayment = async () => {
    if (!session || paySaving) return;
    const amt = Number(payAmt);
    setPayErr('');
    if (!Number.isFinite(amt) || amt <= 0) { setPayErr('Enter a payment amount greater than zero.'); return; }
    if (amt > maxPay) { setPayErr(`Amount cannot exceed the pending balance of ${inr2(balAmt)}.`); return; }
    if (needsBank && !selectedBankUID) { setPayErr('Select the bank account that received this payment.'); return; }
    setPaySaving(true);
    try {
      await recordInvoicePayment(session, {
        TransUID: transUID,
        PaymentTypeUID: payTypeUID || 1,
        Amount: amt,
        PaymentDate: todayYmd(),
        BankAccountUID: needsBank ? selectedBankUID : null,
        ReferenceNo: payRef.trim() || undefined,
        Notes: payNotes.trim() || undefined,
      });
      toast.success(`Payment of ${inr2(amt)} recorded.`);
      setPayOpen(false);
      load(true);
    } catch (e: any) {
      const msg = e instanceof ApiError ? e.message : 'Could not record payment.';
      setPayErr(msg);
      toast.error(msg);
    } finally {
      setPaySaving(false);
    }
  };

  const handleCancelInvoice = () => {
    if (!session || statusBusy) return;
    Alert.alert('Cancel Invoice', `Mark ${invNum} as Cancelled? Stock will be reversed.`, [
      { text: 'Keep Invoice', style: 'cancel' },
      {
        text: 'Cancel Invoice',
        style: 'destructive',
        onPress: async () => {
          setStatusBusy(true);
          try {
            await updateInvoiceStatus(session, { TransUID: transUID, Status: 'Cancelled', CancelReason: 'Cancelled from mobile app' });
            toast.success(`${invNum} cancelled.`);
            load(true);
          } catch (e: any) {
            toast.error(e instanceof ApiError ? e.message : 'Could not cancel invoice.');
          } finally {
            setStatusBusy(false);
          }
        },
      },
    ]);
  };

  const handleDeleteInvoice = () => {
    if (!session || statusBusy) return;
    Alert.alert('Delete Invoice', `Delete ${invNum}? Stock will be reversed and linked payments removed.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setStatusBusy(true);
          try {
            await deleteInvoice(session, { TransUID: transUID });
            toast.success(`${invNum} deleted.`);
            router.back();
          } catch (e: any) {
            toast.error(e instanceof ApiError ? e.message : 'Could not delete invoice.');
          } finally {
            setStatusBusy(false);
          }
        },
      },
    ]);
  };

  const canRecordPay = displayStatus !== 'Paid' && displayStatus !== 'Cancelled' && displayStatus !== 'Draft' && balAmt > 0.01;

  return (
    <View style={st.root}>
      <Stack.Screen options={{ headerShown: false }} />

      <ModuleHeader
        title={invNum}
        subtitle={`${displayStatus}  ·  ${transDate}`}
        dotColor={displayStatus === 'Paid' ? lux.emeraldBright : lux.gold}
        backFallback="/modules/invoices"
        right={transUID > 0 && !loading && !error ? (
          <View style={st.hdrRight}>
            <Pressable
              onPress={() => setDocSheetOpen(true)}
              style={({ pressed }) => [st.hdrShareBtn, pressed && { opacity: 0.8 }]}
              accessibilityRole="button"
              accessibilityLabel="Print or PDF"
            >
              <Ionicons name="print-outline" size={16} color="#FFFFFF" />
              <T style={st.hdrShareTxt}>Export</T>
            </Pressable>
            {canEdit && (
              <Pressable
                onPress={() => router.push(`/modules/invoices/edit/${transUID}` as any)}
                style={({ pressed }) => [st.hdrEditBtn, pressed && { opacity: 0.88, transform: [{ scale: 0.97 }] }]}
                accessibilityRole="button"
                accessibilityLabel="Edit invoice"
              >
                <Ionicons name="create-outline" size={15} color={KEEP_DARK} />
                <T style={st.hdrEditTxt}>Edit</T>
              </Pressable>
            )}
          </View>
        ) : undefined}
      />

      {loading ? (
        <View style={st.center}>
          <BrandLoader message="Loading invoice…" />
        </View>
      ) : error ? (
        <View style={st.center}>
          <View style={st.errIcon}>
            <Ionicons name="cloud-offline-outline" size={26} color={lux.red} />
          </View>
          <T style={st.errTitle}>Couldn’t load invoice</T>
          <T style={st.errSub}>{error}</T>
          <Pressable onPress={() => load()} style={st.retryBtn}>
            <Ionicons name="refresh" size={15} color="#FFFFFF" />
            <T style={st.retryTxt}>Try again</T>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={st.scroll}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                load(true);
              }}
              tintColor={lux.emerald}
              colors={[lux.emerald]}
            />
          }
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
                <T style={[st.statusTxt, { color: badge.fg }]}>{displayStatus}</T>
              </View>
            </View>

            {/* Settlement Progress Bar */}
            <View style={st.progressTrack}>
              <View style={[st.progressFill, { width: `${Math.round(paidRatio * 100)}%` }]} />
            </View>
            <T style={st.progressMeta}>
              {Math.round(paidRatio * 100)}% settled{reference ? `  ·  Ref: ${reference}` : ''}
            </T>

            {/* 3-Column Split: Paid | Balance | Due Date */}
            <View style={st.kpiSplit}>
              <View style={st.kpiCell}>
                <T style={st.kpiLbl}>Paid</T>
                <T style={[st.kpiVal, { color: lux.emerald }]} numberOfLines={1}>{inr2(paidAmt)}</T>
              </View>
              <View style={[st.kpiCell, st.kpiCellMid]}>
                <T style={st.kpiLbl}>Balance Due</T>
                <T style={[st.kpiVal, { color: balAmt > 0.01 ? lux.red : lux.inkSoft }]} numberOfLines={1}>
                  {inr2(balAmt)}
                </T>
              </View>
              <View style={st.kpiCell}>
                <T style={st.kpiLbl}>{isOverdue ? 'Overdue' : 'Due Date'}</T>
                <T style={[st.kpiVal, isOverdue && { color: lux.red }]} numberOfLines={1}>{dueDate}</T>
              </View>
            </View>
          </View>

          {/* 2. Customer & Quick Contact Card */}
          <View style={st.card}>
            <View style={st.secHead}>
              <T style={st.secTitle}>Customer</T>
              {!!partyGstin && (
                <View style={st.gstPill}>
                  <T style={st.gstTxt}>GST {partyGstin}</T>
                </View>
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
                    <Pressable onPress={openCall} style={st.iconAction} accessibilityLabel="Call customer">
                      <Ionicons name="call-outline" size={16} color={lux.emerald} />
                    </Pressable>
                  )}
                  {!!partyMobile && (
                    <Pressable onPress={openWhatsApp} style={[st.iconAction, st.waAction]} accessibilityLabel="WhatsApp customer">
                      <Ionicons name="logo-whatsapp" size={16} color="#15803D" />
                    </Pressable>
                  )}
                  {!!partyEmail && (
                    <Pressable onPress={openEmail} style={[st.iconAction, st.mailAction]} accessibilityLabel="Email customer">
                      <Ionicons name="mail-outline" size={16} color={lux.teal} />
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          </View>

          {/* 3. Line Items & Tax Breakdown Card */}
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
                    <View style={st.itemIndex}>
                      <T style={st.itemIndexTxt}>{idx + 1}</T>
                    </View>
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

            {charges.length > 0 && (
              <View style={st.totalsBox}>
                {charges.map((ch, idx) => (
                  <TotalRow
                    key={`${ch.ChargeUID ?? idx}`}
                    label={String(ch.ChargeName ?? ch.Name ?? 'Charge')}
                    value={inr2(Number(ch.Amount ?? ch.ChargeAmount ?? 0))}
                  />
                ))}
              </View>
            )}

            <View style={st.totalsBox}>
              {subTotal > 0 && <TotalRow label="Subtotal" value={inr2(subTotal)} />}
              {discAmt > 0 && <TotalRow label="Discount" value={`− ${inr2(discAmt)}`} color={lux.emerald} />}
              {chargesTotal > 0 && charges.length === 0 && (
                <TotalRow label="Additional Charges" value={inr2(chargesTotal)} />
              )}
              {cgstAmt > 0 && <TotalRow label="CGST" value={inr2(cgstAmt)} />}
              {sgstAmt > 0 && <TotalRow label="SGST" value={inr2(sgstAmt)} />}
              {igstAmt > 0 && <TotalRow label="IGST" value={inr2(igstAmt)} />}
              {cgstAmt === 0 && sgstAmt === 0 && igstAmt === 0 && taxAmt > 0 && (
                <TotalRow label="Tax" value={inr2(taxAmt)} />
              )}
              {Math.abs(roundOff) > 0.004 && (
                <TotalRow label="Round Off" value={`${roundOff > 0 ? '+' : '−'} ${inr2(Math.abs(roundOff))}`} />
              )}
              <View style={st.grandRow}>
                <T style={st.grandLbl}>Grand Total</T>
                <T style={st.grandVal}>{inr2(netAmt)}</T>
              </View>
            </View>
          </View>

          {/* 4. Images & Attachments Gallery */}
          {(images.length > 0 || docs.length > 0) && (
            <View style={st.card}>
              <View style={st.secHead}>
                <T style={st.secTitle}>Attachments</T>
                <View style={st.countBadge}>
                  <T style={st.countBadgeTxt}>{images.length + docs.length}</T>
                </View>
              </View>

              {images.length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={st.imgRow}
                >
                  {images.map((img) => (
                    <Pressable
                      key={img.key}
                      onPress={() => setPreviewImg({ url: img.url, name: img.name })}
                      style={({ pressed }) => [st.imgTile, pressed && { opacity: 0.85 }]}
                      accessibilityRole="button"
                      accessibilityLabel={`Preview image ${img.name}`}
                    >
                      <Image source={{ uri: img.url }} style={st.imgThumb} resizeMode="cover" />
                      <View style={st.imgOverlay}>
                        <Ionicons name="expand-outline" size={13} color="#FFFFFF" />
                      </View>
                    </Pressable>
                  ))}
                </ScrollView>
              )}

              {docs.length > 0 && (
                <View style={[st.docList, images.length > 0 && { marginTop: 12 }]}>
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

          {/* 5. Payment Attachments (from getPaymentAttachments) */}
          {payAtts.length > 0 && (
            <View style={st.card}>
              <View style={st.secHead}>
                <T style={st.secTitle}>Payment Receipts</T>
                <View style={st.countBadge}><T style={st.countBadgeTxt}>{payAtts.length}</T></View>
              </View>
              <View style={{ gap: 8 }}>
                {payAtts.map((pa, i) => {
                  const u = pickUrl(pa);
                  return (
                    <Pressable
                      key={String(pa.AttachUID ?? i)}
                      onPress={() => {
                        if (!u) return;
                        const name = String(pa.FileName ?? 'Receipt');
                        if (isPdfUrl(u, null, name)) pdfViewer.open({ url: u, title: name });
                        else Linking.openURL(u).catch(() => {});
                      }}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}
                    >
                      <Ionicons name="receipt-outline" size={18} color={lux.emerald} />
                      <View style={{ flex: 1 }}>
                        <T style={st.itemName} numberOfLines={1}>{String(pa.FileName ?? 'Receipt')}</T>
                        <T style={st.itemMeta} numberOfLines={1}>
                          {[pa.PaymentMode, Number(pa.Amount ?? 0) > 0 ? inr2(Number(pa.Amount)) : ''].filter(Boolean).join(' · ')}
                        </T>
                      </View>
                      <Ionicons name="open-outline" size={16} color={lux.inkMuted} />
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {/* 6. Notes & Terms Card */}
          {(!!notes || !!terms) && (
            <View style={st.card}>
              {!!notes && (
                <View style={terms ? st.notesBlock : undefined}>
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
      {!loading && !error && transUID > 0 && (canDelete || (canEdit && displayStatus !== 'Cancelled') || canRecordPay) && (
        <SafeAreaView edges={['bottom']} style={[st.actionBarWrap, sheetCurve.foot]}>
          <View style={st.actionBar}>
            {canDelete && (
              <Pressable onPress={handleDeleteInvoice} disabled={statusBusy} style={st.actIconDanger} accessibilityLabel="Delete invoice">
                <Ionicons name="trash-outline" size={18} color={lux.red} />
              </Pressable>
            )}
            {canEdit && displayStatus !== 'Cancelled' && (
              <Pressable onPress={handleCancelInvoice} disabled={statusBusy} style={st.actIcon} accessibilityLabel="Cancel invoice">
                <Ionicons name="ban-outline" size={18} color={lux.amber} />
              </Pressable>
            )}
            {canRecordPay && (
              <Pressable onPress={openRecordPayment} style={st.actPayBtn}>
                <Ionicons name="cash-outline" size={16} color="#FFFFFF" />
                <T style={st.actPayTxt}>Record Pay</T>
              </Pressable>
            )}
          </View>
        </SafeAreaView>
      )}

      {/* Print / PDF Sheet */}
      <DocPrintPdfSheet
        visible={docSheetOpen}
        title="Export Invoice"
        subtitle={`${invNum} · ${partyName}`}
        busy={docBusy}
        onPrint={() => handlePrintPdf('print')}
        onPdf={() => handlePrintPdf('pdf')}
        onClose={() => setDocSheetOpen(false)}
      />

      {/* Record Payment Sheet */}
      <MasterFormSheet
        visible={payOpen}
        title="Record Payment"
        subtitle={`${invNum} · Balance ${inr2(balAmt)}`}
        icon="cash-outline"
        saving={paySaving}
        saveLabel="Save Payment"
        error={payErr}
        onClose={() => setPayOpen(false)}
        onSave={handleSavePayment}
      >
        <FormSectionCard title="Payment Details" subtitle="Amount, mode & reference" icon="wallet-outline" iconBg={lux.sageTint} iconColor={lux.emerald}>
          <FormField label="AMOUNT RECEIVED" value={payAmt} onChangeText={changePayAmt} placeholder="0.00" keyboardType="decimal-pad" prefix="₹" hint={`Pending balance ${inr2(balAmt)}`} required />
          <View style={{ gap: 6 }}>
            <T style={st.payModeLbl}>PAYMENT MODE</T>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7 }}>
              {paymentTypes.map((pt) => {
                const on = payTypeUID === pt.PaymentTypeUID;
                return (
                  <Pressable key={pt.PaymentTypeUID} onPress={() => setPayTypeUID(pt.PaymentTypeUID)} style={[st.modeChip, on && st.modeChipOn]}>
                    <T style={[st.modeChipTxt, on && st.modeChipTxtOn]}>{pt.Name}</T>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
          {needsBank && <BankPicker banks={banks} selected={selectedBankUID} onSelect={setPayBankUID} style={{ marginTop: 0 }} />}
          <FormField label="REFERENCE NO." value={payRef} onChangeText={setPayRef} placeholder="UTR / Cheque / Transaction ID" />
          <FormField label="NOTES" value={payNotes} onChangeText={setPayNotes} placeholder="Optional payment remarks…" multiline />
        </FormSectionCard>
      </MasterFormSheet>

      {/* Full-Screen Image Lightbox Modal */}
      <Modal
        visible={!!previewImg}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setPreviewImg(null)}
      >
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
  root: { flex: 1, backgroundColor: lux.canvas },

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
  titleWrap: { flex: 1, minWidth: 0 },
  title: { fontFamily: font.serif, fontSize: 27, lineHeight: 31, color: '#FFFFFF', letterSpacing: -0.4 },
  titleMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  titleMetaDot: { width: 5, height: 5, borderRadius: 3 },
  titleMeta: { fontFamily: font.med, fontSize: 11.5, color: lux.gold, letterSpacing: 0.2 },
  editBtn: {
    height: 38,
    borderRadius: 999,
    backgroundColor: KEEP_GOLD,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
  },
  editTxt: { fontFamily: font.bold, fontSize: 12.5, color: KEEP_DARK },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  centerTxt: { fontFamily: font.med, fontSize: 13, color: lux.inkMuted, marginTop: 10 },
  errIcon: { width: 54, height: 54, borderRadius: 18, backgroundColor: lux.redTint, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  errTitle: { fontFamily: font.serif, fontSize: 24, color: lux.ink },
  errSub: { fontFamily: font.med, fontSize: 12.5, color: lux.inkMuted, textAlign: 'center', marginTop: 4 },
  retryBtn: {
    marginTop: 16,
    height: 42,
    borderRadius: 13,
    backgroundColor: lux.emerald,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  retryTxt: { fontFamily: font.bold, fontSize: 13, color: '#FFFFFF' },

  scroll: { padding: 16, gap: 12, paddingBottom: 118 },
  card: {
    backgroundColor: lux.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: lux.line,
    padding: 15,
    ...cardShadow,
  },

  overline: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.9, color: lux.inkMuted, marginBottom: 4 },
  summaryTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  netAmount: { fontFamily: font.serif, fontSize: 34, lineHeight: 38, color: lux.ink, letterSpacing: -0.6 },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusTxt: { fontFamily: font.bold, fontSize: 11.5 },

  progressTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: '#EDF1EE',
    overflow: 'hidden',
    marginTop: 14,
  },
  progressFill: { height: '100%', backgroundColor: '#2E8B63', borderRadius: 3 },
  progressMeta: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted, marginTop: 6 },

  kpiSplit: {
    flexDirection: 'row',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#EFF2EF',
  },
  kpiCell: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  kpiCellMid: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: '#EFF2EF' },
  kpiLbl: { fontFamily: font.semi, fontSize: 10, color: lux.inkMuted, textTransform: 'uppercase', letterSpacing: 0.4 },
  kpiVal: { fontFamily: font.bold, fontSize: 13.5, color: lux.ink, marginTop: 3 },

  secHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  secTitle: { fontFamily: font.bold, fontSize: 14.5, color: lux.ink },
  gstPill: { backgroundColor: lux.sageBand, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: lux.sageLine },
  gstTxt: { fontFamily: font.semi, fontSize: 10, color: lux.inkSoft },
  countBadge: { backgroundColor: lux.sageTint, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  countBadgeTxt: { fontFamily: font.bold, fontSize: 10.5, color: lux.emeraldDeep },

  partyRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  avatar: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  avatarTxt: { fontFamily: font.bold, fontSize: 14 },
  partyMid: { flex: 1, minWidth: 0 },
  partyName: { fontFamily: font.bold, fontSize: 14, color: lux.ink },
  partySub: { fontFamily: font.med, fontSize: 11.5, color: lux.inkMuted, marginTop: 2 },
  contactActions: { flexDirection: 'row', gap: 7 },
  iconAction: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: lux.sageTint,
    borderWidth: 1,
    borderColor: lux.sageLine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waAction: { backgroundColor: '#DCFCE7', borderColor: '#BBF7D0' },
  mailAction: { backgroundColor: lux.tealTint, borderColor: lux.tealTint },

  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  rowDivided: { borderTopWidth: 1, borderTopColor: '#F0F3F0' },
  itemIndex: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: lux.sageBand,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  itemIndexTxt: { fontFamily: font.bold, fontSize: 11.5, color: lux.inkSoft },
  itemThumb: { width: 38, height: 38, borderRadius: 10, backgroundColor: '#F0F3F0' },
  itemMid: { flex: 1, minWidth: 0 },
  itemName: { fontFamily: font.bold, fontSize: 13, color: lux.ink },
  itemMeta: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted, marginTop: 2 },
  itemAmt: { fontFamily: font.bold, fontSize: 13.5, color: lux.ink, flexShrink: 0 },

  totalsBox: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#EFF2EF',
    gap: 6,
  },
  totRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  totLbl: { fontFamily: font.med, fontSize: 12.5, color: lux.inkMuted },
  totVal: { fontFamily: font.semi, fontSize: 12.5, color: lux.inkSoft },
  hdrRight: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  hdrShareBtn: {
    height: 36, paddingHorizontal: 11, borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.20)',
    flexDirection: 'row', alignItems: 'center', gap: 5,
  },
  hdrShareTxt: { fontFamily: font.bold, fontSize: 12, color: '#FFFFFF' },
  hdrEditBtn: {
    height: 36, paddingHorizontal: 12, borderRadius: 12,
    backgroundColor: KEEP_GOLD, flexDirection: 'row', alignItems: 'center', gap: 4,
  },
  hdrEditTxt: { fontFamily: font.bold, fontSize: 12.5, color: KEEP_DARK },
  actionBarWrap: {
    position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 20, elevation: 12,
    backgroundColor: '#FAF9F6', borderTopWidth: 1, borderTopColor: lux.sageLine,
  },
  actionBar: {
    flexDirection: 'row', alignItems: 'center', gap: 9,
    paddingHorizontal: FOOT.padX, paddingTop: FOOT.padTop, paddingBottom: FOOT.padBottom,
  },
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
  actPdfBtn: {
    flex: 0.45, height: 46, borderRadius: 13,
    backgroundColor: lux.sageTint, borderWidth: 1, borderColor: '#C5D8CD',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
  },
  actPdfTxt: { fontFamily: font.bold, fontSize: 13.5, color: lux.emeraldDeep },
  actPayBtn: {
    flex: 1, height: FOOT.btn, borderRadius: FOOT.radius,
    backgroundColor: lux.emerald,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  actPayTxt: { fontFamily: font.bold, fontSize: 13.5, color: '#FFFFFF' },
  payModeLbl: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.65, color: '#566A60' },
  modeChip: {
    paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999,
    backgroundColor: '#F3F6F4', borderWidth: 1, borderColor: '#DCE5DE',
  },
  modeChipOn: { backgroundColor: lux.sageTint, borderColor: lux.emerald, borderWidth: 1.5 },
  modeChipTxt: { fontFamily: font.semi, fontSize: 12.5, color: lux.inkSoft },
  modeChipTxtOn: { fontFamily: font.bold, color: lux.emeraldDeep },
  grandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: lux.sageLine,
  },
  grandLbl: { fontFamily: font.bold, fontSize: 14, color: lux.ink },
  grandVal: { fontFamily: font.serif, fontSize: 23, color: lux.emeraldDeep, letterSpacing: -0.3 },

  imgRow: { gap: 10, paddingRight: 4 },
  imgTile: {
    width: 88,
    height: 88,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: lux.line,
    backgroundColor: '#F0F3F0',
  },
  imgThumb: { width: '100%', height: '100%' },
  imgOverlay: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(14, 32, 25, 0.62)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  docList: { gap: 8 },
  docChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: lux.sageBand,
    borderWidth: 1,
    borderColor: lux.sageLine,
  },
  docName: { flex: 1, fontFamily: font.semi, fontSize: 12.5, color: lux.ink },

  notesBlock: { marginBottom: 14, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: '#EFF2EF' },
  notesTxt: { fontFamily: font.reg, fontSize: 13, lineHeight: 19, color: lux.inkSoft },

  lightboxOverlay: { flex: 1, backgroundColor: 'rgba(9, 21, 16, 0.94)' },
  lightboxSafe: { flex: 1 },
  lightboxTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    gap: 12,
  },
  lightboxTitle: { flex: 1, fontFamily: font.semi, fontSize: 15, color: '#FFFFFF' },
  lightboxClose: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightboxCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 14 },
  lightboxImg: { width: '100%', height: '100%' },
});
