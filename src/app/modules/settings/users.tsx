/**
 * Settings → Users & Staff (`/modules/settings/users`) — full CI3 parity:
 * - Gold "+ New" header CTA → `/modules/settings/users-new`
 * - Search + filter button (Login access, Department), then the status StatsRibbon
 *   (`All | Active | On Leave | Resigned | Terminated`)
 * - Tappable cards opening full `DetailSheet` (Login, Employment, Salary if permitted,
 *   Branch Access, Addresses, Documents upload/view/delete, Activate/Deactivate, Edit)
 */
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import { Stack, router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Linking, RefreshControl, StyleSheet } from 'react-native';

import {
  ApiError,
  deleteUserAttachment,
  getUserDetail,
  getUsersFilteredPage,
  getUsersPageData,
  saveUserAttachment,
  toggleUserStatus,
} from '@/lib/api';
import { fmtIndian, font, lux, luxShadow } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { BrandLoader, ProcessingOverlay } from '@/lib/BrandLoader';
import { fmtDate } from '@/lib/datePresets';
import { DetailInfoRow, DetailSection, DetailSheet } from '@/lib/DetailSheet';
import { avatarTone, initialsOf } from '@/lib/invoiceKit';
import {
  FilterPickerRow, FilterPill, FilterSectionLabel, FilterSheet, ModuleEmptyState, ModuleHeader, SearchFilterRow, StatsRibbon,
  type StatsRibbonItem, moduleStyles as ms,
} from '@/lib/ModuleUI';
import { MultiPickerSheet, type PickerOption } from '@/lib/MultiPickerSheet';
import { isPdfUrl, usePdfViewer } from '@/lib/PdfViewerModal';
import { T } from '@/lib/T';
import { FlatList, Ionicons, Pressable, View } from '@/lib/ThemeUI';
import { useToast } from '@/lib/Toast';

type EmpTab = 'All' | 'Active' | 'OnLeave' | 'Resigned' | 'Terminated';
type LoginFilter = 'all' | '1' | '0';

export default function UsersSettings() {
  const { session } = useAuth();
  const toast = useToast();
  const pdfViewer = usePdfViewer();
  const dateFmt = session?.GenSettings?.ListDateFormat ?? 'd M Y';

  const [empTab, setEmpTab] = useState<EmpTab>('All');
  const [loginFilter, setLoginFilter] = useState<LoginFilter>('all');
  const [depts, setDepts] = useState<PickerOption[]>([]);
  /* Filter sheet edits a draft; the list reloads only on Apply */
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftLogin, setDraftLogin] = useState<LoginFilter>('all');
  const [draftDepts, setDraftDepts] = useState<PickerOption[]>([]);
  const [deptPickerOpen, setDeptPickerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [rows, setRows] = useState<Array<Record<string, any>>>([]);
  const [stats, setStats] = useState<Record<string, any>>({});
  const [branches, setBranches] = useState<Array<Record<string, any>>>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyMsg, setBusyMsg] = useState('');
  const [error, setError] = useState('');

  /* Detail overlay */
  const [selectedUID, setSelectedUID] = useState<number | null>(null);
  const [detailData, setDetailData] = useState<Record<string, any> | null>(null);
  const [detailAtts, setDetailAtts] = useState<Array<Record<string, any>>>([]);
  const [detailBranches, setDetailBranches] = useState<Array<Record<string, any>>>([]);
  const [detailRoleName, setDetailRoleName] = useState('');
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 260);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (!session) return;
    getUsersPageData(session)
      .then((d) => setBranches(d.branches))
      .catch(() => {});
  }, [session]);

  const load = useCallback(async (silent = false) => {
    if (!session) return;
    if (!silent) setLoading(true);
    setError('');
    try {
      const filter: Record<string, any> = {};
      if (empTab !== 'All') filter.EmpStatus = empTab;
      if (loginFilter !== 'all') filter.LoginAccess = Number(loginFilter);
      if (depts.length) filter.DeptUIDs = depts.map((d) => d.id);
      if (debounced) filter.Name = debounced;
      const res = await getUsersFilteredPage(session, 1, filter, 100);
      setRows(res.rows);
      setTotal(res.total);
      setStats(res.stats ?? {});
    } catch (e: any) {
      setError(e instanceof ApiError ? e.message : 'Failed to load staff & users.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [session, empTab, loginFilter, depts, debounced]);

  useFocusEffect(useCallback(() => {
    load(rows.length > 0);
  }, [load]));

  const openDetail = useCallback(async (row: Record<string, any>) => {
    if (!session) return;
    const uid = Number(row.UserUID);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setSelectedUID(uid);
    setDetailRoleName(String(row.RoleName ?? ''));
    setDetailLoading(true);
    setDetailError('');
    try {
      const res = await getUserDetail(session, uid);
      setDetailData(res.data);
      setDetailAtts(res.attachments);
      setDetailBranches(res.branchAccess);
    } catch (e: any) {
      setDetailError(e instanceof ApiError ? e.message : 'Could not load user details.');
    } finally {
      setDetailLoading(false);
    }
  }, [session]);

  const closeDetail = () => {
    setSelectedUID(null);
    setDetailData(null);
    setDetailAtts([]);
    setDetailBranches([]);
    setDetailError('');
  };

  const handleToggleStatus = async () => {
    if (!session || !detailData) return;
    const uid = Number(detailData.UserUID);
    const active = Number(detailData.IsActive ?? 1) === 1;
    const next: 0 | 1 = active ? 0 : 1;
    setBusyMsg(active ? 'Deactivating user…' : 'Activating user…');
    try {
      const res = await toggleUserStatus(session, uid, next);
      toast.success(String(res.Message ?? (next ? 'User activated.' : 'User deactivated.')));
      setDetailData((prev) => (prev ? { ...prev, IsActive: next } : prev));
      load(true);
    } catch (e: any) {
      toast.error(e instanceof ApiError ? e.message : 'Could not update status.');
    } finally {
      setBusyMsg('');
    }
  };

  const handleUploadDoc = async () => {
    if (!session || !detailData) return;
    try {
      const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
      if (res.canceled || !res.assets?.length) return;
      const a = res.assets[0];
      setBusyMsg('Uploading document…');
      const out = await saveUserAttachment(
        session,
        Number(detailData.UserUID),
        { uri: a.uri, name: a.name || `doc_${Date.now()}`, mime: a.mimeType || 'application/octet-stream', size: a.size || 0 },
        'General',
      );
      setDetailAtts(Array.isArray(out.Attachments) ? out.Attachments : detailAtts);
      toast.success('Document uploaded.');
    } catch (e: any) {
      toast.error(e instanceof ApiError ? e.message : 'Upload failed.');
    } finally {
      setBusyMsg('');
    }
  };

  const handleDeleteDoc = (att: Record<string, any>) => {
    if (!session || !detailData) return;
    Alert.alert('Delete Document?', `Remove "${att.FileName || 'document'}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setBusyMsg('Deleting document…');
          try {
            const out = await deleteUserAttachment(session, Number(detailData.UserUID), Number(att.AttachUID));
            setDetailAtts(Array.isArray(out.Attachments) ? out.Attachments : []);
            toast.success('Document deleted.');
          } catch (e: any) {
            toast.error(e instanceof ApiError ? e.message : 'Delete failed.');
          } finally {
            setBusyMsg('');
          }
        },
      },
    ]);
  };

  const filterCount = (loginFilter !== 'all' ? 1 : 0) + (depts.length ? 1 : 0);
  const filtered = !!debounced || empTab !== 'All' || filterCount > 0;

  const openFilter = () => {
    setDraftLogin(loginFilter);
    setDraftDepts(depts);
    setFilterOpen(true);
  };

  const applyFilter = (login: LoginFilter, picked: PickerOption[]) => {
    setLoginFilter(login);
    setDepts(picked);
    setFilterOpen(false);
  };

  const loadDepartments = async (): Promise<PickerOption[]> => {
    if (!session) return [];
    const d = await getUsersPageData(session);
    return d.departments.map((x) => ({ id: Number(x.DepartmentUID), label: String(x.DepartmentName) }));
  };

  /* One modal at a time: the filter sheet closes while the picker is up, then comes back */
  const openDeptPicker = () => {
    setFilterOpen(false);
    setTimeout(() => setDeptPickerOpen(true), 120);
  };

  const closeDeptPicker = () => {
    setDeptPickerOpen(false);
    setTimeout(() => setFilterOpen(true), 120);
  };

  const deptSummary = draftDepts.length > 1 ? `${draftDepts[0].label} +${draftDepts.length - 1}` : draftDepts[0]?.label;

  const ribbonItems: StatsRibbonItem<EmpTab>[] = useMemo(() => [
    { key: 'All', label: 'All', dot: lux.inkSoft, value: String(stats.Total ?? total), sub: `${stats.LoginUsers ?? 0} login` },
    { key: 'Active', label: 'Active', dot: lux.emerald, value: String(stats.Active ?? 0), sub: 'Working' },
    { key: 'OnLeave', label: 'Leave', dot: lux.amber, value: String(stats.OnLeave ?? 0), sub: 'Away' },
    { key: 'Resigned', label: 'Resign', dot: lux.slate, value: String(stats.Resigned ?? 0), sub: 'Left' },
    { key: 'Terminated', label: 'Exit', dot: lux.red, value: String(stats.Terminated ?? 0), sub: 'Closed' },
  ], [stats, total]);

  const branchName = (bUid: number) =>
    String(branches.find((b) => Number(b.BranchUID) === bUid)?.Name ?? `Branch #${bUid}`);

  const fullNameOf = (u: Record<string, any>) =>
    [u.FirstName, u.LastName].filter(Boolean).join(' ').trim() || String(u.UserName ?? 'User');

  const isSuperAdmin = detailRoleName.trim().toLowerCase() === 'super admin';
  const hasSalaryFields = detailData && detailData.BasicSalary !== undefined;

  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <ModuleHeader
        title="Users & Staff"
        subtitle={`${total} ${total === 1 ? 'member' : 'members'}  ·  Team & Access`}
        backFallback="/me"
        actionLabel="New"
        actionIcon="add"
        onAction={() => router.push('/modules/settings/users-new' as any)}
        actionAccessibilityLabel="Add new user"
      />

      <View style={ms.pad}>
        <SearchFilterRow
          value={search}
          onChangeText={setSearch}
          placeholder="Search name, code, role, email…"
          activeCount={filterCount}
          onOpenFilter={openFilter}
        />
        <View style={{ marginTop: 10 }}>
          <StatsRibbon items={ribbonItems} activeKey={empTab} loaded={!loading || rows.length > 0} onSelect={setEmpTab} marginTop={0} />
        </View>
      </View>

      <View style={{ flex: 1, marginTop: 12 }}>
        {loading ? (
          <View style={ms.center}><BrandLoader message="Loading staff…" /></View>
        ) : error ? (
          <View style={ms.center}>
            <T style={ms.errTxt}>{error}</T>
            <Pressable onPress={() => load()} style={ms.retryBtn}><T style={ms.retryTxt}>Retry</T></Pressable>
          </View>
        ) : (
          <FlatList
            data={rows}
            keyExtractor={(r, i) => String(r.UserUID ?? i)}
            ItemSeparatorComponent={() => <View style={{ height: 9 }} />}
            contentContainerStyle={[ms.listBody, rows.length === 0 && { flexGrow: 1 }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(true); }} tintColor={lux.emerald} colors={[lux.emerald]} />}
            ListEmptyComponent={
              <ModuleEmptyState
                icon="people-outline"
                title="No staff members found"
                actionLabel={filtered ? 'Clear filters' : 'Add Staff'}
                onAction={() => {
                  if (filtered) {
                    setSearch(''); setEmpTab('All'); applyFilter('all', []);
                  } else {
                    router.push('/modules/settings/users-new' as any);
                  }
                }}
              />
            }
            renderItem={({ item }) => <UserCard item={item} dateFmt={dateFmt} onPress={() => openDetail(item)} />}
          />
        )}
      </View>

      {/* Detailed View Overlay */}
      <DetailSheet
        visible={selectedUID !== null}
        title={detailData ? fullNameOf(detailData) : 'Staff Details'}
        subtitle={detailData ? [detailData.EmployeeCode, detailRoleName].filter(Boolean).join(' · ') : undefined}
        badgeText={detailData ? (Number(detailData.IsActive ?? 1) === 1 ? 'Active' : 'Inactive') : undefined}
        badgeBg={detailData && Number(detailData.IsActive ?? 1) === 1 ? lux.sageTint : '#EEF1EF'}
        badgeFg={detailData && Number(detailData.IsActive ?? 1) === 1 ? lux.emeraldDeep : lux.inkMuted}
        avatarText={detailData ? initialsOf(fullNameOf(detailData)) : undefined}
        loading={detailLoading}
        error={detailError}
        onRetry={selectedUID ? () => openDetail({ UserUID: selectedUID, RoleName: detailRoleName }) : undefined}
        onClose={closeDetail}
        footer={detailData ? (
          <View style={st.sheetFoot}>
            {!isSuperAdmin && (
              <Pressable onPress={handleToggleStatus} style={st.footSecBtn}>
                <Ionicons
                  name={Number(detailData.IsActive ?? 1) === 1 ? 'pause-circle-outline' : 'play-circle-outline'}
                  size={16}
                  color={lux.emeraldDeep}
                />
                <T style={st.footSecTxt}>{Number(detailData.IsActive ?? 1) === 1 ? 'Deactivate' : 'Activate'}</T>
              </Pressable>
            )}
            <Pressable
              onPress={() => {
                const uid = Number(detailData.UserUID);
                closeDetail();
                router.push(`/modules/settings/users-edit?uid=${uid}` as any);
              }}
              style={st.footPriBtn}
            >
              <Ionicons name="create-outline" size={16} color="#FFFFFF" />
              <T style={st.footPriTxt}>Edit</T>
            </Pressable>
          </View>
        ) : undefined}
      >
        {detailData && (
          <View style={{ gap: 12 }}>
            <DetailSection title="LOGIN & ACCESS">
              <DetailInfoRow label="Login Access" value={Number(detailData.HasLoginAccess ?? 0) === 1 ? 'Enabled' : 'Disabled'} />
              <DetailInfoRow label="Username" value={detailData.UserName} divided />
              <DetailInfoRow label="Role" value={detailRoleName || '—'} divided />
              <DetailInfoRow label="Email" value={detailData.EmailAddress} divided />
              <DetailInfoRow label="Mobile" value={[detailData.CountryCode, detailData.MobileNumber].filter(Boolean).join(' ') || undefined} divided />
              {Number(detailData.IsLocked ?? 0) === 1 && <DetailInfoRow label="Account" value="Locked" divided />}
              {!!detailData.LastLoginOn && <DetailInfoRow label="Last Login" value={String(detailData.LastLoginOn).slice(0, 16)} divided />}
            </DetailSection>

            <DetailSection title="EMPLOYMENT">
              <DetailInfoRow label="Employee Code" value={detailData.EmployeeCode} />
              <DetailInfoRow label="Department" value={detailData.DepartmentName} divided />
              <DetailInfoRow label="Designation" value={detailData.DesignationName} divided />
              <DetailInfoRow label="Status" value={detailData.EmployeeStatus} divided />
              <DetailInfoRow label="Joined On" value={detailData.DateOfJoining ? String(detailData.DateOfJoining).slice(0, 10) : '—'} divided />
            </DetailSection>

            {hasSalaryFields && (
              <DetailSection title="COMPENSATION">
                <DetailInfoRow label="Salary Type" value={detailData.SalaryType} />
                <DetailInfoRow label="Basic Salary" value={`₹${fmtIndian(Number(detailData.BasicSalary ?? 0))}`} divided />
                <DetailInfoRow label="Allowances" value={`₹${fmtIndian(Number(detailData.Allowances ?? 0))}`} divided />
                <DetailInfoRow label="Incentives" value={`₹${fmtIndian(Number(detailData.Incentives ?? 0))}`} divided />
                <DetailInfoRow label="Deductions" value={`₹${fmtIndian(Number(detailData.FixedDeductions ?? 0))}`} divided />
              </DetailSection>
            )}

            {detailBranches.length > 0 && (
              <DetailSection title="BRANCH ACCESS" rightBadge={String(detailBranches.length)}>
                <View style={st.branchChipWrap}>
                  {detailBranches.map((b, i) => {
                    const isDef = Number(b.IsDefault ?? 0) > 0;
                    return (
                      <View key={i} style={[st.branchChip, isDef && st.branchChipDef]}>
                        {isDef && <Ionicons name="star" size={11} color={lux.goldDeep} />}
                        <T style={[st.branchChipTxt, isDef && { color: lux.goldDeep }]}>
                          {branchName(Number(b.BranchUID))}
                        </T>
                      </View>
                    );
                  })}
                </View>
              </DetailSection>
            )}

            <DetailSection
              title="DOCUMENTS"
              rightBadge={String(detailAtts.length)}
            >
              <Pressable onPress={handleUploadDoc} style={st.uploadBtn}>
                <Ionicons name="cloud-upload-outline" size={16} color={lux.emeraldDeep} />
                <T style={st.uploadTxt}>Upload Document</T>
              </Pressable>
              {detailAtts.length === 0 ? (
                <T style={st.emptyTxt}>No staff documents uploaded yet.</T>
              ) : (
                <View style={{ gap: 7, marginTop: 6 }}>
                  {detailAtts.map((att) => (
                    <View key={String(att.AttachUID)} style={st.docRow}>
                      <Pressable
                        onPress={() => {
                          const url = String(att.FileUrl ?? att.Url ?? '');
                          if (!url) return;
                          if (isPdfUrl(url, att.FileType, att.FileName)) {
                            pdfViewer.open({ url, title: String(att.FileName ?? 'Document') });
                          } else {
                            Linking.openURL(url).catch(() => {});
                          }
                        }}
                        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}
                      >
                        <Ionicons name="document-text-outline" size={16} color={lux.emerald} />
                        <T style={st.docName} numberOfLines={1}>{String(att.FileName ?? 'Document')}</T>
                      </Pressable>
                      <Pressable onPress={() => handleDeleteDoc(att)} hitSlop={8}>
                        <Ionicons name="trash-outline" size={16} color={lux.red} />
                      </Pressable>
                    </View>
                  ))}
                </View>
              )}
            </DetailSection>
          </View>
        )}
      </DetailSheet>

      <FilterSheet
        visible={filterOpen}
        title="Filter Users"
        subtitle="Login access and department"
        onClose={() => setFilterOpen(false)}
        onReset={() => applyFilter('all', [])}
        onApply={() => applyFilter(draftLogin, draftDepts)}
      >
        <FilterSectionLabel title="LOGIN ACCESS" />
        <View style={st.pills}>
          {([
            ['all', 'All Staff'],
            ['1', 'Login Users'],
            ['0', 'Staff Only'],
          ] as const).map(([k, lbl]) => (
            <FilterPill key={k} label={lbl} active={draftLogin === k} onPress={() => setDraftLogin(k)} />
          ))}
        </View>

        <FilterSectionLabel title="DEPARTMENT" />
        <FilterPickerRow
          icon="business-outline"
          value={deptSummary}
          placeholder="All departments"
          onPress={openDeptPicker}
          onClear={() => setDraftDepts([])}
        />
      </FilterSheet>

      <MultiPickerSheet
        visible={deptPickerOpen}
        title="Select department"
        noun="departments"
        selectedIds={draftDepts.map((d) => d.id)}
        load={loadDepartments}
        onDone={(picked) => {
          setDraftDepts(picked);
          closeDeptPicker();
        }}
        onClose={closeDeptPicker}
      />

      <ProcessingOverlay visible={!!busyMsg} message={busyMsg} />
    </View>
  );
}

const EMP_STATUS_LABEL: Record<string, string> = { OnLeave: 'On leave', Resigned: 'Resigned', Terminated: 'Terminated' };

/** One labelled value on the card; shows a dash when empty so the columns stay lined up. */
function Fact({ label, value, wide }: { label: string; value?: string | null; wide?: boolean }) {
  return (
    <View style={[st.fact, wide && st.factWide]}>
      <T style={st.factLabel}>{label}</T>
      <T style={[st.factValue, !value && st.factEmpty]} numberOfLines={1}>{value || '—'}</T>
    </View>
  );
}

/** List card: who (name, job), state (pill), then the facts in two fixed columns. */
function UserCard({ item, dateFmt, onPress }: { item: Record<string, any>; dateFmt: string; onPress: () => void }) {
  const name = [item.FirstName, item.LastName].filter(Boolean).join(' ').trim() || String(item.UserName ?? 'User');
  const av = avatarTone(name);
  const active = Number(item.IsActive ?? 1) === 1;
  const login = Number(item.HasLoginAccess ?? 0) === 1;
  const locked = Number(item.IsLocked ?? 0) === 1;
  const job = [item.DesignationName, item.DepartmentName].filter(Boolean).join(' · ');
  /* Employment state (on leave, resigned…) matters more than the account being active */
  const empLabel = EMP_STATUS_LABEL[String(item.EmployeeStatus ?? '')];
  const pill = empLabel
    ? { text: empLabel, bg: lux.goldSoft, fg: lux.goldDeep }
    : active
      ? { text: 'Active', bg: lux.sageTint, fg: lux.emeraldDeep }
      : { text: 'Inactive', bg: '#EEF1EF', fg: lux.inkMuted };

  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.card, pressed && { opacity: 0.85 }]}>
      <View style={st.cardHead}>
        <View style={[st.av, { backgroundColor: av.bg }]}>
          <T style={[st.avTxt, { color: av.fg }]}>{initialsOf(name)}</T>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T style={st.name} numberOfLines={1}>{name}</T>
          <T style={st.meta} numberOfLines={1}>{job || 'No designation'}</T>
        </View>
        <View style={[st.pill, { backgroundColor: pill.bg }]}>
          <T style={[st.pillTxt, { color: pill.fg }]}>{pill.text}</T>
        </View>
      </View>

      <View style={st.facts}>
        <Fact label="Employee ID" value={item.EmployeeCode} />
        <Fact label="Access" value={login ? `${item.RoleName || 'Login user'}${locked ? ' (locked)' : ''}` : 'Staff only'} />
        <Fact label="Mobile" value={item.MobileNumber} />
        <Fact label="Joined" value={item.DateOfJoining ? fmtDate(String(item.DateOfJoining), dateFmt) : ''} />
        {!!item.EmailAddress && <Fact label="Email" value={item.EmailAddress} wide />}
      </View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },

  card: { backgroundColor: lux.white, borderRadius: 16, padding: 13, gap: 11, borderWidth: 1, borderColor: lux.line, ...luxShadow },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  av: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  avTxt: { fontFamily: font.bold, fontSize: 13.5 },
  name: { fontFamily: font.bold, fontSize: 14.5, color: lux.ink },
  meta: { fontFamily: font.med, fontSize: 11.5, color: lux.inkMuted, marginTop: 1 },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, flexShrink: 0 },
  pillTxt: { fontFamily: font.bold, fontSize: 10 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 9, borderTopWidth: 1, borderTopColor: lux.line, paddingTop: 10 },
  fact: { width: '50%', paddingRight: 8 },
  factWide: { width: '100%' },
  factLabel: { fontFamily: font.med, fontSize: 10, color: lux.inkFaint },
  factValue: { fontFamily: font.semi, fontSize: 12, color: lux.ink, marginTop: 1 },
  factEmpty: { color: lux.inkFaint },

  branchChipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  branchChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 4,
    borderRadius: 999, backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine,
  },
  branchChipDef: { backgroundColor: lux.goldSoft, borderColor: lux.goldLine },
  branchChipTxt: { fontFamily: font.bold, fontSize: 11, color: lux.emeraldDeep },

  uploadBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    height: 38, borderRadius: 10, backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine,
  },
  uploadTxt: { fontFamily: font.bold, fontSize: 12, color: lux.emeraldDeep },
  emptyTxt: { fontFamily: font.med, fontSize: 12, color: lux.inkMuted, fontStyle: 'italic', marginTop: 6 },
  docRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, padding: 9,
    borderRadius: 10, backgroundColor: lux.canvas, borderWidth: 1, borderColor: lux.line,
  },
  docName: { flex: 1, fontFamily: font.semi, fontSize: 12, color: lux.ink },

  sheetFoot: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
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
