/**
 * Cost Centers screen (`/modules/cost-centers`).
 * Full CRUD + Active toggle + Set Default star + P&L summary tab.
 */
import * as Haptics from 'expo-haptics';
import { Stack } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert, RefreshControl, StyleSheet,
} from 'react-native';

import {
  ApiError, deleteCostCenter, getCostCenterReport, getCostCentersPage,
  saveCostCenter, setDefaultCostCenter, toggleCostCenter,
} from '@/lib/api';
import { fmtIndian, font, lux, luxShadow } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { BrandLoader } from '@/lib/BrandLoader';
import {
  DetailInfoRow, DetailSection, DetailSheet, DetailStatusToggle,
  detailFooterStyles as df,
} from '@/lib/DetailSheet';
import { FormField, FormSectionCard, MasterFormSheet } from '@/lib/MasterFormSheet';
import {
  ModuleEmptyState, ModuleHeader, SearchFilterRow, moduleStyles as ms,
} from '@/lib/ModuleUI';
import { FOOT } from '@/lib/sheetCurve';
import { T } from '@/lib/T';
import { useToast } from '@/lib/Toast';
import { FlatList, Ionicons, Pressable, View } from '@/lib/ThemeUI';

export default function CostCentersScreen() {
  const { session } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<'list' | 'report'>('list');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [rows, setRows] = useState<Array<Record<string, any>>>([]);
  const [reportRows, setReportRows] = useState<Array<Record<string, any>>>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [selected, setSelected] = useState<Record<string, any> | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);

  /* Form */
  const [formOpen, setFormOpen] = useState(false);
  const [editRow, setEditRow] = useState<Record<string, any> | null>(null);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 260);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async (silent = false) => {
    if (!session) return;
    if (!silent) setLoading(true);
    setError('');
    try {
      if (tab === 'list') {
        const res = await getCostCentersPage(session, 1, debounced, 50);
        setRows(res.rows);
      } else {
        setReportRows(await getCostCenterReport(session));
      }
    } catch (e: any) {
      setError(e instanceof ApiError ? e.message : 'Failed to load cost centers.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [session, tab, debounced]);

  useEffect(() => { load(); }, [load]);

  const openForm = (row: Record<string, any> | null) => {
    setEditRow(row);
    setFormErr('');
    setName(row ? String(row.Name ?? '') : '');
    setDesc(row ? String(row.Description ?? '') : '');
    setFormOpen(true);
  };

  const handleSave = async () => {
    if (!session || saving) return;
    setFormErr('');
    if (!name.trim()) { setFormErr('Cost center name is required.'); return; }
    setSaving(true);
    try {
      await saveCostCenter(session, {
        CostCenterUID: editRow ? Number(editRow.CostCenterUID) : 0,
        Name: name.trim(),
        Description: desc.trim(),
        IsActive: editRow ? Number(editRow.IsActive ?? 1) : 1,
      });
      toast.success(`Cost center "${name.trim()}" ${editRow ? 'updated' : 'created'}.`);
      setFormOpen(false);
      load(true);
    } catch (e: any) {
      setFormErr(e instanceof ApiError ? e.message : 'Could not save cost center.');
    } finally { setSaving(false); }
  };

  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <ModuleHeader
        title="Cost Centers"
        subtitle={tab === 'list' ? `${rows.length} centers` : 'Income vs Expense P&L'}
        backFallback="/hub"
        actionLabel={tab === 'list' ? 'New' : undefined}
        actionIcon="add"
        onAction={tab === 'list' ? () => openForm(null) : undefined}
      />

      <View style={st.tabWrap}>
        <View style={st.tabBar}>
          <Pressable onPress={() => setTab('list')} style={[st.tabPill, tab === 'list' && st.tabPillOn]}>
            <T style={[st.tabTxt, tab === 'list' && st.tabTxtOn]}>Centers</T>
          </Pressable>
          <Pressable onPress={() => setTab('report')} style={[st.tabPill, tab === 'report' && st.tabPillOn]}>
            <T style={[st.tabTxt, tab === 'report' && st.tabTxtOn]}>P&amp;L Report</T>
          </Pressable>
        </View>
      </View>

      {tab === 'list' && (
        <View style={ms.pad}>
          <SearchFilterRow value={search} onChangeText={setSearch} placeholder="Search cost centers…" />
        </View>
      )}

      <View style={{ flex: 1, marginTop: 10 }}>
        {loading ? (
          <View style={ms.center}><BrandLoader size={22} /></View>
        ) : error ? (
          <View style={ms.center}>
            <T style={ms.errTxt}>{error}</T>
            <Pressable onPress={() => load()} style={ms.retryBtn}><T style={ms.retryTxt}>Retry</T></Pressable>
          </View>
        ) : tab === 'list' ? (
          <FlatList
            data={rows}
            keyExtractor={(r, i) => String(r.CostCenterUID ?? i)}
            ItemSeparatorComponent={() => <View style={{ height: 9 }} />}
            contentContainerStyle={[ms.listBody, rows.length === 0 && { flexGrow: 1 }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(true); }} tintColor={lux.emerald} colors={[lux.emerald]} />}
            renderItem={({ item }) => {
              const active = Number(item.IsActive ?? 1) === 1;
              const isDef = Number(item.IsDefault ?? 0) === 1;
              return (
                <Pressable onPress={() => setSelected(item)} style={st.card}>
                  <View style={[st.iconBox, { backgroundColor: isDef ? lux.amberTint : lux.sageTint }]}>
                    <Ionicons name={isDef ? 'star' : 'pie-chart-outline'} size={18} color={isDef ? lux.amber : lux.emerald} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <T style={st.title} numberOfLines={1}>{String(item.Name ?? '')}</T>
                    <T style={st.meta} numberOfLines={1}>{String(item.Description || (isDef ? 'Default cost center' : 'No description'))}</T>
                  </View>
                  <View style={[st.pill, { backgroundColor: active ? lux.sageTint : '#EEF0F2' }]}>
                    <T style={[st.pillTxt, { color: active ? lux.emeraldDeep : lux.inkMuted }]}>{active ? 'Active' : 'Inactive'}</T>
                  </View>
                </Pressable>
              );
            }}
            ListEmptyComponent={<ModuleEmptyState icon="pie-chart-outline" title="No cost centers yet" />}
          />
        ) : (
          <FlatList
            data={reportRows}
            keyExtractor={(r, i) => String(r.CostCenterUID ?? r.Name ?? i)}
            ItemSeparatorComponent={() => <View style={{ height: 9 }} />}
            contentContainerStyle={[ms.listBody, reportRows.length === 0 && { flexGrow: 1 }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(true); }} tintColor={lux.emerald} colors={[lux.emerald]} />}
            renderItem={({ item }) => {
              const inc = Number(item.Income ?? item.TotalIncome ?? 0);
              const exp = Number(item.Expenditure ?? item.TotalExpense ?? 0);
              const net = Number(item.Net ?? (inc - exp));
              return (
                <View style={st.card}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <T style={st.title}>{String(item.Name ?? item.CostCenterName ?? 'Center')}</T>
                    <T style={st.meta}>{`In ₹${fmtIndian(inc)}  ·  Out ₹${fmtIndian(exp)}`}</T>
                  </View>
                  <T style={[st.netTxt, { color: net >= 0 ? lux.emeraldDeep : lux.red }]}>
                    {net >= 0 ? '+' : '−'}₹{fmtIndian(Math.abs(net))}
                  </T>
                </View>
              );
            }}
            ListEmptyComponent={<ModuleEmptyState icon="analytics-outline" title="No P&L data yet" />}
          />
        )}
      </View>

      <DetailSheet
        visible={!!selected}
        title={String(selected?.Name ?? 'Cost Center')}
        subtitle={Number(selected?.IsDefault ?? 0) === 1 ? 'Default center' : 'Department / Project center'}
        icon="pie-chart-outline"
        onClose={() => setSelected(null)}
        footer={
          selected ? (
            <>
              <Pressable
                onPress={() => {
                  if (!session) return;
                  const uid = Number(selected.CostCenterUID);
                  Alert.alert('Delete Cost Center', `Delete "${selected.Name}"?`, [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Delete', style: 'destructive',
                      onPress: async () => {
                        try {
                          await deleteCostCenter(session, uid);
                          setSelected(null);
                          toast.success('Cost center deleted.');
                          load(true);
                        } catch (e: any) { toast.error(e instanceof ApiError ? e.message : 'Delete failed.'); }
                      },
                    },
                  ]);
                }}
                style={st.delBtn}
              >
                <Ionicons name="trash-outline" size={17} color={lux.red} />
              </Pressable>
              {Number(selected.IsDefault ?? 0) !== 1 && (
                <Pressable
                  onPress={async () => {
                    if (!session) return;
                    try {
                      await setDefaultCostCenter(session, Number(selected.CostCenterUID));
                      toast.success(`"${selected.Name}" set as default.`);
                      setSelected(null);
                      load(true);
                    } catch (e: any) { toast.error(e instanceof ApiError ? e.message : 'Could not set default.'); }
                  }}
                  style={df.btnSecondary}
                >
                  <Ionicons name="star-outline" size={15} color={lux.emeraldDeep} />
                  <T style={df.btnSecondaryTxt}>Default</T>
                </Pressable>
              )}
              <Pressable
                onPress={() => { const r = selected; setSelected(null); setTimeout(() => openForm(r), 180); }}
                style={df.btnPrimary}
              >
                <Ionicons name="create-outline" size={15} color="#FFFFFF" />
                <T style={df.btnPrimaryTxt}>Edit</T>
              </Pressable>
            </>
          ) : undefined
        }
      >
        {selected && (
          <>
            <DetailStatusToggle
              active={Number(selected.IsActive ?? 1) === 1}
              busy={statusBusy}
              entityLabel="Cost Center"
              onToggle={async (next) => {
                if (!session || statusBusy) return;
                const flag: 0 | 1 = next ? 1 : 0;
                setStatusBusy(true);
                try {
                  await toggleCostCenter(session, Number(selected.CostCenterUID), flag);
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                  setSelected((p) => (p ? { ...p, IsActive: flag } : p));
                  toast.success(`Cost center marked ${next ? 'Active' : 'Inactive'}.`);
                  load(true);
                } catch (e: any) { toast.error(e instanceof ApiError ? e.message : 'Failed to toggle status.'); }
                finally { setStatusBusy(false); }
              }}
            />
            <DetailSection title="DETAILS">
              <DetailInfoRow icon="pie-chart-outline" label="Name" value={selected.Name} />
              <DetailInfoRow icon="document-text-outline" label="Description" value={selected.Description} divided />
            </DetailSection>
          </>
        )}
      </DetailSheet>

      <MasterFormSheet
        visible={formOpen}
        title={editRow ? 'Edit Cost Center' : 'New Cost Center'}
        subtitle="Track branch or project profitability"
        icon="pie-chart-outline"
        saving={saving}
        saveLabel={editRow ? 'Update' : 'Save Center'}
        error={formErr}
        onClose={() => setFormOpen(false)}
        onSave={handleSave}
      >
        <FormSectionCard title="Center Details" subtitle="Name & description" icon="pie-chart-outline" iconBg={lux.sageTint} iconColor={lux.emerald}>
          <FormField label="NAME" value={name} onChangeText={setName} placeholder="e.g. Retail Store, Online Sales" required />
          <FormField label="DESCRIPTION" value={desc} onChangeText={setDesc} placeholder="Optional remarks…" multiline />
        </FormSectionCard>
      </MasterFormSheet>
    </View>
  );
}

const st = StyleSheet.create({
  tabWrap: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 2 },
  tabBar: { flexDirection: 'row', backgroundColor: '#EAF0EC', borderRadius: 13, padding: 3, borderWidth: 1, borderColor: '#D6E0DA' },
  tabPill: { flex: 1, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  tabPillOn: { backgroundColor: lux.heroMid },
  tabTxt: { fontFamily: font.bold, fontSize: 12.5, color: lux.inkSoft },
  tabTxtOn: { color: '#FFFFFF' },
  card: {
    flexDirection: 'row', alignItems: 'center', gap: 11,
    backgroundColor: lux.white, borderRadius: 16, padding: 13,
    borderWidth: 1, borderColor: lux.line, ...luxShadow,
  },
  iconBox: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  meta: { fontFamily: font.med, fontSize: 11.5, color: lux.inkMuted },
  netTxt: { fontFamily: font.bold, fontSize: 14 },
  pill: { paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: 999 },
  pillTxt: { fontFamily: font.bold, fontSize: 10 },
  delBtn: { width: 44, height: FOOT.btn, borderRadius: FOOT.radius, backgroundColor: lux.redTint, borderWidth: 1, borderColor: '#F4CBD5', alignItems: 'center', justifyContent: 'center' },
});
