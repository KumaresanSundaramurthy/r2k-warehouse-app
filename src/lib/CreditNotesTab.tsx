/**
 * Credit Notes tab for the Invoices module (matches CI3 `getCreditNotesList`,
 * `cancelCreditNote`, `deleteCreditNote`).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, RefreshControl, StyleSheet,
} from 'react-native';

import {
  ApiError, Session, cancelCreditNote, deleteCreditNote, getCreditNotesList,
} from '@/lib/api';
import { fmtIndian, font, lux, luxShadow } from '@/lib/appTheme';
import { BrandLoader } from '@/lib/BrandLoader';
import { fmtDate } from '@/lib/datePresets';
import {
  DetailHeroCard, DetailInfoRow, DetailSection, DetailSheet,
} from '@/lib/DetailSheet';
import {
  FilterPill, FilterSectionLabel, FilterSheet, ModuleEmptyState, SearchFilterRow,
  moduleStyles as ms, statusPillTone,
} from '@/lib/ModuleUI';
import { FOOT } from '@/lib/sheetCurve';
import { T } from '@/lib/T';
import { useToast } from '@/lib/Toast';
import { FlatList, Ionicons, Pressable, View } from '@/lib/ThemeUI';

export function CreditNotesTab({
  session,
  canEdit = true,
  canDelete = true,
  onTotalChange,
}: {
  session: Session;
  canEdit?: boolean;
  canDelete?: boolean;
  onTotalChange?: (total: number) => void;
}) {
  const toast = useToast();
  const dateFmt = session.GenSettings?.ListDateFormat ?? 'd M Y';
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [status, setStatus] = useState<'All' | 'Pending' | 'Applied' | 'Refunded'>('All');
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftStatus, setDraftStatus] = useState<'All' | 'Pending' | 'Applied' | 'Refunded'>('All');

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

  const fetchPage = useCallback(async (pg: number, replace: boolean) => {
    const id = ++reqId.current;
    if (replace) { setLoading(true); setError(''); } else setLoadingMore(true);
    try {
      const res = await getCreditNotesList(session, pg, status, debounced, 25);
      if (id !== reqId.current) return;
      setRows((p) => (replace ? res.rows : [...p, ...res.rows]));
      setTotal(res.total);
      setPageNo(res.pageNo);
      onTotalChange?.(res.total);
    } catch (e: any) {
      if (id === reqId.current && replace) setError(e?.message ?? 'Failed to load credit notes.');
    } finally {
      if (id === reqId.current) { setLoading(false); setLoadingMore(false); setRefreshing(false); }
    }
  }, [session, status, debounced, onTotalChange]);

  useEffect(() => { fetchPage(1, true); }, [fetchPage]);

  const handleCancel = (row: Record<string, any>) => {
    const uid = Number(row.CreditNoteUID ?? 0);
    Alert.alert('Revert Credit Note', 'Return this credit note back to Pending status?', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Revert',
        style: 'destructive',
        onPress: async () => {
          try {
            await cancelCreditNote(session, uid, 'Reverted from mobile app');
            setSelected(null);
            toast.success('Credit note reverted to Pending.');
            fetchPage(1, true);
          } catch (e: any) { toast.error(e instanceof ApiError ? e.message : 'Failed to revert credit note.'); }
        },
      },
    ]);
  };

  const handleDelete = (row: Record<string, any>) => {
    const uid = Number(row.CreditNoteUID ?? 0);
    Alert.alert('Delete Credit Note', 'Delete this Pending credit note?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteCreditNote(session, uid);
            setSelected(null);
            toast.success('Credit note deleted.');
            fetchPage(1, true);
          } catch (e: any) { toast.error(e instanceof ApiError ? e.message : 'Delete failed.'); }
        },
      },
    ]);
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={ms.pad}>
        <SearchFilterRow
          value={search}
          onChangeText={setSearch}
          placeholder="Search credit note #, customer…"
          activeCount={status !== 'All' ? 1 : 0}
          onOpenFilter={() => { setDraftStatus(status); setFilterOpen(true); }}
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
            keyExtractor={(r, i) => String(r.CreditNoteUID ?? i)}
            ItemSeparatorComponent={() => <View style={{ height: 9 }} />}
            contentContainerStyle={[ms.listBody, rows.length === 0 && { flexGrow: 1 }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchPage(1, true); }} tintColor={lux.emerald} colors={[lux.emerald]} />}
            onEndReached={() => { if (!loading && !loadingMore && rows.length < total) fetchPage(pageNo + 1, false); }}
            onEndReachedThreshold={0.35}
            renderItem={({ item }) => {
              const stLabel = String(item.Status ?? 'Pending');
              const tone = statusPillTone(stLabel);
              const amt = Number(item.Amount ?? item.CreditAmount ?? 0);
              return (
                <Pressable onPress={() => setSelected(item)} style={st.card}>
                  <View style={[st.iconBox, { backgroundColor: tone.bg }]}>
                    <Ionicons name="return-down-back-outline" size={18} color={tone.fg} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <T style={st.name} numberOfLines={1}>{String(item.CustomerName ?? 'Customer')}</T>
                    <T style={st.meta} numberOfLines={1}>
                      {[item.CreditNoteNumber ?? item.UniqueNumber, item.SourceDocNumber, fmtDate(item.CreatedOn ?? item.TransDate, dateFmt)].filter(Boolean).join(' · ')}
                    </T>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 3 }}>
                    <T style={st.amt}>₹{fmtIndian(amt)}</T>
                    <View style={[st.pill, { backgroundColor: tone.bg }]}>
                      <T style={[st.pillTxt, { color: tone.fg }]}>{stLabel}</T>
                    </View>
                  </View>
                </Pressable>
              );
            }}
            ListFooterComponent={loadingMore ? <View style={ms.footerLoader}><ActivityIndicator size="small" color={lux.emerald} /></View> : undefined}
            ListEmptyComponent={
              <ModuleEmptyState
                icon="return-down-back-outline"
                title="No credit notes found"
                actionLabel={debounced || status !== 'All' ? 'Clear filters' : undefined}
                onAction={debounced || status !== 'All' ? () => { setSearch(''); setDebounced(''); setStatus('All'); } : undefined}
              />
            }
          />
        )}
      </View>

      <FilterSheet
        visible={filterOpen}
        title="Filter Credit Notes"
        subtitle="Filter by settlement status"
        onClose={() => setFilterOpen(false)}
        onReset={() => { setStatus('All'); setDraftStatus('All'); setFilterOpen(false); }}
        onApply={() => { setStatus(draftStatus); setFilterOpen(false); }}
      >
        <FilterSectionLabel title="STATUS" />
        <View style={st.pills}>
          {(['All', 'Pending', 'Applied', 'Refunded'] as const).map((s) => (
            <FilterPill key={s} label={s} active={draftStatus === s} onPress={() => setDraftStatus(s)} />
          ))}
        </View>
      </FilterSheet>

      <DetailSheet
        visible={!!selected}
        title={String(selected?.CreditNoteNumber ?? selected?.UniqueNumber ?? 'Credit Note')}
        subtitle={String(selected?.CustomerName ?? 'Customer')}
        icon="return-down-back-outline"
        onClose={() => setSelected(null)}
        footer={
          selected ? (
            <>
              {canDelete && String(selected.Status) === 'Pending' && (
                <Pressable onPress={() => handleDelete(selected)} style={st.delBtn}>
                  <Ionicons name="trash-outline" size={17} color={lux.red} />
                </Pressable>
              )}
              {canEdit && (String(selected.Status) === 'Pending' || String(selected.Status) === 'Applied') && (
                <Pressable onPress={() => handleCancel(selected)} style={st.revertBtn}>
                  <Ionicons name="refresh-outline" size={16} color={lux.amber} />
                  <T style={st.revertTxt}>Revert to Pending</T>
                </Pressable>
              )}
            </>
          ) : undefined
        }
      >
        <DetailHeroCard
          label="CREDIT AMOUNT"
          value={`₹${fmtIndian(Number(selected?.Amount ?? selected?.CreditAmount ?? 0))}`}
          valueColor={lux.emeraldDeep}
          statusText={String(selected?.Status ?? 'Pending')}
          statusBg={statusPillTone(String(selected?.Status ?? 'Pending')).bg}
          statusFg={statusPillTone(String(selected?.Status ?? 'Pending')).fg}
        />
        <DetailSection title="CREDIT NOTE DETAILS">
          <DetailInfoRow icon="person-outline" label="Customer" value={selected?.CustomerName} />
          <DetailInfoRow icon="document-text-outline" label="Source Doc" value={selected?.SourceDocNumber} divided />
          <DetailInfoRow icon="calendar-outline" label="Created" value={selected?.CreatedOn ? fmtDate(selected.CreatedOn, dateFmt) : ''} divided />
          <DetailInfoRow icon="chatbubble-outline" label="Notes" value={selected?.Notes || selected?.CancelReason} divided />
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
  iconBox: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  meta: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted },
  amt: { fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  pill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  pillTxt: { fontFamily: font.bold, fontSize: 9.5 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  delBtn: { width: 44, height: FOOT.btn, borderRadius: FOOT.radius, backgroundColor: lux.redTint, borderWidth: 1, borderColor: '#F4CBD5', alignItems: 'center', justifyContent: 'center' },
  revertBtn: {
    flex: 1, height: FOOT.btn, borderRadius: FOOT.radius,
    backgroundColor: lux.amberTint, borderWidth: 1, borderColor: '#F2DDA8',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  revertTxt: { fontFamily: font.bold, fontSize: 13.5, color: lux.amber },
});
