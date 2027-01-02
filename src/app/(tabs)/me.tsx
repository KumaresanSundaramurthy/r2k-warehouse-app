import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet } from 'react-native';

import { getProfileDetails } from '@/lib/api';
import { font, lux, luxShadow } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { type AppPalette, TEXT_SCALE_LEVELS, usePreferences } from '@/lib/preferences';
import { ScreenStatusBar } from '@/lib/ScreenStatusBar';
import { T } from '@/lib/T';
import { Ionicons, Pressable, SafeAreaView, ScrollView, View } from '@/lib/ThemeUI';

const cardShadow = luxShadow;

type MenuItem = {
  key: string;
  label: string;
  sub?: string;
  icon: string;
  route: string;
};

const ORG_ITEMS: MenuItem[] = [
  { key: 'org-profile', label: 'Organisation Profile', sub: 'Business name, GSTIN, address', icon: 'business-outline', route: '/modules/settings/organisation' },
  { key: 'branches', label: 'Branches', sub: 'Manage shop locations', icon: 'git-branch-outline', route: '/modules/settings/branches' },
  { key: 'users', label: 'Users & Staff', sub: 'Staff records, logins & branch access', icon: 'people-outline', route: '/modules/settings/users' },
  { key: 'roles', label: 'Roles & Permissions', sub: 'Menus, actions & tab visibility', icon: 'shield-checkmark-outline', route: '/modules/settings/roles' },
  { key: 'banks', label: 'Bank & Cash Accounts', sub: 'UPI, bank details & balances', icon: 'card-outline', route: '/modules/settings/banks' },
];

const SETTINGS_ITEMS: MenuItem[] = [
  { key: 'my-profile', label: 'My Profile & Password', sub: 'Personal details & security', icon: 'person-circle-outline', route: '/modules/profile' },
  { key: 'display-theme', label: 'Display & Text Size', sub: 'Light / Dark / System · 7 text sizes', icon: 'color-palette-outline', route: '/modules/settings/display' },
  { key: 'gen-settings', label: 'General Settings', sub: 'Currency, FY, date formats', icon: 'settings-outline', route: '/modules/settings/general' },
  { key: 'inv-settings', label: 'Invoice & Prefix Settings', sub: 'Numbering, terms, signatures', icon: 'receipt-outline', route: '/modules/settings/prefixes' },
  { key: 'print-settings', label: 'Print & Thermal Config', sub: 'A4 themes & 58/80mm receipts', icon: 'print-outline', route: '/modules/settings/print' },
  { key: 'reminders', label: 'Reminder Settings', sub: 'Payment & follow-up alerts', icon: 'notifications-outline', route: '/modules/settings/reminders' },
  { key: 'activity-log', label: 'Activity Log', sub: 'Audit trail of changes', icon: 'time-outline', route: '/modules/settings/activity' },
];

const OTHER_ITEMS: MenuItem[] = [
  { key: 'data-import', label: 'Data Import', sub: 'Bulk upload customers & items', icon: 'cloud-upload-outline', route: '/modules/settings/import' },
  { key: 'drive', label: 'My Drive', sub: 'Saved documents & files', icon: 'folder-open-outline', route: '/modules/settings/drive' },
  { key: 'help', label: 'Help & Support', sub: 'Guides & contact support', icon: 'help-circle-outline', route: '/modules/settings/help' },
];

function pascalInitials(name: string): string {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return parts[0][0].toUpperCase() + parts[1][0].toLowerCase();
}

/** Account & Organisation hub — myBillBook-inspired grouped navigation in quiet-luxury style. */
export default function Me() {
  const { session, signOut } = useAuth();
  const { colors: prefColors, isDark, themeMode, textLevel } = usePreferences();
  const [busy, setBusy] = useState(false);
  const [userPhoto, setUserPhoto] = useState('');
  const [photoFailed, setPhotoFailed] = useState(false);
  const [profileFullName, setProfileFullName] = useState('');

  const loadUserProfile = useCallback(async () => {
    if (!session) return;
    try {
      const res = await getProfileDetails(session);
      const u = (res?.userInfo ?? {}) as Record<string, any>;
      const rawImg = String(u.UserImage ?? '').trim();
      const full = `${String(u.UserFirstName ?? '').trim()} ${String(u.UserLastName ?? '').trim()}`.trim();
      if (full) setProfileFullName(full);
      if (rawImg && /^https?:\/\//i.test(rawImg)) {
        setUserPhoto(rawImg);
        setPhotoFailed(false);
      } else {
        setUserPhoto('');
      }
    } catch {
      /* keep Pascal-case avatar fallback */
    }
  }, [session]);

  useFocusEffect(useCallback(() => {
    loadUserProfile();
  }, [loadUserProfile]));

  if (!session) return null;

  const { User, Org, GenSettings, Subscription } = session;
  const displayName = profileFullName || User.FullName || User.UserName || 'User';
  const avatarText = pascalInitials(displayName);
  const showUserPhoto = !!userPhoto && !photoFailed;

  const money = String(GenSettings?.CurrenySymbol ?? '₹');
  const dateFmt = String(GenSettings?.ListDateFormat ?? 'd M Y');
  const rowsPerPage = Number(GenSettings?.RowLimit ?? 25);
  const planActive = Subscription && !['Expired', 'Cancelled', 'Suspended'].includes(Subscription.Status);

  const modeLabel = themeMode.charAt(0).toUpperCase() + themeMode.slice(1);
  const scaleShort = TEXT_SCALE_LEVELS.find((x) => x.level === textLevel)?.short ?? 'M';
  const settingsItems: MenuItem[] = SETTINGS_ITEMS.map((it) =>
    it.key === 'display-theme'
      ? { ...it, sub: `${modeLabel} mode · Text ${scaleShort} (${textLevel}/${TEXT_SCALE_LEVELS.length})` }
      : it
  );

  const onSignOut = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setBusy(true);
    await signOut();
  };

  const openItem = (item: MenuItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push(item.route as any);
  };

  return (
    <View style={[st.root, { backgroundColor: prefColors.canvas }]}>
      <ScreenStatusBar style="light" />
      {/* Deep Forest-Emerald Organisation Banner */}
      <LinearGradient
        colors={[lux.heroTop, lux.heroMid, lux.heroBot]}
        locations={[0, 0.6, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={st.heroHeader}
      >
        <View style={st.heroGlow} pointerEvents="none" />
        <SafeAreaView edges={['top']}>
          <View style={st.heroRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T style={st.orgName} numberOfLines={1}>{Org.OrgName || 'R2K One'}</T>
              <View style={st.userMetaRow}>
                <View style={st.onlineDot} />
                <T style={st.userMeta} numberOfLines={1}>
                  {displayName}  ·  {User.RoleName || 'Member'}
                </T>
              </View>
              <View style={st.branchPill}>
                <Ionicons name="location-outline" size={11} color={lux.gold} />
                <T style={st.branchTxt} numberOfLines={1}>
                  {Org.BranchName || 'Main Branch'}  ·  {User.EmailAddress || `@${User.UserName}`}
                </T>
              </View>
            </View>
            <Pressable
              onPress={() => openItem({ key: 'my-profile', label: 'My Profile', icon: 'person-circle-outline', route: '/modules/profile' })}
              style={[st.avatar, showUserPhoto && st.avatarPhotoWrap]}
              accessibilityRole="button"
              accessibilityLabel="Open my profile"
            >
              {showUserPhoto ? (
                <Image
                  source={{ uri: userPhoto }}
                  style={st.avatarImg}
                  resizeMode="cover"
                  onError={() => setPhotoFailed(true)}
                />
              ) : (
                <T style={st.avatarTxt}>{avatarText}</T>
              )}
            </Pressable>
          </View>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={st.scroll}>
        {/* Subscription / Plan Card (champagne highlight) */}
        <Pressable
          onPress={() => openItem({ key: 'plan', label: 'Subscription Plan', icon: 'ribbon-outline', route: '/modules/settings/subscription' })}
          style={({ pressed }) => [
            st.planCard,
            isDark && { backgroundColor: '#252116', borderColor: 'rgba(200, 169, 107, 0.35)' },
            pressed && { opacity: 0.88 },
          ]}
        >
          <View style={[st.planIcon, isDark && { backgroundColor: 'rgba(200, 169, 107, 0.18)' }]}>
            <Ionicons name="ribbon" size={19} color={isDark ? lux.gold : lux.goldDeep} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T style={[st.planTitle, isDark && { color: lux.gold }]} numberOfLines={1}>
              {Subscription?.PlanName || 'R2K One Plan'}
            </T>
            <T style={[st.planSub, { color: planActive ? (isDark ? '#6EE7B7' : lux.emerald) : (isDark ? '#FDA4AF' : lux.red) }]} numberOfLines={1}>
              {Subscription
                ? `${planActive ? 'Active' : Subscription.Status}${Subscription.EndDate ? ` · Valid until ${String(Subscription.EndDate).slice(0, 10)}` : ''}`
                : 'Workspace subscription'}
            </T>
          </View>
          <Ionicons name="chevron-forward" size={17} color={isDark ? lux.gold : lux.goldDeep} />
        </Pressable>

        {/* Quick Current Preferences Strip */}
        <View style={st.prefRow}>
          <PrefChip icon="cash-outline" label="Currency" value={money} colors={prefColors} isDark={isDark} />
          <PrefChip icon="calendar-outline" label="Date" value={dateFmt} colors={prefColors} isDark={isDark} />
          <PrefChip icon="list-outline" label="Rows" value={String(rowsPerPage)} colors={prefColors} isDark={isDark} />
        </View>

        {/* Organisation Section */}
        <MenuSection title="Organisation" items={ORG_ITEMS} onPress={openItem} colors={prefColors} isDark={isDark} />

        {/* Settings Section */}
        <MenuSection title="Settings" items={settingsItems} onPress={openItem} colors={prefColors} isDark={isDark} />

        {/* Others Section */}
        <MenuSection title="Others" items={OTHER_ITEMS} onPress={openItem} colors={prefColors} isDark={isDark} />

        {/* Sign Out */}
        <Pressable
          onPress={onSignOut}
          disabled={busy}
          style={({ pressed }) => [
            st.signoutBtn,
            isDark && { backgroundColor: prefColors.surface, borderColor: 'rgba(244, 63, 94, 0.35)' },
            pressed && { opacity: 0.85 },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Sign out"
        >
          {busy ? (
            <ActivityIndicator color={isDark ? '#FDA4AF' : lux.red} />
          ) : (
            <View style={st.signoutInner}>
              <Ionicons name="log-out-outline" size={19} color={isDark ? '#FDA4AF' : lux.red} />
              <T style={[st.signoutTxt, isDark && { color: '#FDA4AF' }]}>Sign out</T>
            </View>
          )}
        </Pressable>

        <T style={[st.copy, { color: prefColors.inkMuted }]}>R2K One · Rishika 2K Enterprises · v1.0.0</T>
      </ScrollView>
    </View>
  );
}

function MenuSection({
  title, items, onPress, colors, isDark,
}: {
  title: string; items: MenuItem[]; onPress: (it: MenuItem) => void; colors: AppPalette; isDark: boolean;
}) {
  return (
    <View style={st.sectionWrap}>
      <T style={[st.secTitle, { color: colors.inkMuted }]}>{title}</T>
      <View style={[st.listCard, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}>
        {items.map((item, idx) => (
          <Pressable
            key={item.key}
            onPress={() => onPress(item)}
            style={({ pressed }) => [
              st.row,
              idx > 0 && [st.rowDivided, { borderTopColor: colors.line }],
              pressed && { backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#F5F7F5' },
            ]}
            accessibilityRole="button"
            accessibilityLabel={item.label}
          >
            <View style={[st.rowIcon, isDark && { backgroundColor: 'rgba(52,211,153,0.12)' }]}>
              <Ionicons name={item.icon as never} size={18} color={isDark ? '#6EE7B7' : lux.emerald} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T style={[st.rowTitle, { color: colors.ink }]} numberOfLines={1}>{item.label}</T>
              {!!item.sub && <T style={[st.rowSub, { color: colors.inkMuted }]} numberOfLines={1}>{item.sub}</T>}
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.inkMuted} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function PrefChip({
  icon, label, value, colors, isDark,
}: {
  icon: string; label: string; value: string; colors: AppPalette; isDark: boolean;
}) {
  return (
    <View style={[st.prefChip, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}>
      <Ionicons name={icon as never} size={14} color={isDark ? '#6EE7B7' : lux.emerald} />
      <View style={{ minWidth: 0 }}>
        <T style={[st.prefLbl, { color: colors.inkMuted }]}>{label}</T>
        <T style={[st.prefVal, { color: colors.ink }]} numberOfLines={1}>{value}</T>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: lux.canvas },

  heroHeader: {
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
    paddingHorizontal: 18,
    paddingBottom: 20,
    overflow: 'hidden',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(200, 169, 107, 0.30)',
    shadowColor: '#0E2019',
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  heroGlow: {
    position: 'absolute',
    top: -40,
    right: -30,
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: 'rgba(52, 211, 153, 0.14)',
  },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingTop: 12 },
  orgName: { fontFamily: font.serif, fontSize: 27, lineHeight: 31, color: '#FFFFFF', letterSpacing: -0.4 },
  userMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  onlineDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#34D399' },
  userMeta: { fontFamily: font.semi, fontSize: 12, color: lux.gold },
  branchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    maxWidth: '100%',
  },
  branchTxt: { fontFamily: font.med, fontSize: 10.5, color: 'rgba(255, 255, 255, 0.84)' },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: lux.emerald,
    borderWidth: 1.5,
    borderColor: lux.gold,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
  },
  avatarPhotoWrap: {
    backgroundColor: lux.heroTop,
    borderColor: lux.gold,
    padding: 0,
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarTxt: { fontFamily: font.serif, fontSize: 25, color: '#FFFFFF', letterSpacing: 0.4 },

  scroll: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 126, gap: 14 },

  planCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: lux.goldSoft,
    borderWidth: 1,
    borderColor: lux.goldLine,
    ...cardShadow,
  },
  planIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F5E7C3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  planTitle: { fontFamily: font.bold, fontSize: 14, color: lux.goldDeep },
  planSub: { fontFamily: font.med, fontSize: 11.5, marginTop: 2 },

  prefRow: { flexDirection: 'row', gap: 8 },
  prefChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 13,
    backgroundColor: lux.white,
    borderWidth: 1,
    borderColor: lux.line,
  },
  prefLbl: { fontFamily: font.med, fontSize: 9.5, color: lux.inkMuted, textTransform: 'uppercase', letterSpacing: 0.4 },
  prefVal: { fontFamily: font.bold, fontSize: 12.5, color: lux.ink, marginTop: 1 },

  sectionWrap: { gap: 7 },
  secTitle: {
    fontFamily: font.bold,
    fontSize: 11.5,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: lux.inkMuted,
    paddingHorizontal: 4,
  },
  listCard: {
    backgroundColor: lux.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: lux.line,
    overflow: 'hidden',
    ...cardShadow,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowDivided: { borderTopWidth: 1, borderTopColor: '#F0F3F0' },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: lux.sageBand,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowTitle: { fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  rowSub: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted, marginTop: 1 },
  soonPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#F3F4F2',
    borderWidth: 1,
    borderColor: '#E1E6E2',
  },
  soonTxt: { fontFamily: font.semi, fontSize: 9.5, color: lux.inkMuted },

  signoutBtn: {
    height: 50,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#F4CBD5',
    backgroundColor: lux.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  signoutInner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  signoutTxt: { fontFamily: font.bold, fontSize: 14, color: lux.red },

  copy: { textAlign: 'center', color: lux.inkFaint, fontSize: 11, fontFamily: font.med, marginTop: 2 },
});
