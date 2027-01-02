/**
 * Customers master screen — clickable stat filters, CSV/Excel/PDF export,
 * 3-tab mobile detail overlay (Overview | Transactions | Statement),
 * and Clone / Email / Call / WhatsApp / Edit / Delete actions.
 */
import * as Haptics from 'expo-haptics';
import { Stack, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Linking, RefreshControl, StyleSheet,
} from 'react-native';

import {
  ApiError, CustomerListFilter, CustomerListRow, PartyDetailData, deleteCustomer,
  getCustomerDetail, getCustomerProfileTab, getCustomerStatementTab, getCustomerStats,
  getCustomerTags, getCustomerTypes, getCustomersPage, toggleCustomerStatus,
} from '@/lib/api';
import { fmtIndian, font, lux, luxShadow, toDecimalText } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { BrandLoader } from '@/lib/BrandLoader';
import { CustomerGroupsView } from '@/lib/CustomerGroupsView';
import {
  CustomerStatementTab, CustomerTransactionsTab, StatementPayload, TxSection,
} from '@/lib/CustomerProfileTabs';
import { DatePreset, presetDates } from '@/lib/datePresets';
import {
  CarouselImage, DetailAddressBlock, DetailGallery, DetailHeroCard, DetailInfoRow, DetailSection, DetailSheet,
  DetailStatusToggle, ImageCarouselModal, extractImageAttachments, detailFooterStyles as df,
} from '@/lib/DetailSheet';
import { ExportFormat, ExportSheet, exportAndSaveFile } from '@/lib/exportClient';
import { avatarTone, compactInr, initialsOf } from '@/lib/invoiceKit';
import { RowAvatar } from '@/lib/RowAvatar';
import {
  ModuleEmptyState, ModuleHeader, SearchFilterRow, StatsRibbon, StatsRibbonItem,
  moduleStyles as ms,
} from '@/lib/ModuleUI';
import {
  EMPTY_PARTY_FILTER, PartyFilterSheet, PartyFilterState, countPartyFilters,
} from '@/lib/PartyFilterSheet';
import { FOOT } from '@/lib/sheetCurve';
import { T } from '@/lib/T';
import { useToast } from '@/lib/Toast';
import { MOD_UID, useModuleAccess } from '@/lib/useModuleAccess';
import { FlatList, Ionicons, KEEP_DARK, KEEP_GOLD, Pressable, View } from '@/lib/ThemeUI';

const ROW_LIMIT = 25;
type StatKey = 'all' | 'active' | 'collect' | 'pay';
type DetailTab = 'overview' | 'transactions' | 'statement';

function parseCustomerImages(row: CustomerListRow | null | undefined, detailAttachments?: Array<Record<string, any>>): CarouselImage[] {
  const out: CarouselImage[] = [];
  const seen = new Set<string>();
  const add = (url: unknown, name?: string) => {
    const s = String(url ?? '').trim();
    if (!s || !/^https?:\/\//i.test(s) || seen.has(s)) return;
    seen.add(s);
    out.push({ url: s, name });
  };
  if (row) {
    add(row.Image, String(row.Name ?? 'Customer'));
    add(row.PrimaryImageUrl, String(row.Name ?? 'Customer'));
    if (row.AttachmentsJson) {
      try {
        const parsed = JSON.parse(row.AttachmentsJson);
        if (Array.isArray(parsed)) {
          for (const it of parsed) {
            const u = String(it?.url ?? it?.Url ?? '').trim();
            if (u && /\.(jpe?g|png|webp|gif|bmp|heic)(\?.*)?$/i.test(String(it?.name ?? u))) {
              add(u, String(it?.name ?? 'Image'));
            }
          }
        }
      } catch { /* ignore malformed json */ }
    }
  }
  if (detailAttachments?.length) {
    for (const im of extractImageAttachments(detailAttachments)) add(im.url, im.name);
  }
  return out;
}

export default function CustomersScreen() {
  const { session } = useAuth();
  const toast = useToast();
  const access = useModuleAccess(session, MOD_UID.Customers);
  const canGroups = access.canTab('groups');
  const canCreate = access.canAction('create');
  const canEdit = access.canAction('edit');
  const canDelete = access.canAction('delete');
  const canExport = access.canAction('export');
  const canClone = access.canAction('clone') && canCreate;
  const dateFmt = session?.GenSettings?.ListDateFormat ?? 'd M Y';
  const [mainTab, setMainTab] = useState<'customers' | 'groups'>('customers');
  const [groupCreateTick, setGroupCreateTick] = useState(0);
  const [groupTotal, setGroupTotal] = useState(0);

  /* If role/plan disables Groups, stay strictly on Customers */
  useEffect(() => {
    if (access.ready && !canGroups && mainTab === 'groups') {
      setMainTab('customers');
    }
  }, [access.ready, canGroups, mainTab]);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [activeStat, setActiveStat] = useState<StatKey>('all');
  const [rows, setRows] = useState<CustomerListRow[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [statsLoaded, setStatsLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const reqId = useRef(0);

  /* Filter sheet state */
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterState, setFilterState] = useState<PartyFilterState>(EMPTY_PARTY_FILTER);
  const [filterCustTypes, setFilterCustTypes] = useState<Array<{ CustomerTypeUID: number; TypeName: string }>>([]);
  const [filterTags, setFilterTags] = useState<string[]>([]);
  const [statusBusy, setStatusBusy] = useState(false);

  useEffect(() => {
    if (!filterOpen || !session) return;
    if (filterCustTypes.length === 0) getCustomerTypes().then(setFilterCustTypes).catch(() => {});
    if (filterTags.length === 0) getCustomerTags(session).then(setFilterTags).catch(() => {});
  }, [filterOpen, session, filterCustTypes.length, filterTags.length]);

  /* Export sheet state */
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);

  /* Common DetailSheet state + 3 tabs */
  const [selectedRow, setSelectedRow] = useState<CustomerListRow | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('overview');
  const [detail, setDetail] = useState<PartyDetailData | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  /* Transactions tab state (lazy loaded per selected customer) */
  const [txSections, setTxSections] = useState<TxSection[]>([]);
  const [txLoadedFor, setTxLoadedFor] = useState<number>(0);
  const [txLoading, setTxLoading] = useState(false);
  const [txError, setTxError] = useState('');

  /* Statement tab state (lazy loaded per selected customer + date range) */
  const [stmtPreset, setStmtPreset] = useState<DatePreset>('current_fy');
  const [stmtData, setStmtData] = useState<StatementPayload | null>(null);
  const [stmtLoadedKey, setStmtLoadedKey] = useState('');
  const [stmtLoading, setStmtLoading] = useState(false);
  const [stmtError, setStmtError] = useState('');

  /* Image preview carousel (3s auto-slide) */
  const [carouselOpen, setCarouselOpen] = useState(false);
  const [carouselImages, setCarouselImages] = useState<CarouselImage[]>([]);
  const [carouselTitle, setCarouselTitle] = useState('Images');

  const openCarousel = (imgs: CarouselImage[], title: string) => {
    if (imgs.length === 0) return;
    setCarouselImages(imgs);
    setCarouselTitle(title);
    setCarouselOpen(true);
  };

  /* Add / Edit / Clone form state */
  const hasMounted = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (hasMounted.current) fetchPage(1, true);
      hasMounted.current = true;
    }, [fetchPage]),
  );

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 280);
    return () => clearTimeout(t);
  }, [search]);

  /* Active backend filter shared by BOTH list query AND export query */
  const extraFilter = useMemo<Omit<CustomerListFilter, 'SearchAllData'>>(() => {
    const out: Omit<CustomerListFilter, 'SearchAllData'> = {};
    if (activeStat === 'active') out.IsActive = 1;
    else if (filterState.IsActive === 0 || filterState.IsActive === 1) out.IsActive = filterState.IsActive;

    if (activeStat === 'collect') out.BalanceType = 'Debit';
    else if (activeStat === 'pay') out.BalanceType = 'Credit';
    else if (filterState.BalanceType) out.BalanceType = filterState.BalanceType;

    if (filterState.CustomerTypeUIDs.length > 0) out.CustomerTypeUIDs = filterState.CustomerTypeUIDs;
    if (filterState.Tags.length > 0) out.Tags = filterState.Tags;
    if (filterState.SortKey === 'name_asc') out.NameSorting = 1;
    else if (filterState.SortKey === 'name_desc') out.NameSorting = 2;
    else if (filterState.SortKey === 'bal_asc') out.BalanceSorting = 1;
    else if (filterState.SortKey === 'bal_desc') out.BalanceSorting = 2;
    return out;
  }, [activeStat, filterState]);

  const fetchPage = useCallback(async (pg: number, replace: boolean) => {
    if (!session) return;
    const id = ++reqId.current;
    if (replace) { setLoading(true); setError(''); } else setLoadingMore(true);
    try {
      const [res, stRes] = await Promise.all([
        getCustomersPage(session, pg, debounced, ROW_LIMIT, extraFilter),
        replace ? getCustomerStats(session).catch(() => null) : Promise.resolve(null),
      ]);
      if (id !== reqId.current) return;
      setRows((prev) => (replace ? res.rows : [...prev, ...res.rows]));
      setTotal(res.total);
      setPageNo(res.pageNo);
      if (stRes) setStats(stRes);
      setStatsLoaded(true);
    } catch (e: any) {
      if (id !== reqId.current) return;
      if (replace) setError(e?.message ?? 'Failed to load customers.');
    } finally {
      if (id === reqId.current) { setLoading(false); setLoadingMore(false); setRefreshing(false); }
    }
  }, [session, debounced, extraFilter]);

  useEffect(() => { fetchPage(1, true); }, [fetchPage]);

  const loadTransactionsTab = useCallback(async (custUID: number, force = false) => {
    if (!session || !custUID) return;
    if (!force && txLoadedFor === custUID) return;
    setTxLoading(true);
    setTxError('');
    try {
      const res = await getCustomerProfileTab(session, custUID, 'transactions');
      setTxSections((res.TxData ?? []) as TxSection[]);
      setTxLoadedFor(custUID);
    } catch (e: any) {
      setTxError(e?.message ?? 'Failed to load transactions.');
    } finally {
      setTxLoading(false);
    }
  }, [session, txLoadedFor]);

  const loadStatementTab = useCallback(async (custUID: number, preset: DatePreset, from: string, to: string, force = false) => {
    if (!session || !custUID) return;
    const key = `${custUID}:${from}:${to}`;
    if (!force && stmtLoadedKey === key) return;
    setStmtLoading(true);
    setStmtError('');
    setStmtPreset(preset);
    try {
      const res = await getCustomerStatementTab(session, custUID, from, to);
      setStmtData(res as StatementPayload);
      setStmtLoadedKey(key);
    } catch (e: any) {
      setStmtError(e?.message ?? 'Failed to load statement.');
    } finally {
      setStmtLoading(false);
    }
  }, [session, stmtLoadedKey]);

  const openDetail = useCallback(async (row: CustomerListRow) => {
    const uid = Number(row.CustomerUID);
    setSelectedRow(row);
    setDetailTab('overview');
    setDetail(null);
    setDetailError('');
    setTxSections([]);
    setTxLoadedFor(0);
    setTxError('');
    setStmtData(null);
    setStmtLoadedKey('');
    setStmtPreset('current_fy');
    setStmtError('');
    if (!session) return;
    setDetailLoading(true);
    try {
      const res = await getCustomerDetail(session, uid);
      setDetail(res);
    } catch (e: any) {
      setDetailError(e?.message ?? 'Failed to load customer details.');
    } finally {
      setDetailLoading(false);
    }
  }, [session]);

  const onSwitchDetailTab = (tab: DetailTab) => {
    setDetailTab(tab);
    const uid = Number(selectedRow?.CustomerUID ?? 0);
    if (!uid) return;
    if (tab === 'transactions') loadTransactionsTab(uid);
    if (tab === 'statement') {
      const range = presetDates(stmtPreset);
      loadStatementTab(uid, stmtPreset, range.DateFrom ?? '', range.DateTo ?? '');
    }
  };

  const handleExport = async (format: ExportFormat) => {
    if (!session || exporting) return;
    setExporting(format);
    try {
      const filter: CustomerListFilter = {
        ...extraFilter,
        ...(debounced ? { SearchAllData: debounced } : {}),
      };
      const result = await exportAndSaveFile({
        path: 'api/customers/exportCustomers',
        type: format,
        fileBaseName: 'Customer_Data',
        body: { orgId: session.Org.OrgUID, Filter: filter },
      });
      if (!result.cancelled) setExportOpen(false);
    } catch (e: any) {
      Alert.alert('Export failed', e?.message ?? 'Could not export customers.');
    } finally {
      setExporting(null);
    }
  };

  /* Real NestJS getCustomerStats keys */
  const totalCount = Number(stats.TotalCount ?? total) || total;
  const activeCount = Number(stats.ActiveCount ?? totalCount) || 0;
  const toCollectCount = Number(stats.ToCollectCount ?? 0);
  const toCollectAmount = Number(stats.ToCollectAmount ?? 0);
  const toPayCount = Number(stats.ToPayCount ?? 0);
  const toPayAmount = Number(stats.ToPayAmount ?? 0);

  const ribbonItems: StatsRibbonItem<StatKey>[] = [
    { key: 'all', label: 'Total', dot: '#B69350', value: String(totalCount), sub: 'Parties' },
    { key: 'active', label: 'Active', dot: lux.emerald, value: String(activeCount), sub: 'Live' },
    { key: 'collect', label: 'Collect', dot: '#D97706', value: compactInr(toCollectAmount), sub: `${toCollectCount} party` },
    { key: 'pay', label: 'Payable', dot: lux.red, value: compactInr(toPayAmount), sub: `${toPayCount} party` },
  ];

  const statLabels: Record<StatKey, string> = {
    all: 'Directory',
    active: 'Active only',
    collect: 'To Collect',
    pay: 'Payable',
  };

  const openCall = (mob: string) => Linking.openURL(`tel:${mob.replace(/[^\d+]/g, '')}`).catch(() => {});
  const openEmail = (email: string) => Linking.openURL(`mailto:${email}`).catch(() => {});
  const openWA = (mob: string, name: string) => {
    const d = mob.replace(/\D/g, '');
    const p = d.length === 10 ? `91${d}` : d;
    Linking.openURL(`https://wa.me/${p}?text=${encodeURIComponent(`Hello ${name}`)}`).catch(() => {});
  };

  const renderItem = ({ item }: { item: CustomerListRow }) => {
    const name = String(item.Name ?? '').trim() || 'Customer';
    const area = String(item.Area ?? '').trim();
    const mobile = String(item.MobileNumber ?? '').trim();
    const gstin = String(item.GSTIN ?? '').trim();
    const bal = Number(item.ClosingBalance ?? 0);
    const balType = String(item.ClosingBalanceType ?? 'Debit');
    const isCollect = balType === 'Debit' && bal > 0.01;
    const isPay = balType === 'Credit' && bal > 0.01;
    const rowImages = parseCustomerImages(item);

    return (
      <Pressable
        onPress={() => openDetail(item)}
        style={({ pressed }) => [st.card, pressed && { opacity: 0.88, transform: [{ scale: 0.992 }] }]}
      >
        <RowAvatar images={rowImages} name={name} inactive={Number(item.IsActive ?? 1) === 0} />
        <View style={st.body}>
          <View style={st.line}>
            <T style={st.name} numberOfLines={1}>{name}</T>
            <T style={[st.bal, isCollect ? { color: lux.amber } : isPay ? { color: lux.emerald } : { color: lux.inkMuted }]} numberOfLines={1}>
              {bal > 0.01 ? `₹${fmtIndian(bal)}` : 'Settled'}
            </T>
          </View>
          <View style={st.line}>
            <T style={st.meta} numberOfLines={1}>
              {[area || item.CompanyName, mobile].filter(Boolean).join(' · ') || 'No contact details'}
            </T>
            {bal > 0.01 && (
              <View style={[st.pill, { backgroundColor: isCollect ? lux.amberTint : lux.sageTint }]}>
                <T style={[st.pillTxt, { color: isCollect ? lux.amber : lux.emeraldDeep }]}>
                  {isCollect ? 'To Collect' : 'Advance'}
                </T>
              </View>
            )}
          </View>
          {(!!gstin || !!mobile) && (
            <View style={[st.line, st.line3]}>
              <T style={st.gstTxt} numberOfLines={1}>{gstin ? `GSTIN: ${gstin}` : 'Unregistered'}</T>
              {!!mobile && (
                <View style={st.actions}>
                  <Pressable onPress={() => openCall(mobile)} hitSlop={8} style={st.iconAct}>
                    <Ionicons name="call-outline" size={14} color={lux.emerald} />
                  </Pressable>
                  <Pressable onPress={() => openWA(mobile, name)} hitSlop={8} style={st.iconAct}>
                    <Ionicons name="logo-whatsapp" size={14} color="#15803D" />
                  </Pressable>
                </View>
              )}
            </View>
          )}
        </View>
      </Pressable>
    );
  };

  /* Detail overlay computed fields */
  const d = detail?.Data ?? {};
  const dName = String(d.Name ?? selectedRow?.Name ?? 'Customer').trim();
  const dAv = avatarTone(dName);
  const dMobile = String(d.MobileNumber ?? selectedRow?.MobileNumber ?? '').trim();
  const dEmail = String(d.EmailAddress ?? selectedRow?.EmailAddress ?? '').trim();
  const dBal = Number(selectedRow?.ClosingBalance ?? 0);
  const dBalType = String(selectedRow?.ClosingBalanceType ?? 'Debit');
  const dIsCollect = dBalType === 'Debit' && dBal > 0.01;
  const dBanks = detail?.BankDetails ?? [];
  const dUID = Number(selectedRow?.CustomerUID ?? 0);
  const dImages = useMemo(
    () => parseCustomerImages(selectedRow, detail?.Attachments),
    [selectedRow, detail?.Attachments],
  );

  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />

      <ModuleHeader
        title="Customers"
        subtitle={
          mainTab === 'groups'
            ? `${groupTotal} ${groupTotal === 1 ? 'group' : 'groups'}  ·  Customer Groups`
            : `${loading && rows.length === 0 ? 'Loading…' : `${total} ${total === 1 ? 'customer' : 'customers'}`}  ·  ${statLabels[activeStat]}`
        }
        right={
          <View style={st.hdrRight}>
            {mainTab === 'customers' && canExport && (
              <Pressable
                onPress={() => setExportOpen(true)}
                style={({ pressed }) => [st.hdrExportBtn, pressed && { opacity: 0.8 }]}
                accessibilityRole="button"
                accessibilityLabel="Export customers"
              >
                <Ionicons name="download-outline" size={17} color={lux.gold} />
              </Pressable>
            )}
            {canCreate && (
              <Pressable
                onPress={() => {
                  if (mainTab === 'groups') {
                    setGroupCreateTick((n) => n + 1);
                  } else {
                    router.push('/modules/customers/new');
                  }
                }}
                style={({ pressed }) => [st.hdrNewBtn, pressed && { opacity: 0.88, transform: [{ scale: 0.97 }] }]}
                accessibilityRole="button"
                accessibilityLabel={mainTab === 'groups' ? 'New customer group' : 'New customer'}
              >
                <Ionicons name="add" size={16} color={KEEP_DARK} />
                <T style={st.hdrNewTxt}>New</T>
              </Pressable>
            )}
          </View>
        }
      />

      {/* Customers | Groups Switcher — shown ONLY when role & plan enable Groups */}
      {canGroups && (
        <View style={st.mainTabWrap}>
          <View style={st.mainTabBar}>
            <Pressable
              onPress={() => setMainTab('customers')}
              style={[st.mainTabPill, mainTab === 'customers' && st.mainTabPillOn]}
              accessibilityRole="tab"
              accessibilityState={{ selected: mainTab === 'customers' }}
            >
              <Ionicons name="person-outline" size={14} color={mainTab === 'customers' ? '#FFFFFF' : lux.inkSoft} />
              <T style={[st.mainTabTxt, mainTab === 'customers' && st.mainTabTxtOn]}>Customers</T>
            </Pressable>
            <Pressable
              onPress={() => setMainTab('groups')}
              style={[st.mainTabPill, mainTab === 'groups' && st.mainTabPillOn]}
              accessibilityRole="tab"
              accessibilityState={{ selected: mainTab === 'groups' }}
            >
              <Ionicons name="people-outline" size={14} color={mainTab === 'groups' ? '#FFFFFF' : lux.inkSoft} />
              <T style={[st.mainTabTxt, mainTab === 'groups' && st.mainTabTxtOn]}>Groups</T>
            </Pressable>
          </View>
        </View>
      )}

      {canGroups && mainTab === 'groups' && session ? (
        <CustomerGroupsView
          session={session}
          createTick={groupCreateTick}
          canEdit={canEdit}
          canDelete={canDelete}
          onTotalChange={setGroupTotal}
        />
      ) : (
      <>
      <View style={ms.pad}>
        <SearchFilterRow
          value={search}
          onChangeText={setSearch}
          placeholder="Search name, area, mobile…"
          activeCount={countPartyFilters(filterState)}
          onOpenFilter={() => setFilterOpen(true)}
          accessibilityLabel="Search customers"
        />
        <StatsRibbon
          items={ribbonItems}
          activeKey={activeStat}
          loaded={statsLoaded}
          onSelect={(key) => {
            if (key === activeStat) return;
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            setRows([]);
            setTotal(0);
            setLoading(true);
            setActiveStat(key);
          }}
          segments={[
            { value: toCollectAmount, color: '#E59B2C' },
            { value: toPayAmount, color: '#2E8B63' },
          ]}
        />
      </View>

      <View style={{ flex: 1, marginTop: 10 }}>
        {loading && rows.length === 0 ? (
          <View style={ms.center}><BrandLoader size={22} /></View>
        ) : error && rows.length === 0 ? (
          <View style={ms.center}>
            <T style={ms.errTxt}>{error}</T>
            <Pressable onPress={() => fetchPage(1, true)} style={ms.retryBtn}><T style={ms.retryTxt}>Retry</T></Pressable>
          </View>
        ) : (
          <FlatList
            data={rows}
            keyExtractor={(r) => String(r.CustomerUID)}
            renderItem={renderItem}
            ItemSeparatorComponent={() => <View style={{ height: 9 }} />}
            contentContainerStyle={[ms.listBody, rows.length === 0 && { flexGrow: 1 }]}
            showsVerticalScrollIndicator={false}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchPage(1, true); }} tintColor={lux.emerald} colors={[lux.emerald]} />}
            onEndReached={() => { if (!loadingMore && !loading && rows.length < total) fetchPage(pageNo + 1, false); }}
            onEndReachedThreshold={0.35}
            ListFooterComponent={
              loadingMore
                ? <View style={ms.footerLoader}><ActivityIndicator size="small" color={lux.emerald} /></View>
                : rows.length > 0 && rows.length >= total
                  ? <T style={ms.footerEnd}>{total} {total === 1 ? 'customer' : 'customers'} shown</T>
                  : undefined
            }
            ListEmptyComponent={
              <ModuleEmptyState
                icon="people-outline"
                title={activeStat === 'all' ? 'No customers found' : `No ${statLabels[activeStat].toLowerCase()} customers`}
                actionLabel={debounced || activeStat !== 'all' || countPartyFilters(filterState) > 0 ? 'Clear filters' : undefined}
                onAction={debounced || activeStat !== 'all' || countPartyFilters(filterState) > 0 ? () => { setSearch(''); setDebounced(''); setActiveStat('all'); setFilterState(EMPTY_PARTY_FILTER); } : undefined}
              />
            }
          />
        )}
      </View>
      </>
      )}

      {/* Common DetailSheet Overlay — 3 Mobile Tabs (Overview | Transactions | Statement) */}
      <DetailSheet
        visible={!!selectedRow}
        title={dName}
        subtitle={[String(d.CustomerNumber ?? '').trim(), String(d.Area ?? selectedRow?.Area ?? '').trim()].filter(Boolean).join(' · ') || 'Customer Profile'}
        badgeText={selectedRow?.CustomerTypeName || undefined}
        avatarText={initialsOf(dName)}
        avatarBg={dAv.bg}
        avatarFg={dAv.fg}
        imageUrl={dImages[0]?.url ?? null}
        imageCount={dImages.length}
        onAvatarPress={dImages.length > 0 ? () => openCarousel(dImages, dName) : undefined}
        loading={detailTab === 'overview' && detailLoading}
        error={detailTab === 'overview' ? detailError : ''}
        onRetry={selectedRow ? () => openDetail(selectedRow) : undefined}
        onClose={() => setSelectedRow(null)}
        headerBottom={
          <View style={st.tabBar}>
            {([
              { key: 'overview', label: 'Overview', icon: 'person-outline' },
              { key: 'transactions', label: 'Transactions', icon: 'receipt-outline' },
              { key: 'statement', label: 'Statement', icon: 'book-outline' },
            ] as const).map((t) => {
              const active = detailTab === t.key;
              return (
                <Pressable
                  key={t.key}
                  onPress={() => onSwitchDetailTab(t.key)}
                  style={[st.tabPill, active && st.tabPillOn]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                >
                  <Ionicons name={t.icon as never} size={13} color={active ? '#FFFFFF' : lux.inkSoft} />
                  <T style={[st.tabTxt, active && st.tabTxtOn]}>{t.label}</T>
                </Pressable>
              );
            })}
          </View>
        }
        footer={
          selectedRow ? (
            <>
              {canDelete && (
                <Pressable
                  onPress={() => {
                    const uid = Number(selectedRow.CustomerUID);
                    Alert.alert('Delete Customer', `Delete "${dName}"? Customers with transactions cannot be deleted.`, [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete',
                        style: 'destructive',
                        onPress: async () => {
                          if (!session) return;
                          try {
                            await deleteCustomer(session, uid);
                            setSelectedRow(null);
                            toast.success(`Customer "${dName}" deleted.`);
                            fetchPage(1, true);
                          } catch (e: any) {
                            toast.error(e instanceof ApiError ? e.message : 'Delete failed.');
                          }
                        },
                      },
                    ]);
                  }}
                  style={st.delBtn}
                  accessibilityLabel="Delete customer"
                >
                  <Ionicons name="trash-outline" size={17} color={lux.red} />
                </Pressable>
              )}
              {canClone && (
                <Pressable
                  onPress={() => {
                    const snapshot = detail;
                    if (!snapshot) {
                      Alert.alert('Please wait', 'Customer details are still loading.');
                      return;
                    }
                    const cloneUid = String(selectedRow.CustomerUID);
                    setSelectedRow(null);
                    router.push({ pathname: '/modules/customers/edit/[uid]', params: { uid: cloneUid, clone: '1' } });
                  }}
                  style={st.smIconBtn}
                  accessibilityLabel="Clone customer"
                >
                  <Ionicons name="copy-outline" size={17} color={lux.slate} />
                </Pressable>
              )}
              {!!dEmail && (
                <Pressable onPress={() => openEmail(dEmail)} style={st.smIconBtn} accessibilityLabel="Email customer">
                  <Ionicons name="mail-outline" size={17} color={lux.emeraldDeep} />
                </Pressable>
              )}
              {!!dMobile && (
                <Pressable onPress={() => openCall(dMobile)} style={st.smIconBtn} accessibilityLabel="Call customer">
                  <Ionicons name="call-outline" size={17} color={lux.emeraldDeep} />
                </Pressable>
              )}
              {!!dMobile && (
                <Pressable onPress={() => openWA(dMobile, dName)} style={st.smIconBtn} accessibilityLabel="WhatsApp customer">
                  <Ionicons name="logo-whatsapp" size={17} color="#15803D" />
                </Pressable>
              )}
              {canEdit && (
                <Pressable
                  onPress={() => {
                    const uid = String(selectedRow.CustomerUID);
                    setSelectedRow(null);
                    router.push({ pathname: '/modules/customers/edit/[uid]', params: { uid } });
                  }}
                  style={df.btnPrimary}
                >
                  <Ionicons name="create-outline" size={16} color="#FFFFFF" />
                  <T style={df.btnPrimaryTxt}>Edit</T>
                </Pressable>
              )}
            </>
          ) : undefined
        }
      >
        {detailTab === 'overview' && (
          <>
            <DetailHeroCard
              label="CLOSING BALANCE"
              value={dBal > 0.01 ? `₹${fmtIndian(dBal)}` : 'Settled'}
              valueColor={dIsCollect ? lux.amber : dBal > 0.01 ? lux.emeraldDeep : lux.inkMuted}
              statusText={dBal > 0.01 ? (dIsCollect ? 'To Collect' : 'Advance') : 'Clear'}
              statusBg={dIsCollect ? lux.amberTint : lux.sageTint}
              statusFg={dIsCollect ? lux.amber : lux.emeraldDeep}
              kpis={[
                { label: 'Opening', value: Number(d.OpeningBalance ?? 0) > 0 ? `₹${fmtIndian(Number(d.OpeningBalance))}` : '—' },
                { label: 'Credit Limit', value: Number(d.CreditLimit ?? 0) > 0 ? `₹${fmtIndian(Number(d.CreditLimit))}` : '—' },
                { label: 'Credit Days', value: Number(d.CreditPeriod ?? 0) > 0 ? `${d.CreditPeriod}d` : '—' },
              ]}
            />

            <DetailStatusToggle
              active={Number(d.IsActive ?? selectedRow?.IsActive ?? 1) === 1}
              busy={statusBusy}
              disabled={!canEdit}
              entityLabel="Customer"
              onToggle={async (next) => {
                if (!session || !selectedRow || statusBusy) return;
                const uid = Number(selectedRow.CustomerUID);
                const flag: 0 | 1 = next ? 1 : 0;
                setStatusBusy(true);
                try {
                  await toggleCustomerStatus(session, uid, flag);
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                  setSelectedRow((prev) => (prev ? { ...prev, IsActive: flag } : prev));
                  setDetail((prev) => (prev ? { ...prev, Data: { ...prev.Data, IsActive: flag } } : prev));
                  setRows((prev) => prev.map((r) => (Number(r.CustomerUID) === uid ? { ...r, IsActive: flag } : r)));
                  toast.success(`Customer marked ${next ? 'Active' : 'Inactive'}.`);
                  getCustomerStats(session).then((s) => s && setStats(s)).catch(() => {});
                } catch (e: any) {
                  toast.error(e instanceof ApiError ? e.message : 'Failed to update status.');
                } finally {
                  setStatusBusy(false);
                }
              }}
            />

            <DetailSection title="CONTACT & IDENTITY">
              <DetailInfoRow icon="call-outline" label="Mobile" value={d.MobileNumber} />
              <DetailInfoRow icon="mail-outline" label="Email" value={d.EmailAddress} divided />
              <DetailInfoRow icon="business-outline" label="Company" value={d.CompanyName} divided />
              <DetailInfoRow icon="person-outline" label="Contact Person" value={d.ContactPerson} divided />
              <DetailInfoRow icon="call-outline" label="Work Phone" value={d.WorkPhone || d.LandlineNumber} divided />
              <DetailInfoRow icon="shield-checkmark-outline" label="GSTIN" value={d.GSTIN} divided />
              <DetailInfoRow icon="card-outline" label="PAN" value={d.PANNumber} divided />
              <DetailInfoRow icon="pricetag-outline" label="Default Discount" value={Number(d.DiscountPercent ?? 0) > 0 ? `${toDecimalText(d.DiscountPercent, 0)}%` : ''} divided />
            </DetailSection>

            {(detail?.BillingAddr || detail?.ShippingAddr) && (
              <DetailSection title="ADDRESSES">
                <DetailAddressBlock label="BILLING ADDRESS" addr={detail?.BillingAddr} />
                <DetailAddressBlock label="SHIPPING ADDRESS" addr={detail?.ShippingAddr} />
              </DetailSection>
            )}

            {dBanks.length > 0 && (
              <DetailSection title="BANK & UPI DETAILS" rightBadge={`${dBanks.length}`}>
                {dBanks.map((b, i) => (
                  <View key={String(b.CustBankDetUID ?? i)} style={i > 0 ? st.bankDiv : undefined}>
                    <DetailInfoRow label="Holder" value={b.BankAccountHolderName} />
                    <DetailInfoRow label="Account No." value={b.BankAccountNumber} />
                    <DetailInfoRow label="IFSC" value={b.BankIFSC_Code} />
                    <DetailInfoRow label="Branch" value={b.BankBranchName} />
                    <DetailInfoRow label="UPI ID" value={b.UPI_Id} />
                  </View>
                ))}
              </DetailSection>
            )}

            {!!detail?.Attachments?.length && <DetailGallery attachments={detail.Attachments} />}

            {(!!d.Notes || !!d.Tags) && (
              <DetailSection title="NOTES & TAGS">
                <DetailInfoRow label="Tags" value={d.Tags} />
                <DetailInfoRow label="Notes" value={d.Notes} divided={!!d.Tags} />
              </DetailSection>
            )}
          </>
        )}

        {detailTab === 'transactions' && (
          <CustomerTransactionsTab
            sections={txSections}
            loading={txLoading}
            error={txError}
            dateFmt={dateFmt}
            onRetry={() => loadTransactionsTab(dUID, true)}
            onOpenTx={(route) => {
              setSelectedRow(null);
              setTimeout(() => router.push(route as any), 160);
            }}
          />
        )}

        {detailTab === 'statement' && (
          <CustomerStatementTab
            data={stmtData}
            customerName={dName}
            preset={stmtPreset}
            loading={stmtLoading}
            error={stmtError}
            dateFmt={dateFmt}
            onSelectPreset={(preset, from, to) => loadStatementTab(dUID, preset, from, to)}
            onRetry={() => {
              const range = presetDates(stmtPreset);
              loadStatementTab(dUID, stmtPreset, range.DateFrom ?? '', range.DateTo ?? '', true);
            }}
          />
        )}
      </DetailSheet>

      <ImageCarouselModal
        visible={carouselOpen}
        images={carouselImages}
        title={carouselTitle}
        onClose={() => setCarouselOpen(false)}
      />

      <PartyFilterSheet
        visible={filterOpen}
        title="Filter Customers"
        subtitle="Refine by status, balance, type, tags or sort order"
        mode="customer"
        value={filterState}
        customerTypes={filterCustTypes}
        tags={filterTags}
        onApply={(next) => {
          // Unchanged filter triggers no reload, so the loader would never stop
          if (JSON.stringify(next) === JSON.stringify(filterState)) return;
          setRows([]);
          setTotal(0);
          setLoading(true);
          setFilterState(next);
        }}
        onClose={() => setFilterOpen(false)}
      />

      <ExportSheet
        visible={exportOpen}
        title="Export Customers"
        subtitle={`Current view: ${statLabels[activeStat]}${debounced ? ` · "${debounced}"` : ''}`}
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

  mainTabWrap: { paddingHorizontal: 16, paddingTop: 10 },
  mainTabBar: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: '#E3ECE5',
    borderRadius: 13,
    padding: 3,
  },
  mainTabPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 10,
  },
  mainTabPillOn: { backgroundColor: lux.emerald },
  mainTabTxt: { fontFamily: font.semi, fontSize: 12.5, color: lux.inkSoft },
  mainTabTxtOn: { color: '#FFFFFF', fontFamily: font.bold },

  tabBar: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 12,
    backgroundColor: '#E3ECE5',
    borderRadius: 12,
    padding: 3,
  },
  tabPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 7,
    borderRadius: 9,
  },
  tabPillOn: { backgroundColor: lux.emerald },
  tabTxt: { fontFamily: font.semi, fontSize: 11.5, color: lux.inkSoft },
  tabTxtOn: { color: '#FFFFFF' },

  card: {
    backgroundColor: lux.white, borderRadius: 17, paddingVertical: 11, paddingHorizontal: 13,
    flexDirection: 'row', alignItems: 'center', gap: 11, borderWidth: 1, borderColor: lux.line, ...luxShadow,
  },
  body: { flex: 1, minWidth: 0, gap: 3 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  name: { flex: 1, fontSize: 14, fontFamily: font.bold, color: lux.ink },
  bal: { fontFamily: font.serif, fontSize: 18, lineHeight: 21, flexShrink: 0 },
  meta: { flex: 1, fontSize: 11.5, fontFamily: font.med, color: lux.inkMuted },
  pill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  pillTxt: { fontSize: 9.5, fontFamily: font.bold },
  line3: { marginTop: 2, paddingTop: 5, borderTopWidth: 1, borderTopColor: '#F0F3F0' },
  gstTxt: { flex: 1, fontSize: 10.5, fontFamily: font.med, color: lux.inkFaint },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconAct: { width: 26, height: 26, borderRadius: 8, backgroundColor: lux.sageTint, alignItems: 'center', justifyContent: 'center' },
  bankDiv: { borderTopWidth: 1, borderTopColor: '#EDF1EE', paddingTop: 8, marginTop: 6 },
  delBtn: { width: 40, height: FOOT.btn, borderRadius: FOOT.radius, backgroundColor: lux.redTint, borderWidth: 1, borderColor: '#F4CBD5', alignItems: 'center', justifyContent: 'center' },
  smIconBtn: { width: 40, height: FOOT.btn, borderRadius: FOOT.radius, backgroundColor: lux.white, borderWidth: 1, borderColor: '#C6D4CB', alignItems: 'center', justifyContent: 'center' },
});
