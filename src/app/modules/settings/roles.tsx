/**
 * Settings → Roles & Permissions (`/modules/settings/roles`) — full CI3 parity:
 * - Gold "+ New" header CTA → `/modules/settings/roles-new`
 * - Search bar + Role cards with Global / Default / Custom badge & User count
 * - Tappable `DetailSheet` showing allowed Menus & Sub-Menus + Delete (custom & unused)
 *   + Edit Role & Permissions → `/modules/settings/roles-edit?uid=...`
 */
import * as Haptics from 'expo-haptics';
import { Stack, router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Alert, RefreshControl, StyleSheet } from 'react-native';

import {
  ApiError,
  deleteRole,
  getRolePermissions,
  getRolesPageData,
} from '@/lib/api';
import { font, lux, luxShadow } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { BrandLoader, ProcessingOverlay } from '@/lib/BrandLoader';
import { DetailInfoRow, DetailSection, DetailSheet } from '@/lib/DetailSheet';
import { ModuleEmptyState, ModuleHeader, SearchFilterRow, moduleStyles as ms } from '@/lib/ModuleUI';
import { T } from '@/lib/T';
import { FlatList, Ionicons, Pressable, View } from '@/lib/ThemeUI';
import { useToast } from '@/lib/Toast';

export default function RolesSettings() {
  const { session } = useAuth();
  const toast = useToast();

  const [roles, setRoles] = useState<Array<Record<string, any>>>([]);
  const [mainMenus, setMainMenus] = useState<Array<Record<string, any>>>([]);
  const [subMenus, setSubMenus] = useState<Array<Record<string, any>>>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyMsg, setBusyMsg] = useState('');
  const [error, setError] = useState('');

  /* Detail overlay */
  const [activeRole, setActiveRole] = useState<Record<string, any> | null>(null);
  const [permMain, setPermMain] = useState<Array<Record<string, any>>>([]);
  const [permSub, setPermSub] = useState<Array<Record<string, any>>>([]);
  const [detLoading, setDetLoading] = useState(false);
  const [detError, setDetError] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!session) return;
    if (!silent) setLoading(true);
    setError('');
    try {
      const res = await getRolesPageData(session);
      setRoles(res.roles);
      setMainMenus(res.mainMenus);
      setSubMenus(res.subMenus);
    } catch (e: any) {
      setError(e instanceof ApiError ? e.message : 'Failed to load roles.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [session]);

  useFocusEffect(useCallback(() => {
    load(roles.length > 0);
  }, [load]));

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return roles;
    return roles.filter((r) => String(r.Name ?? '').toLowerCase().includes(q));
  }, [roles, query]);

  const openDetail = useCallback(async (role: Record<string, any>) => {
    if (!session) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setActiveRole(role);
    setDetLoading(true);
    setDetError('');
    try {
      const perms = await getRolePermissions(session, Number(role.RoleUID));
      setPermMain(perms.main);
      setPermSub(perms.sub);
    } catch (e: any) {
      setDetError(e instanceof ApiError ? e.message : 'Failed to load permissions.');
    } finally {
      setDetLoading(false);
    }
  }, [session]);

  const handleDelete = (role: Record<string, any>) => {
    if (!session) return;
    const name = String(role.Name ?? 'this role');
    Alert.alert('Delete Role?', `Delete "${name}"? Assigned roles cannot be deleted.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setBusyMsg('Deleting role…');
          try {
            const res = await deleteRole(session, Number(role.RoleUID));
            toast.success(String(res.Message ?? 'Role deleted.'));
            setActiveRole(null);
            load(true);
          } catch (e: any) {
            toast.error(e instanceof ApiError ? e.message : 'Could not delete role.');
          } finally {
            setBusyMsg('');
          }
        },
      },
    ]);
  };

  const roleBadge = (r: Record<string, any>) => {
    if (Number(r.IsGlobal ?? 0) === 1) return { label: 'Global', bg: lux.goldSoft, fg: lux.goldDeep };
    if (Number(r.IsDefault ?? 0) === 1) return { label: 'Default', bg: lux.slateTint, fg: lux.slate };
    return { label: 'Custom', bg: lux.sageTint, fg: lux.emeraldDeep };
  };

  const enabledMainSet = useMemo(
    () => new Set(permMain.filter((p) => Number(p.CanView ?? 0) === 1).map((p) => Number(p.MainMenuUID))),
    [permMain],
  );
  const enabledSubSet = useMemo(
    () => new Set(permSub.filter((p) => Number(p.CanView ?? 0) === 1).map((p) => Number(p.SubMenuUID))),
    [permSub],
  );

  const canDeleteActive = activeRole
    && Number(activeRole.IsGlobal ?? 0) !== 1
    && Number(activeRole.IsDefault ?? 0) !== 1
    && Number(activeRole.UserCount ?? 0) === 0;

  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <ModuleHeader
        title="Roles & Permissions"
        subtitle={`${roles.length} ${roles.length === 1 ? 'role' : 'roles'}  ·  Access Control`}
        backFallback="/me"
        actionLabel="New"
        actionIcon="add"
        onAction={() => router.push('/modules/settings/roles-new' as any)}
        actionAccessibilityLabel="Create new role"
      />

      <View style={ms.pad}>
        <SearchFilterRow value={query} onChangeText={setQuery} placeholder="Search roles…" accessibilityLabel="Search roles" />
      </View>

      <View style={{ flex: 1, marginTop: 12 }}>
        {loading ? (
          <View style={ms.center}><BrandLoader message="Loading roles…" /></View>
        ) : error ? (
          <View style={ms.center}>
            <T style={ms.errTxt}>{error}</T>
            <Pressable onPress={() => load()} style={ms.retryBtn}><T style={ms.retryTxt}>Retry</T></Pressable>
          </View>
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(r) => String(r.RoleUID)}
            ItemSeparatorComponent={() => <View style={{ height: 9 }} />}
            contentContainerStyle={[ms.listBody, filtered.length === 0 && { flexGrow: 1 }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(true); }} tintColor={lux.emerald} colors={[lux.emerald]} />}
            ListEmptyComponent={
              <ModuleEmptyState
                icon="shield-checkmark-outline"
                title="No roles found"
                actionLabel={query ? 'Clear search' : 'Create Role'}
                onAction={() => (query ? setQuery('') : router.push('/modules/settings/roles-new' as any))}
              />
            }
            renderItem={({ item }) => {
              const badge = roleBadge(item);
              const uCount = Number(item.UserCount ?? 0);
              return (
                <Pressable onPress={() => openDetail(item)} style={({ pressed }) => [st.card, pressed && { opacity: 0.85 }]}>
                  <View style={[st.iconBox, { backgroundColor: badge.bg }]}>
                    <Ionicons name="shield-checkmark-outline" size={19} color={badge.fg} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <T style={st.name} numberOfLines={1}>{String(item.Name ?? 'Role')}</T>
                    <T style={st.meta}>{uCount} {uCount === 1 ? 'user' : 'users'} assigned</T>
                  </View>
                  <View style={[st.pill, { backgroundColor: badge.bg }]}>
                    <T style={[st.pillTxt, { color: badge.fg }]}>{badge.label}</T>
                  </View>
                  <Ionicons name="chevron-forward" size={15} color={lux.inkFaint} />
                </Pressable>
              );
            }}
          />
        )}
      </View>

      {/* Role Detailed View */}
      <DetailSheet
        visible={!!activeRole}
        title={String(activeRole?.Name ?? 'Role')}
        subtitle={activeRole ? `${Number(activeRole.UserCount ?? 0)} users assigned` : undefined}
        badgeText={activeRole ? roleBadge(activeRole).label : undefined}
        badgeBg={activeRole ? roleBadge(activeRole).bg : lux.sageTint}
        badgeFg={activeRole ? roleBadge(activeRole).fg : lux.emeraldDeep}
        icon="shield-checkmark-outline"
        loading={detLoading}
        error={detError}
        onRetry={activeRole ? () => openDetail(activeRole) : undefined}
        onClose={() => setActiveRole(null)}
        footer={activeRole ? (
          <View style={st.sheetFoot}>
            {canDeleteActive && (
              <Pressable onPress={() => handleDelete(activeRole)} style={st.footIconBtn} accessibilityLabel="Delete role">
                <Ionicons name="trash-outline" size={18} color={lux.red} />
              </Pressable>
            )}
            <Pressable
              onPress={() => {
                const uid = Number(activeRole.RoleUID);
                setActiveRole(null);
                router.push(`/modules/settings/roles-edit?uid=${uid}` as any);
              }}
              style={st.footPriBtn}
            >
              <Ionicons name="create-outline" size={16} color="#FFFFFF" />
              <T style={st.footPriTxt}>
                {Number(activeRole.IsGlobal ?? 0) === 1 ? 'View Permissions' : 'Edit Role & Permissions'}
              </T>
            </Pressable>
          </View>
        ) : undefined}
      >
        {activeRole && (
          <View style={{ gap: 12 }}>
            <DetailSection title="ROLE SUMMARY">
              <DetailInfoRow label="Role Type" value={roleBadge(activeRole).label} />
              <DetailInfoRow label="Assigned Users" value={String(Number(activeRole.UserCount ?? 0))} divided />
              <DetailInfoRow label="Main Menus Enabled" value={`${enabledMainSet.size} / ${mainMenus.length}`} divided />
              <DetailInfoRow label="Modules Enabled" value={`${enabledSubSet.size} / ${subMenus.length}`} divided />
            </DetailSection>

            <DetailSection title="ALLOWED MODULES" rightBadge={String(enabledSubSet.size)}>
              {enabledSubSet.size === 0 ? (
                <T style={st.emptyPerm}>No sub-menu modules enabled for this role yet.</T>
              ) : (
                <View style={st.chipWrap}>
                  {subMenus
                    .filter((s) => enabledSubSet.has(Number(s.SubMenuUID)))
                    .map((s) => (
                      <View key={String(s.SubMenuUID)} style={st.permChip}>
                        <Ionicons name="checkmark-circle" size={12} color={lux.emerald} />
                        <T style={st.permTxt}>{String(s.Name ?? '')}</T>
                      </View>
                    ))}
                </View>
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
  card: { flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: lux.white, borderRadius: 16, padding: 13, borderWidth: 1, borderColor: lux.line, ...luxShadow },
  iconBox: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  name: { fontFamily: font.bold, fontSize: 14, color: lux.ink },
  meta: { fontFamily: font.med, fontSize: 11.5, color: lux.inkMuted },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, flexShrink: 0 },
  pillTxt: { fontFamily: font.bold, fontSize: 10 },

  emptyPerm: { fontFamily: font.med, fontSize: 12.5, color: lux.inkMuted, fontStyle: 'italic' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  permChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 5,
    borderRadius: 999, backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine,
  },
  permTxt: { fontFamily: font.semi, fontSize: 11, color: lux.emeraldDeep },

  sheetFoot: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  footIconBtn: {
    width: 44, height: 44, borderRadius: 12, backgroundColor: lux.redTint,
    borderWidth: 1, borderColor: 'rgba(190,18,60,0.18)', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  footPriBtn: {
    flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    height: 44, paddingHorizontal: 14, borderRadius: 12, backgroundColor: lux.emerald,
  },
  footPriTxt: { fontFamily: font.bold, fontSize: 13, color: '#FFFFFF' },
});
