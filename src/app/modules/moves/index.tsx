/**
 * Stock Moves screen — quiet-luxury inventory timeline built on `@/lib/ModuleUI`.
 * Hosted under `/modules/moves` so Back returns naturally to whichever screen opened it
 * (Menus, Dashboard, etc.) instead of jumping to the first tab.
 */
import { Stack } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, StyleSheet } from 'react-native';

import { ApiError, getTimelinePage } from '@/lib/api';
import { fmtNum, font, lux, luxShadow } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { BrandLoader } from '@/lib/BrandLoader';
import { fmtDate } from '@/lib/datePresets';
import { ExportFormat, ExportSheet, exportAndSaveFile } from '@/lib/exportClient';
import {
  ModuleEmptyState, ModuleHeader, StatsRibbon, StatsRibbonItem, moduleStyles as ms,
} from '@/lib/ModuleUI';
import { T } from '@/lib/T';
import { FlatList, Ionicons, Pressable, View } from '@/lib/ThemeUI';

type MoveTab = 'All' | 'IN' | 'OUT';

type Move = {
  LedgerUID?: number;
  ItemName?: string;
  MovementType?: string;
  Quantity?: number;
  TransNumber?: string;
  EffectiveDate?: string;
  CreatedByName?: string;
  Notes?: string;
};

export default function Moves() {
  const { session } = useAuth();
  const dateFmt = session?.GenSettings?.ListDateFormat ?? 'd M Y';
  const [tab, setTab] = useState<MoveTab>('All');
  const [rows, setRows] = useState<Move[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const reqId = useRef(0);

  const load = useCallback(async (pageNo: number, replace: boolean) => {
    if (!session) return;
    const id = ++reqId.current;
    if (replace) { setLoading(true); setError(''); } else setMore(true);
    try {
      const res = await getTimelinePage(session, pageNo, {});
      if (id !== reqId.current) return;
      setRows((prev) => (replace ? res.rows : [...prev, ...res.rows]));
      setPage(res.pageNo);
      setTotal(res.total);
    } catch (e) {
      if (id !== reqId.current) return;
      setError(e instanceof ApiError ? e.message : 'Failed to load stock movements.');
    } finally {
      if (id === reqId.current) { setLoading(false); setMore(false); setRefreshing(false); }
    }
  }, [session]);

  useEffect(() => { load(1, true); }, [load]);

  const { inCount, outCount, inQty, outQty, visibleRows } = useMemo(() => {
    let ic = 0;
    let oc = 0;
    let iq = 0;
    let oq = 0;
    rows.forEach((r) => {
      const q = Number(r.Quantity || 0);
      if (String(r.MovementType || '').toUpperCase() === 'IN') { ic += 1; iq += q; }
      else { oc += 1; oq += q; }
    });
    const list = tab === 'All'
      ? rows
      : rows.filter((r) => String(r.MovementType || '').toUpperCase() === tab);
    return { inCount: ic, outCount: oc, inQty: iq, outQty: oq, visibleRows: list };
  }, [rows, tab]);

  const ribbonItems: StatsRibbonItem<MoveTab>[] = [
    { key: 'All', label: 'All', dot: '#B69350', value: String(total), sub: 'Entries' },
    { key: 'IN', label: 'Stock In', dot: lux.emerald, value: String(inCount), sub: `+${fmtNum(inQty)}` },
    { key: 'OUT', label: 'Stock Out', dot: lux.red, value: String(outCount), sub: `−${fmtNum(outQty)}` },
  ];

  const renderItem = ({ item }: { item: Move }) => {
    const isIn = String(item.MovementType || '').toUpperCase() === 'IN';
    const fg = isIn ? lux.emeraldDeep : lux.red;
    const bg = isIn ? lux.sageTint : lux.redTint;
    const dateDisp = fmtDate(String(item.EffectiveDate || ''), dateFmt);

    return (
      <View style={st.card}>
        <View style={[st.iconTile, { backgroundColor: bg }]}>
          <Ionicons name={isIn ? 'arrow-down-outline' : 'arrow-up-outline'} size={18} color={fg} />
        </View>
        <View style={st.body}>
          <View style={st.line}>
            <T style={st.name} numberOfLines={1}>{item.ItemName || 'Product'}</T>
            <T style={[st.qty, { color: fg }]}>{isIn ? '+' : '−'}{fmtNum(Number(item.Quantity || 0))}</T>
          </View>
          <View style={st.line}>
            <T style={st.meta} numberOfLines={1}>
              {[dateDisp, item.TransNumber, item.CreatedByName].filter(Boolean).join(' · ') || 'Adjustment'}
            </T>
            <View style={[st.pill, { backgroundColor: bg }]}>
              <T style={[st.pillTxt, { color: fg }]}>{isIn ? 'IN' : 'OUT'}</T>
            </View>
          </View>
        </View>
      </View>
    );
  };

  const handleExport = async (format: ExportFormat) => {
    if (!session || exporting) return;
    setExporting(format);
    try {
      const f: Record<string, unknown> = tab === 'All' ? {} : { MovementType: tab };
      const result = await exportAndSaveFile({
        path: 'api/inventory/exportTimeline',
        method: 'GET',
        type: format,
        fileBaseName: 'Stock_Moves',
        query: { orgId: session.Org.OrgUID, Filter: JSON.stringify(f) },
      });
      if (!result.cancelled) setExportOpen(false);
    } catch (e: any) {
      Alert.alert('Export failed', e?.message ?? 'Could not export stock moves.');
    } finally {
      setExporting(null);
    }
  };

  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />

      <ModuleHeader
        title="Stock Moves"
        subtitle={`${total} ${total === 1 ? 'movement' : 'movements'}  ·  Newest first`}
        backFallback="/hub"
        right={
          <Pressable
            onPress={() => setExportOpen(true)}
            style={({ pressed }) => [st.hdrExportBtn, pressed && { opacity: 0.8 }]}
            accessibilityRole="button"
            accessibilityLabel="Export stock moves"
          >
            <Ionicons name="download-outline" size={17} color={lux.gold} />
          </Pressable>
        }
      />

      <View style={ms.pad}>
        <StatsRibbon
          items={ribbonItems}
          activeKey={tab}
          loaded={!loading || rows.length > 0}
          onSelect={setTab}
          marginTop={14}
          segments={[
            { value: inQty, color: '#2E8B63' },
            { value: outQty, color: '#E11D48' },
          ]}
        />
      </View>

      <View style={{ flex: 1, marginTop: 10 }}>
        {loading && rows.length === 0 ? (
          <View style={ms.center}><BrandLoader message="Loading records…" /></View>
        ) : error && rows.length === 0 ? (
          <View style={ms.center}>
            <T style={ms.errTxt}>{error}</T>
            <Pressable onPress={() => load(1, true)} style={ms.retryBtn}><T style={ms.retryTxt}>Retry</T></Pressable>
          </View>
        ) : (
          <FlatList
            data={visibleRows}
            keyExtractor={(r, i) => String(r.LedgerUID ?? i)}
            renderItem={renderItem}
            ItemSeparatorComponent={() => <View style={{ height: 9 }} />}
            contentContainerStyle={[ms.listBody, visibleRows.length === 0 && { flexGrow: 1 }]}
            showsVerticalScrollIndicator={false}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(1, true); }} tintColor={lux.emerald} colors={[lux.emerald]} />}
            onEndReachedThreshold={0.4}
            onEndReached={() => { if (!loading && !more && rows.length < total) load(page + 1, false); }}
            ListEmptyComponent={<ModuleEmptyState icon="swap-vertical-outline" title="No stock movements yet" subtitle="Stock in & out transactions will appear here" />}
            ListFooterComponent={
              more
                ? <View style={ms.footerLoader}><ActivityIndicator size="small" color={lux.emerald} /></View>
                : rows.length > 0 && rows.length >= total
                  ? <T style={ms.footerEnd}>{total} {total === 1 ? 'movement' : 'movements'} shown</T>
                  : undefined
            }
          />
        )}
      </View>

      <ExportSheet
        visible={exportOpen}
        title="Export Stock Moves"
        subtitle={`${total} ${total === 1 ? 'movement' : 'movements'}  ·  Newest first`}
        exporting={exporting}
        onSelect={handleExport}
        onClose={() => setExportOpen(false)}
      />
    </View>
  );
}

const st = StyleSheet.create({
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
  card: {
    backgroundColor: lux.white, borderRadius: 17, paddingVertical: 11, paddingHorizontal: 13,
    flexDirection: 'row', alignItems: 'center', gap: 11, borderWidth: 1, borderColor: lux.line, ...luxShadow,
  },
  iconTile: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  body: { flex: 1, minWidth: 0, gap: 3 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  name: { flex: 1, fontSize: 13.5, fontFamily: font.bold, color: lux.ink },
  qty: { fontFamily: font.serif, fontSize: 19, lineHeight: 22, flexShrink: 0 },
  meta: { flex: 1, fontSize: 11.5, fontFamily: font.med, color: lux.inkMuted },
  pill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  pillTxt: { fontSize: 9.5, fontFamily: font.bold },
});
