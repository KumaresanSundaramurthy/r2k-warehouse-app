/**
 * Settings → Branches (`/modules/settings/branches`) — full CI3 parity:
 * - Gold "+ New" header CTA opening `BranchFormSheet`
 * - Live debounced Search (Name, Branch Code, GSTIN)
 * - Cards showing Name (`item.Name`), HQ badge, Type, Code, Location, Capabilities & Status
 * - DetailSheet with full CI3 info + Activate/Deactivate, Set Head Office, Delete & Edit
 */
import * as Haptics from 'expo-haptics';
import { Stack, router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, StyleSheet } from 'react-native';

import {
  ApiError,
  deleteBranch,
  getBranchesPage,
  setBranchHeadOffice,
  toggleBranchStatus,
} from '@/lib/api';
import { font, lux, luxShadow } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { BrandLoader, ProcessingOverlay } from '@/lib/BrandLoader';
import { DetailInfoRow, DetailSection, DetailSheet } from '@/lib/DetailSheet';
import { holdEditRow } from '@/lib/editRowStore';
import { ModuleEmptyState, ModuleHeader, SearchFilterRow, moduleStyles as ms } from '@/lib/ModuleUI';
import { T } from '@/lib/T';
import { FlatList, Ionicons, Pressable, View } from '@/lib/ThemeUI';
import { useToast } from '@/lib/Toast';

export default function BranchesSettings() {
  const { session } = useAuth();
  const toast = useToast();

  const [rows, setRows] = useState<Array<Record<string, any>>>([]);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyMsg, setBusyMsg] = useState('');
  const [error, setError] = useState('');

  /* Detail Overlay */
  const [active, setActive] = useState<Record<string, any> | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(query.trim()), 260);
    return () => clearTimeout(t);
  }, [query]);

  const load = useCallback(async (silent = false) => {
    if (!session) return;
    if (!silent) setLoading(true);
    setError('');
    try {
      const res = await getBranchesPage(session, 1, 100, debouncedQ);
      setRows(res.rows);
      setTotal(res.total);
    } catch (e: any) {
      setError(e instanceof ApiError ? e.message : 'Failed to load branches.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [session, debouncedQ]);

  useFocusEffect(useCallback(() => {
    load(rows.length > 0);
  }, [load]));

  const openNew = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    router.push('/modules/settings/branches-new' as any);
  };

  const openEdit = (row: Record<string, any>) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setActive(null);
    holdEditRow(row);
    router.push(`/modules/settings/branches-edit?uid=${Number(row.BranchUID)}` as any);
  };

  const handleToggle = async (row: Record<string, any>) => {
    if (!session) return;
    const isActive = Number(row.IsActive ?? 1) === 1;
    const branchUID = Number(row.BranchUID);
    setBusyMsg(isActive ? 'Deactivating branch…' : 'Activating branch…');
    try {
      const res = await toggleBranchStatus(session, branchUID, isActive ? 1 : 0);
      toast.success(String(res.Message ?? (isActive ? 'Branch deactivated.' : 'Branch activated.')));
      setActive(null);
      load(true);
    } catch (e: any) {
      toast.error(e instanceof ApiError ? e.message : 'Failed to update branch status.');
    } finally {
      setBusyMsg('');
    }
  };

  const handleSetHQ = async (row: Record<string, any>) => {
    if (!session) return;
    const label = String(row.Name ?? row.BranchName ?? 'this branch');
    Alert.alert(
      'Set as Head Office?',
      `Make "${label}" the head office? The current HQ will be unmarked automatically.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Set HQ',
          onPress: async () => {
            setBusyMsg('Updating head office…');
            try {
              const res = await setBranchHeadOffice(session, Number(row.BranchUID));
              toast.success(String(res.Message ?? 'Head office updated.'));
              setActive(null);
              load(true);
            } catch (e: any) {
              toast.error(e instanceof ApiError ? e.message : 'Failed to set head office.');
            } finally {
              setBusyMsg('');
            }
          },
        },
      ],
    );
  };

  const handleDelete = async (row: Record<string, any>) => {
    if (!session) return;
    const label = String(row.Name ?? row.BranchName ?? 'this branch');
    Alert.alert(
      'Delete Branch?',
      `Delete "${label}"? Branches with linked transactions, expenses, or payroll cannot be deleted.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setBusyMsg('Deleting branch…');
            try {
              const res = await deleteBranch(session, Number(row.BranchUID));
              toast.success(String(res.Message ?? 'Branch deleted.'));
              setActive(null);
              load(true);
            } catch (e: any) {
              toast.error(e instanceof ApiError ? e.message : 'Failed to delete branch.');
            } finally {
              setBusyMsg('');
            }
          },
        },
      ],
    );
  };

  const capsOf = (row: Record<string, any>) => {
    const out: string[] = [];
    if (Number(row.IsWarehouse ?? 0) === 1) out.push('Warehouse');
    if (Number(row.IsDispatchPoint ?? 0) === 1) out.push('Dispatch');
    if (Number(row.IsSalesPoint ?? 0) === 1) out.push('Sales');
    if (Number(row.IsServiceCenter ?? 0) === 1) out.push('Service');
    return out;
  };

  const fullAddress = (row: Record<string, any>) =>
    [row.AddressLine1, row.AddressLine2, row.CityText ?? row.City, row.StateText ?? row.State, row.Pincode]
      .filter((v) => String(v ?? '').trim())
      .join(', ');

  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <ModuleHeader
        title="Branches"
        subtitle={`${total} ${total === 1 ? 'location' : 'locations'}  ·  Organisation`}
        backFallback="/me"
        actionLabel="New"
        actionIcon="add"
        onAction={openNew}
        actionAccessibilityLabel="Add new branch"
      />

      <View style={ms.pad}>
        <SearchFilterRow
          value={query}
          onChangeText={setQuery}
          placeholder="Search branch name, code, GSTIN…"
          accessibilityLabel="Search branches"
        />
      </View>

      <View style={{ flex: 1, marginTop: 12 }}>
        {loading ? (
          <View style={ms.center}><BrandLoader message="Loading branches…" /></View>
        ) : error ? (
          <View style={ms.center}>
            <T style={ms.errTxt}>{error}</T>
            <Pressable onPress={() => load()} style={ms.retryBtn}><T style={ms.retryTxt}>Retry</T></Pressable>
          </View>
        ) : (
          <FlatList
            data={rows}
            keyExtractor={(r, i) => String(r.BranchUID ?? i)}
            ItemSeparatorComponent={() => <View style={{ height: 9 }} />}
            contentContainerStyle={[ms.listBody, rows.length === 0 && { flexGrow: 1 }]}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => { setRefreshing(true); load(true); }}
                tintColor={lux.emerald}
                colors={[lux.emerald]}
              />
            }
            ListEmptyComponent={
              <ModuleEmptyState
                icon="git-branch-outline"
                title={debouncedQ ? 'No matching branches' : 'No branches yet'}
                subtitle={debouncedQ ? `No branch matches “${debouncedQ}”` : 'Create your first office, store, or warehouse branch.'}
                actionLabel={debouncedQ ? 'Clear search' : 'Add Branch'}
                onAction={() => (debouncedQ ? setQuery('') : openNew())}
              />
            }
            renderItem={({ item }) => {
              const branchName = String(item.Name ?? item.BranchName ?? 'Branch');
              const isHQ = Number(item.IsHeadOffice ?? 0) === 1;
              const isActive = Number(item.IsActive ?? 1) === 1;
              const caps = capsOf(item);
              const metaParts = [item.BranchCode, item.CityText ?? item.City, item.StateText ?? item.State].filter(Boolean);
              return (
                <Pressable
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    setActive(item);
                  }}
                  style={({ pressed }) => [st.card, pressed && { opacity: 0.85 }]}
                >
                  <View style={st.cardTop}>
                    <View style={[st.iconBox, { backgroundColor: isHQ ? lux.goldSoft : lux.sageTint }]}>
                      <Ionicons name="business-outline" size={19} color={isHQ ? lux.goldDeep : lux.emerald} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <View style={st.topLine}>
                        <T style={st.name} numberOfLines={1}>{branchName}</T>
                        {isHQ && (
                          <View style={st.hqPill}>
                            <T style={st.hqTxt}>HQ</T>
                          </View>
                        )}
                      </View>
                      <T style={st.meta} numberOfLines={1}>
                        {metaParts.join(' · ') || item.BranchTypeName || 'Location'}
                      </T>
                    </View>
                    <View style={[st.statusPill, { backgroundColor: isActive ? lux.sageTint : '#EEF1EF' }]}>
                      <T style={[st.statusTxt, { color: isActive ? lux.emeraldDeep : lux.inkMuted }]}>
                        {isActive ? 'Active' : 'Inactive'}
                      </T>
                    </View>
                  </View>

                  {(caps.length > 0 || !!item.GSTIN || !!item.MobileNumber) && (
                    <View style={st.cardFoot}>
                      <View style={st.capRow}>
                        {caps.map((c) => (
                          <View key={c} style={st.capPill}>
                            <T style={st.capTxt}>{c}</T>
                          </View>
                        ))}
                      </View>
                      {!!item.MobileNumber && (
                        <T style={st.footMeta} numberOfLines={1}>
                          {[item.CountryCode, item.MobileNumber].filter(Boolean).join(' ')}
                        </T>
                      )}
                    </View>
                  )}
                </Pressable>
              );
            }}
          />
        )}
      </View>

      {/* Branch Detail Overlay */}
      <DetailSheet
        visible={!!active}
        title={String(active?.Name ?? active?.BranchName ?? 'Branch')}
        subtitle={active?.BranchCode ? `Code: ${active.BranchCode}` : active?.BranchTypeName}
        badgeText={active ? (Number(active.IsHeadOffice ?? 0) === 1 ? 'Head Office' : (Number(active.IsActive ?? 1) === 1 ? 'Active' : 'Inactive')) : undefined}
        badgeBg={active && Number(active.IsHeadOffice ?? 0) === 1 ? lux.goldSoft : (active && Number(active.IsActive ?? 1) === 1 ? lux.sageTint : '#EEF1EF')}
        badgeFg={active && Number(active.IsHeadOffice ?? 0) === 1 ? lux.goldDeep : (active && Number(active.IsActive ?? 1) === 1 ? lux.emeraldDeep : lux.inkMuted)}
        icon="business-outline"
        onClose={() => setActive(null)}
        footer={active ? (
          <View style={st.sheetFoot}>
            <Pressable onPress={() => handleDelete(active)} style={st.footIconBtn} accessibilityLabel="Delete branch">
              <Ionicons name="trash-outline" size={18} color={lux.red} />
            </Pressable>
            <Pressable onPress={() => handleToggle(active)} style={st.footSecBtn}>
              <Ionicons
                name={Number(active.IsActive ?? 1) === 1 ? 'pause-circle-outline' : 'play-circle-outline'}
                size={16}
                color={lux.emeraldDeep}
              />
              <T style={st.footSecTxt}>{Number(active.IsActive ?? 1) === 1 ? 'Deactivate' : 'Activate'}</T>
            </Pressable>
            <Pressable onPress={() => openEdit(active)} style={st.footPriBtn}>
              <Ionicons name="create-outline" size={16} color="#FFFFFF" />
              <T style={st.footPriTxt}>Edit</T>
            </Pressable>
          </View>
        ) : undefined}
      >
        {active && (
          <View style={{ gap: 12 }}>
            <DetailSection title="BRANCH IDENTITY">
              <DetailInfoRow label="Branch Code" value={active.BranchCode} />
              <DetailInfoRow label="Type" value={active.BranchTypeName} divided />
              <DetailInfoRow
                label="Status"
                value={Number(active.IsActive ?? 1) === 1 ? 'Active' : 'Inactive'}
                divided
              />
              {!!active.ShortDescription && (
                <DetailInfoRow label="Description" value={active.ShortDescription} divided />
              )}
            </DetailSection>

            <DetailSection title="CONTACT & TAX">
              <DetailInfoRow label="Contact Person" value={active.ContactPerson} />
              <DetailInfoRow
                label="Mobile"
                value={[active.CountryCode, active.MobileNumber].filter(Boolean).join(' ') || undefined}
                divided
              />
              <DetailInfoRow label="Alternate" value={active.AlternateNumber} divided />
              <DetailInfoRow label="Email" value={active.EmailAddress} divided />
              <DetailInfoRow label="GSTIN" value={active.GSTIN} divided />
              <DetailInfoRow label="PAN" value={active.PANNumber} divided />
            </DetailSection>

            <DetailSection title="ADDRESS">
              <DetailInfoRow label="Location" value={fullAddress(active) || '—'} />
              {!!active.Landmark && (
                <DetailInfoRow label="Landmark" value={active.Landmark} divided />
              )}
            </DetailSection>

            <DetailSection title="CAPABILITIES">
              <View style={st.capRow}>
                {capsOf(active).length > 0 ? (
                  capsOf(active).map((c) => (
                    <View key={c} style={st.capPillLg}>
                      <Ionicons name="checkmark-circle" size={13} color={lux.emerald} />
                      <T style={st.capTxtLg}>{c}</T>
                    </View>
                  ))
                ) : (
                  <T style={st.emptyCap}>No capabilities configured</T>
                )}
              </View>
              {Number(active.IsHeadOffice ?? 0) !== 1 && (
                <Pressable onPress={() => handleSetHQ(active)} style={st.setHqBtn}>
                  <Ionicons name="ribbon-outline" size={15} color={lux.goldDeep} />
                  <T style={st.setHqTxt}>Mark as Head Office (HQ)</T>
                </Pressable>
              )}
            </DetailSection>
          </View>
        )}
      </DetailSheet>

      <ProcessingOverlay visible={!!busyMsg} message={busyMsg} />
    </View>
  );
}

const st = StyleSheet.create({
  card: {
    backgroundColor: lux.white, borderRadius: 16, padding: 13, borderWidth: 1, borderColor: lux.line,
    gap: 9, ...luxShadow,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  iconBox: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  topLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontFamily: font.bold, fontSize: 14, color: lux.ink, flexShrink: 1 },
  hqPill: { paddingHorizontal: 7, paddingVertical: 1.5, borderRadius: 999, backgroundColor: lux.goldSoft, borderWidth: 1, borderColor: lux.goldLine },
  hqTxt: { fontFamily: font.bold, fontSize: 9.5, color: lux.goldDeep },
  meta: { fontFamily: font.med, fontSize: 11.5, color: lux.inkMuted },
  statusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, flexShrink: 0 },
  statusTxt: { fontFamily: font.bold, fontSize: 10 },

  cardFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#F0F3F0' },
  capRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, flex: 1 },
  capPill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: lux.sageTint },
  capTxt: { fontFamily: font.semi, fontSize: 10, color: lux.emeraldDeep },
  footMeta: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted, flexShrink: 0 },

  capPillLg: {
    flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: 999, backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine,
  },
  capTxtLg: { fontFamily: font.bold, fontSize: 11.5, color: lux.emeraldDeep },
  emptyCap: { fontFamily: font.med, fontSize: 12, color: lux.inkMuted, fontStyle: 'italic' },
  setHqBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8,
    height: 38, borderRadius: 11, backgroundColor: lux.goldSoft, borderWidth: 1, borderColor: lux.goldLine,
  },
  setHqTxt: { fontFamily: font.bold, fontSize: 12.5, color: lux.goldDeep },

  sheetFoot: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9 },
  footIconBtn: {
    width: 44, height: 44, borderRadius: 12, backgroundColor: lux.redTint,
    borderWidth: 1, borderColor: 'rgba(190,18,60,0.18)', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  footSecBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    height: 44, paddingHorizontal: 14, borderRadius: 12,
    backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine, flexShrink: 0,
  },
  footSecTxt: { fontFamily: font.bold, fontSize: 12.5, color: lux.emeraldDeep },
  footPriBtn: {
    flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    height: 44, paddingHorizontal: 14, borderRadius: 12, backgroundColor: lux.emerald,
  },
  footPriTxt: { fontFamily: font.bold, fontSize: 13, color: '#FFFFFF' },
});
