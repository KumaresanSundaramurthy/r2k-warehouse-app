/**
 * Shared quiet-luxury Products screen (catalog + live inventory levels):
 * - Role-based permissions (`MOD_UID.Products`)
 * - Option A instant stat filtering + mini BrandLoader
 * - List image thumbnail (with icon fallback) + 3s auto-slide ImageCarouselModal
 * - 3-tab DetailSheet (`Overview | Transactions | Stock`) + Active/Inactive toggle + Clone
 * - Moderate-toned Filter Sheet (`ProductType`, `Category`, `Sort`)
 * - CSV / Excel export via NestJS `GET api/inventory/export`
 * - Toast notifications on Create / Update / Clone / Delete / Status toggle
 */
import * as Haptics from 'expo-haptics';
import { Stack, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, RefreshControl, StyleSheet,
} from 'react-native';

import {
  ApiError, ProductDetailData, deleteProduct, getProductDetail, getProductDropdowns,
  getProductProfileTab, getProductListPage, getStats, getStockPage, toggleProductStatus, type StockRow,
} from '@/lib/api';
import { fmtIndian, fmtNum, font, lux, luxShadow, toDecimalText } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { BrandLoader } from '@/lib/BrandLoader';
import { fmtDate } from '@/lib/datePresets';
import {
  CarouselImage, DetailGallery, DetailHeroCard, DetailInfoRow, DetailSection, DetailSheet,
  DetailStatusToggle, ImageCarouselModal, extractImageAttachments, detailFooterStyles as df,
} from '@/lib/DetailSheet';
import { ExportFormat, ExportSheet, exportAndSaveFile } from '@/lib/exportClient';
import {
  ModuleEmptyState, ModuleHeader, SearchFilterRow, StatsRibbon, StatsRibbonItem,
  moduleStyles as ms, statusPillTone,
} from '@/lib/ModuleUI';
import { RowAvatar } from '@/lib/RowAvatar';
import {
  ProductBrandsTab, ProductCategoriesTab, ProductSizesTab,
} from '@/lib/ProductCatalogTabs';
import {
  EMPTY_PRODUCT_FILTER, ProductFilterSheet, ProductFilterState,
  countProductFilters, productFilterToQuery,
} from '@/lib/ProductFilterSheet';
import {
  ProductGroupsTab, ProductPriceListsTab,
} from '@/lib/ProductGroupsAndPricesTabs';
import { FOOT } from '@/lib/sheetCurve';
import { T } from '@/lib/T';
import { useToast } from '@/lib/Toast';
import { MOD_UID, useModuleAccess } from '@/lib/useModuleAccess';
import { FlatList, Ionicons, KEEP_DARK, KEEP_GOLD, Pressable, ScrollView, View } from '@/lib/ThemeUI';

type StockStatus = 'All' | 'Positive' | 'LowStock' | 'OutOfStock';
type DetailTab = 'overview' | 'transactions' | 'stock';
type ProdMainTab = 'items' | 'groups' | 'pricelists' | 'categories' | 'brands' | 'sizes';
const ROW_LIMIT = 25;

const PROD_TABS: Array<{ key: ProdMainTab; label: string; icon: string }> = [
  { key: 'items', label: 'Items', icon: 'cube-outline' },
  { key: 'groups', label: 'Groups', icon: 'git-merge-outline' },
  { key: 'pricelists', label: 'Price Lists', icon: 'pricetags-outline' },
  { key: 'categories', label: 'Categories', icon: 'layers-outline' },
  { key: 'brands', label: 'Brands', icon: 'ribbon-outline' },
  { key: 'sizes', label: 'Sizes', icon: 'resize-outline' },
];

const MOD_ROUTE: Record<number, { label: string; routePrefix: string; isOut: boolean }> = {
  103: { label: 'Invoice', routePrefix: '/modules/invoices', isOut: true },
  105: { label: 'Purchase', routePrefix: '/modules/purchase', isOut: false },
  106: { label: 'Sales Return', routePrefix: '/modules/sales-return', isOut: false },
  108: { label: 'Purchase Return', routePrefix: '/modules/purchase-return', isOut: true },
  112: { label: 'Challan', routePrefix: '/modules/delivery-challan', isOut: true },
  101: { label: 'Quote', routePrefix: '/modules/quotations', isOut: false },
  102: { label: 'Order', routePrefix: '/modules/sales-orders', isOut: true },
  104: { label: 'PO', routePrefix: '/modules/purchase-orders', isOut: false },
};

function stockTone(row: { AvailableQuantity?: number | string; LowStockAlertAt?: number | string }): { fg: string; bg: string; label: string } {
  const qty = Number(row.AvailableQuantity || 0);
  const low = Number(row.LowStockAlertAt || 0);
  if (qty <= 0) return { fg: lux.red, bg: lux.redTint, label: 'Out of stock' };
  if (low > 0 && qty <= low) return { fg: lux.amber, bg: lux.amberTint, label: 'Low stock' };
  return { fg: lux.emeraldDeep, bg: lux.sageTint, label: 'In stock' };
}

function parseProductImages(row: StockRow | null | undefined, detailAttachments?: Array<Record<string, any>>): CarouselImage[] {
  const out: CarouselImage[] = [];
  const seen = new Set<string>();
  const add = (url: unknown, name?: string) => {
    const s = String(url ?? '').trim();
    if (!s || !/^https?:\/\//i.test(s) || seen.has(s)) return;
    seen.add(s);
    out.push({ url: s, name });
  };
  if (row) {
    if (row.AttachmentsJson) {
      try {
        const parsed = JSON.parse(row.AttachmentsJson);
        if (Array.isArray(parsed)) {
          for (const it of parsed) {
            const u = String(it?.url ?? it?.Url ?? '').trim();
            if (u) add(u, String(it?.name ?? it?.Name ?? row.ItemName ?? 'Image'));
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

/* The same filter in the shape the products list API takes (1 = ascending, other = descending) */
function toListFilter(filter: Record<string, unknown>) {
  const { Search, CategoryUID, SortBy, SortDir, ProductType } = filter as Record<string, any>;
  const dir = SortDir === 'ASC' ? 1 : 2;
  return {
    ...(Search ? { SearchAllData: Search } : {}),
    ...(CategoryUID ? { Category: CategoryUID } : {}),
    ...(ProductType ? { ProductType } : {}),
    ...(SortBy === 'ItemName' ? { NameSorting: dir } : {}),
    ...(SortBy === 'Qty' ? { QtySorting: dir } : {}),
    ...(SortBy === 'SellingPrice' ? { SellingPriceSorting: dir } : {}),
  };
}

export default function ProductsScreen({ showBack = true }: { showBack?: boolean }) {
  const { session } = useAuth();
  const toast = useToast();
  const access = useModuleAccess(session, MOD_UID.Products);
  const canCreate = access.canAction('create');
  const canEdit = access.canAction('edit');
  const canDelete = access.canAction('delete');
  const canExport = access.canAction('export');
  const canClone = access.canAction('clone') && canCreate;
  const dateFmt = session?.GenSettings?.ListDateFormat ?? 'd M Y';

  /* Role-gated Product Tabs (hides bar if only 1 tab is permitted) */
  const allowedTabs = useMemo(
    () => PROD_TABS.filter((t) => access.canTab(t.key)),
    [access],
  );
  const [mainTab, setMainTab] = useState<ProdMainTab>('items');
  const [tabCreateTick, setTabCreateTick] = useState<Record<ProdMainTab, number>>({
    items: 0, groups: 0, pricelists: 0, categories: 0, brands: 0, sizes: 0,
  });
  const [tabTotals, setTabTotals] = useState<Partial<Record<ProdMainTab, number>>>({});
  /* Must stay the same function between renders: the tabs reload when it changes */
  const totalSetters = useMemo(() => {
    const make = (key: ProdMainTab) => (n: number) => setTabTotals((p) => ({ ...p, [key]: n }));
    return { groups: make('groups'), pricelists: make('pricelists'), categories: make('categories'), brands: make('brands'), sizes: make('sizes') };
  }, []);

  useEffect(() => {
    if (access.ready && allowedTabs.length > 0 && !allowedTabs.some((t) => t.key === mainTab)) {
      setMainTab(allowedTabs[0].key);
    }
  }, [access.ready, allowedTabs, mainTab]);

  const [rows, setRows] = useState<StockRow[]>([]);
  const [status, setStatus] = useState<StockStatus>('All');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [stats, setStats] = useState<Record<string, number>>({});
  const [statsLoaded, setStatsLoaded] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const reqId = useRef(0);

  /* Filter sheet */
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterState, setFilterState] = useState<ProductFilterState>(EMPTY_PRODUCT_FILTER);
  const [categories, setCategories] = useState<Array<{ CategoryUID: number; Name: string }>>([]);

  /* Export sheet */
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);

  /* Carousel preview */
  const [carouselOpen, setCarouselOpen] = useState(false);
  const [carouselImages, setCarouselImages] = useState<CarouselImage[]>([]);
  const [carouselTitle, setCarouselTitle] = useState('');

  /* DetailSheet + 3 tabs */
  const [selectedRow, setSelectedRow] = useState<StockRow | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('overview');
  const [detail, setDetail] = useState<ProductDetailData | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);

  /* Transactions tab */
  const [txRows, setTxRows] = useState<Array<Record<string, any>>>([]);
  const [txLoadedFor, setTxLoadedFor] = useState(0);
  const [txLoading, setTxLoading] = useState(false);
  const [txError, setTxError] = useState('');

  /* Stock tab */
  const [stockMoves, setStockMoves] = useState<Array<Record<string, any>>>([]);
  const [stockLoadedFor, setStockLoadedFor] = useState(0);
  const [stockLoading, setStockLoading] = useState(false);
  const [stockError, setStockError] = useState('');


  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 280);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (!filterOpen || !session || categories.length > 0) return;
    getProductDropdowns(session)
      .then((res) => {
        setCategories(
          res.categories
            .map((c) => ({ CategoryUID: Number(c.CategoryUID ?? c.id ?? 0), Name: String(c.Name ?? c.CategoryName ?? '') }))
            .filter((c) => c.CategoryUID > 0 && c.Name),
        );
      })
      .catch(() => {});
  }, [filterOpen, session, categories.length]);

  const activeFilter = useMemo<Record<string, unknown>>(() => {
    const out: Record<string, unknown> = { ...productFilterToQuery(filterState) };
    if (status !== 'All') out.StockStatus = status;
    if (debounced) out.Search = debounced;
    return out;
  }, [filterState, status, debounced]);

  const load = useCallback(async (pageNo: number, replace: boolean) => {
    if (!session) return;
    const id = ++reqId.current;
    if (replace) { setLoading(true); setError(''); } else setMore(true);
    try {
      const [res, stRes] = await Promise.all([
        /* Only the inventory API can filter by stock status */
        activeFilter.StockStatus
          ? getStockPage(session, pageNo, activeFilter, ROW_LIMIT)
          : getProductListPage(session, pageNo, toListFilter(activeFilter), ROW_LIMIT),
        pageNo === 1 ? getStats(session).catch(() => null) : Promise.resolve(null),
      ]);
      if (id !== reqId.current) return;
      setRows((prev) => (replace ? res.rows : [...prev, ...res.rows]));
      setPage(res.pageNo);
      setTotal(res.total);
      if (stRes) setStats(stRes);
      setStatsLoaded(true);
    } catch (e: any) {
      if (id !== reqId.current) return;
      setError(e instanceof ApiError ? e.message : 'Failed to load products.');
      if (replace) setRows([]);
    } finally {
      if (id === reqId.current) { setLoading(false); setMore(false); setRefreshing(false); }
    }
  }, [session, activeFilter]);

  useEffect(() => { load(1, true); }, [load]);
  useFocusEffect(useCallback(() => { if (session) load(1, true); }, [session, load]));

  const loadTxTab = useCallback(async (uid: number, force = false) => {
    if (!session || !uid || (!force && txLoadedFor === uid)) return;
    setTxLoading(true); setTxError('');
    try {
      const r = await getProductProfileTab(session, uid, 'transactions');
      setTxRows(Array.isArray(r.Rows) ? r.Rows : []);
      setTxLoadedFor(uid);
    } catch (e: any) {
      setTxError(e?.message ?? 'Failed to load transactions.');
    } finally { setTxLoading(false); }
  }, [session, txLoadedFor]);

  const loadStockTab = useCallback(async (uid: number, force = false) => {
    if (!session || !uid || (!force && stockLoadedFor === uid)) return;
    setStockLoading(true); setStockError('');
    try {
      const r = await getProductProfileTab(session, uid, 'stock');
      const moves = Array.isArray(r.Data?.Moves) ? r.Data.Moves : [];
      setStockMoves(moves);
      setStockLoadedFor(uid);
    } catch (e: any) {
      setStockError(e?.message ?? 'Failed to load stock history.');
    } finally { setStockLoading(false); }
  }, [session, stockLoadedFor]);

  const openDetail = useCallback(async (row: StockRow) => {
    setSelectedRow(row);
    setDetailTab('overview');
    setDetail(null);
    setDetailError('');
    setTxRows([]); setTxLoadedFor(0);
    setStockMoves([]); setStockLoadedFor(0);
    if (!session) return;
    setDetailLoading(true);
    try {
      const res = await getProductDetail(session, Number(row.ProductUID));
      setDetail(res);
    } catch (e: any) {
      setDetailError(e?.message ?? 'Failed to load product details.');
    } finally {
      setDetailLoading(false);
    }
  }, [session]);

  const onSwitchTab = (tab: DetailTab) => {
    setDetailTab(tab);
    const uid = Number(selectedRow?.ProductUID ?? 0);
    if (tab === 'transactions' && uid) loadTxTab(uid);
    else if (tab === 'stock' && uid) loadStockTab(uid);
  };

  const openCarousel = (imgs: CarouselImage[], title: string) => {
    if (!imgs.length) return;
    setCarouselImages(imgs);
    setCarouselTitle(title);
    setCarouselOpen(true);
  };

  const handleExport = async (format: ExportFormat) => {
    if (!session || exporting) return;
    setExporting(format);
    try {
      const result = await exportAndSaveFile({
        path: 'api/inventory/export',
        method: 'GET',
        type: format,
        fileBaseName: 'Products_Data',
        query: { orgId: session.Org.OrgUID, Filter: activeFilter },
      });
      if (!result.cancelled) {
        setExportOpen(false);
        toast.success(`Exported ${result.fileName}`);
      }
    } catch (e: any) {
      toast.error(e?.message ?? 'Could not export products.');
    } finally {
      setExporting(null);
    }
  };

  const totalProducts = Number(stats.totalCount ?? stats.totalProducts ?? stats.totalItems ?? total) || total;
  const lowCount = Number(stats.lowStockCount ?? stats.lowStock ?? 0);
  const outCount = Number(stats.outOfStockCount ?? stats.outOfStock ?? 0);
  const inCount = Math.max(0, Number(stats.positiveCount ?? stats.inStockCount ?? (totalProducts - outCount)));

  const ribbonItems: StatsRibbonItem<StockStatus>[] = [
    { key: 'All', label: 'All', dot: '#B69350', value: String(totalProducts), sub: 'Items' },
    { key: 'Positive', label: 'In Stock', dot: lux.emerald, value: String(inCount), sub: 'Healthy' },
    { key: 'LowStock', label: 'Low', dot: '#D97706', value: String(lowCount), sub: 'Reorder' },
    { key: 'OutOfStock', label: 'Out', dot: lux.red, value: String(outCount), sub: 'Empty' },
  ];

  const renderItem = ({ item }: { item: StockRow }) => {
    const tone = stockTone(item);
    const qty = Number(item.AvailableQuantity || 0);
    const sell = Number(item.SellingPrice || 0);
    const buy = Number(item.PurchasePrice || 0);
    const meta = [item.CategoryName, item.PartNumber].filter(Boolean).join(' · ') || 'General item';
    const rowImages = parseProductImages(item);

    return (
      <Pressable
        onPress={() => openDetail(item)}
        style={({ pressed }) => [st.card, pressed && { opacity: 0.88, transform: [{ scale: 0.992 }] }]}
        accessibilityRole="button"
        accessibilityLabel={item.ItemName}
      >
        <RowAvatar images={rowImages} name={String(item.ItemName ?? '')} size={42} inactive={Number(item.IsActive ?? 1) === 0} />
        <View style={st.body}>
          <View style={st.line}>
            <T style={st.name} numberOfLines={1}>{item.ItemName}</T>
            <T style={[st.qty, { color: tone.fg }]} numberOfLines={1}>
              {fmtNum(qty)}{item.UnitName ? ` ${item.UnitName}` : ''}
            </T>
          </View>
          <View style={st.line}>
            <T style={st.meta} numberOfLines={1}>{meta}</T>
            <View style={[st.pill, { backgroundColor: tone.bg }]}>
              <T style={[st.pillTxt, { color: tone.fg }]}>{tone.label}</T>
            </View>
          </View>
          {(sell > 0 || buy > 0) && (
            <View style={[st.line, st.line3]}>
              <T style={st.priceTxt} numberOfLines={1}>
                {sell > 0 ? `Sell ₹${fmtIndian(sell)}` : ''}
                {sell > 0 && buy > 0 ? '  ·  ' : ''}
                {buy > 0 ? `Buy ₹${fmtIndian(buy)}` : ''}
              </T>
              <Ionicons name="chevron-forward" size={13} color={lux.inkFaint} />
            </View>
          )}
        </View>
      </Pressable>
    );
  };

  /* Detail overlay computed fields */
  const d = detail?.Data ?? {};
  const dUID = Number(selectedRow?.ProductUID ?? 0);
  const pName = String(d.ItemName ?? selectedRow?.ItemName ?? 'Product').trim();
  const pQty = Number(d.AvailableQuantity ?? selectedRow?.AvailableQuantity ?? 0);
  const pLow = Number(d.LowStockAlertAt ?? selectedRow?.LowStockAlertAt ?? 0);
  const pTone = stockTone({ AvailableQuantity: pQty, LowStockAlertAt: pLow });
  const pUnit = String(d.UnitName ?? d.PrimaryUnitName ?? selectedRow?.UnitName ?? '').trim();
  const variants = detail?.Variants ?? [];
  const dImages = parseProductImages(selectedRow, detail?.Attachments);

  /* Running balance for stock ledger */
  const stockLedger = useMemo<Array<Record<string, any> & { isOut: boolean; qty: number; balance: number }>>(() => {
    let run = 0;
    return stockMoves.map((m) => {
      const mod = Number(m.ModuleUID ?? 0);
      const q = Number(m.Quantity ?? 0);
      const isOut = mod === 103 || mod === 108 || mod === 112;
      run += isOut ? -q : q;
      return { ...m, isOut, qty: q, balance: run };
    }).reverse();
  }, [stockMoves]);

  const hasFilters = !!(debounced || status !== 'All' || countProductFilters(filterState) > 0);
  const subtitleMap: Record<ProdMainTab, string> = {
    items: `${loading && rows.length === 0 ? 'Loading…' : `${total} ${total === 1 ? 'item' : 'items'}`}  ·  Catalog & Stock`,
    groups: `${tabTotals.groups ?? 0} combo groups`,
    pricelists: `${tabTotals.pricelists ?? 0} price lists`,
    categories: `${tabTotals.categories ?? 0} categories`,
    brands: `${tabTotals.brands ?? 0} brands`,
    sizes: `${tabTotals.sizes ?? 0} sizes`,
  };

  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />

      <ModuleHeader
        title="Products"
        subtitle={subtitleMap[mainTab]}
        showBack={showBack}
        right={
          <View style={st.hdrRight}>
            {mainTab === 'items' && canExport && (
              <Pressable
                onPress={() => setExportOpen(true)}
                style={({ pressed }) => [st.hdrExportBtn, pressed && { opacity: 0.8 }]}
                accessibilityLabel="Export products"
              >
                <Ionicons name="download-outline" size={17} color={lux.gold} />
              </Pressable>
            )}
            {canCreate && (
              <Pressable
                onPress={() => {
                  if (mainTab === 'items') {
                    router.push('/modules/products/new');
                  } else {
                    setTabCreateTick((p) => ({ ...p, [mainTab]: p[mainTab] + 1 }));
                  }
                }}
                style={({ pressed }) => [st.hdrNewBtn, pressed && { opacity: 0.88, transform: [{ scale: 0.97 }] }]}
                accessibilityLabel={`New ${mainTab}`}
              >
                <Ionicons name="add" size={16} color={KEEP_DARK} />
                <T style={st.hdrNewTxt}>New</T>
              </Pressable>
            )}
          </View>
        }
      />

      {/* Horizontal Role-Gated Tab Bar — hidden when only 1 tab is allowed */}
      {allowedTabs.length > 1 && (
        <View style={st.mainTabWrap}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.mainTabScroll}>
            {allowedTabs.map((t) => {
              const on = mainTab === t.key;
              return (
                <Pressable
                  key={t.key}
                  onPress={() => setMainTab(t.key)}
                  style={[st.mainTabPill, on && st.mainTabPillOn]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                >
                  <Ionicons name={t.icon as never} size={13.5} color={on ? '#FFFFFF' : lux.inkSoft} />
                  <T style={[st.mainTabTxt, on && st.mainTabTxtOn]}>{t.label}</T>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}

      {mainTab === 'groups' && session ? (
        <ProductGroupsTab
          session={session}
          createTick={tabCreateTick.groups}
          canEdit={canEdit}
          canDelete={canDelete}
          onTotalChange={totalSetters.groups}
        />
      ) : mainTab === 'pricelists' && session ? (
        <ProductPriceListsTab
          session={session}
          createTick={tabCreateTick.pricelists}
          canEdit={canEdit}
          canDelete={canDelete}
          onTotalChange={totalSetters.pricelists}
        />
      ) : mainTab === 'categories' && session ? (
        <ProductCategoriesTab
          session={session}
          createTick={tabCreateTick.categories}
          canEdit={canEdit}
          canDelete={canDelete}
          onTotalChange={totalSetters.categories}
        />
      ) : mainTab === 'brands' && session ? (
        <ProductBrandsTab
          session={session}
          createTick={tabCreateTick.brands}
          canEdit={canEdit}
          canDelete={canDelete}
          onTotalChange={totalSetters.brands}
        />
      ) : mainTab === 'sizes' && session ? (
        <ProductSizesTab
          session={session}
          createTick={tabCreateTick.sizes}
          canEdit={canEdit}
          canDelete={canDelete}
          onTotalChange={totalSetters.sizes}
        />
      ) : (
      <>
      <View style={ms.pad}>
        <SearchFilterRow
          value={search}
          onChangeText={setSearch}
          placeholder="Search product, SKU or part no."
          activeCount={countProductFilters(filterState)}
          onOpenFilter={() => setFilterOpen(true)}
          accessibilityLabel="Search products"
        />
        <StatsRibbon
          items={ribbonItems}
          activeKey={status}
          loaded={statsLoaded}
          onSelect={(key) => {
            if (key === status) return;
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            setRows([]);
            setTotal(0);
            setLoading(true);
            setStatus(key);
          }}
          segments={[
            { value: inCount, color: '#2E8B63' },
            { value: lowCount, color: '#E59B2C' },
            { value: outCount, color: '#E11D48' },
          ]}
        />
      </View>

      <View style={{ flex: 1, marginTop: 10 }}>
        {loading && rows.length === 0 ? (
          <View style={ms.center}><BrandLoader size={22} /></View>
        ) : error && rows.length === 0 ? (
          <View style={ms.center}>
            <T style={ms.errTxt}>{error}</T>
            <Pressable onPress={() => load(1, true)} style={ms.retryBtn}><T style={ms.retryTxt}>Retry</T></Pressable>
          </View>
        ) : (
          <FlatList
            data={rows}
            keyExtractor={(r) => String(r.ProductUID)}
            renderItem={renderItem}
            ItemSeparatorComponent={() => <View style={{ height: 9 }} />}
            contentContainerStyle={[ms.listBody, rows.length === 0 && { flexGrow: 1 }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(1, true); }} tintColor={lux.emerald} colors={[lux.emerald]} />}
            onEndReached={() => { if (!loading && !more && rows.length < total) load(page + 1, false); }}
            onEndReachedThreshold={0.35}
            ListFooterComponent={
              more
                ? <View style={ms.footerLoader}><ActivityIndicator size="small" color={lux.emerald} /></View>
                : rows.length > 0 && rows.length >= total
                  ? <T style={ms.footerEnd}>{total} {total === 1 ? 'product' : 'products'} shown</T>
                  : undefined
            }
            ListEmptyComponent={
              <ModuleEmptyState
                icon="pricetag-outline"
                title="No products found"
                actionLabel={hasFilters ? 'Clear filters' : undefined}
                onAction={hasFilters ? () => { setSearch(''); setDebounced(''); setStatus('All'); setFilterState(EMPTY_PRODUCT_FILTER); } : undefined}
              />
            }
          />
        )}
      </View>
      </>
      )}

      {/* Common DetailSheet Overlay — 3 tabs: Overview | Transactions | Stock */}
      <DetailSheet
        visible={!!selectedRow}
        title={pName}
        subtitle={[String(d.CategoryName ?? selectedRow?.CategoryName ?? '').trim(), String(d.SKU ?? d.PartNumber ?? selectedRow?.PartNumber ?? '').trim()].filter(Boolean).join(' · ') || 'Product Details'}
        badgeText={String(d.ProductType ?? selectedRow?.ProductType ?? '').trim() || undefined}
        icon="pricetag-outline"
        imageUrl={dImages[0]?.url ?? null}
        imageCount={dImages.length}
        onAvatarPress={dImages.length > 0 ? () => openCarousel(dImages, pName) : undefined}
        loading={detailTab === 'overview' && detailLoading}
        error={detailTab === 'overview' ? detailError : ''}
        onRetry={selectedRow ? () => openDetail(selectedRow) : undefined}
        onClose={() => setSelectedRow(null)}
        headerBottom={
          <View style={st.tabBar}>
            {([
              { key: 'overview', label: 'Overview', icon: 'pricetag-outline' },
              { key: 'transactions', label: 'Transactions', icon: 'receipt-outline' },
              { key: 'stock', label: 'Stock', icon: 'swap-vertical-outline' },
            ] as const).map((t) => {
              const active = detailTab === t.key;
              return (
                <Pressable key={t.key} onPress={() => onSwitchTab(t.key)} style={[st.tabPill, active && st.tabPillOn]}>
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
                    const uid = Number(selectedRow.ProductUID);
                    Alert.alert('Delete Product', `Delete "${pName}"? Items used in combos or transactions cannot be deleted.`, [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete',
                        style: 'destructive',
                        onPress: async () => {
                          if (!session) return;
                          try {
                            await deleteProduct(session, uid);
                            setSelectedRow(null);
                            toast.success(`Product "${pName}" deleted.`);
                            load(1, true);
                          } catch (e: any) {
                            toast.error(e instanceof ApiError ? e.message : 'Delete failed.');
                          }
                        },
                      },
                    ]);
                  }}
                  style={st.delBtn}
                  accessibilityLabel="Delete product"
                >
                  <Ionicons name="trash-outline" size={17} color={lux.red} />
                </Pressable>
              )}
              {canClone && (
                <Pressable
                  onPress={() => {
                    const uid = selectedRow.ProductUID;
                    setSelectedRow(null);
                    setTimeout(() => router.push(`/modules/products/edit/${uid}?clone=1` as any), 180);
                  }}
                  style={st.iconBtn}
                  accessibilityLabel="Clone product"
                >
                  <Ionicons name="copy-outline" size={17} color={lux.emeraldDeep} />
                </Pressable>
              )}
              <Pressable
                onPress={() => {
                  const uid = selectedRow.ProductUID;
                  const nm = selectedRow.ItemName;
                  setSelectedRow(null);
                  router.push(`/product/${uid}?name=${encodeURIComponent(nm)}`);
                }}
                style={df.btnSecondary}
              >
                <Ionicons name="swap-vertical-outline" size={15} color={lux.emeraldDeep} />
                <T style={df.btnSecondaryTxt}>Adjust</T>
              </Pressable>
              {canEdit && (
                <Pressable
                  onPress={() => {
                    const uid = Number(selectedRow.ProductUID);
                    setSelectedRow(null);
                    setTimeout(() => router.push(`/modules/products/edit/${uid}` as any), 180);
                  }}
                  style={df.btnPrimary}
                >
                  <Ionicons name="create-outline" size={15} color="#FFFFFF" />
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
              label="AVAILABLE STOCK"
              value={`${fmtNum(pQty)}${pUnit ? ` ${pUnit}` : ''}`}
              valueColor={pTone.fg}
              statusText={pTone.label}
              statusBg={pTone.bg}
              statusFg={pTone.fg}
              kpis={[
                { label: 'Selling', value: Number(d.SellingPrice ?? selectedRow?.SellingPrice ?? 0) > 0 ? `₹${fmtIndian(Number(d.SellingPrice ?? selectedRow?.SellingPrice))}` : '—' },
                { label: 'Purchase', value: Number(d.PurchasePrice ?? selectedRow?.PurchasePrice ?? 0) > 0 ? `₹${fmtIndian(Number(d.PurchasePrice ?? selectedRow?.PurchasePrice))}` : '—' },
                { label: 'MRP', value: Number(d.MRP ?? 0) > 0 ? `₹${fmtIndian(Number(d.MRP))}` : '—' },
              ]}
            />

            <DetailStatusToggle
              active={Number(d.IsActive ?? 1) === 1}
              busy={statusBusy}
              disabled={!canEdit}
              entityLabel="Product"
              onToggle={async (next) => {
                if (!session || !selectedRow || statusBusy) return;
                const flag: 0 | 1 = next ? 1 : 0;
                setStatusBusy(true);
                try {
                  await toggleProductStatus(session, dUID, flag);
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                  setDetail((prev) => (prev ? { ...prev, Data: { ...prev.Data, IsActive: flag } } : prev));
                  toast.success(`Product marked ${next ? 'Active' : 'Inactive'}.`);
                  load(1, true);
                } catch (e: any) {
                  toast.error(e instanceof ApiError ? e.message : 'Failed to update status.');
                } finally {
                  setStatusBusy(false);
                }
              }}
            />

            <DetailSection title="PRODUCT DETAILS">
              <DetailInfoRow icon="grid-outline" label="Category" value={d.CategoryName ?? d.CatgName ?? selectedRow?.CategoryName} />
              <DetailInfoRow icon="ribbon-outline" label="Brand" value={d.BrandName} divided />
              <DetailInfoRow icon="barcode-outline" label="SKU / Part No." value={d.SKU || d.PartNumber || selectedRow?.PartNumber} divided />
              <DetailInfoRow icon="document-text-outline" label="HSN / SAC" value={d.HSNSACCode ?? d.HSNCode} divided />
              <DetailInfoRow icon="cube-outline" label="Unit" value={pUnit} divided />
              <DetailInfoRow icon="shield-checkmark-outline" label="GST Rate" value={Number(d.TaxPercentage ?? 0) > 0 ? `${d.TaxPercentage}%` : 'Exempt / 0%'} divided />
              <DetailInfoRow icon="alert-circle-outline" label="Low Stock Alert" value={pLow > 0 ? `${fmtNum(pLow)} ${pUnit}` : ''} divided />
              <DetailInfoRow icon="pricetag-outline" label="Discount" value={Number(d.Discount ?? 0) > 0 ? toDecimalText(d.Discount, 0) : ''} divided />
              <DetailInfoRow label="Description" value={d.Description} divided />
            </DetailSection>

            {variants.length > 0 && (
              <DetailSection title="VARIANTS" rightBadge={`${variants.length}`}>
                {variants.map((v, i) => {
                  const vQty = Number(v.AvailableQuantity ?? v.Quantity ?? 0);
                  const vLabel = [v.VariantName, v.BrandName, v.SizeName, v.ColourName].filter(Boolean).join(' · ') || `Variant ${i + 1}`;
                  return (
                    <View key={String(v.VariantUID ?? i)} style={[st.varRow, i > 0 && st.varDiv]}>
                      <T style={st.varName} numberOfLines={1}>{vLabel}</T>
                      <T style={[st.varQty, { color: vQty <= 0 ? lux.red : lux.emeraldDeep }]}>{fmtNum(vQty)}</T>
                    </View>
                  );
                })}
              </DetailSection>
            )}

            {!!detail?.Attachments?.length && <DetailGallery attachments={detail.Attachments} />}
          </>
        )}

        {detailTab === 'transactions' && (
          txLoading ? (
            <View style={st.tabCenter}><BrandLoader message="Loading transactions…" size={42} /></View>
          ) : txError ? (
            <View style={st.tabCenter}>
              <T style={st.tabErr}>{txError}</T>
              <Pressable onPress={() => loadTxTab(dUID, true)} style={ms.retryBtn}><T style={ms.retryTxt}>Retry</T></Pressable>
            </View>
          ) : txRows.length === 0 ? (
            <View style={st.tabCenter}>
              <Ionicons name="receipt-outline" size={28} color={lux.inkFaint} />
              <T style={st.tabEmpty}>No transactions recorded for this product yet.</T>
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              {txRows.map((r, i) => {
                const mod = MOD_ROUTE[Number(r.ModuleUID ?? 0)];
                const party = String(r.CustomerName || r.VendorName || 'Walk-in').trim();
                const tone = statusPillTone(String(r.DocStatus ?? ''));
                const amt = Number(r.LineAmount ?? Number(r.Quantity ?? 0) * Number(r.UnitPrice ?? 0));
                return (
                  <Pressable
                    key={`${r.TransUID}-${i}`}
                    onPress={() => {
                      if (!mod?.routePrefix) return;
                      setSelectedRow(null);
                      setTimeout(() => router.push(`${mod.routePrefix}/${r.TransUID}` as any), 160);
                    }}
                    style={st.txCard}
                  >
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <T style={st.txTitle} numberOfLines={1}>{r.UniqueNumber || `#${r.TransUID}`} · {mod?.label ?? 'Doc'}</T>
                      <T style={st.txSub} numberOfLines={1}>{party} · {fmtDate(r.TransDate, dateFmt)}</T>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 2 }}>
                      <T style={st.txAmt}>₹{fmtIndian(amt)}</T>
                      <View style={[st.pill, { backgroundColor: tone.bg }]}>
                        <T style={[st.pillTxt, { color: tone.fg }]}>{fmtNum(Number(r.Quantity ?? 0))} {pUnit || 'qty'}</T>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )
        )}

        {detailTab === 'stock' && (
          stockLoading ? (
            <View style={st.tabCenter}><BrandLoader message="Loading stock history…" size={42} /></View>
          ) : stockError ? (
            <View style={st.tabCenter}>
              <T style={st.tabErr}>{stockError}</T>
              <Pressable onPress={() => loadStockTab(dUID, true)} style={ms.retryBtn}><T style={ms.retryTxt}>Retry</T></Pressable>
            </View>
          ) : stockLedger.length === 0 ? (
            <View style={st.tabCenter}>
              <Ionicons name="swap-vertical-outline" size={28} color={lux.inkFaint} />
              <T style={st.tabEmpty}>No confirmed stock movements yet.</T>
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              {stockLedger.map((m, i) => {
                const mod = MOD_ROUTE[Number(m.ModuleUID ?? 0)];
                const party = String(m.CustomerName || m.VendorName || '').trim();
                return (
                  <View key={`${m.TransUID}-${i}`} style={st.txCard}>
                    <View style={[st.moveBadge, { backgroundColor: m.isOut ? lux.redTint : lux.sageTint }]}>
                      <Ionicons name={m.isOut ? 'arrow-up-outline' : 'arrow-down-outline'} size={15} color={m.isOut ? lux.red : lux.emeraldDeep} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <T style={st.txTitle} numberOfLines={1}>{m.UniqueNumber || `#${m.TransUID}`} · {mod?.label ?? 'Move'}</T>
                      <T style={st.txSub} numberOfLines={1}>{[party, fmtDate(m.TransDate, dateFmt)].filter(Boolean).join(' · ')}</T>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 1 }}>
                      <T style={[st.txAmt, { color: m.isOut ? lux.red : lux.emeraldDeep }]}>
                        {m.isOut ? '−' : '+'}{fmtNum(m.qty)}
                      </T>
                      <T style={st.balSub}>Bal {fmtNum(m.balance)}</T>
                    </View>
                  </View>
                );
              })}
            </View>
          )
        )}
      </DetailSheet>

      <ImageCarouselModal
        visible={carouselOpen}
        images={carouselImages}
        title={carouselTitle}
        onClose={() => setCarouselOpen(false)}
      />

      <ProductFilterSheet
        visible={filterOpen}
        value={filterState}
        categories={categories}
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
        title="Export Products"
        subtitle={`Current view: ${status}${debounced ? ` · "${debounced}"` : ''}`}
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
    width: 38, height: 38, borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center', justifyContent: 'center',
  },
  hdrNewBtn: {
    height: 38, paddingHorizontal: 13, borderRadius: 12,
    backgroundColor: KEEP_GOLD, flexDirection: 'row', alignItems: 'center', gap: 4,
  },
  hdrNewTxt: { fontFamily: font.bold, fontSize: 13, color: KEEP_DARK },
  mainTabWrap: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 2 },
  mainTabScroll: { gap: 7, paddingRight: 10 },
  mainTabPill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 13, paddingVertical: 7.5, borderRadius: 999,
    backgroundColor: '#EAF0EC', borderWidth: 1, borderColor: '#D6E0DA',
  },
  mainTabPillOn: { backgroundColor: lux.heroMid, borderColor: lux.heroMid },
  mainTabTxt: { fontFamily: font.bold, fontSize: 12, color: lux.inkSoft },
  mainTabTxtOn: { color: '#FFFFFF' },

  card: {
    backgroundColor: lux.white, borderRadius: 17, paddingVertical: 11, paddingHorizontal: 13,
    flexDirection: 'row', alignItems: 'center', gap: 11, borderWidth: 1, borderColor: lux.line, ...luxShadow,
  },
  body: { flex: 1, minWidth: 0, gap: 3 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  name: { flex: 1, fontSize: 13.5, fontFamily: font.bold, color: lux.ink },
  qty: { fontFamily: font.serif, fontSize: 19, lineHeight: 22, flexShrink: 0 },
  meta: { flex: 1, fontSize: 11.5, fontFamily: font.med, color: lux.inkMuted },
  pill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  pillTxt: { fontSize: 9.5, fontFamily: font.bold },
  line3: { marginTop: 2, paddingTop: 5, borderTopWidth: 1, borderTopColor: '#F0F3F0' },
  priceTxt: { flex: 1, fontSize: 10.5, fontFamily: font.semi, color: lux.inkSoft },

  tabBar: { flexDirection: 'row', gap: 6, marginTop: 10 },
  tabPill: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    height: 34, borderRadius: 10, backgroundColor: '#E3ECE6',
  },
  tabPillOn: { backgroundColor: lux.heroMid },
  tabTxt: { fontFamily: font.bold, fontSize: 11.5, color: lux.inkSoft },
  tabTxtOn: { color: '#FFFFFF' },
  tabCenter: { alignItems: 'center', justifyContent: 'center', paddingVertical: 32, gap: 8 },
  tabErr: { fontFamily: font.med, fontSize: 12.5, color: lux.red, textAlign: 'center' },
  tabEmpty: { fontFamily: font.med, fontSize: 12.5, color: lux.inkMuted, textAlign: 'center' },

  txCard: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: lux.white, borderRadius: 13, padding: 11,
    borderWidth: 1, borderColor: lux.line,
  },
  moveBadge: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  txTitle: { fontFamily: font.bold, fontSize: 12.5, color: lux.ink },
  txSub: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted },
  txAmt: { fontFamily: font.bold, fontSize: 13, color: lux.ink },
  balSub: { fontFamily: font.med, fontSize: 10, color: lux.inkMuted },

  varRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  varDiv: { borderTopWidth: 1, borderTopColor: '#F0F3F0', paddingTop: 8, marginTop: 4 },
  varName: { flex: 1, fontFamily: font.semi, fontSize: 13, color: lux.ink },
  varQty: { fontFamily: font.bold, fontSize: 13.5 },
  delBtn: { width: 44, height: FOOT.btn, borderRadius: FOOT.radius, backgroundColor: lux.redTint, borderWidth: 1, borderColor: '#F4CBD5', alignItems: 'center', justifyContent: 'center' },
  iconBtn: { width: 44, height: FOOT.btn, borderRadius: FOOT.radius, backgroundColor: lux.sageTint, borderWidth: 1, borderColor: '#CBE0D5', alignItems: 'center', justifyContent: 'center' },
});
