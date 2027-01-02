import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, Animated, Easing, StyleSheet,
} from 'react-native';

import { font, lux, luxShadow } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { ModuleHeader } from '@/lib/ModuleUI';
import { usePreferences } from '@/lib/preferences';
import { REPORT_BY_SLUG, REPORT_CATALOG, TOP_8_REPORT_SLUGS } from '@/lib/reportCatalog';
import { T } from '@/lib/T';
import { canViewModule } from '@/lib/useModuleAccess';
import { Ionicons, Pressable, ScrollView, TextInput, View } from '@/lib/ThemeUI';

const cardShadow = luxShadow;

type HubItem = {
  key: string;
  label: string;
  hint?: string;
  icon: string;
  bg: string;
  fg: string;
  route?: string;
};

type LaneTone = {
  fg: string;
  fgDark: string;
  bg: string;
  accent: string;
  icon: string;
  gradLight: [string, string];
  gradDark: [string, string];
  tileBgLight: string;
  tileBgDark: string;
  tileBorderLight: string;
  tileBorderDark: string;
  chipBgLight: string;
  chipBgDark: string;
};

type HubSection = {
  key: string;
  title: string;
  badge?: string;
  /** Sections with the same group sit under one heading, each as its own coloured card */
  group?: string;
  caption?: string;
  tone?: LaneTone;
  items: HubItem[];
};

const SALES: LaneTone = {
  fg: lux.emeraldDeep,
  fgDark: '#6EE7B7',
  bg: lux.sageTint,
  accent: '#1B8A5A',
  icon: 'trending-up-outline',
  gradLight: ['#E4F3EB', '#F6FBF8'],
  gradDark: ['#132E23', '#16221D'],
  tileBgLight: '#F4FAF6',
  tileBgDark: '#1A2D25',
  tileBorderLight: '#D8EBE0',
  tileBorderDark: '#264336',
  chipBgLight: '#DCF0E5',
  chipBgDark: '#214032',
};

const PURCHASES: LaneTone = {
  fg: lux.violet,
  fgDark: '#C4B5FD',
  bg: lux.violetTint,
  accent: '#7C3AED',
  icon: 'bag-handle-outline',
  gradLight: ['#EFEAFE', '#FAF8FF'],
  gradDark: ['#23193D', '#181D24'],
  tileBgLight: '#F8F5FE',
  tileBgDark: '#221C35',
  tileBorderLight: '#E5DCFA',
  tileBorderDark: '#362B54',
  chipBgLight: '#EAE1FD',
  chipBgDark: '#31264D',
};

const MONEY: LaneTone = {
  fg: lux.amber,
  fgDark: '#FCD34D',
  bg: lux.amberTint,
  accent: '#D97706',
  icon: 'wallet-outline',
  gradLight: ['#FCF1DB', '#FFFCF5'],
  gradDark: ['#302411', '#1A211E'],
  tileBgLight: '#FDF8EE',
  tileBgDark: '#2B2214',
  tileBorderLight: '#F1DFBA',
  tileBorderDark: '#47361C',
  chipBgLight: '#F9E8C4',
  chipBgDark: '#3D2E16',
};

const tile = (
  tone: LaneTone,
  key: string,
  label: string,
  icon: string,
  route: string,
  hint?: string,
): HubItem => ({ key, label, icon, route, hint, fg: tone.fg, bg: tone.bg });

const SECTIONS: HubSection[] = [
  {
    key: 'create',
    title: 'Quick Create',
    items: [
      { key: 'new-invoice', label: 'New Invoice', icon: 'add-circle-outline', bg: lux.sageTint, fg: lux.emerald, route: '/modules/invoices/new' },
      { key: 'new-quote', label: 'Quotation', icon: 'document-text-outline', bg: lux.amberTint, fg: lux.amber, route: '/modules/quotations/new' },
      { key: 'new-purchase', label: 'Purchase', icon: 'cart-outline', bg: lux.slateTint, fg: lux.slate, route: '/modules/purchase/new' },
      { key: 'new-expense', label: 'Expense', icon: 'wallet-outline', bg: lux.redTint, fg: lux.red, route: '/modules/expenses/new' },
    ],
  },
  {
    key: 'sales',
    title: 'Sales',
    caption: 'Quote to invoice',
    group: 'Transactions',
    tone: SALES,
    items: [
      tile(SALES, 'invoices', 'Invoices', 'receipt-outline', '/modules/invoices', 'Bills'),
      tile(SALES, 'quotations', 'Quotations', 'clipboard-outline', '/modules/quotations', 'Estimates'),
      tile(SALES, 'sales-orders', 'Sales Orders', 'bag-check-outline', '/modules/sales-orders', 'Confirmed'),
      tile(SALES, 'proforma', 'Proforma', 'reader-outline', '/modules/proforma', 'Draft'),
      tile(SALES, 'dc', 'Delivery Challan', 'car-outline', '/modules/delivery-challan', 'Dispatch'),
      tile(SALES, 'sales-return', 'Sales Return', 'return-down-back-outline', '/modules/sales-return', 'Credits'),
    ],
  },
  {
    key: 'purchases',
    title: 'Purchases',
    caption: 'Order to return',
    group: 'Transactions',
    tone: PURCHASES,
    items: [
      tile(PURCHASES, 'purchase-orders', 'Purchase Orders', 'basket-outline', '/modules/purchase-orders', 'Ordered'),
      tile(PURCHASES, 'purchase', 'Purchase', 'cart-outline', '/modules/purchase', 'Bills'),
      tile(PURCHASES, 'purchase-return', 'Purchase Return', 'return-up-back-outline', '/modules/purchase-return', 'Debits'),
    ],
  },
  {
    key: 'money',
    title: 'Money',
    caption: 'Paid & received',
    group: 'Transactions',
    tone: MONEY,
    items: [
      tile(MONEY, 'payments', 'Payments', 'card-outline', '/modules/payments', 'In & Out'),
      tile(MONEY, 'expenses', 'Expenses', 'trending-down-outline', '/modules/expenses', 'Spends'),
      tile(MONEY, 'indirect-income', 'Other Income', 'cash-outline', '/modules/indirect-income', 'Extra'),
    ],
  },
  {
    key: 'masters',
    title: 'Masters & Inventory',
    items: [
      { key: 'products', label: 'Products', icon: 'pricetag-outline', bg: lux.amberTint, fg: lux.amber, route: '/modules/products' },
      { key: 'inventory', label: 'Inventory', icon: 'cube-outline', bg: lux.sageTint, fg: lux.emeraldDeep, route: '/modules/inventory' },
      { key: 'moves', label: 'Stock\nMoves', icon: 'swap-vertical-outline', bg: lux.slateTint, fg: lux.slate, route: '/modules/moves' },
      { key: 'customers', label: 'Customers', icon: 'people-outline', bg: lux.tealTint, fg: lux.teal, route: '/modules/customers' },
      { key: 'vendors', label: 'Vendors', icon: 'storefront-outline', bg: lux.violetTint, fg: lux.violet, route: '/modules/vendors' },
      { key: 'pricelists', label: 'Purchase\nPrice Lists', icon: 'pricetags-outline', bg: lux.sageTint, fg: lux.emeraldDeep, route: '/modules/pricelists' },
    ],
  },
  {
    key: 'accounting',
    title: 'Accounting',
    items: [
      { key: 'coa', label: 'Chart of\nAccts', icon: 'list-outline', bg: lux.sageTint, fg: lux.emeraldDeep, route: '/modules/accounting/coa' },
      { key: 'journals', label: 'Journals', icon: 'swap-horizontal-outline', bg: lux.slateTint, fg: lux.slate, route: '/modules/accounting/journals' },
      { key: 'acc-tb', label: 'Trial\nBalance', icon: 'git-compare-outline', bg: lux.tealTint, fg: lux.teal, route: '/modules/reports/trial-balance' },
      { key: 'acc-bs', label: 'Balance\nSheet', icon: 'scale-outline', bg: lux.violetTint, fg: lux.violet, route: '/modules/reports/balance-sheet' },
      { key: 'acc-pnl', label: 'Profit &\nLoss', icon: 'analytics-outline', bg: lux.sageTint, fg: lux.emerald, route: '/modules/reports/pnl' },
      { key: 'acc-cb', label: 'Cash &\nBank', icon: 'business-outline', bg: lux.amberTint, fg: lux.amber, route: '/modules/reports/cashbank' },
      { key: 'acc-ar', label: 'Cust.\nDue', icon: 'arrow-down-circle-outline', bg: lux.tealTint, fg: lux.teal, route: '/modules/reports/customer-outstanding' },
      { key: 'acc-ap', label: 'Vendor\nDue', icon: 'arrow-up-circle-outline', bg: lux.redTint, fg: lux.red, route: '/modules/reports/supplier-outstanding' },
    ],
  },
  {
    key: 'reports',
    title: 'Reports',
    items: TOP_8_REPORT_SLUGS.map((slug) => {
      const r = REPORT_BY_SLUG[slug];
      return {
        key: r.slug,
        label: r.shortTitle,
        icon: r.icon,
        bg: r.bg,
        fg: r.fg,
        route: r.route ?? `/modules/reports/${r.slug}`,
      };
    }),
  },
  {
    key: 'tools',
    title: 'Operations & Tools',
    items: [
      { key: 'packing-lists', label: 'Packing\nLists', icon: 'cube-outline', bg: lux.tealTint, fg: lux.teal, route: '/modules/packing-lists' },
      { key: 'cost-centers', label: 'Cost\nCenters', icon: 'pie-chart-outline', bg: lux.amberTint, fg: lux.amber, route: '/modules/cost-centers' },
      { key: 'todos', label: 'Tasks &\nTodos', icon: 'checkbox-outline', bg: lux.sageTint, fg: lux.emerald, route: '/modules/todos' },
      { key: 'notifications', label: 'Alerts', icon: 'notifications-outline', bg: lux.redTint, fg: lux.red, route: '/modules/notifications' },
    ],
  },
];

/* Map hub tile key -> CI3 ControllerName/UrlPath hints checked against session.RoleSubMenus */
const HUB_PERM_KEYS: Record<string, string[]> = {
  inventory: ['inventory'],
  'new-invoice': ['invoices', 'sales'],
  'new-quote': ['quotations', 'quotes'],
  'new-purchase': ['purchase'],
  'new-expense': ['expenses'],
  invoices: ['invoices', 'sales'],
  purchase: ['purchase'],
  dc: ['deliverychallan', 'challan'],
  'sales-return': ['salesreturn'],
  expenses: ['expenses'],
  quotations: ['quotations', 'quotes'],
  'sales-orders': ['salesorders', 'salesorder'],
  'purchase-orders': ['purchaseorders', 'purchaseorder'],
  proforma: ['proforma'],
  'purchase-return': ['purchasereturn'],
  payments: ['payments'],
  'indirect-income': ['indirectincome', 'otherincome'],
  products: ['products', 'inventory'],
  moves: ['stockmovements', 'inventory', 'products', 'moves'],
  customers: ['customers'],
  vendors: ['vendors'],
  pricelists: ['pricelists', 'purchasepricelist'],
  coa: ['chartofaccounts', 'accounting', 'coa'],
  journals: ['journals', 'accounting'],
  'acc-tb': ['reports', 'trialbalance', 'accounting'],
  'acc-bs': ['reports', 'balancesheet', 'accounting'],
  'acc-pnl': ['reports', 'profitloss', 'pnl', 'accounting'],
  'acc-cb': ['reports', 'cashbank', 'accounting'],
  'acc-ar': ['reports', 'outstanding', 'customers'],
  'acc-ap': ['reports', 'outstanding', 'vendors'],
};

export default function Hub() {
  const { session } = useAuth();
  const { isDark } = usePreferences();
  const [query, setQuery] = useState('');
  const secAnims = useRef(SECTIONS.map(() => new Animated.Value(1))).current;

  useFocusEffect(
    useCallback(() => {
      secAnims.forEach((v) => v.setValue(0));
      Animated.stagger(
        48,
        secAnims.map((val) =>
          Animated.timing(val, {
            toValue: 1,
            duration: 280,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ),
      ).start();
    }, [secAnims]),
  );

  const allowedSections = useMemo(() => {
    return SECTIONS
      .map((sec) => ({
        ...sec,
        items: sec.items.filter((it) => {
          if (sec.key === 'reports') return canViewModule(session, ['reports', it.key]);
          const keys = HUB_PERM_KEYS[it.key];
          return keys ? canViewModule(session, keys) : true;
        }),
      }))
      .filter((sec) => sec.items.length > 0);
  }, [session]);

  const filteredSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allowedSections;
    return allowedSections
      .map((sec) => ({
        ...sec,
        items: sec.items.filter((it) => it.label.replace(/\n/g, ' ').toLowerCase().includes(q)),
      }))
      .filter((sec) => sec.items.length > 0);
  }, [query, allowedSections]);

  const liveCount = useMemo(
    () => allowedSections.reduce((acc, s) => acc + s.items.filter((i) => !!i.route).length, 0),
    [allowedSections],
  );

  const onPressItem = (item: HubItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (item.route) {
      router.push(item.route as any);
      return;
    }
    const cleanName = item.label.replace(/\n/g, ' ');
    Alert.alert(cleanName, `${cleanName} is coming soon in the mobile app. You can access it anytime on the web ERP.`);
  };

  return (
    <View style={st.root}>
      <ModuleHeader
        title="Menus"
        subtitle={`${liveCount} active modules  ·  Max 2 taps`}
        showBack={false}
        badgeIcon="business-outline"
        onBadgePress={() => router.navigate('/me' as any)}
        badgeAccessibilityLabel="Open Organisation & Account"
      />

      {/* Search bar */}
      <View style={st.searchWrap}>
        <View style={st.search}>
          <Ionicons name="search-outline" size={17} color={lux.inkMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Find any module (invoices, stocks, customers…)"
            placeholderTextColor={lux.inkFaint}
            style={st.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {!!query && (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={17} color={lux.inkFaint} />
            </Pressable>
          )}
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={st.scroll}
      >
        {filteredSections.map((sec, secIdx) => {
          const animIdx = Math.min(secIdx, secAnims.length - 1);
          const anim = secAnims[animIdx];
          const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [14, 0] });
          const secScale = anim.interpolate({ inputRange: [0, 1], outputRange: [0.975, 1] });
          const inGroup = !!sec.group && filteredSections[secIdx - 1]?.group === sec.group;
          return (
          <Animated.View
            key={sec.key}
            style={[
              st.sectionWrap,
              inGroup && st.sectionInGroup,
              {
                opacity: anim,
                transform: [{ translateY }, { scale: secScale }],
              },
            ]}
          >
            {!inGroup && (
              <View style={st.secHead}>
                <T style={st.secTitle}>{sec.group ?? sec.title}</T>
                {sec.key === 'create' && (
                  <T style={st.secHint}>1-tap create</T>
                )}
              </View>
            )}

            {sec.tone ? (
              <View style={[st.laneCard, { borderColor: isDark ? sec.tone.tileBorderDark : sec.tone.tileBorderLight }]}>
                <LinearGradient
                  colors={isDark ? sec.tone.gradDark : sec.tone.gradLight}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0.4 }}
                  style={[
                    st.laneHead,
                    { borderBottomWidth: 1, borderBottomColor: isDark ? sec.tone.tileBorderDark : sec.tone.tileBorderLight },
                  ]}
                >
                  <View style={[st.laneRail, { backgroundColor: isDark ? sec.tone.fgDark : sec.tone.accent }]} />
                  <View
                    style={[
                      st.laneIconBadge,
                      {
                        backgroundColor: isDark ? sec.tone.chipBgDark : sec.tone.chipBgLight,
                        borderColor: isDark ? sec.tone.tileBorderDark : sec.tone.tileBorderLight,
                      },
                    ]}
                  >
                    <Ionicons
                      name={sec.tone.icon as never}
                      size={18}
                      color={isDark ? sec.tone.fgDark : sec.tone.accent}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T style={[st.laneTitle, { color: isDark ? '#F3F6F4' : sec.tone.fg }]}>{sec.title}</T>
                    {!!sec.caption && (
                      <T style={[st.laneCaption, { color: isDark ? '#9BB0A5' : lux.inkMuted }]} numberOfLines={1}>
                        {sec.caption}
                      </T>
                    )}
                  </View>
                  <View
                    style={[
                      st.laneCountPill,
                      {
                        backgroundColor: isDark ? sec.tone.chipBgDark : '#FFFFFF',
                        borderColor: isDark ? sec.tone.tileBorderDark : sec.tone.tileBorderLight,
                      },
                    ]}
                  >
                    <T style={[st.laneCountTxt, { color: isDark ? sec.tone.fgDark : sec.tone.accent }]}>
                      {sec.items.length}
                    </T>
                  </View>
                </LinearGradient>

                <View style={st.laneGrid}>
                  {sec.items.map((item) => {
                    const tone = sec.tone!;
                    return (
                      <Pressable
                        key={item.key}
                        onPress={() => onPressItem(item)}
                        style={({ pressed }) => [st.laneTile, pressed && { opacity: 0.78, transform: [{ scale: 0.96 }] }]}
                        accessibilityRole="button"
                        accessibilityLabel={item.label.replace(/\n/g, ' ')}
                      >
                        <View
                          style={[
                            st.laneIconBox,
                            {
                              backgroundColor: isDark ? tone.chipBgDark : tone.chipBgLight,
                              borderColor: isDark ? tone.tileBorderDark : 'rgba(17, 29, 23, 0.05)',
                            },
                          ]}
                        >
                          <Ionicons
                            name={item.icon as never}
                            size={22}
                            color={isDark ? tone.fgDark : tone.accent}
                          />
                        </View>
                        <T
                          style={[st.tileLabel, { color: isDark ? '#F3F6F4' : lux.ink }]}
                          numberOfLines={2}
                        >
                          {item.label}
                        </T>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : (
              <View style={st.gridCard}>
                <View style={st.grid}>
                  {sec.items.map((item) => {
                    const isReady = !!item.route;
                    return (
                      <Pressable
                        key={item.key}
                        onPress={() => onPressItem(item)}
                        style={({ pressed }) => [st.tile, pressed && { opacity: 0.78, transform: [{ scale: 0.96 }] }]}
                        accessibilityRole="button"
                        accessibilityLabel={item.label.replace(/\n/g, ' ')}
                      >
                        <View style={[st.iconBox, { backgroundColor: isReady ? item.bg : '#F3F4F2' }]}>
                          <Ionicons
                            name={item.icon as never}
                            size={22}
                            color={isReady ? item.fg : '#8C9791'}
                          />
                        </View>
                        <T
                          style={[st.tileLabel, !isReady && st.tileLabelMuted]}
                          numberOfLines={2}
                        >
                          {item.label}
                        </T>
                      </Pressable>
                    );
                  })}
                </View>
                {sec.key === 'reports' && !query.trim() && (
                  <View style={st.viewAllRow}>
                    <Pressable
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        router.push('/modules/reports' as any);
                      }}
                      style={({ pressed }) => [st.viewAllBtn, pressed && { opacity: 0.72 }]}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="View all reports"
                    >
                      <T style={st.viewAllTxt}>{`View all (${REPORT_CATALOG.length})`}</T>
                      <Ionicons name="chevron-forward" size={14} color={lux.emeraldDeep} />
                    </Pressable>
                  </View>
                )}
              </View>
            )}
          </Animated.View>
          );
        })}

        {filteredSections.length === 0 && (
          <View style={st.empty}>
            <Ionicons name="search-outline" size={28} color={lux.inkFaint} />
            <T style={st.emptyTxt}>No modules match “{query}”</T>
          </View>
        )}

      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: lux.canvas },

  heroHeader: {
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
    paddingHorizontal: 18,
    paddingBottom: 18,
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
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: 'rgba(52, 211, 153, 0.14)',
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 10 },
  title: { fontFamily: font.serif, fontSize: 31, lineHeight: 35, color: '#FFFFFF', letterSpacing: -0.5 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  metaDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#34D399' },
  metaTxt: { fontFamily: font.med, fontSize: 11.5, color: lux.gold, letterSpacing: 0.2 },
  orgBtn: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: 'rgba(200, 169, 107, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 107, 0.32)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  searchWrap: { paddingHorizontal: 16, marginTop: 12 },
  search: {
    height: 46,
    borderRadius: 14,
    backgroundColor: lux.white,
    borderWidth: 1,
    borderColor: '#E7E3D8',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 13,
    ...cardShadow,
  },
  searchInput: { flex: 1, fontFamily: font.med, fontSize: 13, color: lux.ink, padding: 0, height: '100%' },

  scroll: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 124, gap: 16 },
  sectionWrap: { gap: 8 },
  secHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 },
  secTitle: { fontFamily: font.bold, fontSize: 13, letterSpacing: 0.3, color: lux.inkSoft, textTransform: 'uppercase' },
  secHint: { fontFamily: font.semi, fontSize: 11, color: lux.emerald },

  gridCard: {
    backgroundColor: lux.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: lux.line,
    paddingVertical: 14,
    paddingHorizontal: 6,
    ...cardShadow,
  },
  sectionInGroup: { marginTop: -2 },
  laneCard: {
    backgroundColor: lux.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: lux.line,
    overflow: 'hidden',
    ...cardShadow,
  },
  laneHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  laneRail: {
    width: 3.5,
    height: 30,
    borderRadius: 3,
  },
  laneIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  laneTitle: { fontFamily: font.serif, fontSize: 21, lineHeight: 24, letterSpacing: -0.2 },
  laneCaption: { fontFamily: font.med, fontSize: 10.5, marginTop: 1 },
  laneCountPill: {
    minWidth: 26,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  laneCountTxt: { fontFamily: font.bold, fontSize: 11.5 },
  laneGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  laneTile: {
    width: '33.3333%',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 6,
    gap: 7,
  },
  laneIconBox: {
    width: 50,
    height: 50,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  tile: {
    width: '25%',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 4,
    gap: 7,
  },
  iconBox: {
    width: 48,
    height: 48,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(17, 29, 23, 0.04)',
  },
  tileLabel: {
    fontFamily: font.semi,
    fontSize: 11,
    lineHeight: 14,
    color: lux.ink,
    textAlign: 'center',
  },
  tileLabelMuted: {
    color: lux.inkMuted,
    fontFamily: font.med,
  },
  viewAllRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    borderTopWidth: 1,
    borderTopColor: '#EDF1EE',
    marginTop: 6,
    paddingTop: 10,
    paddingHorizontal: 12,
  },
  viewAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingVertical: 2,
    paddingHorizontal: 6,
  },
  viewAllTxt: {
    fontFamily: font.bold,
    fontSize: 12.5,
    color: lux.emeraldDeep,
  },

  empty: { alignItems: 'center', paddingVertical: 48, gap: 8 },
  emptyTxt: { fontFamily: font.med, fontSize: 13.5, color: lux.inkMuted },
});
