import { Stack, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, RefreshControl, StyleSheet,
} from 'react-native';

import {
  InvoiceCustomer, InvoiceFilter, InvoicePaymentType, InvoiceRow, InvoiceSummaryStat,
  getInvoicePage, getInvoicePageData,
} from '@/lib/api';
import { app, fmtIndian, font, lux } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { DatePreset, PRESET_GROUPS, PRESET_MAP, fmtDate, presetDates } from '@/lib/datePresets';
import {
  CustomerPickerSheet, INVOICE_TONE, InvoiceDisplayStatus, OptionSheet, SheetOption, StatusPill,
  avatarTone, fmtInvoiceDay, initialsOf, invoiceStatusOf, listPayMode,
} from '@/lib/invoiceKit';
import {
  ActiveFilterBar, ActiveFilterPill, FilterPill, FilterSectionLabel, FilterSheet,
  ModuleHeader, SearchFilterRow, StatsRibbon, countAmtRibbonItem,
  moduleStyles as ms,
} from '@/lib/ModuleUI';
import { BrandLoader } from '@/lib/BrandLoader';
import { CreditNotesTab } from '@/lib/CreditNotesTab';
import { ExportFormat, ExportSheet, exportListData } from '@/lib/exportClient';
import { T } from '@/lib/T';
import { MOD_UID, useModuleAccess } from '@/lib/useModuleAccess';
import { FlatList, Ionicons, KEEP_DARK, KEEP_GOLD, Pressable, View } from '@/lib/ThemeUI';

/* ── Tabs ── */
type InvoiceTab = 'All' | 'Pending' | 'Paid' | 'Drafts' | 'Cancelled';
const TABS: Array<{ key: InvoiceTab; label: string; status?: string }> = [
  { key: 'All', label: 'All' },
  { key: 'Pending', label: 'Pending', status: 'InvPending' },
  { key: 'Paid', label: 'Paid', status: 'Paid' },
  { key: 'Drafts', label: 'Drafts', status: 'Draft' },
  { key: 'Cancelled', label: 'Cancelled', status: 'Cancelled' },
];
const TAB_STATUS: Record<InvoiceTab, string | undefined> = {
  All: undefined, Pending: 'InvPending', Paid: 'Paid', Drafts: 'Draft', Cancelled: 'Cancelled',
};

type PayStatus = 'Any' | 'Pending' | 'Partially Paid' | 'Paid';
const PAY_STATUS_OPTIONS: SheetOption[] = [
  { key: 'Any', label: 'Any payment status', sub: 'Show every invoice' },
  { key: 'Pending', label: 'Pending', sub: 'Not paid yet' },
  { key: 'Partially Paid', label: 'Partially paid', sub: 'Some amount received' },
  { key: 'Paid', label: 'Paid', sub: 'Fully settled' },
];
const PAY_STATUS_LABEL: Record<PayStatus, string> = {
  Any: 'Pay status', Pending: 'Pending', 'Partially Paid': 'Partial', Paid: 'Paid',
};

const FALLBACK_PAYMENT_TYPES: InvoicePaymentType[] = [
  { PaymentTypeUID: 1, Name: 'Cash', Code: 'CASH' },
  { PaymentTypeUID: 2, Name: 'Cheque', Code: 'CHEQUE' },
  { PaymentTypeUID: 3, Name: 'Bank Transfer', Code: 'BANK_TRANSFER' },
  { PaymentTypeUID: 4, Name: 'UPI', Code: 'UPI' },
  { PaymentTypeUID: 6, Name: 'Credit Card', Code: 'CREDIT_CARD' },
];

const DATE_OPTIONS: SheetOption[] = PRESET_GROUPS.filter((g) => g.items.some((p) => p.key !== 'custom')).flatMap((g) =>
  g.items.filter((p) => p.key !== 'custom').map((p) => ({ key: p.key, label: p.label, sub: g.section })),
);

const ROW_LIMIT = 25;

type RangeState = { preset: DatePreset; from: string; to: string; label: string };

function initialRange(): RangeState {
  const d = presetDates('current_fy');
  return { preset: 'current_fy', from: d.DateFrom ?? '', to: d.DateTo ?? '', label: PRESET_MAP.current_fy.label };
}

export default function InvoicesScreen() {
  const { session } = useAuth();
  const access = useModuleAccess(session, MOD_UID.Invoices);
  const canCreate = access.canAction('create');
  const canEdit = access.canAction('edit');
  const canDelete = access.canAction('delete');
  const canExport = access.canAction('export');
  const canCreditNotes = access.canTab('creditnotes');
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const [mainTab, setMainTab] = useState<'invoices' | 'creditnotes'>('invoices');
  const [cnTotal, setCnTotal] = useState(0);
  const [booted, setBooted] = useState(false);
  const bootedRef = useRef(false);

  const [tab, setTab] = useState<InvoiceTab>('All');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [payStatus, setPayStatus] = useState<PayStatus>('Any');
  const [payMode, setPayMode] = useState('');
  const [customer, setCustomer] = useState<InvoiceCustomer | null>(null);
  const [range, setRange] = useState<RangeState>(initialRange);
  const [paymentTypes, setPaymentTypes] = useState<InvoicePaymentType[]>([]);

  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<Record<string, InvoiceSummaryStat>>({});
  const [statsLoaded, setStatsLoaded] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');

  const reqId = useRef(0);

  /* sheet visibility */
  const [filterOpen, setFilterOpen] = useState(false);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);

  /* draft values inside the unified filter sheet (applied on tap) */
  const [draftPayStatus, setDraftPayStatus] = useState<PayStatus>('Any');
  const [draftPayMode, setDraftPayMode] = useState('');
  const [draftCustomer, setDraftCustomer] = useState<InvoiceCustomer | null>(null);
  const [draftRange, setDraftRange] = useState<RangeState>(initialRange);
  const [pickingForDraft, setPickingForDraft] = useState(false);

  /* ── boot: pageData (saved range, payment types, initial tab/search) ── */
  useEffect(() => {
    if (!session || bootedRef.current) return;
    let alive = true;
    (async () => {
      try {
        const d = await getInvoicePageData(session);
        if (!alive) return;
        if (Array.isArray(d.PaymentTypes) && d.PaymentTypes.length > 0) setPaymentTypes(d.PaymentTypes);
        const savedPreset = String(d.SavedDateRange ?? '').trim() as DatePreset;
        if (savedPreset && PRESET_MAP[savedPreset]) {
          const local = presetDates(savedPreset);
          setRange({
            preset: savedPreset,
            from: d.SavedDateFrom || local.DateFrom || '',
            to: d.SavedDateTo || local.DateTo || '',
            label: d.SavedDateLabel || PRESET_MAP[savedPreset].label,
          });
        } else if (d.SavedDateFrom && d.SavedDateTo) {
          setRange({ preset: 'custom', from: d.SavedDateFrom, to: d.SavedDateTo, label: d.SavedDateLabel || 'Custom' });
        }
        const initTab = String(d.InitTab ?? '').trim();
        if (TABS.some((t) => t.key === initTab)) setTab(initTab as InvoiceTab);
        if (d.InitSearch) {
          setSearch(d.InitSearch);
          setDebounced(String(d.InitSearch).trim());
        }
        if (d.SummaryStats && Object.keys(d.SummaryStats).length > 0) {
          setStats(d.SummaryStats);
          setStatsLoaded(true);
        }
      } catch {
        /* keep local defaults; the list request surfaces any real problem */
      } finally {
        if (alive) {
          bootedRef.current = true;
          setBooted(true);
        }
      }
    })();
    return () => { alive = false; };
  }, [session]);

  /* ── search debounce ── */
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 320);
    return () => clearTimeout(t);
  }, [search]);

  /* ── request filter ── */
  const filter = useMemo<InvoiceFilter>(() => {
    const f: InvoiceFilter = {};
    if (debounced) f.Name = debounced;
    const status = TAB_STATUS[tab];
    if (status) f.Status = status;
    if (payStatus !== 'Any') f.PaymentStatus = payStatus;
    if (payMode) f.PaymentMode = payMode;
    if (customer) f.PartyUID = customer.id;
    if (range.from) f.DateFrom = range.from;
    if (range.to) f.DateTo = range.to;
    return f;
  }, [debounced, tab, payStatus, payMode, customer, range]);

  const load = useCallback(async (pg: number, replace: boolean) => {
    if (!session || !booted) return;
    const id = ++reqId.current;
    if (replace) { setLoading(true); setError(''); } else setMore(true);
    try {
      const res = await getInvoicePage(session, pg, filter, ROW_LIMIT);
      if (id !== reqId.current) return;
      setRows((prev) => (replace ? res.rows : [...prev, ...res.rows]));
      setTotal(res.total);
      setPage(res.pageNo);
      setHasMore(res.rows.length > 0 && res.pageNo * res.rowLimit < res.total);
      if (res.summaryStats && Object.keys(res.summaryStats).length > 0) {
        setStats(res.summaryStats);
        setStatsLoaded(true);
      } else if (replace) {
        setStatsLoaded(true);
      }
    } catch (e: any) {
      if (id !== reqId.current) return;
      if (replace) {
        setError(e?.message ?? 'Failed to load invoices.');
        setRows([]);
        setTotal(0);
      }
    } finally {
      if (id === reqId.current) {
        setLoading(false);
        setMore(false);
        setRefreshing(false);
      }
    }
  }, [session, booted, filter]);

  /* load on focus + whenever the filter changes */
  useFocusEffect(useCallback(() => {
    if (booted && session) load(1, true);
  }, [booted, session, load]));

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load(1, true);
  }, [load]);

  const onEnd = useCallback(() => {
    if (hasMore && !more && !loading) load(page + 1, false);
  }, [hasMore, more, loading, load, page]);

  /* ── stats strip values (from SummaryStats with client-side grouping) ── */
  const statValues = useMemo(() => {
    const sum = (keys: string[]) => keys.reduce(
      (acc, k) => ({
        count: acc.count + (Number(stats[k]?.count) || 0),
        amount: acc.amount + (Number(stats[k]?.amount) || 0),
      }),
      { count: 0, amount: 0 },
    );
    return {
      All: sum(['Issued', 'Partial', 'Paid']),
      Pending: sum(['Issued', 'Partial']),
      Paid: sum(['Paid']),
      Drafts: sum(['Draft']),
      Cancelled: sum(['Cancelled', 'Rejected']),
    };
  }, [stats]);

  const hasActiveFilter = !!debounced || payStatus !== 'Any' || !!payMode || !!customer;
  const isCustomDate = range.preset !== 'current_fy';
  const activeFilterCount = (payStatus !== 'Any' ? 1 : 0) + (payMode ? 1 : 0) + (customer ? 1 : 0) + (isCustomDate ? 1 : 0);

  const openFilterSheet = () => {
    setDraftPayStatus(payStatus);
    setDraftPayMode(payMode);
    setDraftCustomer(customer);
    setDraftRange(range);
    setFilterOpen(true);
  };

  const applyFilterSheet = () => {
    setPayStatus(draftPayStatus);
    setPayMode(draftPayMode);
    setCustomer(draftCustomer);
    setRange(draftRange);
    setFilterOpen(false);
  };

  const resetFilterSheet = () => {
    const def = initialRange();
    setDraftPayStatus('Any');
    setDraftPayMode('');
    setDraftCustomer(null);
    setDraftRange(def);
  };

  const clearFilters = () => {
    setSearch('');
    setDebounced('');
    setPayStatus('Any');
    setPayMode('');
    setCustomer(null);
    setRange(initialRange());
  };

  const modeTypes = paymentTypes.length > 0 ? paymentTypes : FALLBACK_PAYMENT_TYPES;

  const applyRange = (key: string) => {
    const preset = key as DatePreset;
    if (!PRESET_MAP[preset]) return;
    const dates = presetDates(preset);
    const next: RangeState = {
      preset,
      from: dates.DateFrom ?? '',
      to: dates.DateTo ?? '',
      label: PRESET_MAP[preset].label,
    };
    if (filterOpen) {
      setDraftRange(next);
      return;
    }
    if (next.from === range.from && next.to === range.to && next.label === range.label) return;
    setRange(next);
  };

  const handleExport = async (format: ExportFormat) => {
    if (!session || exporting) return;
    setExporting(format);
    try {
      const result = await exportListData({
        moduleUID: MOD_UID.Invoices,
        type: format,
        fileBaseName: 'Invoices',
        orgId: session.Org.OrgUID,
        userId: session.User.UserUID,
        branchId: session.Org.BranchUID || 1,
        filter: filter as Record<string, unknown>,
      });
      if (!result.cancelled) setExportOpen(false);
    } catch (e: any) {
      Alert.alert('Export failed', e?.message ?? 'Could not export invoices.');
    } finally {
      setExporting(null);
    }
  };

  const quickDatePresets: DatePreset[] = ['this_month', 'previous_month', 'last_30_days', 'current_fy', 'this_year'];

  return (
    <View style={st.root}>
      <Stack.Screen options={{ headerShown: false }} />

      <ModuleHeader
        title="Invoices"
        subtitle={mainTab === 'creditnotes'
          ? `${cnTotal} credit ${cnTotal === 1 ? 'note' : 'notes'}`
          : `${!booted || (loading && rows.length === 0) ? 'Loading…' : `${total} ${total === 1 ? 'bill' : 'bills'}`}  ·  ${range.label}`}
        right={mainTab === 'invoices' ? (
          <View style={st.hdrRight}>
            {canExport && (
              <Pressable
                onPress={() => setExportOpen(true)}
                style={({ pressed }) => [st.hdrExportBtn, pressed && { opacity: 0.8 }]}
                accessibilityRole="button"
                accessibilityLabel="Export invoices"
              >
                <Ionicons name="download-outline" size={17} color={lux.gold} />
              </Pressable>
            )}
            {canCreate && (
              <Pressable
                onPress={() => router.push('/modules/invoices/new' as any)}
                style={({ pressed }) => [st.hdrNewBtn, pressed && { opacity: 0.88, transform: [{ scale: 0.97 }] }]}
                accessibilityRole="button"
                accessibilityLabel="New invoice"
              >
                <Ionicons name="add" size={16} color={KEEP_DARK} />
                <T style={st.hdrNewTxt}>New</T>
              </Pressable>
            )}
          </View>
        ) : undefined}
      />

      {canCreditNotes && (
        <View style={st.mainTabWrap}>
          <View style={st.mainTabBar}>
            <Pressable onPress={() => setMainTab('invoices')} style={[st.mainTabPill, mainTab === 'invoices' && st.mainTabPillOn]}>
              <Ionicons name="receipt-outline" size={13.5} color={mainTab === 'invoices' ? '#FFFFFF' : lux.inkSoft} />
              <T style={[st.mainTabTxt, mainTab === 'invoices' && st.mainTabTxtOn]}>Invoices</T>
            </Pressable>
            <Pressable onPress={() => setMainTab('creditnotes')} style={[st.mainTabPill, mainTab === 'creditnotes' && st.mainTabPillOn]}>
              <Ionicons name="return-down-back-outline" size={13.5} color={mainTab === 'creditnotes' ? '#FFFFFF' : lux.inkSoft} />
              <T style={[st.mainTabTxt, mainTab === 'creditnotes' && st.mainTabTxtOn]}>Credit Notes</T>
            </Pressable>
          </View>
        </View>
      )}

      {canCreditNotes && mainTab === 'creditnotes' && session ? (
        <CreditNotesTab session={session} canEdit={canEdit} canDelete={canDelete} onTotalChange={setCnTotal} />
      ) : (
      <>
      <View style={{ flex: 1 }}>
        <View style={st.pad}>
          <SearchFilterRow
            value={search}
            onChangeText={setSearch}
            placeholder="Search invoice # or customer…"
            activeCount={activeFilterCount}
            onOpenFilter={openFilterSheet}
            accessibilityLabel="Search invoices"
          />

          <ActiveFilterBar
            pills={[
              ...(payStatus !== 'Any' ? [{ key: 'payStatus', label: PAY_STATUS_LABEL[payStatus], onRemove: () => setPayStatus('Any') }] : []),
              ...(payMode ? [{ key: 'payMode', label: payMode, onRemove: () => setPayMode('') }] : []),
              ...(customer ? [{ key: 'cust', label: customer.name, maxWidth: 120, onRemove: () => setCustomer(null) }] : []),
              ...(isCustomDate ? [{ key: 'date', label: range.label, onRemove: () => setRange(initialRange()) }] : []),
            ] as ActiveFilterPill[]}
            onClearAll={clearFilters}
          />
        </View>

        <View style={st.pad}>
          <StatsRibbon
            items={[
              countAmtRibbonItem<InvoiceTab>('All', 'All', '#B69350', statValues.All.count, statValues.All.amount),
              countAmtRibbonItem<InvoiceTab>('Pending', 'Pend', '#D97706', statValues.Pending.count, statValues.Pending.amount),
              countAmtRibbonItem<InvoiceTab>('Paid', 'Paid', lux.emerald, statValues.Paid.count, statValues.Paid.amount),
              countAmtRibbonItem<InvoiceTab>('Drafts', 'Draft', '#94A3B8', statValues.Drafts.count, statValues.Drafts.amount),
              countAmtRibbonItem<InvoiceTab>('Cancelled', 'Cncl', lux.red, statValues.Cancelled.count, statValues.Cancelled.amount),
            ]}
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

        {/* list */}
        <View style={{ flex: 1, marginTop: 12 }}>
          {loading && rows.length === 0 ? (
            <View style={ms.center}><BrandLoader size={22} /></View>
          ) : error && rows.length === 0 ? (
            <View style={st.pad}>
              <View style={st.stateCard}>
                <View style={[st.stateIcon, { backgroundColor: app.redTint }]}>
                  <Ionicons name="cloud-offline-outline" size={24} color={app.red} />
                </View>
                <T style={st.stateTitle}>Couldn’t load invoices</T>
                <T style={st.stateSub}>{error}</T>
                <Pressable onPress={() => load(1, true)} style={st.retryBtn} accessibilityRole="button" accessibilityLabel="Try again">
                  <Ionicons name="refresh" size={15} color="#fff" />
                  <T style={st.retryTxt}>Try again</T>
                </Pressable>
              </View>
            </View>
          ) : (
            <FlatList
              data={rows}
              keyExtractor={(item) => String(item.TransUID)}
              renderItem={({ item }) => <InvoiceCard row={item} />}
              ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
              contentContainerStyle={[st.listContent, rows.length === 0 && { flexGrow: 1 }]}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={app.coral} colors={[app.coral]} />}
              onEndReached={onEnd}
              onEndReachedThreshold={0.35}
              ListEmptyComponent={(
                <View style={st.pad}>
                  <View style={st.stateCard}>
                    <View style={[st.stateIcon, { backgroundColor: app.coralTint }]}>
                      <Ionicons name={hasActiveFilter ? 'search-outline' : 'receipt-outline'} size={24} color={app.coralDeep} />
                    </View>
                    <T style={st.stateTitle}>{hasActiveFilter ? 'No matching invoices' : 'No invoices yet'}</T>
                    <T style={st.stateSub}>
                      {hasActiveFilter
                        ? 'Try a different search or clear the filters to see every invoice.'
                        : 'Create your first invoice and it will appear here.'}
                    </T>
                    {hasActiveFilter && (
                      <Pressable onPress={clearFilters} style={st.retryBtn} accessibilityRole="button" accessibilityLabel="Clear filters">
                        <Ionicons name="close" size={15} color="#fff" />
                        <T style={st.retryTxt}>Clear filters</T>
                      </Pressable>
                    )}
                  </View>
                </View>
              )}
              ListFooterComponent={(
                <View style={{ paddingVertical: 16, alignItems: 'center' }}>
                  {more
                    ? <ActivityIndicator color={app.coral} />
                    : rows.length > 0
                      ? <T style={st.footTxt}>{rows.length >= total ? `${total} ${total === 1 ? 'invoice' : 'invoices'} shown` : 'Keep scrolling for more'}</T>
                      : null}
                </View>
              )}
            />
          )}
        </View>
      </View>

      <FilterSheet
        visible={filterOpen}
        title="Filter Invoices"
        subtitle="Refine by status, payment mode, customer, or period"
        onClose={() => setFilterOpen(false)}
        onReset={resetFilterSheet}
        onApply={applyFilterSheet}
      >
        <FilterSectionLabel title="PAYMENT STATUS" />
        <View style={ms.chipGrid}>
          {PAY_STATUS_OPTIONS.map((opt) => (
            <FilterPill
              key={opt.key}
              label={opt.key === 'Any' ? 'Any' : PAY_STATUS_LABEL[opt.key as PayStatus]}
              active={draftPayStatus === opt.key}
              onPress={() => setDraftPayStatus(opt.key as PayStatus)}
            />
          ))}
        </View>

        <FilterSectionLabel title="PAYMENT MODE" />
        <View style={ms.chipGrid}>
          <FilterPill label="Any" active={!draftPayMode} onPress={() => setDraftPayMode('')} />
          {modeTypes.map((p) => (
            <FilterPill
              key={p.PaymentTypeUID}
              label={p.Name}
              active={draftPayMode === p.Name}
              onPress={() => setDraftPayMode(p.Name)}
            />
          ))}
        </View>

        <FilterSectionLabel title="CUSTOMER" />
        <Pressable
          onPress={() => {
            setPickingForDraft(true);
            setFilterOpen(false);
            setTimeout(() => setCustomerOpen(true), 120);
          }}
          style={st.fsPickerRow}
        >
          <View style={st.fsPickerIcon}>
            <Ionicons name="storefront-outline" size={17} color={lux.emerald} />
          </View>
          <T style={[st.fsPickerTxt, !draftCustomer && { color: app.ink4 }]} numberOfLines={1}>
            {draftCustomer ? draftCustomer.name : 'All customers'}
          </T>
          {draftCustomer ? (
            <Pressable onPress={() => setDraftCustomer(null)} hitSlop={10}>
              <Ionicons name="close-circle" size={18} color={app.ink4} />
            </Pressable>
          ) : (
            <Ionicons name="chevron-forward" size={16} color={app.ink4} />
          )}
        </Pressable>

        <FilterSectionLabel
          title="DATE RANGE"
          actionLabel="All ranges ›"
          onAction={() => {
            setPickingForDraft(true);
            setFilterOpen(false);
            setTimeout(() => setDateOpen(true), 120);
          }}
        />
        <View style={ms.chipGrid}>
          {quickDatePresets.map((pk) => (
            <FilterPill
              key={pk}
              label={PRESET_MAP[pk].label}
              active={draftRange.preset === pk}
              onPress={() => {
                const d = presetDates(pk);
                setDraftRange({ preset: pk, from: d.DateFrom ?? '', to: d.DateTo ?? '', label: PRESET_MAP[pk].label });
              }}
            />
          ))}
        </View>
      </FilterSheet>
      </>
      )}

      {/* More Date Ranges Sheet */}
      <OptionSheet
        visible={dateOpen}
        title="Date range"
        subtitle="Select an invoice period"
        options={DATE_OPTIONS}
        selectedKey={pickingForDraft ? draftRange.preset : range.preset}
        onSelect={(key) => {
          const preset = key as DatePreset;
          if (!PRESET_MAP[preset]) return;
          const d = presetDates(preset);
          const next = { preset, from: d.DateFrom ?? '', to: d.DateTo ?? '', label: PRESET_MAP[preset].label };
          if (pickingForDraft) {
            setDraftRange(next);
            setPickingForDraft(false);
            setDateOpen(false);
            setTimeout(() => setFilterOpen(true), 120);
            return;
          }
          setRange(next);
          setDateOpen(false);
        }}
        onClose={() => {
          setDateOpen(false);
          if (pickingForDraft) {
            setPickingForDraft(false);
            setTimeout(() => setFilterOpen(true), 120);
          }
        }}
      />
      {!!session && (
        <CustomerPickerSheet
          visible={customerOpen}
          onClose={() => {
            setCustomerOpen(false);
            if (pickingForDraft) {
              setPickingForDraft(false);
              setTimeout(() => setFilterOpen(true), 120);
            }
          }}
          onSelect={(c) => {
            if (pickingForDraft) {
              setDraftCustomer(c);
              setPickingForDraft(false);
              setCustomerOpen(false);
              setTimeout(() => setFilterOpen(true), 120);
              return;
            }
            setCustomer(c);
            setCustomerOpen(false);
          }}
          onClear={() => {
            if (pickingForDraft) {
              setDraftCustomer(null);
              setPickingForDraft(false);
              setCustomerOpen(false);
              setTimeout(() => setFilterOpen(true), 120);
              return;
            }
            setCustomer(null);
            setCustomerOpen(false);
          }}
          selectedId={pickingForDraft ? draftCustomer?.id : customer?.id}
          session={session}
        />
      )}

      <ExportSheet
        visible={exportOpen}
        title="Export Invoices"
        subtitle={`${total} ${total === 1 ? 'bill' : 'bills'}  ·  ${range.label}`}
        exporting={exporting}
        onSelect={handleExport}
        onClose={() => setExportOpen(false)}
      />
    </View>
  );
}

/* ── Invoice card (3 compact lines max, mirrors CI3 key info) ── */
function InvoiceCard({ row }: { row: InvoiceRow }) {
  const status: InvoiceDisplayStatus = invoiceStatusOf(row);
  const tone = INVOICE_TONE[status];
  const isDraft = status === 'Draft';
  const isCancelled = status === 'Cancelled' || status === 'Rejected';
  const av = avatarTone(row.PartyName, isDraft || isCancelled);

  const name = String(row.PartyName ?? '').trim() || 'Unknown customer';
  const numberLabel = String(row.UniqueNumber ?? '').trim() || (isDraft ? `DRAFT-${row.TransUID}` : `INV-${row.TransUID}`);
  const dayLabel = fmtInvoiceDay(row.TransDate);
  const dueLabel = fmtInvoiceDay(row.ValidityDate);
  const area = String(row.PartyArea ?? '').trim();
  const mobile = String(row.MobileNumber ?? '').trim();
  const modeLabel = isDraft ? '' : listPayMode(row.PaymentModes, row.PaymentCount);
  const payCount = Number(row.PaymentCount) || 0;
  const bankName = String(row.PayBankName ?? '').trim();
  const attachCount = Number(row.AttachmentCount) || 0;

  const amount = Number(row.NetAmount) || 0;
  const paid = Number(row.PaidAmount) || 0;
  const balance = Math.max(0, amount - paid);
  const showPending = !isDraft && !isCancelled && status !== 'Paid' && balance > 0.005;

  /* Pending age (days since TransDate) — matches CI3 invoices.js */
  const transMs = row.TransDate ? new Date(String(row.TransDate).slice(0, 10)).getTime() : NaN;
  const daysSince = Number.isFinite(transMs) ? Math.max(0, Math.floor((Date.now() - transMs) / 86400000)) : 0;
  const isCashOnly = /^cash$/i.test(String(row.PaymentModes ?? '').trim());

  /* Line 3 left metadata: prioritize ageing/due for unpaid, mode+bank for paid, area/mobile otherwise */
  let line3Left = '';
  let line3Color = '#6E7E75';
  let line3Icon: string | null = null;
  if (showPending) {
    line3Icon = 'time-outline';
    line3Color = daysSince >= 15 ? '#BE123C' : '#B45309';
    const ageText = `Since ${daysSince}d`;
    line3Left = dueLabel ? `${ageText} · Due ${dueLabel}` : ageText;
  } else if (modeLabel) {
    line3Icon = 'card-outline';
    line3Color = '#1B6B46';
    const extra = !isCashOnly && bankName ? ` · ${bankName}` : (payCount > 1 ? ` · ${payCount} txns` : '');
    line3Left = `${modeLabel}${extra}`;
  } else if (area) {
    line3Icon = 'location-outline';
    line3Left = area;
  } else if (mobile) {
    line3Icon = 'call-outline';
    line3Left = mobile;
  } else if (isDraft) {
    line3Left = 'Draft · Not issued';
  }

  return (
    <Pressable
      onPress={() => router.push(`/modules/invoices/${row.TransUID}` as any)}
      style={({ pressed }) => [st.card, pressed && { opacity: 0.88, transform: [{ scale: 0.992 }] }]}
      accessibilityRole="button"
      accessibilityLabel={`Invoice ${numberLabel} for ${name}, ${StatusLabel(status)}`}
    >
      <View style={[st.avatar, { backgroundColor: av.bg }]}>
        <T style={[st.avatarTxt, { color: av.fg }]}>{initialsOf(name)}</T>
      </View>

      <View style={st.cardBody}>
        {/* Line 1: Customer name (+ paperclip)  |  Net amount */}
        <View style={st.cardLine}>
          <View style={st.cardNameWrap}>
            <T style={st.cardName} numberOfLines={1}>{name}</T>
            {attachCount > 0 && (
              <Ionicons name="attach" size={13} color="#1B6B46" style={st.attachIcon} />
            )}
          </View>
          <View style={st.amtRow}>
            <T style={[st.amtRs, isDraft && { color: app.ink4 }]}>₹</T>
            <T style={[st.amtTxt, isDraft && { color: app.ink3 }]} numberOfLines={1}>
              {fmtIndianAmount(amount)}
            </T>
          </View>
        </View>

        {/* Line 2: Invoice # · Date · Area  |  Status pill */}
        <View style={st.cardLine}>
          <View style={st.cardMetaRow}>
            <T style={st.cardNum} numberOfLines={1}>{numberLabel}</T>
            {!!dayLabel && <View style={st.subDot} />}
            {!!dayLabel && <T style={st.cardDate}>{dayLabel}</T>}
            {showPending && !!area && (
              <>
                <View style={st.subDot} />
                <T style={st.cardArea} numberOfLines={1}>{area}</T>
              </>
            )}
          </View>
          <StatusPill status={status} tone={tone} />
        </View>

        {/* Line 3: Ageing/Due OR Payment Mode/Bank OR Location  |  Balance Due / Mobile */}
        {(!!line3Left || showPending || (!!mobile && line3Icon !== 'call-outline')) && (
          <View style={[st.cardLine, st.cardLine3]}>
            <View style={st.line3LeftWrap}>
              {!!line3Icon && <Ionicons name={line3Icon as never} size={11.5} color={line3Color} />}
              <T style={[st.line3Txt, { color: line3Color }]} numberOfLines={1}>
                {line3Left}
              </T>
            </View>
            {showPending ? (
              <T style={st.balTxt} numberOfLines={1}>Bal ₹{fmtIndianAmount(balance)}</T>
            ) : !!mobile && line3Icon !== 'call-outline' ? (
              <T style={st.mobileTxt} numberOfLines={1}>{mobile}</T>
            ) : null}
          </View>
        )}
      </View>
    </Pressable>
  );
}

function StatusLabel(s: InvoiceDisplayStatus): string {
  return s === 'Partial' ? 'Partial' : s;
}

const fmtIndianAmount = fmtIndian;

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: app.canvas },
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
  mainTabWrap: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 2 },
  mainTabBar: {
    flexDirection: 'row', backgroundColor: '#EAF0EC', borderRadius: 13, padding: 3,
    borderWidth: 1, borderColor: '#D6E0DA',
  },
  mainTabPill: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    height: 36, borderRadius: 10,
  },
  mainTabPillOn: { backgroundColor: lux.heroMid },
  mainTabTxt: { fontFamily: font.bold, fontSize: 12.5, color: lux.inkSoft },
  mainTabTxtOn: { color: '#FFFFFF' },
  pad: { paddingHorizontal: 16 },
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
  titleTopRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: font.serif, fontSize: 31, color: '#FFFFFF', letterSpacing: -0.5, lineHeight: 35 },
  titleMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  titleMetaDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#34D399' },
  titleMeta: { fontFamily: font.med, fontSize: 11.5, color: '#C8A96B', letterSpacing: 0.2 },
  newBtn: {
    height: 38,
    borderRadius: 999,
    backgroundColor: KEEP_GOLD,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 11,
    paddingRight: 15,
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  newTxt: { fontSize: 13, fontFamily: font.bold, color: KEEP_DARK },

  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
  },
  search: {
    flex: 1,
    height: 48,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E7E3D8',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    shadowColor: '#111D17',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  searchInput: { flex: 1, fontFamily: font.med, fontSize: 13.5, color: app.ink, padding: 0, height: '100%' },
  filterBtn: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E7E3D8',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#111D17',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  filterBtnOn: {
    backgroundColor: '#0F5132',
    borderColor: '#0F5132',
  },
  filterBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: KEEP_GOLD,
    borderWidth: 2,
    borderColor: app.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBadgeTxt: { fontFamily: font.bold, fontSize: 9.5, color: KEEP_DARK },

  activeRow: { gap: 8, paddingRight: 4, alignItems: 'center' },
  activePill: {
    height: 29,
    borderRadius: 999,
    backgroundColor: '#E6F0EB',
    borderWidth: 1,
    borderColor: 'rgba(15, 81, 50, 0.22)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
  },
  activePillTxt: { fontFamily: font.semi, fontSize: 11.5, color: '#0F5132' },
  clearAllBtn: { paddingHorizontal: 8, paddingVertical: 4 },
  clearAllTxt: { fontFamily: font.bold, fontSize: 11.5, color: '#BE123C' },

  /* Ultra-compact Single-Row 5-Column Stats Ribbon */
  ribbon: {
    marginTop: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E7E3',
    overflow: 'hidden',
    shadowColor: '#111D17',
    shadowOpacity: 0.035,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  ribbonRow: { flexDirection: 'row', alignItems: 'stretch', padding: 3 },
  ribbonCell: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 2,
    borderRadius: 10,
  },
  ribbonSep: {
    borderLeftWidth: 1,
    borderLeftColor: '#EDF1EE',
    borderTopLeftRadius: 0,
    borderBottomLeftRadius: 0,
  },
  ribbonCellOn: {
    backgroundColor: '#E2F0E8',
    borderWidth: 1,
    borderColor: '#1B6B46',
  },
  ribbonTop: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  ribbonDot: { width: 5, height: 5, borderRadius: 2.5 },
  ribbonLbl: { fontFamily: font.semi, fontSize: 9.5, color: '#586B61' },
  ribbonLblOn: { fontFamily: font.bold, color: '#134E34' },
  ribbonCount: { fontFamily: font.bold, fontSize: 13.5, lineHeight: 16, color: '#183024', marginTop: 2 },
  ribbonCountOn: { color: '#134E34' },
  ribbonAmt: { fontFamily: font.med, fontSize: 9.5, lineHeight: 11, color: '#6E7E75', marginTop: 1 },
  ribbonAmtOn: { fontFamily: font.semi, color: '#1B6B46' },
  healthTrack: {
    flexDirection: 'row',
    height: 3,
    backgroundColor: '#EDF1EE',
  },
  healthSeg: { height: '100%' },

  /* Unified Filter Bottom Sheet — moderate light sage header/footer separation */
  modalOverlay: { flex: 1, backgroundColor: 'rgba(17, 29, 23, 0.36)', justifyContent: 'flex-end' },
  filterSheet: {
    backgroundColor: '#FAF9F6',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '84%',
    overflow: 'hidden',
  },
  fsHeadBand: {
    backgroundColor: '#EEF4F0',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#D7E3DB',
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#B9CBC0',
    marginBottom: 12,
  },
  fsHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  fsHeadLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 11, minWidth: 0 },
  fsHeadIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#DCEAE2',
    borderWidth: 1,
    borderColor: '#C5D8CD',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fsTitle: { fontFamily: font.serif, fontSize: 24, lineHeight: 28, color: '#183024', letterSpacing: -0.3 },
  fsSub: { fontFamily: font.reg, fontSize: 12, color: '#586E62', marginTop: 1 },
  fsClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D7E3DB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fsScroll: { backgroundColor: '#FAF9F6' },
  fsBody: { paddingHorizontal: 20, paddingBottom: 18 },
  fsLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18, marginBottom: 9 },
  fsLabel: { fontFamily: font.bold, fontSize: 10.5, letterSpacing: 0.9, color: '#5C7065', marginTop: 18, marginBottom: 9 },
  fsMoreLink: { fontFamily: font.semi, fontSize: 12, color: '#1B6B46' },
  fsChipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  fsPill: {
    paddingHorizontal: 14,
    paddingVertical: 8.5,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E1E6E2',
  },
  fsPillOn: { backgroundColor: '#E2F0E8', borderColor: '#1B6B46', borderWidth: 1.5 },
  fsPillTxt: { fontFamily: font.semi, fontSize: 12.5, color: '#45574D' },
  fsPillTxtOn: { color: '#134E34', fontFamily: font.bold },
  fsPickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DFE5E1',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  fsPickerIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#E6F1EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fsPickerTxt: { flex: 1, fontFamily: font.semi, fontSize: 13.5, color: '#183024' },
  fsFootBand: {
    backgroundColor: '#EEF4F0',
    borderTopWidth: 1,
    borderTopColor: '#D7E3DB',
  },
  fsFoot: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 14,
  },
  fsResetBtn: {
    height: 46,
    paddingHorizontal: 22,
    borderRadius: 13,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#C6D4CB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fsResetTxt: { fontFamily: font.bold, fontSize: 14, color: '#354B40' },
  fsApplyBtn: {
    flex: 1,
    height: 46,
    borderRadius: 13,
    backgroundColor: '#1B6B46',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fsApplyTxt: { fontFamily: font.bold, fontSize: 14, color: '#FFFFFF' },

  listContent: { paddingHorizontal: 16, paddingTop: 2, paddingBottom: 118 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 56 },

  skCard: {
    backgroundColor: app.surface, borderRadius: 22, paddingVertical: 13, paddingHorizontal: 14,
    flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: 'rgba(238,232,223,0.7)',
  },

  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 17,
    paddingVertical: 11,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderWidth: 1,
    borderColor: '#E5EAE6',
    shadowColor: '#111D17',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  avatar: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  avatarTxt: { fontSize: 12.5, fontFamily: font.bold, letterSpacing: 0.2 },
  cardBody: { flex: 1, minWidth: 0, gap: 3 },
  cardLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardNameWrap: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 3 },
  cardName: { flexShrink: 1, fontSize: 13.5, fontFamily: font.bold, color: '#183024', letterSpacing: -0.1 },
  attachIcon: { marginLeft: 1 },
  cardMetaRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 5 },
  cardNum: { fontSize: 11, fontFamily: font.semi, color: '#586B61', flexShrink: 0 },
  subDot: { width: 2.5, height: 2.5, borderRadius: 2, backgroundColor: '#A9B6AF' },
  cardDate: { fontSize: 11, fontFamily: font.med, color: '#6E7E75', flexShrink: 0 },
  cardArea: { fontSize: 10.5, fontFamily: font.med, color: '#7D8C84', flexShrink: 1 },
  amtRow: { flexDirection: 'row', alignItems: 'baseline', flexShrink: 0 },
  amtRs: { fontSize: 12, fontFamily: font.semi, color: '#586B61', marginRight: 1 },
  amtTxt: { fontFamily: font.serif, fontSize: 20, lineHeight: 22, color: '#183024', letterSpacing: -0.2 },
  cardLine3: {
    marginTop: 2,
    paddingTop: 5,
    borderTopWidth: 1,
    borderTopColor: '#F0F3F0',
  },
  line3LeftWrap: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 4 },
  line3Txt: { flexShrink: 1, fontSize: 10.5, fontFamily: font.semi },
  balTxt: { fontSize: 10.5, fontFamily: font.bold, color: '#BE123C', flexShrink: 0 },
  mobileTxt: { fontSize: 10.5, fontFamily: font.med, color: '#6E7E75', flexShrink: 0 },

  stateCard: {
    marginTop: 18, backgroundColor: app.surface, borderRadius: 22, borderWidth: 1, borderColor: app.hair,
    paddingVertical: 30, paddingHorizontal: 22, alignItems: 'center', ...app.card,
  },
  stateIcon: { width: 54, height: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  stateTitle: { fontFamily: font.serif, fontSize: 24, color: app.ink, letterSpacing: -0.3 },
  stateSub: { fontSize: 12.5, fontFamily: font.med, color: app.ink3, textAlign: 'center', marginTop: 4, lineHeight: 18 },
  retryBtn: {
    marginTop: 16, height: 42, borderRadius: 14, backgroundColor: app.ink, paddingHorizontal: 18,
    flexDirection: 'row', alignItems: 'center', gap: 6,
  },
  retryTxt: { fontSize: 12.5, fontFamily: font.bold, color: '#fff' },
  footTxt: { fontSize: 11, fontFamily: font.med, color: app.ink4 },
});
