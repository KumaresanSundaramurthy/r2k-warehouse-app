/**
 * Customer Groups tab view — full List + Clickable Stats (Option A mini spinner) +
 * Detail Sheet (combined balance & member list) + Add/Edit/Delete Form Sheet.
 */
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Linking, RefreshControl, StyleSheet,
} from 'react-native';

import {
  ApiError, CustomerGroupDetail, CustomerGroupRow, Session, StateItem, CityItem,
  deleteGroup, deleteVendorGroup, fetchGstinDetails, getCitiesOfState, getCustomersPage,
  getGroupDetail, getGroupTypes, getGroupsPage, getStatesOfCountry, getVendorGroupDetail,
  getVendorGroupTypes, getVendorGroupsPage, getVendorsPage, saveGroup, saveVendorGroup,
  toggleGroupStatus, toggleVendorGroupStatus,
} from '@/lib/api';
import { fmtIndian, font, lux, luxShadow } from '@/lib/appTheme';
import { BrandLoader } from '@/lib/BrandLoader';
import {
  DetailHeroCard, DetailInfoRow, DetailSection, DetailSheet,
  detailFooterStyles as df,
} from '@/lib/DetailSheet';
import { avatarTone, compactInr, initialsOf } from '@/lib/invoiceKit';
import { FormField, FormRow, FormSectionCard, MasterFormSheet } from '@/lib/MasterFormSheet';
import {
  ModuleEmptyState, SearchFilterRow, StatsRibbon, StatsRibbonItem, moduleStyles as ms,
} from '@/lib/ModuleUI';
import {
  EMPTY_PARTY_FILTER, PartyFilterSheet, PartyFilterState, countPartyFilters,
} from '@/lib/PartyFilterSheet';
import { LocationPickerSheet } from '@/lib/PartyFormPickers';
import { FOOT } from '@/lib/sheetCurve';
import { T } from '@/lib/T';
import { useToast } from '@/lib/Toast';
import { validateEmail, validateGSTIN, validateMobileNumber } from '@/lib/validation';
import { FlatList, Ionicons, Pressable, ScrollView, TextInput, View } from '@/lib/ThemeUI';

const ROW_LIMIT = 25;
type GroupStatKey = 'all' | 'active' | 'inactive' | 'members';

type PartyOption = { uid: number; name: string; area?: string | null };

export function PartyGroupsView({
  role,
  session,
  createTick,
  canEdit = true,
  canDelete = true,
  onTotalChange,
}: {
  role: 'customer' | 'vendor';
  session: Session;
  createTick: number;
  canEdit?: boolean;
  canDelete?: boolean;
  onTotalChange?: (total: number) => void;
}) {
  const isCust = role === 'customer';
  const entityWord = isCust ? 'customer' : 'vendor';
  const EntityWord = isCust ? 'Customer' : 'Vendor';
  const memberIdOf = (m: Record<string, any>) => Number(isCust ? m.CustomerUID : (m.VendorUID ?? m.CustomerUID) ?? 0);

  const toast = useToast();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [activeStat, setActiveStat] = useState<GroupStatKey>('all');
  const [rows, setRows] = useState<CustomerGroupRow[]>([]);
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
  const [filterGroupTypes, setFilterGroupTypes] = useState<string[]>([]);

  useEffect(() => {
    if (!filterOpen || filterGroupTypes.length > 0) return;
    (isCust ? getGroupTypes() : getVendorGroupTypes())
      .then((list) => setFilterGroupTypes(list))
      .catch(() => {});
  }, [filterOpen, filterGroupTypes.length, isCust]);

  /* DetailSheet */
  const [selectedRow, setSelectedRow] = useState<CustomerGroupRow | null>(null);
  const [detail, setDetail] = useState<CustomerGroupDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  /* Form sheet */
  const [formOpen, setFormOpen] = useState(false);
  const [editUID, setEditUID] = useState<number | undefined>(undefined);
  const [editDetail, setEditDetail] = useState<CustomerGroupDetail | null>(null);

  useEffect(() => {
    if (createTick > 0) {
      setEditUID(undefined);
      setEditDetail(null);
      setFormOpen(true);
    }
  }, [createTick]);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 280);
    return () => clearTimeout(t);
  }, [search]);

  const extraFilter = useMemo<{ IsActive?: number; GroupType?: string[] }>(() => {
    const out: { IsActive?: number; GroupType?: string[] } = {};
    if (activeStat === 'active') out.IsActive = 1;
    else if (activeStat === 'inactive') out.IsActive = 0;
    else if (filterState.IsActive === 0 || filterState.IsActive === 1) out.IsActive = filterState.IsActive;
    if (filterState.GroupType.length > 0) out.GroupType = filterState.GroupType;
    return out;
  }, [activeStat, filterState]);

  const fetchPage = useCallback(async (pg: number, replace: boolean) => {
    const id = ++reqId.current;
    if (replace) { setLoading(true); setError(''); } else setLoadingMore(true);
    try {
      const res = isCust
        ? await getGroupsPage(session, pg, debounced, ROW_LIMIT, extraFilter)
        : await getVendorGroupsPage(session, pg, debounced, ROW_LIMIT, extraFilter);
      if (id !== reqId.current) return;
      setRows((prev) => (replace ? res.rows : [...prev, ...res.rows]));
      setTotal(res.total);
      setPageNo(res.pageNo);
      if (res.stats) setStats(res.stats);
      setStatsLoaded(true);
      if (onTotalChange) onTotalChange(res.total);
    } catch (e: any) {
      if (id !== reqId.current) return;
      if (replace) setError(e?.message ?? 'Failed to load groups.');
    } finally {
      if (id === reqId.current) { setLoading(false); setLoadingMore(false); setRefreshing(false); }
    }
  }, [isCust, session, debounced, extraFilter, onTotalChange]);

  useEffect(() => { fetchPage(1, true); }, [fetchPage]);

  const openDetail = useCallback(async (row: CustomerGroupRow) => {
    setSelectedRow(row);
    setDetail(null);
    setDetailError('');
    setDetailLoading(true);
    try {
      setDetail(
        isCust
          ? await getGroupDetail(session, Number(row.GroupUID))
          : await getVendorGroupDetail(session, Number(row.GroupUID)),
      );
    } catch (e: any) {
      setDetailError(e?.message ?? 'Failed to load group details.');
    } finally {
      setDetailLoading(false);
    }
  }, [isCust, session]);

  const totalGroups = Number(stats.TotalCount ?? total) || 0;
  const activeGroups = Number(stats.ActiveCount ?? 0);
  const inactiveGroups = Number(stats.InactiveCount ?? 0);
  const totalMembers = Number(stats.TotalMembers ?? 0);

  const ribbonItems: StatsRibbonItem<GroupStatKey>[] = [
    { key: 'all', label: 'Total', dot: '#B69350', value: String(totalGroups), sub: 'Groups' },
    { key: 'active', label: 'Active', dot: lux.emerald, value: String(activeGroups), sub: 'Live' },
    { key: 'inactive', label: 'Inactive', dot: '#94A3B8', value: String(inactiveGroups), sub: 'Paused' },
    { key: 'members', label: 'Members', dot: lux.teal, value: String(totalMembers), sub: 'Linked' },
  ];

  const renderItem = ({ item }: { item: CustomerGroupRow }) => {
    const name = String(item.GroupName ?? 'Group').trim();
    const isActive = Number(item.IsActive ?? 1) === 1;
    const recv = Number(item.TotalReceivable ?? 0);
    const pay = Number(item.TotalPayable ?? 0);
    const members = Number(item.MemberCount ?? 0);
    const av = avatarTone(name, !isActive);

    const primaryAmt = isCust ? recv : pay;
    const secondaryAmt = isCust ? pay : recv;
    return (
      <Pressable
        onPress={() => openDetail(item)}
        style={({ pressed }) => [st.card, pressed && { opacity: 0.88, transform: [{ scale: 0.992 }] }]}
      >
        <View style={[st.avatar, { backgroundColor: av.bg }]}>
          <Ionicons name="people-outline" size={19} color={av.fg} />
        </View>
        <View style={st.body}>
          <View style={st.line}>
            <T style={st.name} numberOfLines={1}>{name}</T>
            <T style={[st.bal, primaryAmt > 0.01 ? { color: isCust ? lux.amber : lux.red } : { color: lux.inkMuted }]} numberOfLines={1}>
              {primaryAmt > 0.01 ? `₹${fmtIndian(primaryAmt)}` : 'Settled'}
            </T>
          </View>
          <View style={st.line}>
            <T style={st.meta} numberOfLines={1}>
              {[item.GroupType, item.GroupCode, `${members} ${members === 1 ? 'member' : 'members'}`].filter(Boolean).join(' · ')}
            </T>
            <View style={[st.pill, { backgroundColor: isActive ? lux.sageTint : '#F1F3F2' }]}>
              <T style={[st.pillTxt, { color: isActive ? lux.emeraldDeep : lux.inkMuted }]}>
                {isActive ? 'Active' : 'Inactive'}
              </T>
            </View>
          </View>
          {(!!item.PrimaryName || secondaryAmt > 0.01) && (
            <View style={[st.line, st.line3]}>
              <T style={st.subTxt} numberOfLines={1}>
                {item.PrimaryName ? `Primary: ${item.PrimaryName}` : 'No primary set'}
              </T>
              {secondaryAmt > 0.01 && <T style={st.payTxt}>Adv {compactInr(secondaryAmt)}</T>}
            </View>
          )}
        </View>
      </Pressable>
    );
  };

  const d = detail?.Data ?? {};
  const dName = String(d.GroupName ?? selectedRow?.GroupName ?? 'Group').trim();
  const dActive = Number(d.IsActive ?? selectedRow?.IsActive ?? 1) === 1;
  const dMobile = String(d.Mobile ?? selectedRow?.Mobile ?? '').trim();
  const dEmail = String(d.Email ?? selectedRow?.Email ?? '').trim();
  const dRecv = Number(detail?.Overview?.TotalReceivable ?? selectedRow?.TotalReceivable ?? 0);
  const dPay = Number(detail?.Overview?.TotalPayable ?? selectedRow?.TotalPayable ?? 0);
  const dMemCount = Number(detail?.Overview?.MemberCount ?? selectedRow?.MemberCount ?? 0);
  const dMembers = detail?.Members ?? [];
  const dAv = avatarTone(dName, !dActive);

  return (
    <View style={{ flex: 1 }}>
      <View style={ms.pad}>
        <SearchFilterRow
          value={search}
          onChangeText={setSearch}
          placeholder="Search group name, code, type…"
          activeCount={countPartyFilters(filterState)}
          onOpenFilter={() => setFilterOpen(true)}
          accessibilityLabel={`Search ${entityWord} groups`}
        />
        <StatsRibbon
          items={ribbonItems}
          activeKey={activeStat}
          loaded={statsLoaded}
          onSelect={(key) => {
            if (key === 'members') { setActiveStat('all'); return; }
            if (key === activeStat) return;
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            setRows([]);
            setTotal(0);
            setLoading(true);
            setActiveStat(key);
          }}
          segments={[
            { value: activeGroups, color: '#2E8B63' },
            { value: inactiveGroups, color: '#CBD5E1' },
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
            keyExtractor={(r) => String(r.GroupUID)}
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
                  ? <T style={ms.footerEnd}>{total} {total === 1 ? 'group' : 'groups'} shown</T>
                  : undefined
            }
            ListEmptyComponent={
              <ModuleEmptyState
                icon="people-outline"
                title={`No ${entityWord} groups yet`}
                subtitle="Group related branches or businesses to track combined dues."
                actionLabel={debounced || activeStat !== 'all' || countPartyFilters(filterState) > 0 ? 'Clear filters' : undefined}
                onAction={debounced || activeStat !== 'all' || countPartyFilters(filterState) > 0 ? () => { setSearch(''); setDebounced(''); setActiveStat('all'); setFilterState(EMPTY_PARTY_FILTER); } : undefined}
              />
            }
          />
        )}
      </View>

      {/* Group Detail Overlay */}
      <DetailSheet
        visible={!!selectedRow}
        title={dName}
        subtitle={[String(d.GroupType ?? selectedRow?.GroupType ?? '').trim(), String(d.GroupCode ?? selectedRow?.GroupCode ?? '').trim()].filter(Boolean).join(' · ') || `${EntityWord} Group`}
        badgeText={dActive ? 'Active' : 'Inactive'}
        badgeBg={dActive ? lux.sageTint : '#F1F3F2'}
        badgeFg={dActive ? lux.emeraldDeep : lux.inkMuted}
        avatarText={initialsOf(dName)}
        avatarBg={dAv.bg}
        avatarFg={dAv.fg}
        loading={detailLoading}
        error={detailError}
        onRetry={selectedRow ? () => openDetail(selectedRow) : undefined}
        onClose={() => setSelectedRow(null)}
        footer={
          selectedRow ? (
            <>
              {canDelete && (
                <Pressable
                  onPress={() => {
                    const uid = Number(selectedRow.GroupUID);
                    Alert.alert('Delete Group', `Delete "${dName}"? Members will be unlinked (${entityWord}s will not be deleted).`, [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete',
                        style: 'destructive',
                        onPress: async () => {
                          try {
                            if (isCust) await deleteGroup(session, uid);
                            else await deleteVendorGroup(session, uid);
                            setSelectedRow(null);
                            toast.success(`Group "${dName}" deleted.`);
                            fetchPage(1, true);
                          } catch (e: any) {
                            toast.error(e instanceof ApiError ? e.message : 'Delete failed.');
                          }
                        },
                      },
                    ]);
                  }}
                  style={st.delBtn}
                  accessibilityLabel="Delete group"
                >
                  <Ionicons name="trash-outline" size={17} color={lux.red} />
                </Pressable>
              )}
              {canEdit && (
                <Pressable
                  onPress={async () => {
                    const uid = Number(selectedRow.GroupUID);
                    const next: 0 | 1 = dActive ? 0 : 1;
                    try {
                      if (isCust) await toggleGroupStatus(session, uid, next);
                      else await toggleVendorGroupStatus(session, uid, next);
                      toast.success(`Group "${dName}" marked ${next === 1 ? 'Active' : 'Inactive'}.`);
                      setSelectedRow(null);
                      fetchPage(1, true);
                    } catch (e: any) {
                      toast.error(e instanceof ApiError ? e.message : 'Status update failed.');
                    }
                  }}
                  style={st.smIconBtn}
                  accessibilityLabel={dActive ? 'Deactivate group' : 'Activate group'}
                >
                  <Ionicons name={dActive ? 'pause-circle-outline' : 'play-circle-outline'} size={18} color={lux.inkSoft} />
                </Pressable>
              )}
              {!!dMobile && (
                <Pressable onPress={() => Linking.openURL(`tel:${dMobile.replace(/[^\d+]/g, '')}`).catch(() => {})} style={st.smIconBtn}>
                  <Ionicons name="call-outline" size={17} color={lux.emeraldDeep} />
                </Pressable>
              )}
              {!!dEmail && (
                <Pressable onPress={() => Linking.openURL(`mailto:${dEmail}`).catch(() => {})} style={st.smIconBtn}>
                  <Ionicons name="mail-outline" size={17} color={lux.emeraldDeep} />
                </Pressable>
              )}
              {canEdit && (
                <Pressable
                  onPress={() => {
                    const uid = Number(selectedRow.GroupUID);
                    const snap = detail;
                    setSelectedRow(null);
                    setTimeout(() => {
                      setEditUID(uid);
                      setEditDetail(snap);
                      setFormOpen(true);
                    }, 180);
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
        <DetailHeroCard
          label={isCust ? 'COMBINED RECEIVABLE' : 'COMBINED PAYABLE'}
          value={(isCust ? dRecv : dPay) > 0.01 ? `₹${fmtIndian(isCust ? dRecv : dPay)}` : 'Settled'}
          valueColor={(isCust ? dRecv : dPay) > 0.01 ? (isCust ? lux.amber : lux.red) : lux.inkMuted}
          statusText={`${dMemCount} ${dMemCount === 1 ? 'member' : 'members'}`}
          statusBg={lux.sageTint}
          statusFg={lux.emeraldDeep}
          kpis={[
            { label: 'Members', value: String(dMemCount) },
            { label: isCust ? 'To Collect' : 'To Pay', value: compactInr(isCust ? dRecv : dPay) },
            { label: 'Advance', value: compactInr(isCust ? dPay : dRecv) },
          ]}
        />

        <DetailSection title="GROUP DETAILS">
          <DetailInfoRow icon="person-outline" label="Contact Person" value={d.ContactPerson} />
          <DetailInfoRow icon="call-outline" label="Mobile" value={d.Mobile} divided />
          <DetailInfoRow icon="mail-outline" label="Email" value={d.Email} divided />
          <DetailInfoRow icon="shield-checkmark-outline" label="GSTIN" value={d.GSTNo} divided />
          <DetailInfoRow
            icon="location-outline"
            label="Address"
            value={[d.AddrLine1, d.AddrLine2, d.AddrCity, d.AddrState, d.AddrPincode].filter(Boolean).join(', ')}
            divided
          />
          <DetailInfoRow icon="document-text-outline" label="Notes" value={d.Notes} divided />
        </DetailSection>

        <DetailSection title="GROUP MEMBERS" rightBadge={`${dMembers.length}`}>
          {dMembers.length === 0 ? (
            <T style={st.noMem}>{`No ${entityWord}s linked to this group yet.`}</T>
          ) : (
            dMembers.map((m, i) => {
              const bal = Number(m.Balance ?? 0);
              const isPrim = Number(m.IsGroupPrimary ?? 0) === 1;
              const isDue = isCust
                ? String(m.BalanceType ?? 'Debit') === 'Debit' && bal > 0.01
                : String(m.BalanceType ?? 'Credit') === 'Credit' && bal > 0.01;
              return (
                <View key={String(memberIdOf(m))} style={[st.memRow, i > 0 && st.memDiv]}>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <T style={st.memName} numberOfLines={1}>{m.Name}</T>
                      {isPrim && (
                        <View style={st.primPill}><T style={st.primTxt}>Primary</T></View>
                      )}
                    </View>
                    <T style={st.memMeta} numberOfLines={1}>
                      {[m.Area, m.MobileNumber].filter(Boolean).join(' · ') || '—'}
                    </T>
                  </View>
                  <T style={[st.memBal, { color: isDue ? (isCust ? lux.amber : lux.red) : bal > 0.01 ? lux.emerald : lux.inkMuted }]}>
                    {bal > 0.01 ? `₹${fmtIndian(bal)}` : 'Clear'}
                  </T>
                </View>
              );
            })
          )}
        </DetailSection>
      </DetailSheet>

      <PartyFilterSheet
        visible={filterOpen}
        title={`Filter ${EntityWord} Groups`}
        subtitle="Refine by status or group type"
        mode="group"
        value={filterState}
        groupTypes={filterGroupTypes}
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

      <GroupFormSheet
        role={role}
        visible={formOpen}
        session={session}
        editUID={editUID}
        editDetail={editDetail}
        onClose={() => setFormOpen(false)}
        onSaved={() => fetchPage(1, true)}
      />
    </View>
  );
}

/* Backwards-compatible alias for Customers screen */
export function CustomerGroupsView(props: Omit<React.ComponentProps<typeof PartyGroupsView>, 'role'>) {
  return <PartyGroupsView role="customer" {...props} />;
}

/* ── Add / Edit Party Group Form ── */
function GroupFormSheet({
  role,
  visible,
  session,
  editUID,
  editDetail,
  onClose,
  onSaved,
}: {
  role: 'customer' | 'vendor';
  visible: boolean;
  session: Session;
  editUID?: number;
  editDetail?: CustomerGroupDetail | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isCust = role === 'customer';
  const entityWord = isCust ? 'customer' : 'vendor';
  const EntityWord = isCust ? 'Customer' : 'Vendor';
  const memberIdOf = (m: Record<string, any>) => Number(isCust ? m.CustomerUID : (m.VendorUID ?? m.CustomerUID) ?? 0);
  const toast = useToast();
  const isEdit = !!(editUID && editUID > 0);

  const [groupName, setGroupName] = useState('');
  const [groupCode, setGroupCode] = useState('');
  const [groupTypes, setGroupTypes] = useState<string[]>([]);
  const [groupType, setGroupType] = useState('Business Group');
  const [contactPerson, setContactPerson] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [gstin, setGstin] = useState('');
  const [gstinValidated, setGstinValidated] = useState(false);
  const [gstinFetching, setGstinFetching] = useState(false);
  const [line1, setLine1] = useState('');
  const [line2, setLine2] = useState('');
  const [stateName, setStateName] = useState('');
  const [stateISO2, setStateISO2] = useState('');
  const [cityName, setCityName] = useState('');
  const [pincode, setPincode] = useState('');
  const [notes, setNotes] = useState('');

  /* Members */
  const [memberUIDs, setMemberUIDs] = useState<number[]>([]);
  const [memberNames, setMemberNames] = useState<Record<number, string>>({});
  const [primaryUID, setPrimaryUID] = useState<number>(0);
  const [custQuery, setCustQuery] = useState('');
  const [custOptions, setCustOptions] = useState<PartyOption[]>([]);
  const [custLoading, setCustLoading] = useState(false);

  /* Location pickers */
  const [states, setStates] = useState<StateItem[]>([]);
  const [cities, setCities] = useState<CityItem[]>([]);
  const [locTarget, setLocTarget] = useState<null | 'state' | 'city'>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    (isCust ? getGroupTypes() : getVendorGroupTypes()).then((t) => setGroupTypes(t)).catch(() => {});
    getStatesOfCountry('IN').then((s) => setStates(s)).catch(() => {});
  }, [visible, isCust]);

  useEffect(() => {
    if (!visible || !stateISO2) { setCities([]); return; }
    getCitiesOfState('IN', stateISO2).then((c) => setCities(c)).catch(() => setCities([]));
  }, [visible, stateISO2]);

  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(() => {
      setCustLoading(true);
      if (isCust) {
        getCustomersPage(session, 1, custQuery, 20)
          .then((r) => setCustOptions(r.rows.map((c) => ({ uid: Number(c.CustomerUID), name: c.Name, area: c.Area }))))
          .catch(() => {})
          .finally(() => setCustLoading(false));
      } else {
        getVendorsPage(session, 1, custQuery, 20)
          .then((r) => setCustOptions(r.rows.map((v) => ({ uid: Number(v.VendorUID), name: v.Name, area: v.Area }))))
          .catch(() => {})
          .finally(() => setCustLoading(false));
      }
    }, 240);
    return () => clearTimeout(t);
  }, [visible, custQuery, session, isCust]);

  useEffect(() => {
    if (!visible) return;
    setError('');
    setCustQuery('');
    if (isEdit && editDetail?.Data) {
      const d = editDetail.Data;
      setGroupName(String(d.GroupName ?? ''));
      setGroupCode(String(d.GroupCode ?? ''));
      setGroupType(String(d.GroupType ?? 'Business Group'));
      setContactPerson(String(d.ContactPerson ?? ''));
      setMobile(String(d.Mobile ?? ''));
      setEmail(String(d.Email ?? ''));
      setGstin(String(d.GSTNo ?? ''));
      setGstinValidated(Number(d.GSTINValidated ?? 0) === 1);
      setLine1(String(d.AddrLine1 ?? ''));
      setLine2(String(d.AddrLine2 ?? ''));
      setStateName(String(d.AddrState ?? ''));
      setStateISO2(String(d.AddrStateCode ?? ''));
      setCityName(String(d.AddrCity ?? ''));
      setPincode(String(d.AddrPincode ?? ''));
      setNotes(String(d.Notes ?? ''));
      const mIds = (editDetail.Members ?? []).map((m) => memberIdOf(m));
      const mMap: Record<number, string> = {};
      let prim = 0;
      for (const m of editDetail.Members ?? []) {
        const id = memberIdOf(m);
        mMap[id] = m.Name;
        if (Number(m.IsGroupPrimary ?? 0) === 1) prim = id;
      }
      setMemberUIDs(mIds);
      setMemberNames(mMap);
      setPrimaryUID(prim || mIds[0] || 0);
    } else {
      setGroupName(''); setGroupCode(''); setGroupType('Business Group');
      setContactPerson(''); setMobile(''); setEmail(''); setGstin(''); setGstinValidated(false);
      setLine1(''); setLine2(''); setStateName(''); setStateISO2(''); setCityName(''); setPincode('');
      setNotes(''); setMemberUIDs([]); setMemberNames({}); setPrimaryUID(0);
    }
  }, [visible, isEdit, editDetail]);

  const toggleMember = (opt: PartyOption) => {
    const id = opt.uid;
    setMemberNames((prev) => ({ ...prev, [id]: opt.name }));
    setMemberUIDs((prev) => {
      if (prev.includes(id)) {
        const next = prev.filter((x) => x !== id);
        if (primaryUID === id) setPrimaryUID(next[0] ?? 0);
        return next;
      }
      if (prev.length === 0) setPrimaryUID(id);
      return [...prev, id];
    });
  };

  const handleFetchGstin = async () => {
    const code = gstin.trim().toUpperCase();
    const check = validateGSTIN(code);
    if (!code || !check.isValid) {
      setError(code ? check.message : 'Enter a valid 15-character GSTIN first.');
      return;
    }
    setGstinFetching(true);
    setError('');
    try {
      const info = await fetchGstinDetails(session, code);
      setGstin(info.GSTIN || code);
      setGstinValidated(true);
      if (!groupName.trim() && (info.TradeName || info.LegalName)) setGroupName(info.TradeName || info.LegalName || '');
      if (info.AddressLine1) setLine1(info.AddressLine1);
      if (info.AddressLine2) setLine2(info.AddressLine2);
      if (info.City) setCityName(info.City);
      if (info.Pincode) setPincode(info.Pincode);
      if (info.StateName) {
        const m = states.find((s) => s.name.toLowerCase() === info.StateName!.trim().toLowerCase());
        setStateName(m ? m.name : info.StateName);
        setStateISO2(m ? m.iso2 : '');
      }
      toast.success('GSTIN details fetched.');
    } catch (e: any) {
      setError(e instanceof ApiError ? e.message : 'GSTIN lookup failed.');
    } finally {
      setGstinFetching(false);
    }
  };

  const handleSave = async () => {
    if (saving) return;
    setError('');
    if (groupName.trim().length < 2) { setError('Enter a valid group name.'); return; }
    const checks = [validateMobileNumber(mobile, '+91'), validateEmail(email), validateGSTIN(gstin)];
    const bad = checks.find((c) => !c.isValid);
    if (bad) { setError(bad.message); return; }

    setSaving(true);
    try {
      const payload = {
        GroupName: groupName.trim(),
        GroupCode: groupCode.trim(),
        GroupType: groupType,
        ContactPerson: contactPerson.trim(),
        Mobile: mobile.trim(),
        MobileCountryCode: '+91',
        Email: email.trim(),
        GSTIN: gstin.trim().toUpperCase(),
        GSTINValidated: gstinValidated ? 1 : 0,
        AddrLine1: line1.trim(),
        AddrLine2: line2.trim(),
        AddrCity: cityName.trim(),
        AddrState: stateName.trim(),
        AddrStateCode: stateISO2,
        AddrPincode: pincode.trim(),
        Notes: notes.trim(),
        MemberUIDs: memberUIDs,
        PrimaryUID: memberUIDs.includes(primaryUID) ? primaryUID : (memberUIDs[0] ?? 0),
      };
      if (isCust) await saveGroup(session, payload, isEdit ? editUID : undefined);
      else await saveVendorGroup(session, payload, isEdit ? editUID : undefined);
      toast.success(`Group "${groupName.trim()}" ${isEdit ? 'updated' : 'created'} successfully.`);
      onSaved();
      onClose();
    } catch (e: any) {
      const msg = e instanceof ApiError ? e.message : 'Could not save group.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <MasterFormSheet
      visible={visible}
      title={isEdit ? 'Edit Group' : `New ${EntityWord} Group`}
      subtitle={`Link ${entityWord}s to track combined balances`}
      icon="people-outline"
      saving={saving}
      saveLabel={isEdit ? 'Update Group' : 'Save Group'}
      error={error}
      onClose={onClose}
      onSave={handleSave}
    >
      <FormSectionCard title="Basic Info" icon="people-outline" iconBg={lux.sageTint} iconColor={lux.emerald}>
        <FormField label="GROUP NAME" value={groupName} onChangeText={setGroupName} placeholder="e.g. Sri Murugan Group" required />
        <FormField label="GROUP CODE" value={groupCode} onChangeText={setGroupCode} placeholder="Optional code (e.g. SMG-01)" autoCapitalize="characters" />
        <View style={{ gap: 6 }}>
          <T style={st.lbl}>GROUP TYPE</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7 }}>
            {(groupTypes.length > 0 ? groupTypes : ['Business Group', 'Branch Group', 'Family Group', 'Corporate Group', 'Dealer Network', 'Custom']).map((gt) => {
              const on = groupType === gt;
              return (
                <Pressable key={gt} onPress={() => setGroupType(gt)} style={[st.chip, on && st.chipOn]}>
                  <T style={[st.chipTxt, on && st.chipTxtOn]}>{gt}</T>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </FormSectionCard>

      <FormSectionCard title="Contact & Tax" icon="business-outline" iconBg={lux.slateTint} iconColor={lux.slate}>
        <FormField label="CONTACT PERSON" value={contactPerson} onChangeText={setContactPerson} placeholder="Group coordinator" />
        <FormRow>
          <FormField label="MOBILE" value={mobile} onChangeText={setMobile} placeholder="10-digit no." prefix="+91" keyboardType="phone-pad" flex={1} />
          <FormField label="EMAIL" value={email} onChangeText={setEmail} placeholder="email@group.com" keyboardType="email-address" autoCapitalize="none" flex={1} />
        </FormRow>
        <View style={{ gap: 4 }}>
          <T style={st.lbl}>GSTIN</T>
          <View style={st.gstinRow}>
            <TextInput
              value={gstin}
              onChangeText={(t) => { setGstin(t.toUpperCase()); setGstinValidated(false); }}
              placeholder="33AAAAA0000A1Z5"
              placeholderTextColor={lux.inkFaint}
              autoCapitalize="characters"
              maxLength={15}
              style={st.gstinInput}
            />
            <Pressable onPress={handleFetchGstin} disabled={gstinFetching} style={st.fetchBtn}>
              {gstinFetching ? <ActivityIndicator size="small" color="#FFFFFF" /> : <T style={st.fetchBtnTxt}>Fetch</T>}
            </Pressable>
          </View>
        </View>
      </FormSectionCard>

      <FormSectionCard title="Group Members" subtitle={`${memberUIDs.length} selected`} icon="person-add-outline" iconBg={lux.tealTint} iconColor={lux.teal}>
        {memberUIDs.length > 0 && (
          <View style={st.selWrap}>
            {memberUIDs.map((id) => {
              const isPrim = primaryUID === id;
              return (
                <Pressable key={id} onPress={() => setPrimaryUID(id)} style={[st.selChip, isPrim && st.selChipPrim]}>
                  <Ionicons name={isPrim ? 'star' : 'star-outline'} size={12} color={isPrim ? '#B45309' : lux.inkMuted} />
                  <T style={[st.selChipTxt, isPrim && { color: '#92400E' }]} numberOfLines={1}>{memberNames[id] || `#${id}`}</T>
                  <Pressable onPress={() => setMemberUIDs((p) => p.filter((x) => x !== id))} hitSlop={6}>
                    <Ionicons name="close" size={13} color={lux.inkMuted} />
                  </Pressable>
                </Pressable>
              );
            })}
          </View>
        )}
        <TextInput
          value={custQuery}
          onChangeText={setCustQuery}
          placeholder={`Search ${entityWord}s to add…`}
          placeholderTextColor={lux.inkFaint}
          style={st.custSearch}
        />
        {custLoading ? (
          <View style={{ paddingVertical: 14, alignItems: 'center' }}><BrandLoader size={22} /></View>
        ) : (
          <View style={{ gap: 6 }}>
            {custOptions.slice(0, 8).map((opt) => {
              const id = opt.uid;
              const picked = memberUIDs.includes(id);
              return (
                <Pressable key={id} onPress={() => toggleMember(opt)} style={[st.custPickRow, picked && st.custPickOn]}>
                  <Ionicons name={picked ? 'checkbox' : 'square-outline'} size={18} color={picked ? lux.emerald : lux.inkFaint} />
                  <T style={st.custPickName} numberOfLines={1}>{opt.name}</T>
                  {!!opt.area && <T style={st.custPickArea} numberOfLines={1}>{opt.area}</T>}
                </Pressable>
              );
            })}
          </View>
        )}
      </FormSectionCard>

      <FormSectionCard title="Address & Notes" icon="location-outline" iconBg={lux.violetTint} iconColor={lux.violet} collapsible defaultExpanded={!!(line1 || stateName || notes)}>
        <FormField label="ADDRESS LINE 1" value={line1} onChangeText={setLine1} placeholder="Door no., street" />
        <FormField label="ADDRESS LINE 2" value={line2} onChangeText={setLine2} placeholder="Area / landmark" />
        <FormRow>
          <View style={{ flex: 1.2, gap: 4 }}>
            <T style={st.lbl}>STATE</T>
            <Pressable onPress={() => setLocTarget('state')} style={st.pickerBtn}>
              <T style={[st.pickerTxt, !stateName && { color: lux.inkFaint }]} numberOfLines={1}>{stateName || 'Select state'}</T>
              <Ionicons name="chevron-down" size={14} color={lux.inkMuted} />
            </Pressable>
          </View>
          <FormField label="PINCODE" value={pincode} onChangeText={setPincode} placeholder="600001" keyboardType="number-pad" maxLength={6} flex={0.9} />
        </FormRow>
        <View style={{ gap: 4 }}>
          <T style={st.lbl}>CITY</T>
          <Pressable onPress={() => { if (!stateISO2) { setError('Select a state first.'); return; } setLocTarget('city'); }} style={st.pickerBtn}>
            <T style={[st.pickerTxt, !cityName && { color: lux.inkFaint }]} numberOfLines={1}>{cityName || (stateISO2 ? 'Select city' : 'Select state first')}</T>
            <Ionicons name="chevron-down" size={14} color={lux.inkMuted} />
          </Pressable>
        </View>
        <FormField label="NOTES" value={notes} onChangeText={setNotes} placeholder="Optional remarks…" multiline />
      </FormSectionCard>

      <LocationPickerSheet
        visible={locTarget === 'state'}
        title="Select State"
        placeholder="Search state…"
        items={states}
        selectedName={stateName}
        onSelect={(it) => { setStateName(it.name); setStateISO2(it.iso2 ?? ''); setCityName(''); }}
        onClose={() => setLocTarget(null)}
      />
      <LocationPickerSheet
        visible={locTarget === 'city'}
        title="Select City"
        placeholder="Search city…"
        items={cities}
        selectedName={cityName}
        onSelect={(it) => setCityName(it.name)}
        onClose={() => setLocTarget(null)}
      />
    </MasterFormSheet>
  );
}

const st = StyleSheet.create({
  card: {
    backgroundColor: lux.white, borderRadius: 17, paddingVertical: 11, paddingHorizontal: 13,
    flexDirection: 'row', alignItems: 'center', gap: 11, borderWidth: 1, borderColor: lux.line, ...luxShadow,
  },
  avatar: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  body: { flex: 1, minWidth: 0, gap: 3 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  name: { flex: 1, fontSize: 14, fontFamily: font.bold, color: lux.ink },
  bal: { fontFamily: font.serif, fontSize: 18, lineHeight: 21, flexShrink: 0 },
  meta: { flex: 1, fontSize: 11.5, fontFamily: font.med, color: lux.inkMuted },
  pill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  pillTxt: { fontSize: 9.5, fontFamily: font.bold },
  line3: { marginTop: 2, paddingTop: 5, borderTopWidth: 1, borderTopColor: '#F0F3F0' },
  subTxt: { flex: 1, fontSize: 10.5, fontFamily: font.med, color: lux.inkFaint },
  payTxt: { fontSize: 10.5, fontFamily: font.semi, color: lux.emeraldDeep },

  delBtn: { width: 40, height: FOOT.btn, borderRadius: FOOT.radius, backgroundColor: lux.redTint, borderWidth: 1, borderColor: '#F4CBD5', alignItems: 'center', justifyContent: 'center' },
  smIconBtn: { width: 40, height: FOOT.btn, borderRadius: FOOT.radius, backgroundColor: lux.white, borderWidth: 1, borderColor: '#C6D4CB', alignItems: 'center', justifyContent: 'center' },

  noMem: { fontFamily: font.med, fontSize: 12, color: lux.inkMuted, textAlign: 'center', paddingVertical: 10 },
  memRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 },
  memDiv: { borderTopWidth: 1, borderTopColor: '#F0F3F0' },
  memName: { fontFamily: font.bold, fontSize: 13, color: lux.ink, flexShrink: 1 },
  memMeta: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted },
  memBal: { fontFamily: font.bold, fontSize: 12.5 },
  primPill: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, backgroundColor: lux.amberTint },
  primTxt: { fontFamily: font.bold, fontSize: 9, color: lux.amber },

  lbl: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.65, color: '#566A60' },
  chip: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999, backgroundColor: '#F3F6F4', borderWidth: 1, borderColor: '#DCE5DE' },
  chipOn: { backgroundColor: lux.emerald, borderColor: lux.emerald },
  chipTxt: { fontFamily: font.semi, fontSize: 11.5, color: lux.inkSoft },
  chipTxtOn: { color: '#FFFFFF' },

  gstinRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F7F9F7', borderRadius: 11, borderWidth: 1, borderColor: '#DCE5DE', height: 43, overflow: 'hidden' },
  gstinInput: { flex: 1, height: '100%', paddingHorizontal: 12, fontFamily: font.semi, fontSize: 13, color: lux.ink, letterSpacing: 0.5 },
  fetchBtn: { height: '100%', paddingHorizontal: 14, backgroundColor: lux.emerald, alignItems: 'center', justifyContent: 'center', minWidth: 70 },
  fetchBtnTxt: { fontFamily: font.bold, fontSize: 12.5, color: '#FFFFFF' },

  selWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  selChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, backgroundColor: lux.sageTint, borderWidth: 1, borderColor: '#C9DBD0', maxWidth: '100%' },
  selChipPrim: { backgroundColor: lux.amberTint, borderColor: '#F2CFA0' },
  selChipTxt: { fontFamily: font.semi, fontSize: 11, color: lux.emeraldDeep, flexShrink: 1 },
  custSearch: { backgroundColor: '#F7F9F7', borderRadius: 10, borderWidth: 1, borderColor: '#DCE5DE', paddingHorizontal: 11, height: 39, fontFamily: font.med, fontSize: 13, color: lux.ink },
  custPickRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7, paddingHorizontal: 8, borderRadius: 9, backgroundColor: '#FAFBF9', borderWidth: 1, borderColor: '#ECF0ED' },
  custPickOn: { backgroundColor: lux.sageTint, borderColor: '#C5D8CD' },
  custPickName: { flex: 1, fontFamily: font.semi, fontSize: 12.5, color: lux.ink },
  custPickArea: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted },

  pickerBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 7, backgroundColor: '#F7F9F7', borderRadius: 11, borderWidth: 1, borderColor: '#DCE5DE', paddingHorizontal: 11, height: 43 },
  pickerTxt: { flex: 1, fontFamily: font.med, fontSize: 13.5, color: lux.ink },
});
