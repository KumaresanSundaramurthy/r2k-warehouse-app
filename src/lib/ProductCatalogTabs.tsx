/**
 * Products sub-tabs: Categories, Brands, and Sizes.
 * Add and edit open on their own pages (`*FormScreen`).
 */
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Image, RefreshControl, StyleSheet,
} from 'react-native';

import {
  ApiError, Session, deleteBrand, deleteCategory, deleteSize,
  getBrandsPage, getCategoriesPage, getProductEntityAttachments, getProductsByCategory,
  getSizesPage,
} from '@/lib/api';
import { font, lux, luxShadow, toDecimalText } from '@/lib/appTheme';
import { BrandLoader } from '@/lib/BrandLoader';
import { holdEditRow } from '@/lib/editRowStore';
import {
  DetailGallery, DetailInfoRow, DetailSection, DetailSheet, detailFooterStyles as df,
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

/* ── 1. Categories Tab ── */
export function ProductCategoriesTab({ session, createTick, canEdit, canDelete, onTotalChange }: TabProps) {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [sortDir, setSortDir] = useState<'default' | 'asc' | 'desc'>('default');
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftSort, setDraftSort] = useState<'default' | 'asc' | 'desc'>('default');

  const [rows, setRows] = useState<Array<Record<string, any>>>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const reqId = useRef(0);

  const [selected, setSelected] = useState<Record<string, any> | null>(null);
  const [selAttachments, setSelAttachments] = useState<Array<Record<string, any>>>([]);
  const [selProducts, setSelProducts] = useState<Array<Record<string, any>>>([]);
  const [detailLoading, setDetailLoading] = useState(false);


  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 280);
    return () => clearTimeout(t);
  }, [search]);

  const seenTick = useRef(createTick);
  useEffect(() => {
    if (createTick === seenTick.current) return;
    seenTick.current = createTick;
    router.push('/modules/products/categories/new' as any);
  }, [createTick]);

  const fetchPage = useCallback(async (pg: number, replace: boolean) => {
    const id = ++reqId.current;
    if (replace) { setLoading(true); setError(''); } else setLoadingMore(true);
    try {
      const extra = sortDir === 'asc' ? { NameSorting: 1 } : sortDir === 'desc' ? { NameSorting: 2 } : {};
      const res = await getCategoriesPage(session, pg, debounced, ROW_LIMIT, extra);
      if (id !== reqId.current) return;
      setRows((p) => (replace ? res.rows : [...p, ...res.rows]));
      setTotal(res.total);
      setPageNo(res.pageNo);
      onTotalChange?.(res.total);
    } catch (e: any) {
      if (id === reqId.current && replace) setError(e?.message ?? 'Failed to load categories.');
    } finally {
      if (id === reqId.current) { setLoading(false); setLoadingMore(false); setRefreshing(false); }
    }
  }, [session, debounced, sortDir, onTotalChange]);

  /* Reloads on first show and on returning from the form page */
  useFocusEffect(useCallback(() => { fetchPage(1, true); }, [fetchPage]));

  const openDetail = async (row: Record<string, any>) => {
    setSelected(row);
    setSelAttachments([]);
    setSelProducts([]);
    setDetailLoading(true);
    try {
      const uid = Number(row.CategoryUID);
      const [atts, prods] = await Promise.all([
        getProductEntityAttachments(session, 'Category', uid).catch(() => []),
        getProductsByCategory(session, uid).catch(() => []),
      ]);
      setSelAttachments(atts);
      setSelProducts(prods);
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={ms.pad}>
        <SearchFilterRow
          value={search}
          onChangeText={setSearch}
          placeholder="Search categories…"
          activeCount={sortDir !== 'default' ? 1 : 0}
          onOpenFilter={() => { setDraftSort(sortDir); setFilterOpen(true); }}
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
            keyExtractor={(r) => String(r.CategoryUID)}
            ItemSeparatorComponent={() => <View style={{ height: 9 }} />}
            contentContainerStyle={[ms.listBody, rows.length === 0 && { flexGrow: 1 }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchPage(1, true); }} tintColor={lux.emerald} colors={[lux.emerald]} />}
            onEndReached={() => { if (!loading && !loadingMore && rows.length < total) fetchPage(pageNo + 1, false); }}
            onEndReachedThreshold={0.35}
            renderItem={({ item }) => {
              const cnt = Number(item.ProductCount ?? 0);
              const img = /^https?:\/\//i.test(String(item.ImageUrl ?? '')) ? String(item.ImageUrl) : null;
              return (
                <Pressable onPress={() => openDetail(item)} style={st.card}>
                  {img ? (
                    <Image source={{ uri: img }} style={st.thumb} resizeMode="cover" />
                  ) : (
                    <View style={[st.iconBox, { backgroundColor: lux.sageTint }]}>
                      <Ionicons name="layers-outline" size={18} color={lux.emerald} />
                    </View>
                  )}
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <T style={st.name} numberOfLines={1}>{String(item.Name ?? '')}</T>
                    <T style={st.meta} numberOfLines={1}>{String(item.Description || 'No description')}</T>
                  </View>
                  <View style={st.countPill}><T style={st.countTxt}>{cnt} {cnt === 1 ? 'item' : 'items'}</T></View>
                </Pressable>
              );
            }}
            ListFooterComponent={loadingMore ? <View style={ms.footerLoader}><ActivityIndicator size="small" color={lux.emerald} /></View> : undefined}
            ListEmptyComponent={
              <ModuleEmptyState
                icon="layers-outline"
                title="No categories found"
                actionLabel={debounced || sortDir !== 'default' ? 'Clear filters' : undefined}
                onAction={debounced || sortDir !== 'default' ? () => { setSearch(''); setDebounced(''); setSortDir('default'); } : undefined}
              />
            }
          />
        )}
      </View>

      <FilterSheet
        visible={filterOpen}
        title="Filter Categories"
        subtitle="Sort category directory"
        onClose={() => setFilterOpen(false)}
        onReset={() => { setSortDir('default'); setDraftSort('default'); setFilterOpen(false); }}
        onApply={() => { setSortDir(draftSort); setFilterOpen(false); }}
      >
        <FilterSectionLabel title="SORT BY" />
        <View style={st.pills}>
          <FilterPill label="Default" active={draftSort === 'default'} onPress={() => setDraftSort('default')} />
          <FilterPill label="Name A → Z" active={draftSort === 'asc'} onPress={() => setDraftSort('asc')} />
          <FilterPill label="Name Z → A" active={draftSort === 'desc'} onPress={() => setDraftSort('desc')} />
        </View>
      </FilterSheet>

      <DetailSheet
        visible={!!selected}
        title={String(selected?.Name ?? 'Category')}
        subtitle={`${Number(selected?.ProductCount ?? 0)} linked products`}
        icon="layers-outline"
        loading={detailLoading}
        onClose={() => setSelected(null)}
        footer={
          selected ? (
            <>
              {canDelete && (
                <Pressable
                  onPress={() => {
                    const uid = Number(selected.CategoryUID);
                    const nm = String(selected.Name ?? '');
                    Alert.alert('Delete Category', `Delete "${nm}"? Categories used by products cannot be deleted.`, [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete', style: 'destructive',
                        onPress: async () => {
                          try {
                            await deleteCategory(session, uid);
                            setSelected(null);
                            toast.success(`Category "${nm}" deleted.`);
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
                    const r = selected;
                    setSelected(null);
                    holdEditRow(r);
                    setTimeout(() => router.push(`/modules/products/categories/edit/${r.CategoryUID}` as any), 180);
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
        <DetailSection title="CATEGORY DETAILS">
          <DetailInfoRow icon="layers-outline" label="Name" value={selected?.Name} />
          <DetailInfoRow icon="document-text-outline" label="Description" value={selected?.Description} divided />
        </DetailSection>
        {selAttachments.length > 0 && <DetailGallery attachments={selAttachments} />}
        {selProducts.length > 0 && (
          <DetailSection title="LINKED PRODUCTS" rightBadge={`${selProducts.length}`}>
            {selProducts.slice(0, 15).map((p, i) => (
              <DetailInfoRow key={String(p.ProductUID ?? i)} label={String(p.ItemName ?? '')} value={p.PartNumber || undefined} divided={i > 0} />
            ))}
          </DetailSection>
        )}
      </DetailSheet>
    </View>
  );
}

/* ── 2. Brands Tab ── */
export function ProductBrandsTab({ session, createTick, canEdit, canDelete, onTotalChange }: TabProps) {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [sortDir, setSortDir] = useState<'default' | 'asc' | 'desc'>('default');
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftSort, setDraftSort] = useState<'default' | 'asc' | 'desc'>('default');

  const [rows, setRows] = useState<Array<Record<string, any>>>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const reqId = useRef(0);

  const [selected, setSelected] = useState<Record<string, any> | null>(null);
  const [selAttachments, setSelAttachments] = useState<Array<Record<string, any>>>([]);
  const [detailLoading, setDetailLoading] = useState(false);


  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 280);
    return () => clearTimeout(t);
  }, [search]);

  const seenTick = useRef(createTick);
  useEffect(() => {
    if (createTick === seenTick.current) return;
    seenTick.current = createTick;
    router.push('/modules/products/brands/new' as any);
  }, [createTick]);

  const fetchPage = useCallback(async (pg: number, replace: boolean) => {
    const id = ++reqId.current;
    if (replace) { setLoading(true); setError(''); } else setLoadingMore(true);
    try {
      const extra = sortDir === 'asc' ? { NameSorting: 1 } : sortDir === 'desc' ? { NameSorting: 2 } : {};
      const res = await getBrandsPage(session, pg, debounced, ROW_LIMIT, extra);
      if (id !== reqId.current) return;
      setRows((p) => (replace ? res.rows : [...p, ...res.rows]));
      setTotal(res.total);
      setPageNo(res.pageNo);
      onTotalChange?.(res.total);
    } catch (e: any) {
      if (id === reqId.current && replace) setError(e?.message ?? 'Failed to load brands.');
    } finally {
      if (id === reqId.current) { setLoading(false); setLoadingMore(false); setRefreshing(false); }
    }
  }, [session, debounced, sortDir, onTotalChange]);

  /* Reloads on first show and on returning from the form page */
  useFocusEffect(useCallback(() => { fetchPage(1, true); }, [fetchPage]));

  const openDetail = async (row: Record<string, any>) => {
    setSelected(row);
    setSelAttachments([]);
    setDetailLoading(true);
    try {
      const atts = await getProductEntityAttachments(session, 'Brand', Number(row.BrandUID)).catch(() => []);
      setSelAttachments(atts);
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={ms.pad}>
        <SearchFilterRow
          value={search}
          onChangeText={setSearch}
          placeholder="Search brands…"
          activeCount={sortDir !== 'default' ? 1 : 0}
          onOpenFilter={() => { setDraftSort(sortDir); setFilterOpen(true); }}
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
            keyExtractor={(r) => String(r.BrandUID)}
            ItemSeparatorComponent={() => <View style={{ height: 9 }} />}
            contentContainerStyle={[ms.listBody, rows.length === 0 && { flexGrow: 1 }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchPage(1, true); }} tintColor={lux.emerald} colors={[lux.emerald]} />}
            onEndReached={() => { if (!loading && !loadingMore && rows.length < total) fetchPage(pageNo + 1, false); }}
            onEndReachedThreshold={0.35}
            renderItem={({ item }) => {
              const cnt = Number(item.ProductCount ?? 0);
              return (
                <Pressable onPress={() => openDetail(item)} style={st.card}>
                  <View style={[st.iconBox, { backgroundColor: lux.amberTint }]}>
                    <Ionicons name="ribbon-outline" size={18} color={lux.amber} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <T style={st.name} numberOfLines={1}>{String(item.BrandName ?? '')}</T>
                    <T style={st.meta} numberOfLines={1}>{[item.BrandCode, item.Description].filter(Boolean).join(' · ') || 'No code or description'}</T>
                  </View>
                  <View style={st.countPill}><T style={st.countTxt}>{cnt} {cnt === 1 ? 'item' : 'items'}</T></View>
                </Pressable>
              );
            }}
            ListFooterComponent={loadingMore ? <View style={ms.footerLoader}><ActivityIndicator size="small" color={lux.emerald} /></View> : undefined}
            ListEmptyComponent={
              <ModuleEmptyState
                icon="ribbon-outline"
                title="No brands found"
                actionLabel={debounced || sortDir !== 'default' ? 'Clear filters' : undefined}
                onAction={debounced || sortDir !== 'default' ? () => { setSearch(''); setDebounced(''); setSortDir('default'); } : undefined}
              />
            }
          />
        )}
      </View>

      <FilterSheet
        visible={filterOpen}
        title="Filter Brands"
        subtitle="Sort brand directory"
        onClose={() => setFilterOpen(false)}
        onReset={() => { setSortDir('default'); setDraftSort('default'); setFilterOpen(false); }}
        onApply={() => { setSortDir(draftSort); setFilterOpen(false); }}
      >
        <FilterSectionLabel title="SORT BY" />
        <View style={st.pills}>
          <FilterPill label="Default" active={draftSort === 'default'} onPress={() => setDraftSort('default')} />
          <FilterPill label="Name A → Z" active={draftSort === 'asc'} onPress={() => setDraftSort('asc')} />
          <FilterPill label="Name Z → A" active={draftSort === 'desc'} onPress={() => setDraftSort('desc')} />
        </View>
      </FilterSheet>

      <DetailSheet
        visible={!!selected}
        title={String(selected?.BrandName ?? 'Brand')}
        subtitle={String(selected?.BrandCode ?? '') || 'Brand profile'}
        icon="ribbon-outline"
        loading={detailLoading}
        onClose={() => setSelected(null)}
        footer={
          selected ? (
            <>
              {canDelete && (
                <Pressable
                  onPress={() => {
                    const uid = Number(selected.BrandUID);
                    const nm = String(selected.BrandName ?? '');
                    Alert.alert('Delete Brand', `Delete "${nm}"? Brands used in variants cannot be deleted.`, [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete', style: 'destructive',
                        onPress: async () => {
                          try {
                            await deleteBrand(session, uid);
                            setSelected(null);
                            toast.success(`Brand "${nm}" deleted.`);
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
                    const r = selected;
                    setSelected(null);
                    holdEditRow(r);
                    setTimeout(() => router.push(`/modules/products/brands/edit/${r.BrandUID}` as any), 180);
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
        <DetailSection title="BRAND DETAILS">
          <DetailInfoRow icon="ribbon-outline" label="Brand Name" value={selected?.BrandName} />
          <DetailInfoRow icon="barcode-outline" label="Brand Code" value={selected?.BrandCode} divided />
          <DetailInfoRow icon="document-text-outline" label="Description" value={selected?.Description} divided />
        </DetailSection>
        {selAttachments.length > 0 && <DetailGallery attachments={selAttachments} />}
      </DetailSheet>
    </View>
  );
}

/* ── 3. Sizes Tab ── */
export function ProductSizesTab({ session, createTick, canEdit, canDelete, onTotalChange }: TabProps) {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [sortDir, setSortDir] = useState<'default' | 'asc' | 'desc'>('default');
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftSort, setDraftSort] = useState<'default' | 'asc' | 'desc'>('default');

  const [rows, setRows] = useState<Array<Record<string, any>>>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const reqId = useRef(0);

  const [selected, setSelected] = useState<Record<string, any> | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 280);
    return () => clearTimeout(t);
  }, [search]);

  const seenTick = useRef(createTick);
  useEffect(() => {
    if (createTick === seenTick.current) return;
    seenTick.current = createTick;
    router.push('/modules/products/sizes/new' as any);
  }, [createTick]);

  const fetchPage = useCallback(async (pg: number, replace: boolean) => {
    const id = ++reqId.current;
    if (replace) { setLoading(true); setError(''); } else setLoadingMore(true);
    try {
      const extra = sortDir === 'asc' ? { NameSorting: 1 } : sortDir === 'desc' ? { NameSorting: 2 } : {};
      const res = await getSizesPage(session, pg, debounced, ROW_LIMIT, extra);
      if (id !== reqId.current) return;
      setRows((p) => (replace ? res.rows : [...p, ...res.rows]));
      setTotal(res.total);
      setPageNo(res.pageNo);
      onTotalChange?.(res.total);
    } catch (e: any) {
      if (id === reqId.current && replace) setError(e?.message ?? 'Failed to load sizes.');
    } finally {
      if (id === reqId.current) { setLoading(false); setLoadingMore(false); setRefreshing(false); }
    }
  }, [session, debounced, sortDir, onTotalChange]);

  /* Reloads on first show and on returning from the form page */
  useFocusEffect(useCallback(() => { fetchPage(1, true); }, [fetchPage]));

  const dimsOf = (r: Record<string, any>) => {
    const parts = [r.Length, r.Width, r.Height].filter((x) => x != null && x !== '').map((x) => toDecimalText(x, 0));
    if (!parts.length) return '';
    return `${parts.join(' × ')} ${r.DimensionUOM ?? ''}`.trim();
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={ms.pad}>
        <SearchFilterRow
          value={search}
          onChangeText={setSearch}
          placeholder="Search sizes…"
          activeCount={sortDir !== 'default' ? 1 : 0}
          onOpenFilter={() => { setDraftSort(sortDir); setFilterOpen(true); }}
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
            keyExtractor={(r) => String(r.SizeUID)}
            ItemSeparatorComponent={() => <View style={{ height: 9 }} />}
            contentContainerStyle={[ms.listBody, rows.length === 0 && { flexGrow: 1 }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchPage(1, true); }} tintColor={lux.emerald} colors={[lux.emerald]} />}
            onEndReached={() => { if (!loading && !loadingMore && rows.length < total) fetchPage(pageNo + 1, false); }}
            onEndReachedThreshold={0.35}
            renderItem={({ item }) => {
              const dims = dimsOf(item);
              const cnt = Number(item.ProductCount ?? 0);
              return (
                <Pressable onPress={() => setSelected(item)} style={st.card}>
                  <View style={[st.iconBox, { backgroundColor: lux.slateTint }]}>
                    <Ionicons name="resize-outline" size={18} color={lux.slate} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <T style={st.name} numberOfLines={1}>{String(item.SizeName ?? '')}</T>
                    <T style={st.meta} numberOfLines={1}>{[item.SizeCode, dims, item.Weight ? `${toDecimalText(item.Weight, 0)} ${item.WeightUOM ?? ''}`.trim() : ''].filter(Boolean).join(' · ') || 'No dimensions'}</T>
                  </View>
                  <View style={st.countPill}><T style={st.countTxt}>{cnt} {cnt === 1 ? 'item' : 'items'}</T></View>
                </Pressable>
              );
            }}
            ListFooterComponent={loadingMore ? <View style={ms.footerLoader}><ActivityIndicator size="small" color={lux.emerald} /></View> : undefined}
            ListEmptyComponent={
              <ModuleEmptyState
                icon="resize-outline"
                title="No sizes found"
                actionLabel={debounced || sortDir !== 'default' ? 'Clear filters' : undefined}
                onAction={debounced || sortDir !== 'default' ? () => { setSearch(''); setDebounced(''); setSortDir('default'); } : undefined}
              />
            }
          />
        )}
      </View>

      <FilterSheet
        visible={filterOpen}
        title="Filter Sizes"
        subtitle="Sort sizes directory"
        onClose={() => setFilterOpen(false)}
        onReset={() => { setSortDir('default'); setDraftSort('default'); setFilterOpen(false); }}
        onApply={() => { setSortDir(draftSort); setFilterOpen(false); }}
      >
        <FilterSectionLabel title="SORT BY" />
        <View style={st.pills}>
          <FilterPill label="Default" active={draftSort === 'default'} onPress={() => setDraftSort('default')} />
          <FilterPill label="Name A → Z" active={draftSort === 'asc'} onPress={() => setDraftSort('asc')} />
          <FilterPill label="Name Z → A" active={draftSort === 'desc'} onPress={() => setDraftSort('desc')} />
        </View>
      </FilterSheet>

      <DetailSheet
        visible={!!selected}
        title={String(selected?.SizeName ?? 'Size')}
        subtitle={String(selected?.SizeCode ?? '') || 'Size specifications'}
        icon="resize-outline"
        onClose={() => setSelected(null)}
        footer={
          selected ? (
            <>
              {canDelete && (
                <Pressable
                  onPress={() => {
                    const uid = Number(selected.SizeUID);
                    const nm = String(selected.SizeName ?? '');
                    Alert.alert('Delete Size', `Deactivate "${nm}"? Sizes used in variants cannot be deleted.`, [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete', style: 'destructive',
                        onPress: async () => {
                          try {
                            await deleteSize(session, uid);
                            setSelected(null);
                            toast.success(`Size "${nm}" deleted.`);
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
                    const r = selected;
                    setSelected(null);
                    holdEditRow(r);
                    setTimeout(() => router.push(`/modules/products/sizes/edit/${r.SizeUID}` as any), 180);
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
        <DetailSection title="MEASUREMENTS">
          <DetailInfoRow icon="resize-outline" label="Dimensions" value={selected ? dimsOf(selected) : ''} />
          <DetailInfoRow icon="barbell-outline" label="Weight" value={selected?.Weight ? `${toDecimalText(selected.Weight, 0)} ${selected.WeightUOM ?? ''}`.trim() : ''} divided />
          <DetailInfoRow icon="document-text-outline" label="Description" value={selected?.Description} divided />
        </DetailSection>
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
  thumb: { width: 42, height: 42, borderRadius: 13, borderWidth: 1, borderColor: lux.line, backgroundColor: lux.surfaceSoft },
  name: { fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  meta: { fontFamily: font.med, fontSize: 11.5, color: lux.inkMuted },
  countPill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: lux.surfaceSoft, borderWidth: 1, borderColor: lux.line },
  countTxt: { fontFamily: font.bold, fontSize: 10, color: lux.inkSoft },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  delBtn: { width: 44, height: FOOT.btn, borderRadius: FOOT.radius, backgroundColor: lux.redTint, borderWidth: 1, borderColor: '#F4CBD5', alignItems: 'center', justifyContent: 'center' },
});
