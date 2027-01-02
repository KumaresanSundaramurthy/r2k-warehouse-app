/**
 * Mobile-first Customer Profile Tabs (`Transactions` & `Statement`).
 *
 * Designed specifically for phones — NOT copied from desktop HTML tables:
 * - Transactions: filterable pill strip + tappable 2-line activity cards
 * - Statement: passbook ledger timeline with date preset pills + running balance
 */
import React, { useMemo, useState } from 'react';
import { Alert, Share, StyleSheet,
} from 'react-native';

import { fmtIndian, font, lux, luxShadow } from '@/lib/appTheme';
import { BrandLoader } from '@/lib/BrandLoader';
import { DatePreset, fmtDate, presetDates } from '@/lib/datePresets';
import { saveTextFile } from '@/lib/exportClient';
import { statusPillTone } from '@/lib/ModuleUI';
import { T } from '@/lib/T';
import { Ionicons, Pressable, ScrollView, View } from '@/lib/ThemeUI';

/* ── Module route & icon map for customer transactions ── */
const MOD_META: Record<number, { icon: string; bg: string; fg: string; routePrefix: string; short: string }> = {
  103: { icon: 'receipt-outline', bg: lux.sageTint, fg: lux.emerald, routePrefix: '/modules/invoices', short: 'Invoices' },
  102: { icon: 'bag-check-outline', bg: lux.slateTint, fg: lux.slate, routePrefix: '/modules/sales-orders', short: 'Orders' },
  101: { icon: 'clipboard-outline', bg: lux.amberTint, fg: lux.amber, routePrefix: '/modules/quotations', short: 'Quotes' },
  112: { icon: 'car-outline', bg: lux.tealTint, fg: lux.teal, routePrefix: '/modules/delivery-challan', short: 'Challans' },
  106: { icon: 'return-down-back-outline', bg: lux.redTint, fg: lux.red, routePrefix: '/modules/sales-return', short: 'Returns' },
  113: { icon: 'reader-outline', bg: lux.violetTint, fg: lux.violet, routePrefix: '/modules/proforma', short: 'Proforma' },
  105: { icon: 'cart-outline', bg: lux.violetTint, fg: lux.violet, routePrefix: '/modules/purchase', short: 'Purchases' },
  104: { icon: 'basket-outline', bg: lux.slateTint, fg: lux.slate, routePrefix: '/modules/purchase-orders', short: 'POs' },
  108: { icon: 'return-up-back-outline', bg: lux.redTint, fg: lux.red, routePrefix: '/modules/purchase-return', short: 'Returns' },
  109: { icon: 'document-text-outline', bg: lux.amberTint, fg: lux.amber, routePrefix: '', short: 'Debit Notes' },
};

export type TxSection = {
  module: { uid: number; label: string; icon?: string };
  rows: Array<Record<string, any>>;
};

/* ── 1. Transactions Tab ── */
export function CustomerTransactionsTab({
  sections,
  loading,
  error,
  dateFmt,
  onRetry,
  onOpenTx,
}: {
  sections: TxSection[];
  loading: boolean;
  error: string;
  dateFmt: string;
  onRetry: () => void;
  onOpenTx: (route: string) => void;
}) {
  const [selectedMod, setSelectedMod] = useState<number>(0); // 0 = All

  const flatRows = useMemo(() => {
    const all: Array<{ modUID: number; modLabel: string; row: Record<string, any> }> = [];
    for (const s of sections) {
      const uid = Number(s.module?.uid ?? 0);
      for (const r of s.rows ?? []) all.push({ modUID: uid, modLabel: s.module?.label ?? 'Doc', row: r });
    }
    return all.sort((a, b) => Number(b.row.TransUID ?? 0) - Number(a.row.TransUID ?? 0));
  }, [sections]);

  const filtered = useMemo(
    () => (selectedMod === 0 ? flatRows : flatRows.filter((x) => x.modUID === selectedMod)),
    [flatRows, selectedMod],
  );

  if (loading) {
    return (
      <View style={st.center}>
        <BrandLoader message="Loading transactions…" size={44} />
      </View>
    );
  }
  if (error) {
    return (
      <View style={st.center}>
        <Ionicons name="cloud-offline-outline" size={26} color={lux.red} />
        <T style={st.errTxt}>{error}</T>
        <Pressable onPress={onRetry} style={st.retryBtn}><T style={st.retryTxt}>Retry</T></Pressable>
      </View>
    );
  }

  return (
    <View style={st.tabWrap}>
      {/* Horizontal category chips with live counts */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chipScroll}>
        <Pressable onPress={() => setSelectedMod(0)} style={[st.chip, selectedMod === 0 && st.chipOn]}>
          <T style={[st.chipTxt, selectedMod === 0 && st.chipTxtOn]}>All ({flatRows.length})</T>
        </Pressable>
        {sections.map((s) => {
          const uid = Number(s.module?.uid ?? 0);
          const count = s.rows?.length ?? 0;
          const short = MOD_META[uid]?.short ?? s.module?.label ?? 'Doc';
          const active = selectedMod === uid;
          return (
            <Pressable key={uid} onPress={() => setSelectedMod(uid)} style={[st.chip, active && st.chipOn]}>
              <T style={[st.chipTxt, active && st.chipTxtOn]}>{`${short} (${count})`}</T>
            </Pressable>
          );
        })}
      </ScrollView>

      {filtered.length === 0 ? (
        <View style={st.emptyCard}>
          <Ionicons name="receipt-outline" size={24} color={lux.inkFaint} />
          <T style={st.emptyTitle}>No transactions yet</T>
          <T style={st.emptySub}>Recent bills, orders & quotes for this customer appear here.</T>
        </View>
      ) : (
        <View style={st.listGap}>
          {filtered.map((item, idx) => {
            const meta = MOD_META[item.modUID] ?? { icon: 'document-text-outline', bg: lux.surfaceSoft, fg: lux.inkMuted, routePrefix: '', short: item.modLabel };
            const r = item.row;
            const status = String(r.DocStatus ?? 'Draft');
            const tone = statusPillTone(status);
            const net = Number(r.NetAmount ?? 0);
            const bal = Number(r.BalanceAmount ?? 0);
            const uid = Number(r.TransUID ?? 0);
            const canOpen = !!meta.routePrefix && uid > 0;
            return (
              <Pressable
                key={`${item.modUID}-${uid}-${idx}`}
                disabled={!canOpen}
                onPress={() => onOpenTx(`${meta.routePrefix}/${uid}`)}
                style={({ pressed }) => [st.txCard, pressed && canOpen && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}
              >
                <View style={[st.txIcon, { backgroundColor: meta.bg }]}>
                  <Ionicons name={meta.icon as never} size={18} color={meta.fg} />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                  <View style={st.txTopRow}>
                    <T style={st.txRef} numberOfLines={1}>{String(r.TransNo ?? `#${uid}`)}</T>
                    <T style={st.txAmt}>₹{fmtIndian(net)}</T>
                  </View>
                  <View style={st.txTopRow}>
                    <T style={st.txMeta} numberOfLines={1}>
                      {meta.short} · {r.DocDate ? fmtDate(String(r.DocDate).slice(0, 10), dateFmt) : '—'}
                    </T>
                    <View style={st.txRightBadges}>
                      {bal > 0.01 && (item.modUID === 103 || item.modUID === 105) && (
                        <T style={st.dueTxt}>Due ₹{fmtIndian(bal)}</T>
                      )}
                      <View style={[st.statusPill, { backgroundColor: tone.bg }]}>
                        <T style={[st.statusTxt, { color: tone.fg }]}>{status}</T>
                      </View>
                    </View>
                  </View>
                </View>
                {canOpen && <Ionicons name="chevron-forward" size={14} color={lux.inkFaint} />}
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

/* ── 2. Statement Tab (Mobile Passbook Ledger) ── */
const STMT_PRESETS: Array<{ key: DatePreset; label: string }> = [
  { key: 'this_month', label: 'This Mo' },
  { key: 'previous_month', label: 'Last Mo' },
  { key: 'current_fy', label: 'Cur FY' },
  { key: 'this_year', label: 'Year' },
];

export type StatementPayload = {
  Statement?: Array<Record<string, any>>;
  OpeningBal?: Record<string, any> | null;
  FromDate?: string;
  ToDate?: string;
  OrgInfo?: Record<string, any> | null;
  Cust?: Record<string, any> | null;
};

export function CustomerStatementTab({
  data,
  customerName = 'Customer',
  preset,
  loading,
  error,
  dateFmt,
  onSelectPreset,
  onRetry,
}: {
  data: StatementPayload | null;
  customerName?: string;
  preset: DatePreset;
  loading: boolean;
  error: string;
  dateFmt: string;
  onSelectPreset: (p: DatePreset, from: string, to: string) => void;
  onRetry: () => void;
}) {
  const [downloading, setDownloading] = useState(false);
  const computed = useMemo(() => {
    const op = data?.OpeningBal;
    const opAmt = Number(op?.OpeningBalance ?? 0);
    const opType = String(op?.OpeningBalType ?? 'Debit');
    const signedOpening = opType === 'Credit' ? -opAmt : opAmt;

    let running = signedOpening;
    let totalDebit = 0;
    let totalCredit = 0;

    const entries: Array<Record<string, any> & { debit: number; credit: number; running: number }> = (data?.Statement ?? []).map((row) => {
      const debit = Number(row.Debit ?? 0);
      const credit = Number(row.Credit ?? 0);
      totalDebit += debit;
      totalCredit += credit;
      running += debit - credit;
      return {
        ...row,
        debit,
        credit,
        running,
      };
    });

    return {
      signedOpening,
      totalDebit,
      totalCredit,
      closing: running,
      entries,
    };
  }, [data]);

  const fmtBal = (v: number) => `₹${fmtIndian(Math.abs(v))} ${v < -0.01 ? 'Cr' : v > 0.01 ? 'Dr' : ''}`.trim();

  const csvCell = (val: unknown) => {
    const s = String(val ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const handleDownloadCsv = async () => {
    if (!data || downloading) return;
    setDownloading(true);
    try {
      const orgName = String(data.OrgInfo?.Name ?? 'R2K One').trim();
      const fromLabel = data.FromDate ? fmtDate(data.FromDate, dateFmt) : '';
      const toLabel = data.ToDate ? fmtDate(data.ToDate, dateFmt) : '';
      const lines: string[] = [
        csvCell(orgName),
        csvCell(`Account Statement — ${customerName}`),
        csvCell(`Period: ${fromLabel} to ${toLabel}`),
        '',
        ['Date', 'Type', 'Ref No', 'Status', 'Debit', 'Credit', 'Balance'].map(csvCell).join(','),
        ['', 'Opening Balance', '', '', '', '', fmtBal(computed.signedOpening)].map(csvCell).join(','),
      ];
      for (const e of computed.entries) {
        lines.push([
          e.TxDate ? fmtDate(String(e.TxDate).slice(0, 10), dateFmt) : '',
          String(e.TxType ?? ''),
          String(e.RefNo ?? ''),
          String(e.DocStatus ?? ''),
          e.debit > 0 ? e.debit.toFixed(2) : '',
          e.credit > 0 ? e.credit.toFixed(2) : '',
          fmtBal(e.running),
        ].map(csvCell).join(','));
      }
      lines.push(['', 'Totals / Closing', '', '', computed.totalDebit.toFixed(2), computed.totalCredit.toFixed(2), fmtBal(computed.closing)].map(csvCell).join(','));

      const safeCust = customerName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Customer';
      await saveTextFile({
        fileName: `${safeCust}_Statement.csv`,
        mime: 'text/csv',
        content: `\uFEFF${lines.join('\n')}\n`,
      });
    } catch (e: any) {
      Alert.alert('Download failed', e?.message ?? 'Could not save statement CSV.');
    } finally {
      setDownloading(false);
    }
  };

  const handleShareSummary = async () => {
    if (!data) return;
    const orgName = String(data.OrgInfo?.Name ?? 'R2K One').trim();
    const fromLabel = data.FromDate ? fmtDate(data.FromDate, dateFmt) : '';
    const toLabel = data.ToDate ? fmtDate(data.ToDate, dateFmt) : '';
    const summaryLines = [
      `*${orgName}*`,
      `Statement for *${customerName}*`,
      `Period: ${fromLabel} – ${toLabel}`,
      '',
      `Opening: ${fmtBal(computed.signedOpening)}`,
      `Billed (Dr): ₹${fmtIndian(computed.totalDebit)}`,
      `Received (Cr): ₹${fmtIndian(computed.totalCredit)}`,
      `*Closing Balance: ${fmtBal(computed.closing)}*`,
    ];
    if (computed.entries.length > 0) {
      summaryLines.push('', 'Entries:');
      for (const e of computed.entries.slice(-10)) {
        const dt = e.TxDate ? fmtDate(String(e.TxDate).slice(0, 10), dateFmt) : '';
        const amt = e.debit > 0 ? `+₹${fmtIndian(e.debit)}` : `−₹${fmtIndian(e.credit)}`;
        summaryLines.push(`• ${dt} · ${e.TxType}${e.RefNo ? ` ${e.RefNo}` : ''}: ${amt}`);
      }
      if (computed.entries.length > 10) summaryLines.push(`…and ${computed.entries.length - 10} earlier entries`);
    }
    await Share.share({ message: summaryLines.join('\n'), title: `${customerName} Statement` }).catch(() => {});
  };

  return (
    <View style={st.tabWrap}>
      {/* Quick Range Pills */}
      <View style={st.presetRow}>
        {STMT_PRESETS.map((p) => {
          const on = preset === p.key;
          return (
            <Pressable
              key={p.key}
              onPress={() => {
                const range = presetDates(p.key);
                onSelectPreset(p.key, range.DateFrom ?? '', range.DateTo ?? '');
              }}
              style={[st.presetPill, on && st.presetPillOn]}
            >
              <T style={[st.presetTxt, on && st.presetTxtOn]}>{p.label}</T>
            </Pressable>
          );
        })}
      </View>

      {!!data?.FromDate && !!data?.ToDate && (
        <View style={st.rangeActionBar}>
          <View style={st.rangeLeft}>
            <Ionicons name="calendar-outline" size={13} color={lux.inkMuted} />
            <T style={st.rangeCaption} numberOfLines={1}>
              {fmtDate(data.FromDate, dateFmt)} → {fmtDate(data.ToDate, dateFmt)}
            </T>
          </View>
          <View style={st.stmtActions}>
            <Pressable
              onPress={handleShareSummary}
              disabled={loading}
              style={({ pressed }) => [st.stmtActBtn, pressed && { opacity: 0.78 }]}
              accessibilityRole="button"
              accessibilityLabel="Share statement summary"
            >
              <Ionicons name="share-social-outline" size={13} color={lux.emeraldDeep} />
              <T style={st.stmtActTxt}>Share</T>
            </Pressable>
            <Pressable
              onPress={handleDownloadCsv}
              disabled={loading || downloading}
              style={({ pressed }) => [st.stmtActBtn, st.stmtActBtnPrimary, pressed && { opacity: 0.85 }]}
              accessibilityRole="button"
              accessibilityLabel="Download statement CSV"
            >
              <Ionicons name="download-outline" size={13} color="#FFFFFF" />
              <T style={st.stmtActTxtPrimary}>{downloading ? 'Saving…' : 'CSV'}</T>
            </Pressable>
          </View>
        </View>
      )}

      {loading ? (
        <View style={st.center}>
          <BrandLoader message="Loading statement…" size={44} />
        </View>
      ) : error ? (
        <View style={st.center}>
          <Ionicons name="cloud-offline-outline" size={26} color={lux.red} />
          <T style={st.errTxt}>{error}</T>
          <Pressable onPress={onRetry} style={st.retryBtn}><T style={st.retryTxt}>Retry</T></Pressable>
        </View>
      ) : (
        <>
          {/* Compact Passbook Summary Card */}
          <View style={st.summaryCard}>
            <View style={st.summaryTop}>
              <View style={st.sumCell}>
                <T style={st.sumLbl}>OPENING</T>
                <T style={st.sumVal} numberOfLines={1}>{fmtBal(computed.signedOpening)}</T>
              </View>
              <View style={st.sumDividerV} />
              <View style={st.sumCell}>
                <T style={st.sumLbl}>BILLED (DR)</T>
                <T style={[st.sumVal, { color: lux.amber }]} numberOfLines={1}>₹{fmtIndian(computed.totalDebit)}</T>
              </View>
              <View style={st.sumDividerV} />
              <View style={st.sumCell}>
                <T style={st.sumLbl}>RECEIVED (CR)</T>
                <T style={[st.sumVal, { color: lux.emerald }]} numberOfLines={1}>₹{fmtIndian(computed.totalCredit)}</T>
              </View>
            </View>
            <View style={st.closingStrip}>
              <T style={st.closingLbl}>Closing Balance</T>
              <T style={[st.closingVal, { color: computed.closing > 0.01 ? lux.amber : lux.emeraldDeep }]}>
                {fmtBal(computed.closing)}
              </T>
            </View>
          </View>

          {/* Vertical Passbook Timeline Rows */}
          {computed.entries.length === 0 ? (
            <View style={st.emptyCard}>
              <Ionicons name="document-text-outline" size={24} color={lux.inkFaint} />
              <T style={st.emptyTitle}>No entries in this period</T>
              <T style={st.emptySub}>Try selecting Cur FY or Year above.</T>
            </View>
          ) : (
            <View style={st.ledgerCard}>
              {computed.entries.map((entry, i) => {
                const txType = String(entry.TxType ?? 'Entry');
                const isDebit = entry.debit > 0;
                const dotColor = txType === 'Invoice' ? lux.amber : txType === 'Receipt' ? lux.emerald : lux.slate;
                return (
                  <View key={`${txType}-${i}-${entry.RefNo ?? ''}`} style={[st.ledgerRow, i > 0 && st.ledgerDivided]}>
                    <View style={[st.ledgerDot, { backgroundColor: dotColor }]} />
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <T style={st.ledgerTitle} numberOfLines={1}>
                        {txType}{entry.RefNo ? ` · ${entry.RefNo}` : ''}
                      </T>
                      <T style={st.ledgerMeta}>
                        {entry.TxDate ? fmtDate(String(entry.TxDate).slice(0, 10), dateFmt) : '—'}
                        {entry.DocStatus ? ` · ${entry.DocStatus}` : ''}
                      </T>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 2 }}>
                      <T style={[st.ledgerAmt, { color: isDebit ? lux.amber : lux.emerald }]}>
                        {isDebit ? `+₹${fmtIndian(entry.debit)}` : `−₹${fmtIndian(entry.credit)}`}
                      </T>
                      <T style={st.ledgerRun}>Bal {fmtBal(entry.running)}</T>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  tabWrap: { gap: 11 },
  center: { paddingVertical: 44, alignItems: 'center', justifyContent: 'center', gap: 10 },
  errTxt: { fontFamily: font.med, fontSize: 12.5, color: lux.red, textAlign: 'center' },
  retryBtn: { paddingHorizontal: 18, paddingVertical: 8, borderRadius: 10, backgroundColor: lux.emerald },
  retryTxt: { fontFamily: font.bold, fontSize: 12.5, color: '#FFFFFF' },

  chipScroll: { gap: 7, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: lux.white,
    borderWidth: 1,
    borderColor: lux.line,
  },
  chipOn: { backgroundColor: lux.emerald, borderColor: lux.emerald },
  chipTxt: { fontFamily: font.semi, fontSize: 11.5, color: lux.inkSoft },
  chipTxtOn: { color: '#FFFFFF' },

  listGap: { gap: 8 },
  txCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: lux.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: lux.line,
    paddingHorizontal: 11,
    paddingVertical: 10,
    ...luxShadow,
  },
  txIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  txTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  txRef: { flex: 1, fontFamily: font.bold, fontSize: 13, color: lux.ink },
  txAmt: { fontFamily: font.bold, fontSize: 13, color: lux.ink },
  txMeta: { flex: 1, fontFamily: font.med, fontSize: 11, color: lux.inkMuted },
  txRightBadges: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dueTxt: { fontFamily: font.semi, fontSize: 10, color: lux.amber },
  statusPill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  statusTxt: { fontFamily: font.bold, fontSize: 9.5 },

  presetRow: { flexDirection: 'row', gap: 7 },
  presetPill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: lux.white,
    borderWidth: 1,
    borderColor: lux.line,
  },
  presetPillOn: { backgroundColor: lux.emerald, borderColor: lux.emerald },
  presetTxt: { fontFamily: font.semi, fontSize: 11.5, color: lux.inkSoft },
  presetTxtOn: { color: '#FFFFFF' },
  rangeActionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: -2,
  },
  rangeLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 0 },
  rangeCaption: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted },
  stmtActions: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  stmtActBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: lux.white,
    borderWidth: 1,
    borderColor: '#C6D4CB',
  },
  stmtActBtnPrimary: { backgroundColor: lux.emerald, borderColor: lux.emerald },
  stmtActTxt: { fontFamily: font.semi, fontSize: 10.5, color: lux.emeraldDeep },
  stmtActTxtPrimary: { fontFamily: font.semi, fontSize: 10.5, color: '#FFFFFF' },

  summaryCard: {
    backgroundColor: lux.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: lux.line,
    overflow: 'hidden',
    ...luxShadow,
  },
  summaryTop: { flexDirection: 'row', paddingVertical: 11, paddingHorizontal: 8 },
  sumCell: { flex: 1, alignItems: 'center', gap: 3, minWidth: 0 },
  sumDividerV: { width: 1, backgroundColor: '#EDF1EE' },
  sumLbl: { fontFamily: font.semi, fontSize: 9, letterSpacing: 0.5, color: lux.inkFaint },
  sumVal: { fontFamily: font.bold, fontSize: 12, color: lux.ink },
  closingStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: lux.sageBand,
    borderTopWidth: 1,
    borderTopColor: '#E1EAE3',
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  closingLbl: { fontFamily: font.semi, fontSize: 11.5, color: lux.inkSoft },
  closingVal: { fontFamily: font.serif, fontSize: 19, lineHeight: 22 },

  ledgerCard: {
    backgroundColor: lux.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: lux.line,
    paddingHorizontal: 12,
    ...luxShadow,
  },
  ledgerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11 },
  ledgerDivided: { borderTopWidth: 1, borderTopColor: '#F0F3F0' },
  ledgerDot: { width: 8, height: 8, borderRadius: 4, flexShrink: 0 },
  ledgerTitle: { fontFamily: font.bold, fontSize: 12.5, color: lux.ink },
  ledgerMeta: { fontFamily: font.med, fontSize: 10.5, color: lux.inkMuted },
  ledgerAmt: { fontFamily: font.bold, fontSize: 12.5 },
  ledgerRun: { fontFamily: font.med, fontSize: 10, color: lux.inkFaint },

  emptyCard: {
    backgroundColor: lux.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: lux.line,
    paddingVertical: 28,
    paddingHorizontal: 18,
    alignItems: 'center',
    gap: 5,
  },
  emptyTitle: { fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  emptySub: { fontFamily: font.med, fontSize: 11.5, color: lux.inkMuted, textAlign: 'center' },
});
