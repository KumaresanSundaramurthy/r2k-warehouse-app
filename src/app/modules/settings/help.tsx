/**
 * Help & Support screen (`/modules/settings/help`) — module-wise ERP help center
 * matching CI3 `help_drawer.js`, styled like Zoho Books / myBillBook:
 * - Instant search across all module titles, overviews, actions & tips
 * - Quick Support Contact row (prefilled Email Support with session context)
 * - Grouped module-wise Help Guides opening a rich `DetailSheet` (Overview, Actions, Tips, Open Module)
 * - Discreet collapsible App & Session Info footer at the bottom
 */
import * as Haptics from 'expo-haptics';
import { Stack, router } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Linking, StyleSheet } from 'react-native';

import { font, lux, luxShadow } from '@/lib/appTheme';
import { getLoginConfig } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { DetailInfoRow, DetailSection, DetailSheet } from '@/lib/DetailSheet';
import { HELP_GROUPS, HELP_GUIDES, type HelpGuide } from '@/lib/helpCatalog';
import { ModuleEmptyState, ModuleHeader, SearchFilterRow, moduleStyles as ms } from '@/lib/ModuleUI';
import { SupportTicketsView } from '@/lib/SupportTicketsView';
import { T } from '@/lib/T';
import { Ionicons, Pressable, ScrollView, View } from '@/lib/ThemeUI';

const GROUP_TONE: Record<string, { bg: string; fg: string }> = {
  'Getting Started': { bg: lux.sageTint, fg: lux.emerald },
  Sales: { bg: lux.emeraldTint, fg: lux.emeraldDeep },
  Purchases: { bg: lux.violetTint, fg: lux.violet },
  Money: { bg: lux.amberTint, fg: lux.amber },
  'Masters & Inventory': { bg: lux.tealTint, fg: lux.teal },
  'Accounting & Reports': { bg: lux.slateTint, fg: lux.slate },
  'Operations & Settings': { bg: lux.surfaceSoft, fg: lux.inkSoft },
};

export default function HelpSettings() {
  const { session } = useAuth();
  const [tab, setTab] = useState<'guides' | 'tickets'>('guides');
  const [createTick, setCreateTick] = useState(0);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState<HelpGuide | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  const [supportEmail, setSupportEmail] = useState('');

  useEffect(() => {
    getLoginConfig().then((c) => setSupportEmail(c.supportEmail)).catch(() => {});
  }, []);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    return HELP_GROUPS.map((g) => ({
      group: g,
      items: HELP_GUIDES.filter((h) => {
        if (h.group !== g) return false;
        if (!q) return true;
        return (
          h.title.toLowerCase().includes(q)
          || h.overview.toLowerCase().includes(q)
          || h.group.toLowerCase().includes(q)
          || h.actions.some((a) => a.toLowerCase().includes(q))
          || h.tips.some((t) => t.toLowerCase().includes(q))
        );
      }),
    })).filter((g) => g.items.length > 0);
  }, [query]);

  const openEmailSupport = (subject = 'R2K One Support Request') => {
    const body = [
      'Hi R2K Support Team,',
      '',
      'Please help with:',
      '',
      '--- Session Info ---',
      `Organisation: ${session?.Org.OrgName ?? '-'}`,
      `Branch: ${session?.Org.BranchName ?? '-'}`,
      `User: ${session?.User.FullName || session?.User.UserName || '-'}`,
      'App: R2K One Mobile v1.0.0',
    ].join('\n');
    const url = `mailto:${supportEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    Linking.openURL(url).catch(() => {});
  };

  const openGuide = (g: HelpGuide) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setActive(g);
  };

  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <ModuleHeader
        title="Help & Support"
        subtitle={tab === 'guides' ? `${HELP_GUIDES.length} module guides  ·  Quick answers` : 'Raise & track support tickets'}
        backFallback="/me"
        actionLabel={tab === 'tickets' ? 'New' : undefined}
        actionIcon={tab === 'tickets' ? 'add' : undefined}
        onAction={tab === 'tickets' ? () => setCreateTick((n) => n + 1) : undefined}
        badgeIcon={tab === 'guides' ? 'help-circle-outline' : undefined}
      />

      {/* Help Guides | My Tickets Tab Switcher */}
      <View style={st.tabWrap}>
        <View style={st.tabBar}>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setTab('guides');
            }}
            style={[st.tabBtn, tab === 'guides' && st.tabBtnOn]}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'guides' }}
          >
            <Ionicons name="book-outline" size={15} color={tab === 'guides' ? '#FFFFFF' : lux.inkSoft} />
            <T style={[st.tabTxt, tab === 'guides' && st.tabTxtOn]}>Help Guides</T>
          </Pressable>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setTab('tickets');
            }}
            style={[st.tabBtn, tab === 'tickets' && st.tabBtnOn]}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'tickets' }}
          >
            <Ionicons name="ticket-outline" size={15} color={tab === 'tickets' ? '#FFFFFF' : lux.inkSoft} />
            <T style={[st.tabTxt, tab === 'tickets' && st.tabTxtOn]}>My Tickets</T>
          </Pressable>
        </View>
      </View>

      {tab === 'tickets' ? (
        <SupportTicketsView
          session={session}
          createTick={createTick}
          onEmailSupport={openEmailSupport}
        />
      ) : (
        <>
          <View style={ms.pad}>
            <SearchFilterRow
              value={query}
              onChangeText={setQuery}
              placeholder="Search help (invoice, GST, stock, drive…)"
              accessibilityLabel="Search help guides"
            />
          </View>

          <ScrollView contentContainerStyle={st.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {/* Compact Support Banner */}
        {!query.trim() && (
          <View style={st.supportCard}>
            <View style={st.supportIcon}>
              <Ionicons name="headset-outline" size={22} color={lux.emeraldDeep} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T style={st.supportTitle}>Need live assistance?</T>
              <T style={st.supportSub}>Email our team with your workspace details prefilled.</T>
            </View>
            <Pressable onPress={() => openEmailSupport()} style={st.emailBtn} accessibilityRole="button">
              <Ionicons name="mail-outline" size={16} color="#FFFFFF" />
              <T style={st.emailTxt}>Email</T>
            </Pressable>
          </View>
        )}

        {/* Module-wise Help Guides */}
        {grouped.map((sec) => {
          const tone = GROUP_TONE[sec.group] ?? { bg: lux.sageTint, fg: lux.emerald };
          return (
            <View key={sec.group} style={st.group}>
              <View style={st.gHead}>
                <T style={st.overline}>{sec.group.toUpperCase()}</T>
                <T style={st.gCount}>{sec.items.length}</T>
              </View>
              <View style={st.listCard}>
                {sec.items.map((item, idx) => (
                  <Pressable
                    key={item.key}
                    onPress={() => openGuide(item)}
                    style={({ pressed }) => [
                      st.row,
                      idx > 0 && st.divider,
                      pressed && { opacity: 0.78 },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.title} help guide`}
                  >
                    <View style={[st.iconBox, { backgroundColor: tone.bg }]}>
                      <Ionicons name={item.icon as never} size={18} color={tone.fg} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                      <T style={st.rowTitle} numberOfLines={1}>{item.title}</T>
                      <T style={st.rowSub} numberOfLines={1}>{item.overview}</T>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={lux.inkFaint} />
                  </Pressable>
                ))}
              </View>
            </View>
          );
        })}

        {grouped.length === 0 && (
          <ModuleEmptyState
            icon="search-outline"
            title="No matching guides"
            subtitle={`No help topic matches “${query}”`}
            actionLabel="Clear search"
            onAction={() => setQuery('')}
          />
        )}

        {/* Collapsible App & Session Info Footer */}
        <View style={st.infoToggleWrap}>
          <Pressable onPress={() => setShowInfo((v) => !v)} style={st.infoToggle}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              <Ionicons name="information-circle-outline" size={16} color={lux.inkMuted} />
              <T style={st.infoToggleTxt}>App &amp; Session Info (v1.0.0)</T>
            </View>
            <Ionicons name={showInfo ? 'chevron-up' : 'chevron-down'} size={15} color={lux.inkMuted} />
          </Pressable>
          {showInfo && (
            <DetailSection title="DIAGNOSTICS">
              <DetailInfoRow label="App" value="R2K One Mobile" />
              <DetailInfoRow label="Version" value="1.0.0" divided />
              <DetailInfoRow label="Organisation" value={session?.Org.OrgName} divided />
              <DetailInfoRow label="Branch" value={session?.Org.BranchName} divided />
              <DetailInfoRow label="Signed In As" value={session?.User.FullName || session?.User.UserName} divided />
            </DetailSection>
          )}
        </View>
      </ScrollView>
        </>
      )}

      {/* Module Help Detail Overlay */}
      <DetailSheet
        visible={!!active}
        title={active?.title ?? 'Help'}
        subtitle={active?.group}
        icon={active?.icon ?? 'help-circle-outline'}
        onClose={() => setActive(null)}
        footer={active ? (
          <View style={st.sheetFoot}>
            <Pressable
              onPress={() => {
                const title = active.title;
                openEmailSupport(`Help needed: ${title}`);
              }}
              style={st.footSecBtn}
            >
              <Ionicons name="mail-outline" size={16} color={lux.emeraldDeep} />
              <T style={st.footSecTxt}>Ask Support</T>
            </Pressable>
            <Pressable
              onPress={() => {
                const r = active.route;
                setActive(null);
                router.push(r as any);
              }}
              style={st.footPriBtn}
            >
              <T style={st.footPriTxt} numberOfLines={1}>Open {active.title}</T>
              <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
            </Pressable>
          </View>
        ) : undefined}
      >
        {active && (
          <View style={{ gap: 14 }}>
            <DetailSection title="OVERVIEW">
              <T style={st.overviewTxt}>{active.overview}</T>
            </DetailSection>

            {active.actions.length > 0 && (
              <DetailSection title="WHAT YOU CAN DO" rightBadge={String(active.actions.length)}>
                <View style={{ gap: 8 }}>
                  {active.actions.map((a, i) => (
                    <View key={i} style={st.bulletRow}>
                      <Ionicons name="checkmark-circle" size={16} color={lux.emerald} style={{ marginTop: 1 }} />
                      <T style={st.bulletTxt}>{a}</T>
                    </View>
                  ))}
                </View>
              </DetailSection>
            )}

            {active.tips.length > 0 && (
              <DetailSection title="PRO TIPS" rightBadge={String(active.tips.length)}>
                <View style={{ gap: 8 }}>
                  {active.tips.map((tip, i) => (
                    <View key={i} style={st.tipCard}>
                      <Ionicons name="bulb-outline" size={16} color={lux.amber} style={{ marginTop: 1 }} />
                      <T style={st.tipTxt}>{tip}</T>
                    </View>
                  ))}
                </View>
              </DetailSection>
            )}
          </View>
        )}
      </DetailSheet>
    </View>
  );
}

const st = StyleSheet.create({
  tabWrap: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6 },
  tabBar: {
    flexDirection: 'row', gap: 6, padding: 4, borderRadius: 14,
    backgroundColor: lux.white, borderWidth: 1, borderColor: lux.line, ...luxShadow,
  },
  tabBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    height: 38, borderRadius: 10,
  },
  tabBtnOn: { backgroundColor: lux.emerald },
  tabTxt: { fontFamily: font.bold, fontSize: 12.5, color: lux.inkSoft },
  tabTxtOn: { color: '#FFFFFF' },

  scroll: { padding: 16, paddingBottom: 120, gap: 14 },

  supportCard: {
    flexDirection: 'row', alignItems: 'center', gap: 11, padding: 13,
    backgroundColor: lux.white, borderRadius: 16, borderWidth: 1, borderColor: lux.line, ...luxShadow,
  },
  supportIcon: {
    width: 42, height: 42, borderRadius: 13, backgroundColor: lux.sageTint,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  supportTitle: { fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  supportSub: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted, marginTop: 1 },
  emailBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 13, height: 36, borderRadius: 11, backgroundColor: lux.emerald,
  },
  emailTxt: { fontFamily: font.bold, fontSize: 12.5, color: '#FFFFFF' },

  group: { gap: 7 },
  gHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 },
  overline: { fontFamily: font.bold, fontSize: 10.5, letterSpacing: 0.9, color: lux.inkMuted },
  gCount: { fontFamily: font.bold, fontSize: 10.5, color: lux.emerald },
  listCard: {
    backgroundColor: lux.white, borderRadius: 17, borderWidth: 1, borderColor: lux.line,
    overflow: 'hidden', ...luxShadow,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 11, paddingHorizontal: 12 },
  divider: { borderTopWidth: 1, borderTopColor: '#EDF1EE' },
  iconBox: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  rowTitle: { fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  rowSub: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted },

  infoToggleWrap: { gap: 8, marginTop: 4 },
  infoToggle: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 13, paddingVertical: 11, borderRadius: 13,
    backgroundColor: lux.white, borderWidth: 1, borderColor: lux.line,
  },
  infoToggleTxt: { fontFamily: font.semi, fontSize: 12, color: lux.inkMuted },

  overviewTxt: { fontFamily: font.med, fontSize: 13, lineHeight: 19, color: lux.inkSoft },
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  bulletTxt: { flex: 1, fontFamily: font.med, fontSize: 12.5, lineHeight: 18, color: lux.ink },
  tipCard: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 10, borderRadius: 11,
    backgroundColor: lux.amberTint, borderWidth: 1, borderColor: '#F2DDA8',
  },
  tipTxt: { flex: 1, fontFamily: font.med, fontSize: 12, lineHeight: 17, color: lux.inkSoft },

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
