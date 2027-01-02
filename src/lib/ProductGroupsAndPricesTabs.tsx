/**
 * Products sub-tabs: Groups (Combos / Bundles) and Price Lists.
 * Add / edit forms are separate pages (ComboFormScreen, PriceListFormScreen).
 */
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, RefreshControl, StyleSheet,
} from 'react-native';

import {
  ApiError, Session, deletePriceList, deleteProduct, getComboDetail,
  getPriceListForEdit, getProductGroupsPage, getProductPriceListsPage, toggleProductStatus,
} from '@/lib/api';
import { fmtIndian, font, lux, luxShadow } from '@/lib/appTheme';
import { BrandLoader } from '@/lib/BrandLoader';
import {
  DetailHeroCard, DetailInfoRow, DetailSection, DetailSheet, DetailStatusToggle,
  detailFooterStyles as df,
} from '@/lib/DetailSheet';
import {
  FilterPill, FilterSectionLabel, FilterSheet, ModuleEmptyState, SearchFilterRow,
  moduleStyles as ms,
} from '@/lib/ModuleUI';
import { FOOT } from '@/lib/sheetCurve';
import { T } from '@/lib/T';
import { useToast } from '@/lib/Toast';
import { FlatList, Ionicons, Pressable, View } from '@/lib/ThemeUI';

type TabProps = {
  session: Session;
  createTick: number;
  canEdit: boolean;
  canDelete: boolean;
  onTotalChange?: (total: number) => void;
};

const ROW_LIMIT = 25;

/* ── 1. Groups (Combo Items) Tab ── */
export function ProductGroupsTab({ session, createTick, canEdit, canDelete, onTotalChange }: TabProps) {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [statusFilter, setStatusFilter] = useState<undefined | 0 | 1>(undefined);
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftStatus, setDraftStatus] = useState<undefined | 0 | 1>(undefined);

  const [rows, setRows] = useState<Array<Record<string, any>>>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const reqId = useRef(0);

  const [selected, setSelected] = useState<Record<string, any> | null>(null);
  const [selComponents, setSelComponents] = useState<Array<Record<string, any>>>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 280);
    return () => clearTimeout(t);
  }, [search]);

  /* Only a new tap on "+ New" opens the page, not coming back to this tab */
  const seenTick = useRef(createTick);
  useEffect(() => {
    if (createTick === seenTick.current) return;
    seenTick.current = createTick;
    router.push('/modules/products/groups/new' as any);
  }, [createTick]);

  const fetchPage = useCallback(async (pg: number, replace: boolean) => {
    const id = ++reqId.current;
    if (replace) { setLoading(true); setError(''); } else setLoadingMore(true);
    try {
      const extra: Record<string, unknown> = {};
      if (statusFilter === 0 || statusFilter === 1) extra.StatusFilter = [statusFilter];
      const res = await getProductGroupsPage(session, pg, debounced, ROW_LIMIT, extra);
      if (id !== reqId.current) return;
      setRows((p) => (replace ? res.rows : [...p, ...res.rows]));
      setTotal(res.total);
      setPageNo(res.pageNo);
      onTotalChange?.(res.total);
    } catch (e: any) {
      if (id === reqId.current && replace) setError(e?.message ?? 'Failed to load combo groups.');
    } finally {
      if (id === reqId.current) { setLoading(false); setLoadingMore(false); setRefreshing(false); }
    }
  }, [session, debounced, statusFilter, onTotalChange]);

  /* Reloads on first show and on returning from the form page */
  useFocusEffect(useCallback(() => { fetchPage(1, true); }, [fetchPage]));

  const openDetail = async (row: Record<string, any>) => {
    setSelected(row);
    setSelComponents([]);
    setDetailLoading(true);
    try {
      const res = await getComboDetail(session, Number(row.ProductUID));
      setSelected(res.Data && Object.keys(res.Data).length > 0 ? { ...row, ...res.Data } : row);
      setSelComponents(res.Components);
    } catch { /* keep list row */ } finally {
      setDetailLoading(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={ms.pad}>
        <SearchFilterRow
          value={search}
          onChangeText={setSearch}
          placeholder="Search combo groups…"
          activeCount={statusFilter !== undefined ? 1 : 0}
          onOpenFilter={() => { setDraftStatus(statusFilter); setFilterOpen(true); }}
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
            keyExtractor={(r) => String(r.ProductUID)}
            ItemSeparatorComponent={() => <View style={{ height: 9 }} />}
            contentContainerStyle={[ms.listBody, rows.length === 0 && { flexGrow: 1 }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchPage(1, true); }} tintColor={lux.emerald} colors={[lux.emerald]} />}
            onEndReached={() => { if (!loading && !loadingMore && rows.length < total) fetchPage(pageNo + 1, false); }}
            onEndReachedThreshold={0.35}
            renderItem={({ item }) => {
              const active = Number(item.IsActive ?? 1) === 1;
              return (
                <Pressable onPress={() => openDetail(item)} style={st.card}>
                  <View style={[st.iconBox, { backgroundColor: lux.violetTint }]}>
                    <Ionicons name="git-merge-outline" size={18} color={lux.violet} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <T style={st.name} numberOfLines={1}>{String(item.ItemName ?? '')}</T>
                    <T style={st.meta} numberOfLines={1}>
                      {Number(item.SellingPrice ?? 0) > 0 ? `Sell ₹${fmtIndian(Number(item.SellingPrice))}` : 'Bundle item'}
                    </T>
                  </View>
                  <View style={[st.pill, { backgroundColor: active ? lux.sageTint : '#EEF0F2' }]}>
                    <T style={[st.pillTxt, { color: active ? lux.emeraldDeep : lux.inkMuted }]}>{active ? 'Active' : 'Inactive'}</T>
                  </View>
                </Pressable>
              );
            }}
            ListFooterComponent={loadingMore ? <View style={ms.footerLoader}><ActivityIndicator size="small" color={lux.emerald} /></View> : undefined}
            ListEmptyComponent={
              <ModuleEmptyState
                icon="git-merge-outline"
                title="No combo groups yet"
                subtitle="Bundle 2 or more items into a single selling package."
                actionLabel={debounced || statusFilter !== undefined ? 'Clear filters' : undefined}
                onAction={debounced || statusFilter !== undefined ? () => { setSearch(''); setDebounced(''); setStatusFilter(undefined); } : undefined}
              />
            }
          />
        )}
      </View>

      <FilterSheet
        visible={filterOpen}
        title="Filter Combo Groups"
        subtitle="Filter by active status"
        onClose={() => setFilterOpen(false)}
        onReset={() => { setStatusFilter(undefined); setDraftStatus(undefined); setFilterOpen(false); }}
        onApply={() => { setStatusFilter(draftStatus); setFilterOpen(false); }}
      >
        <FilterSectionLabel title="STATUS" />
        <View style={st.pills}>
          <FilterPill label="Any" active={draftStatus === undefined} onPress={() => setDraftStatus(undefined)} />
          <FilterPill label="Active" active={draftStatus === 1} onPress={() => setDraftStatus(1)} />
          <FilterPill label="Inactive" active={draftStatus === 0} onPress={() => setDraftStatus(0)} />
        </View>
      </FilterSheet>

      <DetailSheet
        visible={!!selected}
        title={String(selected?.ItemName ?? 'Combo Group')}
        subtitle={`${selComponents.length} component${selComponents.length === 1 ? '' : 's'}`}
        icon="git-merge-outline"
        loading={detailLoading}
        onClose={() => setSelected(null)}
        footer={
          selected ? (
            <>
              {canDelete && (
                <Pressable
                  onPress={() => {
                    const uid = Number(selected.ProductUID);
                    const nm = String(selected.ItemName ?? '');
                    Alert.alert('Delete Combo', `Delete "${nm}"?`, [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete', style: 'destructive',
                        onPress: async () => {
                          try {
                            await deleteProduct(session, uid);
                            setSelected(null);
                            toast.success(`Combo "${nm}" deleted.`);
                            fetchPage(1, true);
                          } catch (e: any) { toast.error(e instanceof ApiError ? e.message : 'Delete failed.'); }
                        },
                      },
                    ]);
                  }}
                  style={st.delBtn}
                >
                  <Ionicons name="trash-outline" size={17} color={lux.red} />
                </Pressable>
              )}
              {canEdit && (
                <Pressable
                  onPress={() => {
                    const uid = Number(selected.ProductUID);
                    setSelected(null);
                    setTimeout(() => router.push(`/modules/products/groups/edit/${uid}` as any), 180);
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
        <DetailHeroCard
          label="SELLING PRICE"
          value={Number(selected?.SellingPrice ?? 0) > 0 ? `₹${fmtIndian(Number(selected?.SellingPrice))}` : '—'}
          valueColor={lux.emeraldDeep}
          statusText={Number(selected?.IsActive ?? 1) === 1 ? 'Active' : 'Inactive'}
          statusBg={Number(selected?.IsActive ?? 1) === 1 ? lux.sageTint : '#EEF0F2'}
          statusFg={Number(selected?.IsActive ?? 1) === 1 ? lux.emeraldDeep : lux.inkMuted}
          kpis={[
            { label: 'Purchase', value: Number(selected?.PurchasePrice ?? 0) > 0 ? `₹${fmtIndian(Number(selected?.PurchasePrice))}` : '—' },
            { label: 'MRP', value: Number(selected?.MRP ?? 0) > 0 ? `₹${fmtIndian(Number(selected?.MRP))}` : '—' },
            { label: 'Items', value: String(selComponents.length) },
          ]}
        />
        <DetailStatusToggle
          active={Number(selected?.IsActive ?? 1) === 1}
          busy={statusBusy}
          disabled={!canEdit}
          entityLabel="Combo"
          onToggle={async (next) => {
            if (!selected || statusBusy) return;
            const flag: 0 | 1 = next ? 1 : 0;
            const uid = Number(selected.ProductUID);
            setStatusBusy(true);
            try {
              await toggleProductStatus(session, uid, flag);
              setSelected((p) => (p ? { ...p, IsActive: flag } : p));
              setRows((p) => p.map((r) => (Number(r.ProductUID) === uid ? { ...r, IsActive: flag } : r)));
              toast.success(`Combo marked ${next ? 'Active' : 'Inactive'}.`);
            } catch (e: any) { toast.error(e instanceof ApiError ? e.message : 'Status update failed.'); }
            finally { setStatusBusy(false); }
          }}
        />
        <DetailSection title="COMPONENTS" rightBadge={`${selComponents.length}`}>
          {selComponents.map((c, i) => (
            <DetailInfoRow
              key={String(c.ComponentProductUID ?? c.ItemUID ?? i)}
              label={String(c.ItemName ?? c.Name ?? 'Item')}
              value={`× ${Number(c.Qty ?? c.Quantity ?? 1)}`}
              divided={i > 0}
            />
          ))}
        </DetailSection>
      </DetailSheet>

    </View>
  );
}

/* ── 2. Price Lists Tab ── */
export function ProductPriceListsTab({ session, createTick, canEdit, canDelete, onTotalChange }: TabProps) {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [statusFilter, setStatusFilter] = useState<undefined | 0 | 1>(undefined);
  const [assignedFilter, setAssignedFilter] = useState<string[]>([]);
  const [scopeFilter, setScopeFilter] = useState<string[]>([]);
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftStatus, setDraftStatus] = useState<undefined | 0 | 1>(undefined);
  const [draftAssigned, setDraftAssigned] = useState<string[]>([]);
  const [draftScope, setDraftScope] = useState<string[]>([]);

  const [rows, setRows] = useState<Array<Record<string, any>>>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const reqId = useRef(0);

  const [selected, setSelected] = useState<Record<string, any> | null>(null);
  const [selDetail, setSelDetail] = useState<Record<string, any> | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 280);
    return () => clearTimeout(t);
  }, [search]);

  /* Only a new tap on "+ New" opens the page, not coming back to this tab */
  const seenTick = useRef(createTick);
  useEffect(() => {
    if (createTick === seenTick.current) return;
    seenTick.current = createTick;
    router.push('/modules/products/pricelists/new' as any);
  }, [createTick]);

  const activeCount = (statusFilter !== undefined ? 1 : 0) + (assignedFilter.length > 0 ? 1 : 0) + (scopeFilter.length > 0 ? 1 : 0);

  const fetchPage = useCallback(async (pg: number, replace: boolean) => {
    const id = ++reqId.current;
    if (replace) { setLoading(true); setError(''); } else setLoadingMore(true);
    try {
      const extra: Record<string, unknown> = {};
      if (statusFilter === 0 || statusFilter === 1) extra.StatusFilter = [statusFilter];
      if (assignedFilter.length > 0) extra.AssignedToFilter = assignedFilter;
      if (scopeFilter.length > 0) extra.ScopeFilter = scopeFilter;
      const res = await getProductPriceListsPage(session, pg, debounced, ROW_LIMIT, extra);
      if (id !== reqId.current) return;
      setRows((p) => (replace ? res.rows : [...p, ...res.rows]));
      setTotal(res.total);
      setPageNo(res.pageNo);
      onTotalChange?.(res.total);
    } catch (e: any) {
      if (id === reqId.current && replace) setError(e?.message ?? 'Failed to load price lists.');
    } finally {
      if (id === reqId.current) { setLoading(false); setLoadingMore(false); setRefreshing(false); }
    }
  }, [session, debounced, statusFilter, assignedFilter, scopeFilter, onTotalChange]);

  /* Reloads on first show and on returning from the form page */
  useFocusEffect(useCallback(() => { fetchPage(1, true); }, [fetchPage]));

  const openDetail = async (row: Record<string, any>) => {
    setSelected(row);
    setSelDetail(null);
    setDetailLoading(true);
    try {
      const det = await getPriceListForEdit(session, Number(row.PriceListUID));
      setSelDetail(det);
    } catch { /* keep summary row */ } finally {
      setDetailLoading(false);
    }
  };

  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  return (
    <View style={{ flex: 1 }}>
      <View style={ms.pad}>
        <SearchFilterRow
          value={search}
          onChangeText={setSearch}
          placeholder="Search price lists…"
          activeCount={activeCount}
          onOpenFilter={() => {
            setDraftStatus(statusFilter);
            setDraftAssigned(assignedFilter);
            setDraftScope(scopeFilter);
            setFilterOpen(true);
          }}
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
            keyExtractor={(r) => String(r.PriceListUID)}
            ItemSeparatorComponent={() => <View style={{ height: 9 }} />}
            contentContainerStyle={[ms.listBody, rows.length === 0 && { flexGrow: 1 }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchPage(1, true); }} tintColor={lux.emerald} colors={[lux.emerald]} />}
            onEndReached={() => { if (!loading && !loadingMore && rows.length < total) fetchPage(pageNo + 1, false); }}
            onEndReachedThreshold={0.35}
            renderItem={({ item }) => {
              const active = Number(item.Status ?? item.IsActive ?? 1) === 1;
              return (
                <Pressable onPress={() => openDetail(item)} style={st.card}>
                  <View style={[st.iconBox, { backgroundColor: lux.tealTint }]}>
                    <Ionicons name="pricetags-outline" size={18} color={lux.teal} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <T style={st.name} numberOfLines={1}>{String(item.Name ?? '')}</T>
                    <T style={st.meta} numberOfLines={1}>
                      {[`Assigned: ${item.AssignedToType ?? 'All'}`, `Scope: ${item.Scope ?? 'All'}`, `P${item.Priority ?? 1}`].join(' · ')}
                    </T>
                  </View>
                  <View style={[st.pill, { backgroundColor: active ? lux.sageTint : '#EEF0F2' }]}>
                    <T style={[st.pillTxt, { color: active ? lux.emeraldDeep : lux.inkMuted }]}>{active ? 'Active' : 'Inactive'}</T>
                  </View>
                </Pressable>
              );
            }}
            ListFooterComponent={loadingMore ? <View style={ms.footerLoader}><ActivityIndicator size="small" color={lux.emerald} /></View> : undefined}
            ListEmptyComponent={
              <ModuleEmptyState
                icon="pricetags-outline"
                title="No price lists found"
                actionLabel={debounced || activeCount > 0 ? 'Clear filters' : undefined}
                onAction={debounced || activeCount > 0 ? () => { setSearch(''); setDebounced(''); setStatusFilter(undefined); setAssignedFilter([]); setScopeFilter([]); } : undefined}
              />
            }
          />
        )}
      </View>

      <FilterSheet
        visible={filterOpen}
        title="Filter Price Lists"
        subtitle="Refine by status, audience, or scope"
        onClose={() => setFilterOpen(false)}
        onReset={() => {
          setStatusFilter(undefined); setAssignedFilter([]); setScopeFilter([]);
          setDraftStatus(undefined); setDraftAssigned([]); setDraftScope([]);
          setFilterOpen(false);
        }}
        onApply={() => {
          setStatusFilter(draftStatus); setAssignedFilter(draftAssigned); setScopeFilter(draftScope);
          setFilterOpen(false);
        }}
      >
        <FilterSectionLabel title="STATUS" />
        <View style={st.pills}>
          <FilterPill label="Any" active={draftStatus === undefined} onPress={() => setDraftStatus(undefined)} />
          <FilterPill label="Active" active={draftStatus === 1} onPress={() => setDraftStatus(1)} />
          <FilterPill label="Inactive" active={draftStatus === 0} onPress={() => setDraftStatus(0)} />
        </View>
        <FilterSectionLabel title="ASSIGNED TO" />
        <View style={st.pills}>
          {(['All', 'Groups', 'Customers'] as const).map((a) => (
            <FilterPill key={a} label={a} active={draftAssigned.includes(a)} onPress={() => setDraftAssigned((p) => toggle(p, a))} />
          ))}
        </View>
        <FilterSectionLabel title="SCOPE" />
        <View style={st.pills}>
          {(['All', 'Specific'] as const).map((sc) => (
            <FilterPill key={sc} label={sc} active={draftScope.includes(sc)} onPress={() => setDraftScope((p) => toggle(p, sc))} />
          ))}
        </View>
      </FilterSheet>

      <DetailSheet
        visible={!!selected}
        title={String(selected?.Name ?? 'Price List')}
        subtitle={`Priority ${selected?.Priority ?? 1} · ${selected?.AssignedToType ?? 'All'}`}
        icon="pricetags-outline"
        loading={detailLoading}
        onClose={() => setSelected(null)}
        footer={
          selected ? (
            <>
              {canDelete && (
                <Pressable
                  onPress={() => {
                    const uid = Number(selected.PriceListUID);
                    const nm = String(selected.Name ?? '');
                    Alert.alert('Delete Price List', `Delete "${nm}"?`, [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete', style: 'destructive',
                        onPress: async () => {
                          try {
                            await deletePriceList(session, uid);
                            setSelected(null);
                            toast.success(`Price list "${nm}" deleted.`);
                            fetchPage(1, true);
                          } catch (e: any) { toast.error(e instanceof ApiError ? e.message : 'Delete failed.'); }
                        },
                      },
                    ]);
                  }}
                  style={st.delBtn}
                >
                  <Ionicons name="trash-outline" size={17} color={lux.red} />
                </Pressable>
              )}
              {canEdit && (
                <Pressable
                  onPress={() => { const uid = Number(selected.PriceListUID); setSelected(null); setTimeout(() => router.push(`/modules/products/pricelists/edit/${uid}` as any), 180); }}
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
        <DetailSection title="PRICE LIST CONFIG">
          <DetailInfoRow icon="pricetags-outline" label="Assigned To" value={selDetail?.AssignedToType ?? selected?.AssignedToType} />
          <DetailInfoRow icon="options-outline" label="Scope" value={selDetail?.Scope ?? selected?.Scope} divided />
          <DetailInfoRow icon="flag-outline" label="Priority" value={String(selDetail?.Priority ?? selected?.Priority ?? 1)} divided />
          <DetailInfoRow icon="calendar-outline" label="Valid From" value={selDetail?.ValidFrom ?? selected?.ValidFrom} divided />
          <DetailInfoRow icon="calendar-outline" label="Valid To" value={selDetail?.ValidTo ?? selected?.ValidTo} divided />
          <DetailInfoRow icon="document-text-outline" label="Description" value={selDetail?.Description ?? selected?.Description} divided />
        </DetailSection>
        {Array.isArray(selDetail?.Discounts) && selDetail.Discounts.length > 0 && (
          <DetailSection title="GLOBAL DISCOUNTS" rightBadge={`${selDetail.Discounts.length}`}>
            {selDetail.Discounts.map((dc: any, i: number) => (
              <DetailInfoRow
                key={i}
                label={String(dc.CustomerTypeName ?? `Type #${dc.CustomerTypeUID}`)}
                value={`${dc.DiscountValue}${dc.DiscountType === 'Percent' ? '%' : ' ₹'}`}
                divided={i > 0}
              />
            ))}
          </DetailSection>
        )}
        {Array.isArray(selDetail?.Rules) && selDetail.Rules.length > 0 && (
          <DetailSection title="ITEM RULES" rightBadge={`${selDetail.Rules.length}`}>
            {selDetail.Rules.slice(0, 15).map((rl: any, i: number) => (
              <DetailInfoRow key={i} label={String(rl.ItemName ?? `Product #${rl.ProductUID}`)} value={`₹${fmtIndian(Number(rl.Price ?? 0))}`} divided={i > 0} />
            ))}
          </DetailSection>
        )}
      </DetailSheet>

    </View>
  );
}

const st = StyleSheet.create({
  card: {
    backgroundColor: lux.white, borderRadius: 17, paddingVertical: 11, paddingHorizontal: 13,
    flexDirection: 'row', alignItems: 'center', gap: 11, borderWidth: 1, borderColor: lux.line, ...luxShadow,
  },
  iconBox: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  meta: { fontFamily: font.med, fontSize: 11.5, color: lux.inkMuted },
  pill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
  pillTxt: { fontFamily: font.bold, fontSize: 10 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  delBtn: { width: 44, height: FOOT.btn, borderRadius: FOOT.radius, backgroundColor: lux.redTint, borderWidth: 1, borderColor: '#F4CBD5', alignItems: 'center', justifyContent: 'center' },
});
