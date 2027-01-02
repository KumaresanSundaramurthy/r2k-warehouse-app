/**
 * Full CI3-parity Role & Permission Matrix Editor (`api/roles/*`).
 * Rendered in `pageMode` on `/modules/settings/roles-new` and `/modules/settings/roles-edit`.
 * - Role Name (locked for Global / Default roles)
 * - Main Menu → Sub-Menu `CanView` toggle matrix with group Select All / Clear All
 * - Lazy-loaded per-module **Actions** & **Tabs** modal editors for saved roles
 */
import * as Haptics from 'expo-haptics';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Switch } from 'react-native';

import {
  ApiError,
  type Session,
  getRoleModuleActionsList,
  getRoleTabsList,
  saveRole,
  saveRoleModuleActions,
  saveRolePermissions,
  saveRoleTabs,
} from '@/lib/api';
import { font, lux } from '@/lib/appTheme';
import { BrandLoader, ProcessingOverlay } from '@/lib/BrandLoader';
import { FormField, FormSectionCard, MasterFormSheet } from '@/lib/MasterFormSheet';
import { T } from '@/lib/T';
import { Ionicons, Pressable, SafeAreaView, ScrollView, View } from '@/lib/ThemeUI';
import { useToast } from '@/lib/Toast';

export type RolesMatrixData = {
  mainMenus: Array<Record<string, any>>;
  subMenus: Array<Record<string, any>>;
};

export function RoleFormScreen({
  session,
  matrix,
  editRole,
  initialMainPerm,
  initialSubPerm,
  onClose,
  onSaved,
}: {
  session: Session | null;
  matrix: RolesMatrixData;
  editRole: Record<string, any> | null;
  initialMainPerm: Array<Record<string, any>>;
  initialSubPerm: Array<Record<string, any>>;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const toast = useToast();
  const isEdit = !!(editRole && Number(editRole.RoleUID) > 0);
  const roleUID = isEdit ? Number(editRole!.RoleUID) : 0;
  const isGlobal = Number(editRole?.IsGlobal ?? 0) === 1;
  const isDefault = Number(editRole?.IsDefault ?? 0) === 1;
  const nameLocked = isGlobal || isDefault;

  const [roleName, setRoleName] = useState('');
  const [mainMap, setMainMap] = useState<Record<number, boolean>>({});
  const [subMap, setSubMap] = useState<Record<number, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  /* Actions / Tabs modal sheet */
  const [modModal, setModModal] = useState<{ kind: 'actions' | 'tabs'; moduleUID: number; name: string } | null>(null);
  const [modLoading, setModLoading] = useState(false);
  const [modSaving, setModSaving] = useState(false);
  const [modItems, setModItems] = useState<Array<Record<string, any>>>([]);

  useEffect(() => {
    setRoleName(String(editRole?.Name ?? ''));
    const mm: Record<number, boolean> = {};
    for (const p of initialMainPerm) {
      mm[Number(p.MainMenuUID)] = Number(p.CanView ?? 0) === 1;
    }
    const sm: Record<number, boolean> = {};
    for (const p of initialSubPerm) {
      sm[Number(p.SubMenuUID)] = Number(p.CanView ?? 0) === 1;
    }
    setMainMap(mm);
    setSubMap(sm);
  }, [editRole, initialMainPerm, initialSubPerm]);

  const subsByMain = useMemo(() => {
    const out: Record<number, Array<Record<string, any>>> = {};
    for (const s of matrix.subMenus) {
      const mId = Number(s.MainMenuUID);
      if (!out[mId]) out[mId] = [];
      out[mId].push(s);
    }
    return out;
  }, [matrix.subMenus]);

  const toggleMain = (mId: number, next: boolean) => {
    setMainMap((prev) => ({ ...prev, [mId]: next }));
    const children = subsByMain[mId] ?? [];
    if (children.length > 0) {
      setSubMap((prev) => {
        const copy = { ...prev };
        for (const c of children) copy[Number(c.SubMenuUID)] = next;
        return copy;
      });
    }
  };

  const toggleSub = (mId: number, sId: number, next: boolean) => {
    setSubMap((prev) => {
      const copy = { ...prev, [sId]: next };
      const children = subsByMain[mId] ?? [];
      const anyOn = children.some((c) => !!copy[Number(c.SubMenuUID)]);
      setMainMap((mp) => ({ ...mp, [mId]: anyOn }));
      return copy;
    });
  };

  const openModuleModal = async (kind: 'actions' | 'tabs', moduleUID: number, name: string) => {
    if (!session || !roleUID) return;
    setModModal({ kind, moduleUID, name });
    setModLoading(true);
    setModItems([]);
    try {
      const items = kind === 'actions'
        ? await getRoleModuleActionsList(session, roleUID, moduleUID)
        : await getRoleTabsList(session, roleUID, moduleUID);
      setModItems(items);
    } catch (e: any) {
      toast.error(e instanceof ApiError ? e.message : `Failed to load ${kind}.`);
      setModModal(null);
    } finally {
      setModLoading(false);
    }
  };

  const saveModuleModal = async () => {
    if (!session || !modModal || !roleUID) return;
    setModSaving(true);
    try {
      if (modModal.kind === 'actions') {
        await saveRoleModuleActions(
          session,
          roleUID,
          modItems.map((it) => ({
            OrgModuleActionUID: Number(it.OrgModuleActionUID),
            IsEnabled: Number(it.IsEnabled ?? 0) === 1 ? 1 : 0,
          })),
        );
        toast.success('Module actions saved.');
      } else {
        await saveRoleTabs(
          session,
          roleUID,
          modItems.map((it) => ({
            ModuleUID: Number(it.ModuleUID),
            CanView: Number(it.CanView ?? 0) === 1 ? 1 : 0,
          })),
        );
        toast.success('Module tabs saved.');
      }
      setModModal(null);
    } catch (e: any) {
      toast.error(e instanceof ApiError ? e.message : 'Failed to save changes.');
    } finally {
      setModSaving(false);
    }
  };

  const handleSave = async () => {
    if (!session) return;
    const cleanName = roleName.trim();
    if (!cleanName) { setError('Role name is required.'); return; }

    const mainPayload = matrix.mainMenus.map((m) => ({
      MainMenuUID: Number(m.MainMenuUID),
      CanView: (mainMap[Number(m.MainMenuUID)] ? 1 : 0) as 0 | 1,
    }));
    const subPayload = matrix.subMenus.map((s) => ({
      SubMenuUID: Number(s.SubMenuUID),
      CanView: (subMap[Number(s.SubMenuUID)] ? 1 : 0) as 0 | 1,
    }));

    setError('');
    setSaving(true);
    try {
      if (!isEdit) {
        const res = await saveRole(session, {
          RoleUID: 0,
          RoleName: cleanName,
          MainMenus: JSON.stringify(mainPayload),
          SubMenus: JSON.stringify(subPayload),
        });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        onSaved(String(res.Message ?? 'Role created successfully.'));
      } else {
        if (!nameLocked) {
          await saveRole(session, { RoleUID: roleUID, RoleName: cleanName });
        }
        const res = await saveRolePermissions(session, roleUID, mainPayload, subPayload);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        onSaved(String(res.Message ?? 'Permissions saved successfully.'));
      }
    } catch (e: any) {
      setError(e instanceof ApiError ? e.message : 'Failed to save role.');
    } finally {
      setSaving(false);
    }
  };

  const totalOn = matrix.subMenus.filter((s) => !!subMap[Number(s.SubMenuUID)]).length;

  return (
    <>
      <MasterFormSheet
        pageMode
        visible
        title={isEdit ? 'Edit Role' : 'New Role'}
        subtitle={isEdit ? `${totalOn}/${matrix.subMenus.length} menus enabled` : 'Define role name & module permissions'}
        icon="shield-checkmark-outline"
        saving={saving}
        saveLabel={isEdit ? 'Update' : 'Save'}
        error={error}
        onClose={() => { if (!saving) onClose(); }}
        onSave={handleSave}
      >
        <FormSectionCard title="Role Details" subtitle={nameLocked ? 'Built-in role name cannot be renamed' : 'Give this role a clear name'} icon="ribbon-outline">
          <FormField
            label="ROLE NAME"
            required
            editable={!nameLocked}
            value={roleName}
            onChangeText={setRoleName}
            placeholder="e.g. Sales Executive, Billing Staff"
            maxLength={80}
          />
          {isGlobal && (
            <View style={st.lockNote}>
              <Ionicons name="lock-closed-outline" size={14} color={lux.amber} />
              <T style={st.lockTxt}>Global role — permissions are managed at platform level.</T>
            </View>
          )}
        </FormSectionCard>

        {/* Menu & Sub-Menu Permission Matrix */}
        {matrix.mainMenus.map((m) => {
          const mId = Number(m.MainMenuUID);
          const children = subsByMain[mId] ?? [];
          const mOn = !!mainMap[mId];
          const enabledCount = children.filter((c) => !!subMap[Number(c.SubMenuUID)]).length;
          const mModUID = Number(m.ModuleUID ?? 0);
          const mHasTabs = Number(m.HasTabs ?? 0) === 1;

          return (
            <FormSectionCard
              key={mId}
              title={String(m.Name ?? 'Menu')}
              subtitle={children.length > 0 ? `${enabledCount}/${children.length} enabled` : (mOn ? 'Enabled' : 'Hidden')}
              icon="grid-outline"
              iconBg={mOn ? lux.sageTint : '#F0F3F0'}
              iconColor={mOn ? lux.emerald : lux.inkMuted}
              right={
                <Switch
                  value={mOn}
                  disabled={isGlobal}
                  onValueChange={(v) => toggleMain(mId, v)}
                  trackColor={{ false: '#CBD5D0', true: lux.emerald }}
                  thumbColor="#FFFFFF"
                />
              }
            >
              {/* Direct-link Main Menu actions/tabs */}
              {isEdit && mModUID > 0 && children.length === 0 && (
                <View style={st.modBtnRow}>
                  <Pressable
                    onPress={() => openModuleModal('actions', mModUID, String(m.ModuleName ?? m.Name))}
                    style={st.modChip}
                  >
                    <Ionicons name="flash-outline" size={13} color={lux.emeraldDeep} />
                    <T style={st.modChipTxt}>Actions</T>
                  </Pressable>
                  {mHasTabs && (
                    <Pressable
                      onPress={() => openModuleModal('tabs', mModUID, String(m.ModuleName ?? m.Name))}
                      style={st.modChip}
                    >
                      <Ionicons name="browsers-outline" size={13} color={lux.violet} />
                      <T style={[st.modChipTxt, { color: lux.violet }]}>Tabs</T>
                    </Pressable>
                  )}
                </View>
              )}

              {children.map((s, idx) => {
                const sId = Number(s.SubMenuUID);
                const sOn = !!subMap[sId];
                const sModUID = Number(s.ModuleUID ?? 0);
                const sHasTabs = Number(s.HasTabs ?? 0) === 1;
                return (
                  <View key={sId} style={[st.subRow, idx > 0 && st.subDiv]}>
                    <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                      <T style={[st.subName, !sOn && { color: lux.inkMuted }]} numberOfLines={1}>
                        {String(s.Name ?? 'Module')}
                      </T>
                      {isEdit && sModUID > 0 && (
                        <View style={st.modBtnRow}>
                          <Pressable
                            onPress={() => openModuleModal('actions', sModUID, String(s.ModuleName ?? s.Name))}
                            style={st.modChip}
                          >
                            <Ionicons name="flash-outline" size={12} color={lux.emeraldDeep} />
                            <T style={st.modChipTxt}>Actions</T>
                          </Pressable>
                          {sHasTabs && (
                            <Pressable
                              onPress={() => openModuleModal('tabs', sModUID, String(s.ModuleName ?? s.Name))}
                              style={[st.modChip, { backgroundColor: lux.violetTint, borderColor: 'rgba(109,40,217,0.2)' }]}
                            >
                              <Ionicons name="browsers-outline" size={12} color={lux.violet} />
                              <T style={[st.modChipTxt, { color: lux.violet }]}>Tabs</T>
                            </Pressable>
                          )}
                        </View>
                      )}
                    </View>
                    <Switch
                      value={sOn}
                      disabled={isGlobal}
                      onValueChange={(v) => toggleSub(mId, sId, v)}
                      trackColor={{ false: '#CBD5D0', true: lux.emerald }}
                      thumbColor="#FFFFFF"
                    />
                  </View>
                );
              })}
            </FormSectionCard>
          );
        })}
      </MasterFormSheet>

      {/* Lazy-Loaded Actions / Tabs Modal */}
      <Modal
        visible={modModal !== null}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => { if (!modSaving) setModModal(null); }}
      >
        <View style={st.mOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => { if (!modSaving) setModModal(null); }} />
          <View style={st.mSheet}>
            <View style={st.mHead}>
              <View style={{ flex: 1 }}>
                <T style={st.mTitle}>{modModal?.name}</T>
                <T style={st.mSub}>
                  {modModal?.kind === 'actions' ? 'Configure module action buttons' : 'Configure visible module tabs'}
                </T>
              </View>
              <Pressable onPress={() => setModModal(null)} style={st.mClose}>
                <Ionicons name="close" size={18} color={lux.inkSoft} />
              </Pressable>
            </View>

            {modLoading ? (
              <View style={{ padding: 40, alignItems: 'center' }}><BrandLoader size={36} /></View>
            ) : modItems.length === 0 ? (
              <View style={{ padding: 36, alignItems: 'center' }}>
                <T style={{ fontFamily: font.med, fontSize: 13, color: lux.inkMuted }}>
                  No configurable {modModal?.kind} for this module.
                </T>
              </View>
            ) : (
              <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ padding: 14, gap: 8 }}>
                {modItems.map((it, idx) => {
                  const isAction = modModal?.kind === 'actions';
                  const checked = isAction ? Number(it.IsEnabled ?? 0) === 1 : Number(it.CanView ?? 0) === 1;
                  return (
                    <View key={idx} style={st.mRow}>
                      <View style={{ flex: 1 }}>
                        <T style={st.mRowTitle}>
                          {String(isAction ? (it.ActionLabel ?? it.ActionCode) : (it.TabName ?? it.TabKey))}
                        </T>
                        {isAction && !!it.ActionCode && (
                          <T style={st.mRowSub}>{String(it.ActionCode)}</T>
                        )}
                      </View>
                      <Switch
                        value={checked}
                        disabled={isGlobal}
                        onValueChange={(v) => {
                          setModItems((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? { ...row, ...(isAction ? { IsEnabled: v ? 1 : 0 } : { CanView: v ? 1 : 0 }) }
                                : row,
                            ),
                          );
                        }}
                        trackColor={{ false: '#CBD5D0', true: lux.emerald }}
                        thumbColor="#FFFFFF"
                      />
                    </View>
                  );
                })}
              </ScrollView>
            )}

            {!isGlobal && modItems.length > 0 && (
              <SafeAreaView edges={['bottom']} style={st.mFoot}>
                <Pressable onPress={() => setModModal(null)} style={st.mCancel}>
                  <T style={st.mCancelTxt}>Cancel</T>
                </Pressable>
                <Pressable onPress={saveModuleModal} disabled={modSaving} style={st.mSave}>
                  {modSaving ? <ActivityIndicator size="small" color="#FFFFFF" /> : <T style={st.mSaveTxt}>Save</T>}
                </Pressable>
              </SafeAreaView>
            )}
          </View>
        </View>
      </Modal>

      <ProcessingOverlay visible={saving} message="Saving role permissions…" />
    </>
  );
}

const st = StyleSheet.create({
  lockNote: {
    flexDirection: 'row', alignItems: 'center', gap: 7, padding: 10, borderRadius: 10,
    backgroundColor: lux.amberTint, borderWidth: 1, borderColor: '#F2DDA8',
  },
  lockTxt: { flex: 1, fontFamily: font.med, fontSize: 11.5, color: lux.amber },

  subRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  subDiv: { borderTopWidth: 1, borderTopColor: '#EDF1EE', paddingTop: 9 },
  subName: { fontFamily: font.semi, fontSize: 13.5, color: lux.ink },
  modBtnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  modChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, height: 26,
    borderRadius: 999, backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine,
  },
  modChipTxt: { fontFamily: font.bold, fontSize: 10.5, color: lux.emeraldDeep },

  mOverlay: { flex: 1, backgroundColor: 'rgba(17,29,23,0.48)', justifyContent: 'flex-end' },
  mSheet: { backgroundColor: lux.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' },
  mHead: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingVertical: 14,
    backgroundColor: lux.sageTint, borderBottomWidth: 1, borderBottomColor: lux.sageLine,
  },
  mTitle: { fontFamily: font.serif, fontSize: 22, color: lux.ink },
  mSub: { fontFamily: font.med, fontSize: 11.5, color: lux.inkSoft },
  mClose: {
    width: 34, height: 34, borderRadius: 17, backgroundColor: lux.white,
    borderWidth: 1, borderColor: lux.sageLine, alignItems: 'center', justifyContent: 'center',
  },
  mRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10, padding: 11,
    borderRadius: 12, backgroundColor: '#F7F9F7', borderWidth: 1, borderColor: '#DCE5DE',
  },
  mRowTitle: { fontFamily: font.bold, fontSize: 13, color: lux.ink },
  mRowSub: { fontFamily: font.med, fontSize: 10.5, color: lux.inkMuted },
  mFoot: {
    flexDirection: 'row', gap: 10, padding: 14,
    backgroundColor: lux.sageTint, borderTopWidth: 1, borderTopColor: lux.sageLine,
  },
  mCancel: {
    height: 44, paddingHorizontal: 20, borderRadius: 12, backgroundColor: lux.white,
    borderWidth: 1, borderColor: '#C6D4CB', alignItems: 'center', justifyContent: 'center',
  },
  mCancelTxt: { fontFamily: font.bold, fontSize: 13.5, color: lux.inkSoft },
  mSave: {
    flex: 1, height: 44, borderRadius: 12, backgroundColor: lux.emerald,
    alignItems: 'center', justifyContent: 'center',
  },
  mSaveTxt: { fontFamily: font.bold, fontSize: 13.5, color: '#FFFFFF' },
});
