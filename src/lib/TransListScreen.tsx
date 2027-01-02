/**
 * Shared quiet-luxury list screen for transaction modules
 * (Quotations, Sales Orders, Purchase Orders, Purchase, Proforma,
 *  Delivery Challan, Sales Return, Purchase Return).
 *
 * Composes single-source-of-truth components from `@/lib/ModuleUI` and
 * centralized design tokens from `@/lib/appTheme`.
 */
import { Stack, router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, RefreshControl, StyleSheet,
} from 'react-native';

import {
  InvoiceSummaryStat, TransFilter, TransRow, getTransPage,
} from '@/lib/api';
import { fmtIndian, font, lux, luxShadow } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { DatePreset, PRESET_GROUPS, PRESET_MAP, fmtDate, presetDates } from '@/lib/datePresets';
import { OptionSheet, SheetOption, avatarTone, fmtInvoiceDay, initialsOf } from '@/lib/invoiceKit';
import {
  ActiveFilterBar, ActiveFilterPill, FilterPill, FilterSectionLabel, FilterSheet,
  ModuleEmptyState, ModuleHeader, SearchFilterRow, StatsRibbon, countAmtRibbonItem,
  moduleStyles as ms, statusPillTone,
} from '@/lib/ModuleUI';
import { BrandLoader } from '@/lib/BrandLoader';
import { ExportFormat, ExportSheet, exportListData } from '@/lib/exportClient';
import { T } from '@/lib/T';
import { useModuleAccess } from '@/lib/useModuleAccess';
import { FlatList, Ionicons, KEEP_DARK, KEEP_GOLD, Pressable, View } from '@/lib/ThemeUI';

type StatusTab = 'All' | 'Pending' | 'Paid' | 'Drafts' | 'Cancelled';

const TAB_TO_API_STATUS: Record<StatusTab, string | undefined> = {
  All: undefined,
  Pending: 'Open',
  Paid: 'Paid',
  Drafts: 'Draft',
  Cancelled: 'Cancelled',
};

const DATE_OPTIONS: SheetOption[] = PRESET_GROUPS
  .filter((g) => g.items.some((p) => p.key !== 'custom'))
  .flatMap((g) =>
    g.items
      .filter((p) => p.key !== 'custom')
      .map((p) => ({ key: p.key, label: p.label, sub: g.section })),
  );

const QUICK_DATES: DatePreset[] = ['this_month', 'previous_month', 'last_30_days', 'current_fy', 'this_year'];
const DEFAULT_PRESET: DatePreset = 'current_fy';
const ROW_LIMIT = 25;

function paymentLabel(item: TransRow): string {
  const s = (item.Status || '').trim();
  if (s === 'Cancelled' || s === 'Draft' || s === 'Rejected') return s;
  const paid = Number(item.PaidAmount ?? 0);
  const net = Number(item.NetAmount ?? 0);
  if (net > 0) {
    if (paid >= net - 0.01) return 'Paid';
    if (paid > 0.01) return 'Partial';
    return s === 'Closed' ? 'Paid' : 'Pending';
  }
  if (s === 'Closed') return 'Paid';
  if (s === 'Partial') return 'Partial';
  if (s === 'Open' || s === 'Issued') return 'Pending';
  return s || 'Draft';
}

const DETAIL_ROUTES: Record<number, string> = {
  101: '/modules/quotations',
  102: '/modules/sales-orders',
  104: '/modules/purchase-orders',
  105: '/modules/purchase',
  106: '/modules/sales-return',
  108: '/modules/purchase-return',
  112: '/modules/delivery-challan',
  113: '/modules/proforma',
};

const CREATE_ROUTES: Record<number, string> = {
  101: '/modules/quotations/new',
  105: '/modules/purchase/new',
};

export type TransListConfig = {
  moduleUID: number;
  title: string;
  icon: string;
  accent: string;
  accentTint: string;
  searchPlaceholder: string;
  emptyText: string;
};

/**
 * Reusable quiet-luxury paginated transaction list screen.
 * @param config - module-specific configuration (moduleUID, title, labels)
 */
export default function TransListScreen({ config }: { config: TransListConfig }) {
  const { session } = useAuth();
  const access = useModuleAccess(session, config.moduleUID);
  const canCreate = access.canAction('create');
  const canExport = access.canAction('export');
  const createRoute = CREATE_ROUTES[config.moduleUID];
  const dateFmt = session?.GenSettings?.ListDateFormat ?? 'd M Y';
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);

  const [tab, setTab] = useState<StatusTab>('All');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [preset, setPreset] = useState<DatePreset>(DEFAULT_PRESET);

  const [filterOpen, setFilterOpen] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [draftTab, setDraftTab] = useState<StatusTab>('All');
  const [draftPreset, setDraftPreset] = useState<DatePreset>(DEFAULT_PRESET);

  const [rows, setRows] = useState<TransRow[]>([]);
  const [stats, setStats] = useState<Record<string, InvoiceSummaryStat>>({});
  const [statsLoaded, setStatsLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [pageNo, setPageNo] = useState(1);
  const [total, setTotal] = useState(0);
  const reqId = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const fetchPage = useCallback(async (pg: number, replace: boolean) => {
    if (!session) return;
    const id = ++reqId.current;
    if (replace) { setLoading(true); setError(''); } else setLoadingMore(true);
    try {
      const { DateFrom, DateTo } = presetDates(preset);
      const apiStatus = TAB_TO_API_STATUS[tab];
      const filter: TransFilter = {
        ...(debounced ? { Name: debounced } : {}),
        ...(apiStatus ? { Status: apiStatus } : {}),
        ...(DateFrom ? { DateFrom } : {}),
        ...(DateTo ? { DateTo } : {}),
      };
      const res = await getTransPage(session, config.moduleUID, pg, filter, ROW_LIMIT);
      if (id !== reqId.current) return;
      setRows((prev) => (replace ? res.rows : [...prev, ...res.rows]));
      setTotal(res.total);
      setPageNo(res.pageNo);
      if (res.summaryStats && Object.keys(res.summaryStats).length > 0) setStats(res.summaryStats);
      setStatsLoaded(true);
    } catch (e: any) {
      if (id !== reqId.current) return;
      if (replace) setError(e?.message ?? `Failed to load ${config.title.toLowerCase()}.`);
    } finally {
      if (id === reqId.current) {
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    }
  }, [session, debounced, preset, tab, config.moduleUID, config.title]);

  useEffect(() => { fetchPage(1, true); }, [fetchPage]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchPage(1, true);
  }, [fetchPage]);

  const onEndReached = useCallback(() => {
    if (loadingMore || loading || rows.length >= total) return;
    fetchPage(pageNo + 1, false);
  }, [loadingMore, loading, rows.length, total, pageNo, fetchPage]);

  const statValues = useMemo(() => {
    if (Object.keys(stats).length > 0) {
      const sum = (keys: string[]) => keys.reduce(
        (acc, k) => ({
          count: acc.count + (Number(stats[k]?.count) || 0),
          amount: acc.amount + (Number(stats[k]?.amount) || 0),
        }),
        { count: 0, amount: 0 },
      );
      return {
        All: sum(['Open', 'Issued', 'Partial', 'Closed', 'Paid', 'Received', 'Converted']),
        Pending: sum(['Open', 'Issued', 'Partial', 'Pending']),
        Paid: sum(['Paid', 'Closed', 'Received']),
        Drafts: sum(['Draft']),
        Cancelled: sum(['Cancelled', 'Rejected']),
      };
    }
    const tally = {
      All: { count: total, amount: 0 },
      Pending: { count: 0, amount: 0 },
      Paid: { count: 0, amount: 0 },
      Drafts: { count: 0, amount: 0 },
      Cancelled: { count: 0, amount: 0 },
    };
    rows.forEach((r) => {
      const amt = Number(r.NetAmount) || 0;
      const lbl = paymentLabel(r);
      tally.All.amount += amt;
      if (lbl === 'Paid') { tally.Paid.count += 1; tally.Paid.amount += amt; }
      else if (lbl === 'Draft') { tally.Drafts.count += 1; tally.Drafts.amount += amt; }
      else if (lbl === 'Cancelled' || lbl === 'Rejected') { tally.Cancelled.count += 1; tally.Cancelled.amount += amt; }
      else { tally.Pending.count += 1; tally.Pending.amount += amt; }
    });
    return tally;
  }, [stats, rows, total]);

  const isCustomDate = preset !== DEFAULT_PRESET;
  const activeFilterCount = (tab !== 'All' ? 1 : 0) + (isCustomDate ? 1 : 0);
  const rangeLabel = PRESET_MAP[preset]?.label ?? 'This Month';

  const clearFilters = () => {
    setSearch('');
    setDebounced('');
    setTab('All');
    setPreset(DEFAULT_PRESET);
  };

  const handleExport = async (format: ExportFormat) => {
    if (!session || exporting) return;
    setExporting(format);
    try {
      const { DateFrom, DateTo } = presetDates(preset);
      const apiStatus = TAB_TO_API_STATUS[tab];
      const exportFilter: TransFilter = {
        ...(debounced ? { Name: debounced } : {}),
        ...(apiStatus ? { Status: apiStatus } : {}),
        ...(DateFrom ? { DateFrom } : {}),
        ...(DateTo ? { DateTo } : {}),
      };
      const result = await exportListData({
        moduleUID: config.moduleUID,
        type: format,
        fileBaseName: config.title.replace(/\s+/g, '_'),
        orgId: session.Org.OrgUID,
        userId: session.User.UserUID,
        branchId: session.Org.BranchUID || 1,
        filter: exportFilter as Record<string, unknown>,
      });
      if (!result.cancelled) setExportOpen(false);
    } catch (e: any) {
      Alert.alert('Export failed', e?.message ?? `Could not export ${config.title.toLowerCase()}.`);
    } finally {
      setExporting(null);
    }
  };

  const activePills: ActiveFilterPill[] = [
    ...(tab !== 'All' ? [{ key: 'tab', label: tab, onRemove: () => setTab('All') }] : []),
    ...(isCustomDate ? [{ key: 'date', label: rangeLabel, onRemove: () => setPreset(DEFAULT_PRESET) }] : []),
  ];

  const ribbonItems = [
    countAmtRibbonItem<StatusTab>('All', 'All', '#B69350', statValues.All.count, statValues.All.amount),
    countAmtRibbonItem<StatusTab>('Pending', 'Pend', '#D97706', statValues.Pending.count, statValues.Pending.amount),
    countAmtRibbonItem<StatusTab>('Paid', 'Paid', lux.emerald, statValues.Paid.count, statValues.Paid.amount),
    countAmtRibbonItem<StatusTab>('Drafts', 'Draft', '#94A3B8', statValues.Drafts.count, statValues.Drafts.amount),
    countAmtRibbonItem<StatusTab>('Cancelled', 'Cncl', lux.red, statValues.Cancelled.count, statValues.Cancelled.amount),
  ];

  const renderItem = ({ item }: { item: TransRow }) => {
    const docNum = (item.UniqueNumber || '').trim() || `#${item.TransUID}`;
    const party = (item.PartyName || '').trim() || config.title;
    const area = String(item.PartyArea ?? '').trim();
    const mobile = String(item.MobileNumber ?? '').trim();
    const dateDisp = fmtDate(item.TransDate, dateFmt);
    const dueLabel = fmtInvoiceDay(item.ValidityDate);
    const attachCount = Number(item.AttachmentCount) || 0;
    const payMode = String(item.PaymentModes ?? '').trim();
    const bankName = String(item.PayBankName ?? '').trim();
    const statusLabel = paymentLabel(item);
    const tone = statusPillTone(statusLabel);
    const av = avatarTone(party, statusLabel === 'Draft' || statusLabel === 'Cancelled');

    const net = Number(item.NetAmount) || 0;
    const paid = Number(item.PaidAmount) || 0;
    const balance = Math.max(0, net - paid);
    const showPending = statusLabel !== 'Paid' && statusLabel !== 'Draft' && statusLabel !== 'Cancelled' && balance > 0.01;

    const transMs = item.TransDate ? new Date(String(item.TransDate).slice(0, 10)).getTime() : NaN;
    const daysSince = Number.isFinite(transMs) ? Math.max(0, Math.floor((Date.now() - transMs) / 86400000)) : 0;

    let line3Left = '';
    let line3Color: string = lux.inkMuted;
    let line3Icon: string | null = null;
    if (showPending) {
      line3Icon = 'time-outline';
      line3Color = daysSince >= 15 ? lux.red : lux.amber;
      line3Left = dueLabel ? `Since ${daysSince}d · Due ${dueLabel}` : `Since ${daysSince}d`;
    } else if (payMode) {
      line3Icon = 'card-outline';
      line3Color = lux.emerald;
      line3Left = bankName ? `${payMode.split(',')[0].trim()} · ${bankName}` : payMode.split(',')[0].trim();
    } else if (area) {
      line3Icon = 'location-outline';
      line3Left = area;
    } else if (mobile) {
      line3Icon = 'call-outline';
      line3Left = mobile;
    } else if (statusLabel === 'Draft') {
      line3Left = 'Draft · Not issued';
    }

    const detailBase = DETAIL_ROUTES[config.moduleUID];

    return (
      <Pressable
        onPress={() => {
          if (detailBase) router.push(`${detailBase}/${item.TransUID}` as any);
        }}
        style={({ pressed }) => [st.card, pressed && { opacity: 0.88, transform: [{ scale: 0.992 }] }]}
        accessibilityRole="button"
        accessibilityLabel={`${config.title} ${docNum} for ${party}`}
      >
        <View style={[st.avatar, { backgroundColor: av.bg }]}>
          <T style={[st.avatarTxt, { color: av.fg }]}>{initialsOf(party)}</T>
        </View>

        <View style={st.cardBody}>
          <View style={st.cardLine}>
            <View style={st.cardNameWrap}>
              <T style={st.cardName} numberOfLines={1}>{party}</T>
              {attachCount > 0 && <Ionicons name="attach" size={13} color={lux.emerald} />}
            </View>
            <T style={st.amtTxt} numberOfLines={1}>₹{fmtIndian(net)}</T>
          </View>

          <View style={st.cardLine}>
            <View style={st.cardMetaRow}>
              <T style={st.cardNum} numberOfLines={1}>{docNum}</T>
              {!!dateDisp && <View style={st.subDot} />}
              {!!dateDisp && <T style={st.cardDate}>{dateDisp}</T>}
            </View>
            <View style={[st.statusPill, { backgroundColor: tone.bg }]}>
              <T style={[st.statusTxt, { color: tone.fg }]}>{statusLabel}</T>
            </View>
          </View>

          {(!!line3Left || showPending || (!!mobile && line3Icon !== 'call-outline')) && (
            <View style={[st.cardLine, st.cardLine3]}>
              <View style={st.line3LeftWrap}>
                {!!line3Icon && <Ionicons name={line3Icon as never} size={11.5} color={line3Color} />}
                <T style={[st.line3Txt, { color: line3Color }]} numberOfLines={1}>{line3Left}</T>
              </View>
              {showPending ? (
                <T style={st.balTxt} numberOfLines={1}>Bal ₹{fmtIndian(balance)}</T>
              ) : !!mobile && line3Icon !== 'call-outline' ? (
                <T style={st.mobileTxt} numberOfLines={1}>{mobile}</T>
              ) : null}
            </View>
          )}
        </View>
      </Pressable>
    );
  };

  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />

      <ModuleHeader
        title={config.title}
        subtitle={`${loading && rows.length === 0 ? 'Loading…' : `${total} ${total === 1 ? 'record' : 'records'}`}  ·  ${rangeLabel}`}
        right={
          <View style={st.hdrRight}>
            {canExport && (
              <Pressable
                onPress={() => setExportOpen(true)}
                style={({ pressed }) => [st.hdrExportBtn, pressed && { opacity: 0.8 }]}
                accessibilityRole="button"
                accessibilityLabel={`Export ${config.title.toLowerCase()}`}
              >
                <Ionicons name="download-outline" size={17} color={lux.gold} />
              </Pressable>
            )}
            {canCreate && createRoute && (
              <Pressable
                onPress={() => router.push(createRoute as any)}
                style={({ pressed }) => [st.hdrNewBtn, pressed && { opacity: 0.88, transform: [{ scale: 0.97 }] }]}
                accessibilityRole="button"
                accessibilityLabel={`New ${config.title.toLowerCase()}`}
              >
                <Ionicons name="add" size={16} color={KEEP_DARK} />
                <T style={st.hdrNewTxt}>New</T>
              </Pressable>
            )}
          </View>
        }
      />

      <View style={ms.pad}>
        <SearchFilterRow
          value={search}
          onChangeText={setSearch}
          placeholder={config.searchPlaceholder}
          activeCount={activeFilterCount}
          onOpenFilter={() => { setDraftTab(tab); setDraftPreset(preset); setFilterOpen(true); }}
          accessibilityLabel={`Search ${config.title.toLowerCase()}`}
        />

        <ActiveFilterBar pills={activePills} onClearAll={clearFilters} />

        <StatsRibbon
          items={ribbonItems}
          activeKey={tab}
          loaded={statsLoaded}
          onSelect={(next) => {
            if (next === tab) return;
            setRows([]);
            setTotal(0);
            setLoading(true);
            setTab(next);
          }}
          segments={[
            { value: statValues.Paid.amount, color: '#2E8B63' },
            { value: statValues.Pending.amount, color: '#E59B2C' },
            { value: statValues.Drafts.amount, color: '#CBD5E1' },
          ]}
        />
      </View>

      <View style={{ flex: 1, marginTop: 10 }}>
        {loading && rows.length === 0 ? (
          <View style={ms.center}><BrandLoader size={22} /></View>
        ) : error && rows.length === 0 ? (
          <View style={ms.center}>
            <T style={ms.errTxt}>{error}</T>
            <Pressable onPress={() => fetchPage(1, true)} style={ms.retryBtn}>
              <T style={ms.retryTxt}>Retry</T>
            </Pressable>
          </View>
        ) : (
          <FlatList
            data={rows}
            keyExtractor={(r) => String(r.TransUID)}
            renderItem={renderItem}
            ItemSeparatorComponent={() => <View style={{ height: 9 }} />}
            contentContainerStyle={[ms.listBody, rows.length === 0 && { flexGrow: 1 }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={lux.emerald} colors={[lux.emerald]} />}
            onEndReached={onEndReached}
            onEndReachedThreshold={0.35}
            ListFooterComponent={
              loadingMore
                ? <View style={ms.footerLoader}><ActivityIndicator size="small" color={lux.emerald} /></View>
                : rows.length > 0 && rows.length >= total
                  ? <T style={ms.footerEnd}>{total} {total === 1 ? 'record' : 'records'} shown</T>
                  : undefined
            }
            ListEmptyComponent={
              <ModuleEmptyState
                icon={config.icon}
                title={config.emptyText}
                actionLabel={debounced || activeFilterCount > 0 ? 'Clear filters' : undefined}
                onAction={debounced || activeFilterCount > 0 ? clearFilters : undefined}
              />
            }
          />
        )}
      </View>

      <FilterSheet
        visible={filterOpen}
        title={`Filter ${config.title}`}
        subtitle="Refine by status or date period"
        onClose={() => setFilterOpen(false)}
        onReset={() => { setDraftTab('All'); setDraftPreset(DEFAULT_PRESET); }}
        onApply={() => { setTab(draftTab); setPreset(draftPreset); setFilterOpen(false); }}
      >
        <FilterSectionLabel title="STATUS" />
        <View style={ms.chipGrid}>
          {(['All', 'Pending', 'Paid', 'Drafts', 'Cancelled'] as StatusTab[]).map((k) => (
            <FilterPill key={k} label={k} active={draftTab === k} onPress={() => setDraftTab(k)} />
          ))}
        </View>

        <FilterSectionLabel
          title="DATE RANGE"
          actionLabel="All ranges ›"
          onAction={() => { setFilterOpen(false); setTimeout(() => setDateOpen(true), 120); }}
        />
        <View style={ms.chipGrid}>
          {QUICK_DATES.map((pk) => (
            <FilterPill key={pk} label={PRESET_MAP[pk].label} active={draftPreset === pk} onPress={() => setDraftPreset(pk)} />
          ))}
        </View>
      </FilterSheet>

      <OptionSheet
        visible={dateOpen}
        title="Date range"
        subtitle={`Select ${config.title.toLowerCase()} period`}
        options={DATE_OPTIONS}
        selectedKey={draftPreset}
        onSelect={(key) => { setDraftPreset(key as DatePreset); setDateOpen(false); setTimeout(() => setFilterOpen(true), 120); }}
        onClose={() => { setDateOpen(false); setTimeout(() => setFilterOpen(true), 120); }}
      />

      <ExportSheet
        visible={exportOpen}
        title={`Export ${config.title}`}
        subtitle={`${total} ${total === 1 ? 'record' : 'records'}  ·  ${rangeLabel}`}
        exporting={exporting}
        onSelect={handleExport}
        onClose={() => setExportOpen(false)}
      />
    </View>
  );
}

const st = StyleSheet.create({
  hdrRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hdrExportBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 107, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hdrNewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: KEEP_GOLD,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 12,
  },
  hdrNewTxt: { fontFamily: font.bold, fontSize: 13, color: KEEP_DARK },
  card: {
    backgroundColor: lux.white,
    borderRadius: 17,
    paddingVertical: 11,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderWidth: 1,
    borderColor: lux.line,
    ...luxShadow,
  },
  avatar: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  avatarTxt: { fontSize: 12.5, fontFamily: font.bold, letterSpacing: 0.2 },
  cardBody: { flex: 1, minWidth: 0, gap: 3 },
  cardLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardNameWrap: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 4 },
  cardName: { flexShrink: 1, fontSize: 13.5, fontFamily: font.bold, color: lux.ink, letterSpacing: -0.1 },
  amtTxt: { fontFamily: font.serif, fontSize: 19, lineHeight: 22, color: lux.ink, letterSpacing: -0.2, flexShrink: 0 },
  cardMetaRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 5 },
  cardNum: { fontSize: 11, fontFamily: font.semi, color: '#586B61', flexShrink: 0 },
  subDot: { width: 2.5, height: 2.5, borderRadius: 2, backgroundColor: '#A9B6AF' },
  cardDate: { fontSize: 11, fontFamily: font.med, color: lux.inkMuted, flexShrink: 0 },
  statusPill: { paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: 999, flexShrink: 0 },
  statusTxt: { fontSize: 10, fontFamily: font.bold },
  cardLine3: { marginTop: 2, paddingTop: 5, borderTopWidth: 1, borderTopColor: '#F0F3F0' },
  line3LeftWrap: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 4 },
  line3Txt: { flexShrink: 1, fontSize: 10.5, fontFamily: font.semi },
  balTxt: { fontSize: 10.5, fontFamily: font.bold, color: lux.red, flexShrink: 0 },
  mobileTxt: { fontSize: 10.5, fontFamily: font.med, color: lux.inkMuted, flexShrink: 0 },
});
