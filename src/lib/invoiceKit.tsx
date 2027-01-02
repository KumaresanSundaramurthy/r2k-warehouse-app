/**
 * Shared invoice design kit — the warm-paper invoice language from the approved
 * mockups (list + form): status tones, Indian number formatting, avatar tints,
 * invoice arithmetic and the bottom sheets / date calendar used by both screens.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Modal, StyleSheet, ViewStyle, useWindowDimensions,
} from 'react-native';

import {
  InvoiceCustomer, InvoiceProduct, Session, searchInvoiceCustomers, searchInvoiceProducts,
} from '@/lib/api';
import { app, font } from '@/lib/appTheme';
import { BrandLoader } from '@/lib/BrandLoader';
import { fmtDate } from '@/lib/datePresets';
import { FOOT, sheetCurve } from '@/lib/sheetCurve';
import { T } from '@/lib/T';
import { useKeyboardHeight } from '@/lib/useKeyboardHeight';
import { Ionicons, Pressable, ScrollView, TextInput, View } from '@/lib/ThemeUI';

/* ── Mockup palette (extends the app tokens with the deep amber used in mockups) ── */
export const INV = {
  amber: '#B8761B',
  amberDark: '#8F5A12',
  amberSoft: '#B98A4A',
  dashed: '#EBC9BF',
  cardBorder: 'rgba(238,232,223,0.7)',
};

export type Tone = { bg: string; fg: string };

export type InvoiceDisplayStatus = 'Paid' | 'Partial' | 'Issued' | 'Draft' | 'Cancelled' | 'Rejected';

export const INVOICE_TONE: Record<InvoiceDisplayStatus, Tone> = {
  Paid: { bg: app.greenTint, fg: app.green },
  Partial: { bg: app.amberTint, fg: INV.amber },
  Issued: { bg: app.violetTint, fg: app.violet },
  Draft: { bg: app.surfaceSunken, fg: app.ink3 },
  Cancelled: { bg: app.redTint, fg: app.red },
  Rejected: { bg: app.redTint, fg: app.red },
};

/* ── Dates (local calendar, never UTC) ── */
export function localYmd(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function todayYmd(): string {
  return localYmd(new Date());
}

export function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = String(ymd).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return localYmd(dt);
}

export function daysBetweenYmd(from: string, to: string): number {
  const a = String(from).slice(0, 10).split('-').map(Number);
  const b = String(to).slice(0, 10).split('-').map(Number);
  if (a.length !== 3 || b.length !== 3 || a.some(Number.isNaN) || b.some(Number.isNaN)) return 0;
  const ms = Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2]);
  return Math.round(ms / 86400000);
}

export function fmtInvoiceDate(ymd?: string | null): string {
  if (!ymd) return '—';
  return fmtDate(String(ymd).slice(0, 10), 'd M Y');
}

export function fmtInvoiceDay(ymd?: string | null): string {
  if (!ymd) return '';
  return fmtDate(String(ymd).slice(0, 10), 'd M');
}

/* ── Numbers ── */
export function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/** Indian digit grouping: 24850 -> "24,850"; 1234567.5 -> "12,34,567.50" */
export function fmtIndian(n: number, decimals = 0): string {
  const v = Number(n) || 0;
  const neg = v < 0;
  const fixed = Math.abs(v).toFixed(decimals);
  const [intPartRaw, decPart] = fixed.split('.');
  const intPart = intPartRaw || '0';
  const last3 = intPart.slice(-3);
  let rest = intPart.slice(0, -3);
  if (rest) rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${neg ? '−' : ''}${rest ? `${rest},` : ''}${last3}${decPart ? `.${decPart}` : ''}`;
}

/** Compact display for rates/amounts: drops ".00" when whole */
export function fmtMoneySmart(n: number): string {
  const v = round2(Number(n) || 0);
  const whole = Math.abs(v - Math.round(v)) < 0.005;
  return fmtIndian(v, whole ? 0 : 2);
}

/** Stat strip compact money with ₹: ₹4.82L, ₹86.4k, ₹950 */
export function compactInr(n: number): string {
  const v = Math.abs(Number(n) || 0);
  const sign = Number(n) < 0 ? '−' : '';
  if (v >= 1e7) return `${sign}₹${(v / 1e7).toFixed(2)}Cr`;
  if (v >= 1e5) return `${sign}₹${(v / 1e5).toFixed(2)}L`;
  if (v >= 1e3) return `${sign}₹${(v / 1e3).toFixed(1)}k`;
  return `${sign}₹${fmtIndian(v, 0)}`;
}

/* ── Avatars ── */
const AVATAR_TONES: Tone[] = [
  { bg: app.coralTint, fg: app.coralDeep },
  { bg: app.violetTint, fg: app.violet },
  { bg: app.tealTint, fg: app.teal },
  { bg: app.greenTint, fg: app.green },
  { bg: app.redTint, fg: app.red },
];

export function initialsOf(name?: string | null): string {
  const words = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function avatarTone(name?: string | null, gray = false): Tone {
  if (gray) return { bg: app.surfaceSunken, fg: app.ink3 };
  let hash = 0;
  for (const ch of String(name ?? '')) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

/* ── Invoice status derivation from a list row ── */
export function invoiceStatusOf(row: { Status?: string | null; PaidAmount?: number | string | null; NetAmount?: number | string | null }): InvoiceDisplayStatus {
  const raw = String(row.Status ?? '').trim();
  if (raw === 'Cancelled') return 'Cancelled';
  if (raw === 'Rejected') return 'Rejected';
  if (raw === 'Draft') return 'Draft';
  const paid = Number(row.PaidAmount ?? 0) || 0;
  const net = Number(row.NetAmount ?? 0) || 0;
  if (net > 0) {
    if (paid >= net) return 'Paid';
    if (paid > 0) return 'Partial';
    return 'Issued';
  }
  if (raw === 'Paid') return 'Paid';
  if (raw === 'Partial') return 'Partial';
  return 'Issued';
}

export function invoiceStatusLabel(status: InvoiceDisplayStatus): string {
  return status === 'Partial' ? 'Partial' : status;
}

/* ── Payment mode labels ── */
export function shortPayMode(mode?: string | null): string {
  const m = String(mode ?? '').split(',')[0].trim();
  if (!m) return '';
  const low = m.toLowerCase();
  if (low === 'cash') return 'Cash';
  if (low === 'upi') return 'UPI';
  if (low === 'cheque') return 'Cheque';
  if (low.includes('bank') || low.includes('neft') || low.includes('rtgs') || low.includes('imps')) return 'Bank';
  if (low.includes('card')) return 'Card';
  if (low.includes('credit note')) return 'CN';
  return m.length > 9 ? m.slice(0, 8) + '…' : m;
}

export function listPayMode(modes?: string | null, modeCount?: number | string | null): string {
  const count = Number(modeCount ?? 0) || 0;
  if (count <= 0) return '';
  const first = shortPayMode(modes);
  if (!first) return '';
  return count > 1 ? `${first} +${count - 1}` : first;
}

/* ── Invoice arithmetic (tax-exclusive line prices, rupee-rounded bill total) ── */
export type InvoiceDraftItem = {
  key: string;
  productUID: number;
  itemName: string;
  quantity: number;
  /** tax-exclusive unit price */
  unitPrice: number;
  /** catalogue tax rate for this product (0 for a Without-GST bill at calc time) */
  taxPercent: number;
  discount: number;
  discountType: string;
  discountTypeUID?: number;
  discountAmount: number;
  primaryUnit?: string;
  description?: string;
  partNumber?: string;
  categoryUID?: number | null;
  categoryName?: string;
  purchasePrice?: number;
  mrp?: number;
  hsnCode?: string | null;
};

export type InvoiceCalcLine = {
  item: InvoiceDraftItem;
  quantity: number;
  unitPrice: number;
  lineBase: number;
  discountAmount: number;
  taxable: number;
  taxPercent: number;
  cgstPercent: number;
  sgstPercent: number;
  igstPercent: number;
  taxAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTotal: number;
  netTotal: number;
};

export type InvoiceTotals = {
  lines: InvoiceCalcLine[];
  subtotal: number;
  discount: number;
  taxable: number;
  tax: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  total: number;
  gstLabel: string;
  gstRates: number[];
};

export function computeInvoice(
  items: InvoiceDraftItem[],
  opts: { withoutGst: boolean; interState: boolean },
): InvoiceTotals {
  const lines: InvoiceCalcLine[] = items.map((item) => {
    const quantity = Math.max(0, Number(item.quantity) || 0);
    const unitPrice = Math.max(0, Number(item.unitPrice) || 0);
    const lineBase = round2(quantity * unitPrice);
    const discountAmount = Math.min(Math.max(0, round2(Number(item.discountAmount) || 0)), lineBase);
    const taxable = round2(lineBase - discountAmount);
    const taxPercent = opts.withoutGst ? 0 : Math.max(0, Number(item.taxPercent) || 0);
    const taxAmount = round2((taxable * taxPercent) / 100);
    const cgstAmount = opts.interState ? 0 : round2(taxAmount / 2);
    const sgstAmount = opts.interState ? 0 : round2(taxAmount - cgstAmount);
    const igstAmount = opts.interState ? taxAmount : 0;
    const netTotal = round2(taxable + taxAmount);
    return {
      item,
      quantity,
      unitPrice,
      lineBase,
      discountAmount,
      taxable,
      taxPercent,
      cgstPercent: opts.interState ? 0 : taxPercent / 2,
      sgstPercent: opts.interState ? 0 : taxPercent / 2,
      igstPercent: opts.interState ? taxPercent : 0,
      taxAmount,
      cgstAmount,
      sgstAmount,
      igstAmount,
      lineTotal: taxable,
      netTotal,
    };
  });

  const subtotal = round2(lines.reduce((s, l) => s + l.lineBase, 0));
  const discount = round2(lines.reduce((s, l) => s + l.discountAmount, 0));
  const taxable = round2(lines.reduce((s, l) => s + l.taxable, 0));
  const tax = round2(lines.reduce((s, l) => s + l.taxAmount, 0));
  const cgst = round2(lines.reduce((s, l) => s + l.cgstAmount, 0));
  const sgst = round2(lines.reduce((s, l) => s + l.sgstAmount, 0));
  const igst = round2(lines.reduce((s, l) => s + l.igstAmount, 0));
  const rawTotal = round2(taxable + tax);
  const total = Math.round(rawTotal);
  const roundOff = round2(total - rawTotal);
  const gstRates = Array.from(new Set(lines.map((l) => l.taxPercent).filter((r) => r > 0))).sort((a, b) => a - b);
  const gstLabel = !opts.withoutGst && gstRates.length === 1 ? `GST ${gstRates[0]}%` : 'GST';

  return { lines, subtotal, discount, taxable, tax, cgst, sgst, igst, roundOff, total, gstLabel, gstRates };
}

/* ── Status pill with dot (mockup) ── */
export function StatusPill({ status, tone, style, compact }: {
  status: InvoiceDisplayStatus | string;
  tone?: Tone;
  style?: ViewStyle;
  compact?: boolean;
}) {
  const t = tone ?? (INVOICE_TONE[status as InvoiceDisplayStatus] ?? INVOICE_TONE.Draft);
  return (
    <View style={[pk.pill, compact && pk.pillCompact, { backgroundColor: t.bg }, style]}>
      <View style={[pk.dot, { backgroundColor: t.fg }]} />
      <T style={[pk.txt, compact && { fontSize: 9.5 }, { color: t.fg }]}>{invoiceStatusLabel(status as InvoiceDisplayStatus)}</T>
    </View>
  );
}

/* ── Bottom sheet ── */
export function Sheet({ visible, title, subtitle, onClose, children, footer }: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const { height } = useWindowDimensions();
  const keyboard = useKeyboardHeight();
  /* With the keyboard up, use what is left above it (less room for the status bar) */
  const maxHeight = keyboard ? height - keyboard - 40 : height * 0.86;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[sh.root, { paddingBottom: keyboard }]}>
        <Pressable style={sh.backdrop} onPress={onClose} accessibilityLabel="Close sheet" />
        <View style={[sh.sheet, { maxHeight }]}>
          <View style={[sh.headBand, sheetCurve.head]}>
            <View style={sh.handle} />
            <View style={sh.head}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T style={sh.title}>{title}</T>
                {!!subtitle && <T style={sh.sub}>{subtitle}</T>}
              </View>
              <Pressable onPress={onClose} hitSlop={12} style={sh.close} accessibilityRole="button" accessibilityLabel="Close">
                <Ionicons name="close" size={18} color="#2F453A" />
              </Pressable>
            </View>
          </View>
          <View style={sh.body}>{children}</View>
          {footer ? <View style={[sh.footBand, sheetCurve.foot]}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

/* ── Calendar date sheet ── */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function CalendarSheet({ visible, title, value, onClose, onSelect }: {
  visible: boolean;
  title: string;
  value: string;
  onClose: () => void;
  onSelect: (ymd: string) => void;
}) {
  const initial = useMemo(() => {
    const [y, m] = String(value || todayYmd()).split('-').map(Number);
    return { y: y || new Date().getFullYear(), m: (m || 1) - 1 };
  }, [value]);
  const [view, setView] = useState(initial);
  useEffect(() => { if (visible) setView(initial); }, [visible, initial]);

  const today = todayYmd();
  const cells = useMemo(() => {
    const first = new Date(view.y, view.m, 1).getDay();
    const days = new Date(view.y, view.m + 1, 0).getDate();
    const out: Array<number | null> = [];
    for (let i = 0; i < first; i++) out.push(null);
    for (let d = 1; d <= days; d++) out.push(d);
    while (out.length % 7 !== 0) out.push(null);
    return out;
  }, [view]);

  const shiftMonth = (delta: number) => {
    setView((v) => {
      const d = new Date(v.y, v.m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  };
  const pick = (day: number) => {
    const ymd = localYmd(new Date(view.y, view.m, day));
    onSelect(ymd);
    onClose();
  };

  return (
    <Sheet visible={visible} title={title || 'Select date'} onClose={onClose}>
      <View style={cal.monthRow}>
        <Pressable onPress={() => shiftMonth(-1)} style={cal.navBtn} hitSlop={8} accessibilityLabel="Previous month">
          <Ionicons name="chevron-back" size={18} color={app.ink} />
        </Pressable>
        <T style={cal.monthLabel}>{MONTHS[view.m]} {view.y}</T>
        <Pressable onPress={() => shiftMonth(1)} style={cal.navBtn} hitSlop={8} accessibilityLabel="Next month">
          <Ionicons name="chevron-forward" size={18} color={app.ink} />
        </Pressable>
      </View>
      <View style={cal.weekRow}>
        {WEEKDAYS.map((w, i) => <T key={`${w}-${i}`} style={cal.weekday}>{w}</T>)}
      </View>
      <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={{ paddingBottom: 6 }} showsVerticalScrollIndicator={false}>
        <View style={cal.grid}>
          {cells.map((day, i) => {
            if (day === null) return <View key={`blank-${i}`} style={cal.cell} />;
            const ymd = localYmd(new Date(view.y, view.m, day));
            const selected = ymd === value;
            const isToday = ymd === today;
            return (
              <View key={ymd} style={cal.cell}>
                <Pressable
                  onPress={() => pick(day)}
                  style={[cal.day, selected && cal.dayOn, isToday && !selected && cal.dayToday]}
                  accessibilityRole="button"
                  accessibilityLabel={`${day} ${MONTHS[view.m]} ${view.y}`}
                >
                  <T style={[cal.dayTxt, selected && cal.dayTxtOn, isToday && !selected && { color: app.coral }]}>{day}</T>
                </Pressable>
              </View>
            );
          })}
        </View>
      </ScrollView>
      <View style={cal.foot}>
        <Pressable
          onPress={() => { onSelect(today); onClose(); }}
          style={[cal.todayBtn, { flex: 1 }]}
          accessibilityLabel="Select today"
        >
          <Ionicons name="today-outline" size={15} color={app.coral} />
          <T style={cal.todayTxt}>Today · {fmtInvoiceDate(today)}</T>
        </Pressable>
      </View>
    </Sheet>
  );
}

/* ── Small display helpers ── */
export function fmtQty(n: number): string {
  const v = Number(n) || 0;
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 1000) / 1000);
}

export function inrSmart(n: number): string {
  return `₹${fmtMoneySmart(n)}`;
}

export function inr2(n: number): string {
  return `₹${fmtIndian(n, 2)}`;
}

export function fmtRate(n: number): string {
  const v = round2(Number(n) || 0);
  return fmtIndian(v, 2);
}

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "Today", "Yesterday", "Tomorrow" or weekday name for a Y-m-d date. */
export function relativeDay(ymd: string, base: string = todayYmd()): string {
  const diff = daysBetweenYmd(base, ymd);
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  if (diff === 1) return 'Tomorrow';
  const [y, m, d] = String(ymd).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return '';
  return WEEKDAY_NAMES[new Date(y, m - 1, d).getDay()] ?? '';
}

/* ── Indian GST state codes (place of supply) ── */
const GST_STATE_CODES: Array<[string, string]> = [
  ['jammu & kashmir', '01'], ['jammu and kashmir', '01'], ['himachal pradesh', '02'], ['punjab', '03'],
  ['chandigarh', '04'], ['uttarakhand', '05'], ['haryana', '06'], ['delhi', '07'], ['rajasthan', '08'],
  ['uttar pradesh', '09'], ['bihar', '10'], ['sikkim', '11'], ['arunachal pradesh', '12'], ['nagaland', '13'],
  ['manipur', '14'], ['mizoram', '15'], ['tripura', '16'], ['meghalaya', '17'], ['assam', '18'],
  ['west bengal', '19'], ['jharkhand', '20'], ['odisha', '21'], ['orissa', '21'], ['chhattisgarh', '22'],
  ['madhya pradesh', '23'], ['gujarat', '24'], ['dadra and nagar haveli', '26'], ['daman and diu', '25'],
  ['maharashtra', '27'], ['karnataka', '29'], ['goa', '30'], ['lakshadweep', '31'], ['kerala', '32'],
  ['tamil nadu', '33'], ['puducherry', '34'], ['pondicherry', '34'], ['andaman and nicobar islands', '35'],
  ['telangana', '36'], ['andhra pradesh', '37'], ['ladakh', '38'], ['other territory', '97'],
];

export function gstCodeForState(state?: string | null): string {
  const key = String(state ?? '').trim().toLowerCase();
  if (!key) return '';
  return GST_STATE_CODES.find(([name]) => name === key || key.includes(name) || name.includes(key))?.[1] ?? '';
}

/* ── Invoice number preview (mirrors server buildUniqueNumber) ── */
type PrefixLike = {
  Name?: string; IncludeFiscalYear?: number | string; FiscalYearFormat?: string;
  IncludeShortName?: number | string; ShortName?: string; Separator?: string;
  NumberPadding?: number | string; ComponentConfig?: unknown;
};

const flagOn = (v: unknown) => v === true || v === 1 || v === '1' || v === 'true';

function fiscalYearOf(ymd: string, format: string): string {
  const [year, month] = String(ymd || todayYmd()).slice(0, 10).split('-').map(Number);
  const start = month >= 4 ? year : year - 1;
  const pad2 = (n: number) => String(n % 100).padStart(2, '0');
  return format === 'LONG' ? `${start}-${start + 1}` : `${pad2(start)}-${pad2(start + 1)}`;
}

export function previewInvoiceNumber(prefix: PrefixLike | undefined | null, transNumber: number, ymd: string): string {
  if (!prefix) return '';
  const num = Math.max(1, Math.trunc(Number(transNumber) || 1));
  const padding = Number(prefix.NumberPadding ?? 1) || 1;
  const padded = padding > 1 ? String(num).padStart(padding, '0') : String(num);
  const sep = String(prefix.Separator ?? '-');
  const parts: string[] = [];
  const config = (() => {
    try {
      const raw = typeof prefix.ComponentConfig === 'string' ? JSON.parse(prefix.ComponentConfig) : prefix.ComponentConfig;
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, any>) : null;
    } catch { return null; }
  })();
  if (config?.order?.length) {
    const seps: string[] = config.seps ?? [];
    const active: Record<string, boolean> = config.active ?? {};
    const on: Record<string, boolean> = { prefix: true, number: true };
    const vals: Record<string, string> = {
      prefix: String(prefix.Name ?? '').toUpperCase(),
      shortname: String(config.shortname ?? prefix.ShortName ?? '').toUpperCase(),
      fiscal: fiscalYearOf(ymd, config.fiscalFmt ?? prefix.FiscalYearFormat ?? 'SHORT'),
      number: padded,
    };
    const entries = (config.order as string[])
      .map((key, index) => ({ key, index }))
      .filter(({ key }) => on[key] || active[key])
      .map(({ key, index }) => ({ value: vals[key] ?? '', index }))
      .filter(({ value }) => value !== '');
    return entries.map((p, i) => p.value + (i < entries.length - 1 ? (seps[p.index] ?? '-') : '')).join('');
  }
  parts.push(String(prefix.Name ?? '').toUpperCase());
  if (flagOn(prefix.IncludeShortName) && prefix.ShortName) parts.push(String(prefix.ShortName).toUpperCase());
  if (flagOn(prefix.IncludeFiscalYear)) parts.push(fiscalYearOf(ymd, String(prefix.FiscalYearFormat ?? 'SHORT')));
  parts.push(padded);
  return parts.join(sep);
}

/** Joins a customer's address into one compact line. */
export function addressLine(addr?: InvoiceAddressLike | null): string {
  if (!addr) return '';
  const city = String(addr.City ?? '').trim();
  const pin = String(addr.Pincode ?? '').trim();
  const cityPin = city && pin ? `${city} – ${pin}` : city || pin;
  return [addr.Line1, addr.Line2, cityPin].map((p) => String(p ?? '').trim()).filter(Boolean).join(', ');
}

export type InvoiceAddressLike = { Line1?: string | null; Line2?: string | null; Pincode?: string | null; City?: string | null; State?: string | null };

/** Payment mode chip label in the form (short, fits 4-5 chips). */
export function payChipLabel(name?: string | null): string {
  const n = String(name ?? '').trim();
  const low = n.toLowerCase();
  if (low === 'bank transfer' || low.includes('bank')) return 'Bank';
  if (low === 'credit card') return 'Card';
  if (low === 'debit card') return 'Debit';
  if (low.includes('neft') || low.includes('rtgs')) return 'NEFT';
  return n || 'Mode';
}

/* ── Generic option sheet ── */
export type SheetOption = { key: string; label: string; sub?: string; icon?: string };

export function OptionSheet({ visible, title, subtitle, options, selectedKey, onSelect, onClose }: {
  visible: boolean;
  title: string;
  subtitle?: string;
  options: SheetOption[];
  selectedKey: string;
  onSelect: (key: string) => void;
  onClose: () => void;
}) {
  return (
    <Sheet visible={visible} title={title} subtitle={subtitle} onClose={onClose}>
      <ScrollView style={{ maxHeight: 430 }} contentContainerStyle={{ paddingTop: 4, paddingBottom: 6, gap: 6 }} showsVerticalScrollIndicator={false}>
        {options.map((opt) => {
          const on = opt.key === selectedKey;
          return (
            <Pressable
              key={opt.key}
              onPress={() => { onSelect(opt.key); onClose(); }}
              style={({ pressed }) => [op.row, on && op.rowOn, pressed && { opacity: 0.75 }]}
              accessibilityRole="button"
              accessibilityLabel={opt.label}
            >
              {!!opt.icon && <Ionicons name={opt.icon as never} size={17} color={on ? app.coralDeep : app.ink3} />}
              <View style={{ flex: 1, minWidth: 0 }}>
                <T style={[op.label, on && { color: app.coralDeep }]} numberOfLines={1}>{opt.label}</T>
                {!!opt.sub && <T style={op.sub} numberOfLines={1}>{opt.sub}</T>}
              </View>
              <View style={[op.radio, on && op.radioOn]}>
                {on && <View style={op.radioDot} />}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </Sheet>
  );
}

/* ── Customer picker sheet (live search) ── */
export function CustomerPickerSheet({ visible, onClose, onSelect, session, selectedId, onClear }: {
  visible: boolean;
  onClose: () => void;
  onSelect: (c: InvoiceCustomer) => void;
  session: Session;
  selectedId?: number;
  onClear?: () => void;
}) {
  const [term, setTerm] = useState('');
  const [rows, setRows] = useState<InvoiceCustomer[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { if (visible) { setTerm(''); setRows([]); setError(''); } }, [visible]);
  useEffect(() => {
    if (!visible) return;
    let alive = true;
    const run = async () => {
      setLoading(true); setError('');
      try {
        const list = await searchInvoiceCustomers(session, term);
        if (alive) setRows(list);
      } catch (e: any) {
        if (alive) { setRows([]); setError(e?.message ?? 'Could not load customers.'); }
      } finally {
        if (alive) setLoading(false);
      }
    };
    const timer = setTimeout(run, term ? 280 : 0);
    return () => { alive = false; clearTimeout(timer); };
  }, [visible, term, session]);

  return (
    <Sheet visible={visible} title="Select customer" subtitle="Search by name, mobile, area or GSTIN" onClose={onClose}>
      <View style={pk.search}>
        <Ionicons name="search-outline" size={17} color={app.ink3} />
        <TextInput
          value={term}
          onChangeText={setTerm}
          placeholder="Search customers…"
          placeholderTextColor={app.ink3}
          style={pk.searchInput}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />
        {!!term && (
          <Pressable onPress={() => setTerm('')} hitSlop={10} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={17} color={app.ink4} />
          </Pressable>
        )}
      </View>
      <ScrollView style={{ maxHeight: 440, marginTop: 10 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 6 }}>
        {loading && rows.length === 0 && (
          <View style={pk.state}><BrandLoader message="Searching customers…" size={44} /></View>
        )}
        {!loading && !!error && <View style={pk.state}><T style={[pk.stateTxt, { color: app.red }]}>{error}</T></View>}
        {!loading && !error && rows.length === 0 && (
          <View style={pk.state}><Ionicons name="people-outline" size={22} color={app.ink4} /><T style={pk.stateTxt}>No customers found</T></View>
        )}
        {!!onClear && !error && (
          <Pressable
            onPress={onClear}
            style={({ pressed }) => [pk.pickRow, pressed && { opacity: 0.8 }]}
            accessibilityRole="button"
            accessibilityLabel="Show all customers"
          >
            <View style={[pk.pickAvatar, { backgroundColor: app.surfaceSunken }]}>
              <Ionicons name="people-outline" size={18} color={app.ink3} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T style={pk.pickName}>All customers</T>
              <T style={pk.pickSub}>Clear the customer filter</T>
            </View>
            <Ionicons name="close-circle-outline" size={18} color={app.ink4} />
          </Pressable>
        )}
        {rows.map((c) => {
          const on = selectedId === c.id;
          const tone = avatarTone(c.name);
          const sub = [c.area, c.mobile].filter(Boolean).join(' · ');
          return (
            <Pressable
              key={c.id}
              onPress={() => onSelect(c)}
              style={({ pressed }) => [pk.pickRow, on && pk.pickRowOn, pressed && { opacity: 0.8 }]}
              accessibilityRole="button"
              accessibilityLabel={c.name}
            >
              <View style={[pk.pickAvatar, { backgroundColor: on ? '#E2F0E8' : tone.bg }]}>
                <T style={[pk.pickAvatarTxt, { color: on ? '#134E34' : tone.fg }]}>{initialsOf(c.name)}</T>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T style={pk.pickName} numberOfLines={1}>{c.name}</T>
                <T style={pk.pickSub} numberOfLines={1}>
                  {c.gstin ? `GSTIN ${c.gstin}` : (sub || 'No GSTIN on file')}
                </T>
              </View>
              {on
                ? <Ionicons name="checkmark-circle" size={19} color="#1B6B46" />
                : Number(c.balance ?? 0) > 0
                  ? <T style={pk.balTxt}>₹{fmtMoneySmart(Number(c.balance))}</T>
                  : <Ionicons name="chevron-forward" size={16} color={app.ink4} />}
            </Pressable>
          );
        })}
      </ScrollView>
    </Sheet>
  );
}

/* ── Product picker sheet (live search) ── */
const ITEM_TONES: Tone[] = [
  { bg: app.coralTint, fg: app.coralDeep },
  { bg: app.violetTint, fg: app.violet },
  { bg: app.tealTint, fg: app.teal },
];

export function ProductPickerSheet({ visible, onClose, onSelect, session }: {
  visible: boolean;
  onClose: () => void;
  onSelect: (p: InvoiceProduct) => void;
  session: Session;
}) {
  const [term, setTerm] = useState('');
  const [rows, setRows] = useState<InvoiceProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { if (visible) { setTerm(''); setRows([]); setError(''); } }, [visible]);
  useEffect(() => {
    if (!visible) return;
    let alive = true;
    const run = async () => {
      setLoading(true); setError('');
      try {
        const list = await searchInvoiceProducts(session, term);
        if (alive) setRows(list);
      } catch (e: any) {
        if (alive) { setRows([]); setError(e?.message ?? 'Could not load products.'); }
      } finally {
        if (alive) setLoading(false);
      }
    };
    const timer = setTimeout(run, term ? 260 : 0);
    return () => { alive = false; clearTimeout(timer); };
  }, [visible, term, session]);

  return (
    <Sheet visible={visible} title="Add item" subtitle="Pick a product to add to this invoice" onClose={onClose}>
      <View style={pk.search}>
        <Ionicons name="search-outline" size={17} color={app.ink3} />
        <TextInput
          value={term}
          onChangeText={setTerm}
          placeholder="Search product or part number…"
          placeholderTextColor={app.ink3}
          style={pk.searchInput}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />
        {!!term && (
          <Pressable onPress={() => setTerm('')} hitSlop={10} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={17} color={app.ink4} />
          </Pressable>
        )}
      </View>
      <ScrollView style={{ maxHeight: 450, marginTop: 10 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 6 }}>
        {loading && rows.length === 0 && (
          <View style={pk.state}><BrandLoader message="Searching products…" size={44} /></View>
        )}
        {!loading && !!error && <View style={pk.state}><T style={[pk.stateTxt, { color: app.red }]}>{error}</T></View>}
        {!loading && !error && rows.length === 0 && (
          <View style={pk.state}><Ionicons name="cube-outline" size={22} color={app.ink4} /><T style={pk.stateTxt}>No products found</T></View>
        )}
        {rows.map((p, i) => {
          const tone = ITEM_TONES[i % ITEM_TONES.length];
          const avail = Number(p.availableQuantity ?? 0);
          return (
            <Pressable
              key={p.id}
              onPress={() => onSelect(p)}
              style={({ pressed }) => [pk.pickRow, pressed && { opacity: 0.8 }]}
              accessibilityRole="button"
              accessibilityLabel={p.itemName}
            >
              <View style={[pk.pickItemIc, { backgroundColor: tone.bg }]}>
                <Ionicons name="cube-outline" size={18} color={tone.fg} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T style={pk.pickName} numberOfLines={1}>{p.itemName}</T>
                <T style={pk.pickSub} numberOfLines={1}>
                  {[p.categoryName || 'Item', `${fmtQty(avail)} ${p.primaryUnit || ''} in stock`, `GST ${fmtQty(p.taxPercent)}%`].join(' · ')}
                </T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T style={pk.pickPrice}>₹{fmtRate(p.unitPrice)}</T>
                <T style={pk.pickSub}>per {p.primaryUnit || 'unit'}</T>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </Sheet>
  );
}

const op = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 12,
    borderRadius: 15, backgroundColor: app.surface, borderWidth: 1, borderColor: 'rgba(238,232,223,0.8)',
  },
  rowOn: { backgroundColor: app.coralTint, borderColor: 'rgba(232,80,58,0.25)' },
  label: { fontSize: 13.5, fontFamily: font.semi, color: app.ink },
  sub: { fontSize: 11, fontFamily: font.med, color: app.ink4, marginTop: 1 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: app.line, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: app.coral },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: app.coral },
});

const pk = StyleSheet.create({
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999,
    paddingHorizontal: 9, paddingVertical: 4, alignSelf: 'flex-start',
  },
  pillCompact: { paddingHorizontal: 7, paddingVertical: 2 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  txt: { fontSize: 10.5, fontFamily: font.bold, letterSpacing: 0.1 },
  search: {
    height: 46, borderRadius: 14, backgroundColor: app.surfaceSunken,
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12,
  },
  searchInput: { flex: 1, fontSize: 13.5, fontFamily: font.med, color: app.ink, padding: 0, height: '100%' },
  state: { alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 26 },
  stateTxt: { fontSize: 12.5, fontFamily: font.med, color: app.ink3 },
  pickRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: app.surface, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(238,232,223,0.8)',
    paddingVertical: 10, paddingHorizontal: 11, ...app.card,
  },
  pickRowOn: { backgroundColor: app.coralTint, borderColor: 'rgba(232,80,58,0.28)' },
  pickAvatar: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  pickAvatarTxt: { fontSize: 12.5, fontFamily: font.bold, letterSpacing: 0.2 },
  pickItemIc: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  pickName: { fontSize: 13.5, fontFamily: font.bold, color: app.ink, letterSpacing: -0.1 },
  pickSub: { fontSize: 10.5, fontFamily: font.med, color: app.ink4, marginTop: 2 },
  pickPrice: { fontSize: 12.5, fontFamily: font.bold, color: app.ink },
  balTxt: { fontSize: 11, fontFamily: font.bold, color: app.ink3 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 12,
    borderRadius: 15, backgroundColor: app.surface, borderWidth: 1, borderColor: 'rgba(238,232,223,0.8)',
  },
  rowOn: { backgroundColor: app.coralTint, borderColor: 'rgba(232,80,58,0.25)' },
  label: { fontSize: 13.5, fontFamily: font.semi, color: app.ink },
  sub: { fontSize: 11, fontFamily: font.med, color: app.ink4, marginTop: 1 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: app.line, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: app.coral },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: app.coral },
});

const sh = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(17, 29, 23, 0.36)',
  },
  sheet: {
    backgroundColor: '#FAF9F6',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
    shadowColor: '#111D17',
    shadowOpacity: 0.14,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -6 },
    elevation: 18,
  },
  headBand: {
    backgroundColor: '#EEF4F0',
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 13,
    borderBottomWidth: 1,
    borderBottomColor: '#D7E3DB',
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 4,
    backgroundColor: '#B9CBC0',
    marginBottom: 11,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontFamily: font.serif, fontSize: 24, color: '#183024', letterSpacing: -0.3, lineHeight: 28 },
  sub: { fontSize: 11.5, color: '#586E62', fontFamily: font.med, marginTop: 1 },
  close: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D7E3DB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    /* Gives up height first, so the header and footer stay visible */
    flexShrink: 1,
    backgroundColor: '#FAF9F6',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 18,
  },
  footBand: {
    backgroundColor: '#EEF4F0',
    borderTopWidth: 1,
    borderTopColor: '#D7E3DB',
    paddingHorizontal: FOOT.padX, paddingTop: FOOT.padTop, paddingBottom: FOOT.padBottom,
  },
});

const cal = StyleSheet.create({
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2, marginBottom: 8 },
  navBtn: {
    width: 36, height: 36, borderRadius: 12, backgroundColor: app.surfaceSunken,
    alignItems: 'center', justifyContent: 'center',
  },
  monthLabel: { fontSize: 15, fontFamily: font.bold, color: app.ink },
  weekRow: { flexDirection: 'row', paddingBottom: 4 },
  weekday: { width: '14.285%', textAlign: 'center', fontSize: 10, fontFamily: font.bold, color: app.ink4, letterSpacing: 0.5 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '14.285%', alignItems: 'center', paddingVertical: 3 },
  day: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  dayOn: { backgroundColor: app.coral },
  dayToday: { backgroundColor: app.coralTint },
  dayTxt: { fontSize: 13.5, fontFamily: font.semi, color: app.ink2 },
  dayTxtOn: { color: '#fff', fontFamily: font.bold },
  foot: { flexDirection: 'row', marginTop: 10 },
  todayBtn: {
    height: 42, borderRadius: 14, backgroundColor: app.coralTint,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  todayTxt: { fontSize: 12.5, fontFamily: font.bold, color: app.coralDeep },
});
