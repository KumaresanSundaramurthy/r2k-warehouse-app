/**
 * Purchase Price Lists screen — built on `@/lib/ModuleUI`, `@/lib/DetailSheet` & `@/lib/appTheme`.
 * Displays latest vendor purchase rates per product + tappable Detailed View with
 * full tax/bill breakdown and paginated Price History timeline.
 */
import * as Haptics from 'expo-haptics';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl, StyleSheet } from 'react-native';

import {
  type PriceHistoryRow,
  type PriceListRow,
  getPriceListPage,
  getPurchasePriceListDetail,
} from '@/lib/api';
import { fmtIndian, font, lux, luxShadow } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { BrandLoader } from '@/lib/BrandLoader';
import { fmtDate } from '@/lib/datePresets';
import { DetailInfoRow, DetailSection, DetailSheet } from '@/lib/DetailSheet';
import {
  ModuleEmptyState, ModuleHeader, SearchFilterRow, moduleStyles as ms,
} from '@/lib/ModuleUI';
import { T } from '@/lib/T';
import { FlatList, Ionicons, Pressable, View } from '@/lib/ThemeUI';

const ROW_LIMIT = 25;
const HISTORY_LIMIT = 20;

/**
 * Computes unit purchase price INCLUDING GST — matches CI3 `purchasepricelist.js`.
 * DB stores `PurchasePrice` before tax even when `IsPurchasePriceIncl === 1`.
 */
function priceWithGst(row?: PriceListRow | null): number {
  if (!row) return 0;
  const base = Number(row.PurchasePrice ?? 0) || 0;
  const qty = Number(row.Qty ?? 0) || 0;
  const taxPct = Number(row.TaxPct ?? 0) || 0;
  const totalTax = (Number(row.CGSTAmt ?? 0) || 0)
    + (Number(row.SGSTAmt ?? 0) || 0)
    + (Number(row.IGSTAmt ?? 0) || 0);
  if (qty > 0 && totalTax > 0) return base + totalTax / qty;
  if (taxPct > 0) return base * (1 + taxPct / 100);
  return base;
}

/** Applies GST percentage to a pre-tax unit rate (for history rows lacking tax amounts). */
function addGstPct(amount: number, taxPct: number): number {
  if (!amount) return 0;
  return taxPct > 0 ? amount * (1 + taxPct / 100) : amount;
}

export default function PurchasePriceListsScreen() {
  const { session } = useAuth();
  const dateFmt = session?.GenSettings?.ListDateFormat ?? 'd M Y';
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [rows, setRows] = useState<PriceListRow[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const reqId = useRef(0);

  /* Detail overlay + paginated price history */
  const [selected, setSelected] = useState<PriceListRow | null>(null);
  const [detailEntry, setDetailEntry] = useState<PriceListRow | null>(null);
  const [history, setHistory] = useState<PriceHistoryRow[]>([]);
  const [histTotal, setHistTotal] = useState(0);
  const [histPage, setHistPage] = useState(1);
  const [detailLoading, setDetailLoading] = useState(false);
  const [histLoadingMore, setHistLoadingMore] = useState(false);
  const [detailError, setDetailError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 280);
    return () => clearTimeout(t);
  }, [search]);

  const fetchPage = useCallback(async (pg: number, replace: boolean) => {
    if (!session) return;
    const id = ++reqId.current;
    if (replace) { setLoading(true); setError(''); } else setLoadingMore(true);
    try {
      const res = await getPriceListPage(session, pg, debounced, ROW_LIMIT);
      if (id !== reqId.current) return;
      setRows((prev) => (replace ? res.rows : [...prev, ...res.rows]));
      setTotal(res.total);
      setPageNo(res.pageNo);
    } catch (e: any) {
      if (id !== reqId.current) return;
      if (replace) setError(e?.message ?? 'Failed to load purchase price lists.');
    } finally {
      if (id === reqId.current) { setLoading(false); setLoadingMore(false); setRefreshing(false); }
    }
  }, [session, debounced]);

  useEffect(() => { fetchPage(1, true); }, [fetchPage]);

  const openDetail = useCallback(async (item: PriceListRow, pg = 1) => {
    if (!session) return;
    const uid = Number(item.PriceListUID);
    if (pg === 1) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setSelected(item);
      setDetailEntry(item);
      setHistory([]);
      setHistTotal(0);
      setDetailError('');
      setDetailLoading(true);
    } else {
      setHistLoadingMore(true);
    }
    try {
      const res = await getPurchasePriceListDetail(session, uid, pg, HISTORY_LIMIT);
      if (res.entry) setDetailEntry(res.entry);
      setHistory((prev) => (pg === 1 ? res.history : [...prev, ...res.history]));
      setHistTotal(res.total);
      setHistPage(res.pageNo);
    } catch (e: any) {
      if (pg === 1) setDetailError(e?.message ?? 'Failed to load purchase price list details.');
    } finally {
      setDetailLoading(false);
      setHistLoadingMore(false);
    }
  }, [session]);

  const closeDetail = () => {
    setSelected(null);
    setDetailEntry(null);
    setHistory([]);
    setHistTotal(0);
    setDetailError('');
  };

  const renderItem = ({ item }: { item: PriceListRow }) => {
    const itemName = String(item.ItemName ?? '').trim() || `Product #${item.ProductUID}`;
    const vendor = String(item.VendorName ?? '').trim() || 'Supplier';
    const sku = String(item.SKU ?? '').trim();
    const hsn = String(item.HSNCode ?? '').trim();
    const bill = String(item.LastUniqueNumber ?? '').trim();
    const dateDisp = fmtDate(String(item.LastPurchaseDate ?? ''), dateFmt);
    const price = priceWithGst(item);
    const taxPct = Number(item.TaxPct ?? 0);

    return (
      <Pressable
        onPress={() => openDetail(item, 1)}
        style={({ pressed }) => [st.card, pressed && { opacity: 0.84 }]}
        accessibilityRole="button"
        accessibilityLabel={`${itemName}, ₹${fmtIndian(price)} from ${vendor}`}
      >
        <View style={st.iconTile}>
          <Ionicons name="pricetags-outline" size={18} color={lux.emeraldDeep} />
        </View>
        <View style={st.body}>
          <View style={st.line}>
            <T style={st.name} numberOfLines={1}>{itemName}</T>
            <T style={st.price} numberOfLines={1}>₹{fmtIndian(price)}</T>
          </View>
          <View style={st.line}>
            <T style={st.meta} numberOfLines={1}>{vendor}</T>
            <View style={st.pill}>
              <T style={st.pillTxt}>{taxPct > 0 ? `Incl ${taxPct}% GST` : 'No GST'}</T>
            </View>
          </View>
          <View style={[st.line, st.line3]}>
            <T style={st.footTxt} numberOfLines={1}>
              {[sku && `SKU: ${sku}`, hsn && `HSN: ${hsn}`].filter(Boolean).join(' · ') || 'Latest purchase rate'}
            </T>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <T style={st.footTxt} numberOfLines={1}>
                {[bill, dateDisp].filter(Boolean).join(' · ')}
              </T>
              <Ionicons name="chevron-forward" size={13} color={lux.inkFaint} />
            </View>
          </View>
        </View>
      </Pressable>
    );
  };

  const entry = detailEntry ?? selected;
  const ePrice = priceWithGst(entry);
  const eTaxPct = Number(entry?.TaxPct ?? 0);
  const eCgst = Number(entry?.CGSTAmt ?? 0);
  const eSgst = Number(entry?.SGSTAmt ?? 0);
  const eIgst = Number(entry?.IGSTAmt ?? 0);
  const eDiscPct = Number(entry?.DiscountPct ?? 0);
  const eDiscAmt = Number(entry?.DiscountAmt ?? 0);
  const eQty = Number(entry?.Qty ?? 0);
  const eTotal = Number(entry?.TotalAmt ?? 0);

  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />

      <ModuleHeader
        title="Purchase Price Lists"
        subtitle={`${loading && rows.length === 0 ? 'Loading…' : `${total} ${total === 1 ? 'rate' : 'rates'}`}  ·  Latest vendor prices`}
        badgeIcon="pricetags-outline"
      />

      <View style={ms.pad}>
        <SearchFilterRow
          value={search}
          onChangeText={setSearch}
          placeholder="Search product, SKU, vendor, HSN…"
          accessibilityLabel="Search purchase price lists"
        />
      </View>

      <View style={{ flex: 1, marginTop: 12 }}>
        {loading && rows.length === 0 ? (
          <View style={ms.center}><BrandLoader message="Loading records…" /></View>
        ) : error && rows.length === 0 ? (
          <View style={ms.center}>
            <T style={ms.errTxt}>{error}</T>
            <Pressable onPress={() => fetchPage(1, true)} style={ms.retryBtn}><T style={ms.retryTxt}>Retry</T></Pressable>
          </View>
        ) : (
          <FlatList
            data={rows}
            keyExtractor={(r) => String(r.PriceListUID)}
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
                  ? <T style={ms.footerEnd}>{total} {total === 1 ? 'entry' : 'entries'} shown</T>
                  : undefined
            }
            ListEmptyComponent={
              <ModuleEmptyState
                icon="pricetags-outline"
                title="No purchase price list entries"
                actionLabel={debounced ? 'Clear search' : undefined}
                onAction={debounced ? () => { setSearch(''); setDebounced(''); } : undefined}
              />
            }
          />
        )}
      </View>

      {/* Detailed View Overlay with Tax Breakdown & Price History */}
      <DetailSheet
        visible={!!selected}
        title={String(entry?.ItemName ?? '').trim() || `Product #${entry?.ProductUID ?? ''}`}
        subtitle={String(entry?.VendorName ?? '').trim() || 'Supplier'}
        badgeText={eTaxPct > 0 ? `Incl ${eTaxPct}% GST` : 'No GST'}
        badgeBg={lux.amberTint}
        badgeFg={lux.amber}
        icon="pricetags-outline"
        loading={detailLoading}
        error={detailError}
        onRetry={selected ? () => openDetail(selected, 1) : undefined}
        onClose={closeDetail}
      >
        {entry && (
          <View style={{ gap: 12 }}>
            {/* Hero Latest Rate Card */}
            <View style={st.heroRate}>
              <View style={{ flex: 1 }}>
                <T style={st.heroLbl}>LATEST PURCHASE RATE (INCL. GST)</T>
                <T style={st.heroVal}>₹{fmtIndian(ePrice)}</T>
                <T style={st.heroSub}>
                  {eQty > 0 ? `Qty: ${eQty}${entry.Unit ? ` ${entry.Unit}` : ''}` : 'Per unit rate'}
                  {eTaxPct > 0 ? ` · Incl. ${eTaxPct}% GST` : ''}
                </T>
              </View>
              {eTotal > 0 && (
                <View style={st.totalChip}>
                  <T style={st.totalLbl}>LAST BILL</T>
                  <T style={st.totalVal}>₹{fmtIndian(eTotal)}</T>
                </View>
              )}
            </View>

            {/* Product & Vendor Details */}
            <DetailSection title="ITEM & SUPPLIER">
              <DetailInfoRow label="Product" value={String(entry.ItemName ?? '—')} />
              {!!entry.SKU && <DetailInfoRow label="SKU" value={String(entry.SKU)} divided />}
              {!!entry.HSNCode && <DetailInfoRow label="HSN Code" value={String(entry.HSNCode)} divided />}
              <DetailInfoRow label="Vendor" value={String(entry.VendorName ?? '—')} divided />
              {!!entry.ProductDescription && (
                <DetailInfoRow label="Description" value={String(entry.ProductDescription)} divided />
              )}
            </DetailSection>

            {/* Last Purchase Breakdown */}
            <DetailSection title="LAST PURCHASE BREAKDOWN">
              <DetailInfoRow label="Bill Number" value={String(entry.LastUniqueNumber ?? '—')} />
              <DetailInfoRow
                label="Purchase Date"
                value={entry.LastPurchaseDate ? fmtDate(String(entry.LastPurchaseDate), dateFmt) : '—'}
                divided
              />
              {!!entry.FinancialYear && (
                <DetailInfoRow label="Financial Year" value={String(entry.FinancialYear)} divided />
              )}
              {eQty > 0 && (
                <DetailInfoRow
                  label="Quantity"
                  value={`${eQty}${entry.Unit ? ` ${entry.Unit}` : ''}`}
                  divided
                />
              )}
              {(eDiscPct > 0 || eDiscAmt > 0) && (
                <DetailInfoRow
                  label="Discount"
                  value={`${eDiscPct > 0 ? `${eDiscPct}% ` : ''}${eDiscAmt > 0 ? `(₹${fmtIndian(eDiscAmt)})` : ''}`.trim()}
                  divided
                />
              )}
              {eCgst > 0 && <DetailInfoRow label="CGST" value={`₹${fmtIndian(eCgst)}`} divided />}
              {eSgst > 0 && <DetailInfoRow label="SGST" value={`₹${fmtIndian(eSgst)}`} divided />}
              {eIgst > 0 && <DetailInfoRow label="IGST" value={`₹${fmtIndian(eIgst)}`} divided />}
              {eTotal > 0 && <DetailInfoRow label="Total Amount" value={`₹${fmtIndian(eTotal)}`} divided />}
            </DetailSection>

            {/* Price History Timeline */}
            <DetailSection title="PRICE HISTORY" rightBadge={String(histTotal)}>
              {history.length === 0 ? (
                <T style={st.emptyHist}>No historical price changes logged yet for this vendor.</T>
              ) : (
                <View style={{ gap: 9 }}>
                  {history.map((h, idx) => {
                    const hQty = Number(h.Qty ?? 0);
                    const hTaxAmt = Number(h.TaxAmt ?? 0);
                    const hBase = Number(h.PurchasePrice ?? 0);
                    const hPrice = hQty > 0 && hTaxAmt > 0 ? hBase + hTaxAmt / hQty : addGstPct(hBase, eTaxPct);
                    const hPrev = h.PreviousPrice !== null && h.PreviousPrice !== undefined
                      ? addGstPct(Number(h.PreviousPrice), eTaxPct)
                      : 0;
                    const diff = addGstPct(Number(h.PriceDiff ?? 0), eTaxPct);
                    const diffPct = Number(h.PriceDiffPct ?? 0);
                    const dirNum = Number(h.Direction ?? -1);
                    const dirStr = String(h.Direction ?? '').toLowerCase();
                    const isUp = dirNum === 1 || dirStr === 'up' || diff > 0;
                    const isDown = dirNum === 2 || dirStr === 'down' || diff < 0;
                    const badgeBg = isUp ? lux.redTint : isDown ? lux.sageTint : '#F0F3F0';
                    const badgeFg = isUp ? lux.red : isDown ? lux.emeraldDeep : lux.inkMuted;
                    const iconName = isUp ? 'trending-up' : isDown ? 'trending-down' : 'remove-outline';
                    return (
                      <View key={String(h.PriceLogUID ?? idx)} style={[st.histRow, idx > 0 && st.histDivided]}>
                        <View style={[st.histIcon, { backgroundColor: badgeBg }]}>
                          <Ionicons name={iconName as never} size={15} color={badgeFg} />
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <View style={st.line}>
                            <T style={st.histPrice}>₹{fmtIndian(hPrice)}</T>
                            {(diff !== 0 || isUp || isDown) ? (
                              <View style={[st.diffPill, { backgroundColor: badgeBg }]}>
                                <T style={[st.diffTxt, { color: badgeFg }]}>
                                  {diff > 0 ? '+' : ''}₹{fmtIndian(diff)}
                                  {diffPct !== 0 ? ` (${diffPct > 0 ? '+' : ''}${diffPct.toFixed(1)}%)` : ''}
                                </T>
                              </View>
                            ) : (
                              <T style={st.histNeutral}>Initial</T>
                            )}
                          </View>
                          <View style={st.line}>
                            <T style={st.histMeta} numberOfLines={1}>
                              {[
                                h.EntryDate ? fmtDate(String(h.EntryDate), dateFmt) : '',
                                Number(h.Qty ?? 0) > 0 ? `${Number(h.Qty)}${h.Unit ? ` ${h.Unit}` : ''}` : '',
                                h.Source ? String(h.Source) : '',
                              ].filter(Boolean).join(' · ') || '—'}
                            </T>
                            {hPrev > 0 && (
                              <T style={st.histPrev}>was ₹{fmtIndian(hPrev)}</T>
                            )}
                          </View>
                          {!!h.Remarks && <T style={st.histRemark}>{String(h.Remarks)}</T>}
                        </View>
                      </View>
                    );
                  })}

                  {history.length < histTotal && selected && (
                    <Pressable
                      onPress={() => openDetail(selected, histPage + 1)}
                      disabled={histLoadingMore}
                      style={st.loadMoreBtn}
                    >
                      {histLoadingMore ? (
                        <ActivityIndicator size="small" color={lux.emerald} />
                      ) : (
                        <T style={st.loadMoreTxt}>Load more history ({histTotal - history.length} left)</T>
                      )}
                    </Pressable>
                  )}
                </View>
              )}
            </DetailSection>
          </View>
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
  iconTile: { width: 40, height: 40, borderRadius: 13, backgroundColor: lux.sageTint, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  body: { flex: 1, minWidth: 0, gap: 3 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  name: { flex: 1, fontSize: 13.5, fontFamily: font.bold, color: lux.ink },
  price: { fontFamily: font.serif, fontSize: 19, lineHeight: 22, color: lux.emeraldDeep, flexShrink: 0 },
  meta: { flex: 1, fontSize: 11.5, fontFamily: font.semi, color: lux.inkSoft },
  pill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: lux.amberTint },
  pillTxt: { fontSize: 9.5, fontFamily: font.bold, color: lux.amber },
  line3: { marginTop: 2, paddingTop: 5, borderTopWidth: 1, borderTopColor: '#F0F3F0' },
  footTxt: { fontSize: 10.5, fontFamily: font.med, color: lux.inkMuted, flexShrink: 1 },

  /* Detail hero */
  heroRate: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14,
    borderRadius: 16, backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine,
  },
  heroLbl: { fontFamily: font.bold, fontSize: 9.5, letterSpacing: 0.9, color: lux.emeraldDeep },
  heroVal: { fontFamily: font.serif, fontSize: 30, lineHeight: 34, color: lux.ink, marginTop: 2 },
  heroSub: { fontFamily: font.med, fontSize: 11.5, color: lux.inkSoft, marginTop: 2 },
  totalChip: {
    paddingHorizontal: 11, paddingVertical: 8, borderRadius: 12,
    backgroundColor: lux.white, borderWidth: 1, borderColor: lux.sageLine, alignItems: 'flex-end',
  },
  totalLbl: { fontFamily: font.bold, fontSize: 9, letterSpacing: 0.7, color: lux.inkMuted },
  totalVal: { fontFamily: font.bold, fontSize: 13.5, color: lux.emeraldDeep, marginTop: 2 },

  /* History timeline */
  emptyHist: { fontFamily: font.med, fontSize: 12.5, color: lux.inkMuted, fontStyle: 'italic' },
  histRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 2 },
  histDivided: { borderTopWidth: 1, borderTopColor: '#EEF1EF', paddingTop: 9 },
  histIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 2 },
  histPrice: { fontFamily: font.bold, fontSize: 14, color: lux.ink },
  diffPill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  diffTxt: { fontFamily: font.bold, fontSize: 10.5 },
  histNeutral: { fontFamily: font.semi, fontSize: 10.5, color: lux.inkMuted },
  histMeta: { flex: 1, fontFamily: font.med, fontSize: 11, color: lux.inkMuted },
  histPrev: { fontFamily: font.med, fontSize: 10.5, color: lux.inkFaint },
  histRemark: { fontFamily: font.med, fontSize: 11.5, color: lux.inkSoft, marginTop: 2 },
  loadMoreBtn: {
    height: 38, borderRadius: 10, backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine,
    alignItems: 'center', justifyContent: 'center', marginTop: 4,
  },
  loadMoreTxt: { fontFamily: font.bold, fontSize: 12, color: lux.emeraldDeep },
});
