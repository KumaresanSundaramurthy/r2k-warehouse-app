/**
 * Inventory screen: current stock of every item with Stock In / Stock Out (same APIs as the website).
 * Movement history is the Stock Moves screen.
 */
import { router, Stack } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, StyleSheet } from 'react-native';

import {
  ApiError, getProductDropdowns, getStats, getStockPage, getVariantStock, stockAdjust, type StockRow,
} from '@/lib/api';
import { fmtNum, font, lux, luxShadow } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { BrandLoader, ProcessingOverlay } from '@/lib/BrandLoader';
import { ExportFormat, ExportSheet, exportAndSaveFile } from '@/lib/exportClient';
import { fmtIndian } from '@/lib/invoiceKit';
import {
  FilterPill, FilterSectionLabel, FormSheet, ModuleEmptyState, ModuleHeader, SearchFilterRow, StatsRibbon,
  StatsRibbonItem, moduleStyles as ms,
} from '@/lib/ModuleUI';
import { MultiPickerSheet } from '@/lib/MultiPickerSheet';
import { RowAvatar } from '@/lib/RowAvatar';
import { T } from '@/lib/T';
import { FlatList, Ionicons, Pressable, TextInput, View } from '@/lib/ThemeUI';
import { useToast } from '@/lib/Toast';

type StockTab = 'All' | 'Positive' | 'LowStock' | 'OutOfStock';
type Direction = 'IN' | 'OUT';

const ROW_LIMIT = 25;
const REASONS = ['New', 'Return', 'Miscellaneous'];

function stockTone(row: StockRow) {
  const qty = Number(row.AvailableQuantity || 0);
  const low = Number(row.LowStockAlertAt || 0);
  if (qty <= 0) return { fg: lux.red, bg: lux.redTint, label: 'Out of stock' };
  if (low > 0 && qty <= low) return { fg: lux.amber, bg: lux.amberTint, label: 'Low stock' };
  return { fg: lux.emeraldDeep, bg: lux.sageTint, label: 'In stock' };
}

export default function Inventory() {
  const { session } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<StockTab>('All');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [categoryUIDs, setCategoryUIDs] = useState<number[]>([]);
  const [catOpen, setCatOpen] = useState(false);
  const [rows, setRows] = useState<StockRow[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [adjust, setAdjust] = useState<{ row: StockRow; direction: Direction } | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const reqId = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 280);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async (pageNo: number, replace: boolean) => {
    if (!session) return;
    const id = ++reqId.current;
    if (replace) { setLoading(true); setError(''); } else setMore(true);
    const filter: Record<string, unknown> = {};
    if (tab !== 'All') filter.StockStatus = tab;
    if (debounced) filter.Search = debounced;
    if (categoryUIDs.length) filter.CategoryUID = categoryUIDs;
    try {
      const [res, stRes] = await Promise.all([
        getStockPage(session, pageNo, filter, ROW_LIMIT),
        pageNo === 1 ? getStats(session).catch(() => null) : Promise.resolve(null),
      ]);
      if (id !== reqId.current) return;
      setRows((prev) => (replace ? res.rows : [...prev, ...res.rows]));
      setPage(res.pageNo);
      setTotal(res.total);
      if (stRes) setStats(stRes);
    } catch (e) {
      if (id !== reqId.current) return;
      setError(e instanceof ApiError ? e.message : 'Failed to load inventory.');
      if (replace) setRows([]);
    } finally {
      if (id === reqId.current) { setLoading(false); setMore(false); setRefreshing(false); }
    }
  }, [session, tab, debounced, categoryUIDs]);

  useEffect(() => { load(1, true); }, [load]);

  const loadCategories = async () => {
    if (!session) return [];
    const res = await getProductDropdowns(session);
    return res.categories
      .map((c: any) => ({ id: Number(c.CategoryUID ?? c.id ?? 0), label: String(c.Name ?? c.CategoryName ?? '') }))
      .filter((c) => c.id > 0 && c.label);
  };

  const count = (key: string) => Number(stats[key] ?? 0);
  const ribbonItems: StatsRibbonItem<StockTab>[] = [
    { key: 'All', label: 'All', dot: '#B69350', value: String(count('totalCount')), sub: 'Items' },
    { key: 'Positive', label: 'In Stock', dot: lux.emerald, value: String(count('positiveCount')), sub: 'Healthy' },
    { key: 'LowStock', label: 'Low', dot: lux.amber, value: String(count('lowStockCount')), sub: 'Reorder' },
    { key: 'OutOfStock', label: 'Out', dot: lux.red, value: String(count('outOfStockCount')), sub: 'Empty' },
  ];
  const filtered = !!debounced || categoryUIDs.length > 0 || tab !== 'All';

  const handleExport = async (format: ExportFormat) => {
    if (!session || exporting) return;
    setExporting(format);
    try {
      const f: Record<string, unknown> = {};
      if (tab !== 'All') f.StockStatus = tab;
      if (debounced) f.Search = debounced;
      if (categoryUIDs.length) f.CategoryUID = categoryUIDs;
      const result = await exportAndSaveFile({
        path: 'api/inventory/export',
        method: 'GET',
        type: format,
        fileBaseName: 'Inventory_Stock',
        query: { orgId: session.Org.OrgUID, Filter: JSON.stringify(f) },
      });
      if (!result.cancelled) setExportOpen(false);
    } catch (e: any) {
      Alert.alert('Export failed', e?.message ?? 'Could not export inventory.');
    } finally {
      setExporting(null);
    }
  };

  const renderItem = ({ item }: { item: StockRow }) => {
    const tone = stockTone(item);
    const buy = Number(item.PurchasePrice || 0);
    const sell = Number(item.SellingPrice || 0);
    return (
      <View style={st.card}>
        <View style={st.row}>
          <RowAvatar images={[]} name={String(item.ItemName ?? '')} size={42} />
          <View style={st.body}>
            <View style={st.line}>
              <T style={st.name} numberOfLines={1}>{item.ItemName}</T>
              <T style={[st.qty, { color: tone.fg }]} numberOfLines={1}>
                {fmtNum(Number(item.AvailableQuantity || 0))}{item.UnitName ? ` ${item.UnitName}` : ''}
              </T>
            </View>
            <View style={st.line}>
              <T style={st.meta} numberOfLines={1}>{[item.CategoryName, item.PartNumber].filter(Boolean).join(' · ') || 'General item'}</T>
              <View style={[st.pill, { backgroundColor: tone.bg }]}>
                <T style={[st.pillTxt, { color: tone.fg }]}>{tone.label}</T>
              </View>
            </View>
          </View>
        </View>
        <View style={st.foot}>
          <T style={st.price} numberOfLines={1}>Buy ₹{fmtIndian(buy)}  ·  Sell ₹{fmtIndian(sell)}</T>
          {(['IN', 'OUT'] as const).map((d) => (
            <Pressable
              key={d}
              onPress={() => setAdjust({ row: item, direction: d })}
              style={[st.btn, { borderColor: d === 'IN' ? lux.emerald : lux.red }]}
              accessibilityRole="button"
              accessibilityLabel={`Stock ${d === 'IN' ? 'in' : 'out'} ${item.ItemName}`}
            >
              <Ionicons name={d === 'IN' ? 'add' : 'remove'} size={14} color={d === 'IN' ? lux.emeraldDeep : lux.red} />
              <T style={[st.btnTxt, { color: d === 'IN' ? lux.emeraldDeep : lux.red }]}>{d === 'IN' ? 'In' : 'Out'}</T>
            </Pressable>
          ))}
        </View>
      </View>
    );
  };

  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />

      <ModuleHeader
        title="Inventory"
        subtitle={`${total} ${total === 1 ? 'item' : 'items'}  ·  Current stock`}
        backFallback="/hub"
        right={
          <View style={st.hdrRight}>
            <Pressable
              onPress={() => setExportOpen(true)}
              style={({ pressed }) => [st.hdrIconBtn, pressed && { opacity: 0.8 }]}
              accessibilityRole="button"
              accessibilityLabel="Export inventory"
            >
              <Ionicons name="download-outline" size={17} color={lux.gold} />
            </Pressable>
            <Pressable
              onPress={() => router.push('/modules/moves' as any)}
              style={({ pressed }) => [st.hdrIconBtn, pressed && { opacity: 0.8 }]}
              accessibilityRole="button"
              accessibilityLabel="Stock movement history"
            >
              <Ionicons name="swap-vertical-outline" size={17} color={lux.gold} />
            </Pressable>
          </View>
        }
      />

      <View style={ms.pad}>
        <SearchFilterRow
          value={search}
          onChangeText={setSearch}
          placeholder="Search item or part no."
          activeCount={categoryUIDs.length ? 1 : 0}
          onOpenFilter={() => setCatOpen(true)}
          accessibilityLabel="Search inventory"
        />
        <StatsRibbon items={ribbonItems} activeKey={tab} loaded={stats.totalCount !== undefined} onSelect={setTab} />
        <View style={st.values}>
          {([['Stock value (sale)', 'saleValue'], ['Stock value (purchase)', 'purchaseValue']] as const).map(([label, key]) => (
            <View key={key} style={st.value}>
              <T style={st.valueLbl}>{label}</T>
              <T style={st.valueAmt} numberOfLines={1}>₹{fmtIndian(count(key))}</T>
            </View>
          ))}
        </View>
      </View>

      <View style={{ flex: 1, marginTop: 10 }}>
        {loading && rows.length === 0 ? (
          <View style={ms.center}><BrandLoader message="Loading inventory…" /></View>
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
            onEndReachedThreshold={0.35}
            onEndReached={() => { if (!loading && !more && rows.length < total) load(page + 1, false); }}
            ListEmptyComponent={<ModuleEmptyState icon="cube-outline" title={filtered ? 'No matching items' : 'No items yet'} />}
            ListFooterComponent={
              more
                ? <View style={ms.footerLoader}><ActivityIndicator size="small" color={lux.emerald} /></View>
                : rows.length > 0 && rows.length >= total
                  ? <T style={ms.footerEnd}>{total} {total === 1 ? 'item' : 'items'} shown</T>
                  : undefined
            }
          />
        )}
      </View>

      <MultiPickerSheet
        visible={catOpen}
        title="Category"
        noun="categories"
        selectedIds={categoryUIDs}
        load={loadCategories}
        onDone={(picked) => { setCategoryUIDs(picked.map((o) => o.id)); setCatOpen(false); }}
        onClose={() => setCatOpen(false)}
      />

      <AdjustSheet
        target={adjust}
        onClose={() => setAdjust(null)}
        onSaved={(direction) => {
          setAdjust(null);
          toast.success(direction === 'IN' ? 'Stock added.' : 'Stock removed.');
          load(1, true);
        }}
      />

      <ExportSheet
        visible={exportOpen}
        title="Export Inventory"
        subtitle={`${total} ${total === 1 ? 'item' : 'items'}  ·  Current stock`}
        exporting={exporting}
        onSelect={handleExport}
        onClose={() => setExportOpen(false)}
      />
    </View>
  );
}

/* Stock In / Stock Out form; same fields and defaults as the website */
function AdjustSheet({ target, onClose, onSaved }: {
  target: { row: StockRow; direction: Direction } | null;
  onClose: () => void;
  onSaved: (direction: Direction) => void;
}) {
  const { session } = useAuth();
  const [qty, setQty] = useState('');
  const [price, setPrice] = useState('');
  const [reason, setReason] = useState('New');
  const [notes, setNotes] = useState('');
  const [variants, setVariants] = useState<Array<Record<string, any>>>([]);
  const [variantUID, setVariantUID] = useState(0);
  const [saving, setSaving] = useState(false);
  // Keeps the title and fields steady while the sheet slides closed
  const last = useRef(target);
  if (target) last.current = target;
  const current = target ?? last.current;
  const direction: Direction = current?.direction ?? 'IN';
  const row = current?.row;

  useEffect(() => {
    if (!target || !session) return;
    const p = Number((target.direction === 'IN' ? target.row.PurchasePrice : target.row.SellingPrice) || 0);
    setQty(''); setNotes(''); setVariants([]); setVariantUID(0);
    setPrice(p > 0 ? String(p) : '');
    setReason(target.direction === 'IN' ? 'New' : 'Miscellaneous');
    let alive = true;
    getVariantStock(session, Number(target.row.ProductUID))
      .then((list) => { if (alive) setVariants(list); })
      .catch(() => {});
    return () => { alive = false; };
  }, [target]);

  const save = async () => {
    const q = Number(qty);
    if (!q || q <= 0) { Alert.alert('Enter a quantity', 'Quantity must be greater than zero.'); return; }
    if (!session || !row) return;
    setSaving(true);
    try {
      await stockAdjust(session, direction, {
        ProductUID: Number(row.ProductUID),
        VariantUID: variantUID || undefined,
        Qty: q,
        Price: Number(price) || 0,
        PriceType: direction === 'IN' ? 'PurchasePrice' : 'SellingPrice',
        AdjCategory: reason,
        Notes: notes.trim() || undefined,
      });
      onSaved(direction);
    } catch (e) {
      Alert.alert('Could not save', e instanceof ApiError ? e.message : 'Unexpected error.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <FormSheet
        visible={!!target}
        title={direction === 'IN' ? 'Stock In' : 'Stock Out'}
        subtitle={row ? `${row.ItemName} · ${fmtNum(Number(row.AvailableQuantity || 0))} available` : ''}
        icon={direction === 'IN' ? 'add-circle-outline' : 'remove-circle-outline'}
        iconColor={direction === 'IN' ? lux.emerald : lux.red}
        saveLabel={direction === 'IN' ? 'Add stock' : 'Remove stock'}
        saving={saving}
        onClose={onClose}
        onSave={save}
      >
        {variants.length > 0 && (
          <>
            <FilterSectionLabel title="VARIANT" />
            <View style={st.chips}>
              {variants.map((v) => {
                const id = Number(v.VariantUID);
                const name = [v.BrandName, v.SizeName].filter(Boolean).join(' / ') || v.PartNumber || `Variant ${id}`;
                return (
                  <FilterPill
                    key={id}
                    label={`${name} (${fmtNum(Number(v.AvailableQty || 0))})`}
                    active={variantUID === id}
                    onPress={() => setVariantUID(variantUID === id ? 0 : id)}
                  />
                );
              })}
            </View>
          </>
        )}
        <FilterSectionLabel title={`QUANTITY${row?.UnitName ? ` (${row.UnitName})` : ''}`} />
        <TextInput style={st.input} value={qty} onChangeText={setQty} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={lux.inkFaint} accessibilityLabel="Quantity" />
        <FilterSectionLabel title={direction === 'IN' ? 'PURCHASE PRICE (OPTIONAL)' : 'SELLING PRICE (OPTIONAL)'} />
        <TextInput style={st.input} value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={lux.inkFaint} accessibilityLabel="Price" />
        <FilterSectionLabel title="REASON" />
        <View style={st.chips}>
          {REASONS.map((r) => <FilterPill key={r} label={r} active={reason === r} onPress={() => setReason(r)} />)}
        </View>
        <FilterSectionLabel title="NOTES" />
        <TextInput style={st.input} value={notes} onChangeText={setNotes} placeholder="Optional" placeholderTextColor={lux.inkFaint} accessibilityLabel="Notes" />
      </FormSheet>
      <ProcessingOverlay visible={saving} message="Updating stock…" />
    </>
  );
}

const st = StyleSheet.create({
  hdrRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hdrIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 107, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  values: { flexDirection: 'row', gap: 8, marginTop: 10 },
  value: { flex: 1, backgroundColor: lux.white, borderRadius: 14, borderWidth: 1, borderColor: lux.line, paddingVertical: 8, paddingHorizontal: 12 },
  valueLbl: { fontSize: 10.5, fontFamily: font.med, color: lux.inkMuted },
  valueAmt: { fontSize: 15, fontFamily: font.bold, color: lux.ink },
  card: {
    backgroundColor: lux.white, borderRadius: 17, paddingVertical: 11, paddingHorizontal: 13,
    borderWidth: 1, borderColor: lux.line, gap: 9, ...luxShadow,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  body: { flex: 1, minWidth: 0, gap: 3 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  name: { flex: 1, fontSize: 13.5, fontFamily: font.bold, color: lux.ink },
  qty: { fontFamily: font.serif, fontSize: 19, lineHeight: 22, flexShrink: 0 },
  meta: { flex: 1, fontSize: 11.5, fontFamily: font.med, color: lux.inkMuted },
  pill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  pillTxt: { fontSize: 9.5, fontFamily: font.bold },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: lux.line, paddingTop: 9 },
  price: { flex: 1, fontSize: 11.5, fontFamily: font.med, color: lux.inkMuted },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 3, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6 },
  btnTxt: { fontSize: 12, fontFamily: font.bold },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: {
    height: 46, borderRadius: 12, borderWidth: 1, borderColor: lux.line, backgroundColor: lux.white,
    paddingHorizontal: 12, fontSize: 14, fontFamily: font.semi, color: lux.ink,
  },
});
