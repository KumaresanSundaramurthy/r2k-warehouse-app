import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Platform, RefreshControl, StyleSheet } from 'react-native';

import {
  getKpis, getOrganisationDetails, getPendingCounts, getRecentTransactions, getStats,
  type Kpis, type RecentTx,
} from '@/lib/api';
import { fmtMoney, fmtNum, font, greeting, lux as baseLux, luxShadow } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { ProcessingOverlay } from '@/lib/BrandLoader';
import { type AppPalette, usePreferences } from '@/lib/preferences';
import { T } from '@/lib/T';
import { Ionicons, KEEP_WHITE, Pressable, SafeAreaView, ScrollView, View } from '@/lib/ThemeUI';
import { Pill, Reveal, Skeleton, Tap } from '@/lib/ui';
import { canViewModule } from '@/lib/useModuleAccess';

/* Inherit shared quiet-luxury tokens from appTheme.ts */
const lux = {
  ...baseLux,
  ink: baseLux.inkDark,
  line: baseLux.lineWarm,
};

const cardShadow = luxShadow;

const heroShadow = Platform.select({
  default: {
    shadowColor: '#0E2019',
    shadowOpacity: 0.22,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  android: { elevation: 8 },
}) as object;

const DOC_TONE: Record<string, { bg: string; fg: string }> = {
  Closed: { bg: lux.greenTint, fg: lux.green },
  Open: { bg: lux.amberTint, fg: lux.amber },
  Draft: { bg: lux.surfaceSoft, fg: lux.inkMuted },
  Cancelled: { bg: lux.redTint, fg: lux.red },
  Returned: { bg: lux.slateTint, fg: lux.slate },
  credit_note: { bg: lux.tealTint, fg: lux.teal },
};

const TX_ICON: Record<string, { name: string; bg: string; fg: string }> = {
  Invoice: { name: 'receipt-outline', bg: lux.emeraldTint, fg: lux.emerald },
  Sales: { name: 'receipt-outline', bg: lux.emeraldTint, fg: lux.emerald },
  Purchase: { name: 'cart-outline', bg: lux.slateTint, fg: lux.slate },
  Payment: { name: 'wallet-outline', bg: lux.greenTint, fg: lux.green },
  Receipt: { name: 'wallet-outline', bg: lux.greenTint, fg: lux.green },
  Expense: { name: 'trending-down-outline', bg: lux.redTint, fg: lux.red },
};

export default function Dashboard() {
  const { session } = useAuth();
  const { colors: prefColors, isDark } = usePreferences();
  const [kpis, setKpis] = useState<Kpis | null>(null);
  const [pending, setPending] = useState<Record<string, number> | null>(null);
  const [recent, setRecent] = useState<RecentTx[] | null>(null);
  const [stock, setStock] = useState<Record<string, number> | null>(null);
  const [orgLogo, setOrgLogo] = useState('');
  const [logoFailed, setLogoFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!session) return;
    if (!silent) setRefreshing(true);
    try {
      const [k, p, r, s, orgRes] = await Promise.all([
        getKpis(session).catch(() => null),
        getPendingCounts(session).catch(() => ({})),
        getRecentTransactions(session).catch(() => []),
        getStats(session).catch(() => ({})),
        getOrganisationDetails(session).catch(() => null),
      ]);
      if (k) setKpis(k);
      if (p) setPending(p);
      if (r) setRecent(r);
      if (s) setStock(s);
      const rawLogo = String(orgRes?.org?.Logo ?? '').trim();
      if (rawLogo && /^https?:\/\//i.test(rawLogo)) {
        setOrgLogo(rawLogo);
        setLogoFailed(false);
      } else {
        setOrgLogo('');
      }
    } finally {
      setRefreshing(false);
    }
  }, [session]);

  useFocusEffect(useCallback(() => {
    load();
  }, [load]));

  const first = (session?.User.FullName || session?.User.UserName || 'there').split(' ')[0];
  const orgInitial = ((session?.Org.OrgName || first || 'R').trim()[0] || 'R').toUpperCase();
  const showOrgLogo = !!orgLogo && !logoFailed;
  const dateStr = new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

  const todaySalesTotal = Number(kpis?.TodaySales.total ?? 0);
  const todaySalesCount = Number(kpis?.TodaySales.count ?? 0);
  const avgBill = todaySalesCount > 0 ? todaySalesTotal / todaySalesCount : 0;

  const m = kpis?.MonthlyComparison;
  const thisMonth = Number(m?.this_month ?? 0);
  const lastMonth = Number(m?.last_month ?? 0);
  const monthDiff = thisMonth - lastMonth;
  const trend = m && lastMonth > 0 ? (monthDiff / lastMonth) * 100 : null;
  const monthMax = Math.max(1, thisMonth, lastMonth);
  const thisMonthPct = Math.round((thisMonth / monthMax) * 100);
  const lastMonthPct = Math.round((lastMonth / monthMax) * 100);

  const receivable = Number(kpis?.TotalReceivable.total ?? 0);
  const payable = Number(kpis?.TotalPayable.total ?? 0);
  const netBalance = receivable - payable;
  const cashFlowSum = Math.max(1, receivable + payable);
  const collectShare = receivable + payable > 0 ? Math.round((receivable / cashFlowSum) * 100) : 50;
  const pendingTotal = pending
    ? Object.values(pending).reduce((sum, v) => sum + (Number(v) || 0), 0)
    : null;
  const lowStockCount = stock ? Number(stock.lowStockCount ?? 0) : null;

  const iconBg = (lightBg: string) => (isDark ? 'rgba(255,255,255,0.08)' : lightBg);
  const accentGreen = isDark ? '#6EE7B7' : lux.emerald;
  const accentAmber = isDark ? '#FBBF24' : lux.amber;
  const accentRed = isDark ? '#FDA4AF' : lux.red;
  const hasLoaded = kpis !== null || recent !== null;
  const skelBg = isDark ? 'rgba(255,255,255,0.10)' : '#E8E4DA';
  const heroSkelBg = 'rgba(255,255,255,0.14)';

  return (
    <View style={[st.root, { backgroundColor: prefColors.canvas }]}>
      <SafeAreaView edges={['top']} style={st.safe}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={st.scroll}
          refreshControl={
            <RefreshControl
              refreshing={false}
              onRefresh={() => load()}
              tintColor="transparent"
              colors={['transparent']}
              progressViewOffset={-100}
            />
          }
        >
          {/* Editorial Header */}
          <Reveal>
            <View style={st.head}>
              <View style={st.headLeft}>
                <T style={[st.hello, isDark && { color: lux.gold }]}>{greeting()},</T>
                <T style={[st.name, { color: prefColors.ink }]} numberOfLines={1}>{first}.</T>
                <View style={st.metaRow}>
                  <View style={[st.metaDot, isDark && { backgroundColor: accentGreen }]} />
                  <T style={[st.date, { color: prefColors.inkMuted }]} numberOfLines={1}>
                    {dateStr}{session?.Org.OrgName ? `  ·  ${session.Org.OrgName}` : ''}
                  </T>
                </View>
              </View>
              <Tap
                onPress={() => router.push('/me')}
                haptic={false}
                style={showOrgLogo ? { ...st.avatar, ...st.avatarLogoWrap } : st.avatar}
                label="Open account"
              >
                {showOrgLogo ? (
                  <Image
                    source={{ uri: orgLogo }}
                    style={st.avatarImg}
                    resizeMode="contain"
                    onError={() => setLogoFailed(true)}
                  />
                ) : (
                  <T style={st.avatarTxt}>{orgInitial}</T>
                )}
              </Tap>
            </View>
          </Reveal>

          {/* Hero Card — Clear Today's Sales + Monthly Performance */}
          <Reveal delay={70} style={st.heroWrap}>
            <LinearGradient
              colors={[lux.heroTop, lux.heroMid, lux.heroBot]}
              locations={[0, 0.55, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={st.hero}
            >
              <View style={st.heroGlow} pointerEvents="none" />

              <View style={st.heroTop}>
                <View style={st.heroTitleCol}>
                  <View style={st.heroEyebrowRow}>
                    <T style={st.heroLabel}>TODAY&apos;S SALES</T>
                    <View style={st.heroLiveDot} />
                    <T style={st.heroDateChip}>{dateStr}</T>
                  </View>
                  {kpis ? (
                    <>
                      <T style={st.heroValue}>₹{fmtMoney(todaySalesTotal)}</T>
                      <T style={st.heroSubline}>
                        {todaySalesCount > 0
                          ? `Avg. bill ₹${fmtMoney(avgBill)} · from ${todaySalesCount} ${todaySalesCount === 1 ? 'invoice' : 'invoices'} today`
                          : 'No invoices raised yet today'}
                      </T>
                    </>
                  ) : (
                    <View style={{ gap: 8, marginTop: 8 }}>
                      <Skeleton w={175} h={36} r={10} style={{ backgroundColor: heroSkelBg }} />
                      <Skeleton w={200} h={12} r={6} style={{ backgroundColor: 'rgba(255,255,255,0.10)' }} />
                    </View>
                  )}
                </View>

                <Pressable
                  onPress={() => router.push('/modules/invoices' as any)}
                  style={st.heroBillPill}
                  accessibilityRole="button"
                  accessibilityLabel="View invoices"
                >
                  <T style={st.heroBillTxt}>
                    {kpis ? `${todaySalesCount} ${todaySalesCount === 1 ? 'Bill' : 'Bills'}` : 'Bills'}
                  </T>
                  <Ionicons name="chevron-forward" size={12} color="rgba(255,255,255,0.85)" />
                </Pressable>
              </View>

              <View style={st.heroDivider} />

              {/* Crystal-clear Monthly Sales Comparison */}
              <View style={st.monthHeader}>
                <T style={st.monthTitle}>MONTHLY SALES COMPARISON</T>
                {trend !== null ? (
                  <View style={[st.trend, trend >= 0 ? st.trendUp : st.trendDown]}>
                    <Ionicons
                      name={trend >= 0 ? 'trending-up' : 'trending-down'}
                      size={12}
                      color={trend >= 0 ? lux.emeraldBright : '#FDA4AF'}
                    />
                    <T style={[st.trendTxt, { color: trend >= 0 ? lux.emeraldBright : '#FDA4AF' }]}>
                      {trend >= 0 ? `Up ${Math.abs(trend).toFixed(0)}%` : `Down ${Math.abs(trend).toFixed(0)}%`}
                    </T>
                  </View>
                ) : null}
              </View>

              {m ? (
                <View style={st.compareList}>
                  <CompareBar
                    label="This month"
                    value={`₹${fmtMoney(thisMonth)}`}
                    pct={thisMonth > 0 ? Math.max(6, thisMonthPct) : 0}
                    color={lux.emeraldBright}
                  />
                  <CompareBar
                    label="Last month"
                    value={`₹${fmtMoney(lastMonth)}`}
                    pct={lastMonth > 0 ? Math.max(6, lastMonthPct) : 0}
                    color="rgba(255, 255, 255, 0.30)"
                    muted
                  />
                  <T style={st.compareInsight}>
                    {lastMonth === 0 && thisMonth === 0
                      ? 'Sales will be compared here once invoices are recorded.'
                      : monthDiff > 0
                        ? `₹${fmtMoney(monthDiff)} more than last month`
                        : monthDiff < 0
                          ? `₹${fmtMoney(Math.abs(monthDiff))} behind last month`
                          : 'Matching last month’s sales'}
                  </T>
                </View>
              ) : (
                <View style={{ gap: 10 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Skeleton w={68} h={11} r={5} style={{ backgroundColor: 'rgba(255,255,255,0.10)' }} />
                    <Skeleton w="48%" h={8} r={4} style={{ backgroundColor: heroSkelBg }} />
                    <Skeleton w={56} h={11} r={5} style={{ backgroundColor: 'rgba(255,255,255,0.10)' }} />
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Skeleton w={68} h={11} r={5} style={{ backgroundColor: 'rgba(255,255,255,0.10)' }} />
                    <Skeleton w="38%" h={8} r={4} style={{ backgroundColor: heroSkelBg }} />
                    <Skeleton w={56} h={11} r={5} style={{ backgroundColor: 'rgba(255,255,255,0.10)' }} />
                  </View>
                </View>
              )}
            </LinearGradient>
          </Reveal>

          {/* Business Pulse — Cash Flow Cockpit + 3 Tappable Live Cards */}
          <LuxSection
            title="Business pulse"
            action="Reports"
            onAction={() => router.push('/modules/reports' as any)}
            colors={prefColors}
            isDark={isDark}
          />

          <View style={[st.cashCard, { backgroundColor: prefColors.surface, borderColor: prefColors.cardBorder }]}>
            <View style={st.cashRow}>
              <Pressable onPress={() => router.push('/modules/customers' as any)} style={st.cashSide}>
                <View style={st.cashLabelRow}>
                  <View style={[st.cashDot, { backgroundColor: accentGreen }]} />
                  <T style={[st.cashLabel, { color: prefColors.inkSoft }]}>To collect</T>
                </View>
                {kpis ? (
                  <T style={[st.cashAmt, { color: accentGreen }]} numberOfLines={1}>
                    ₹{fmtMoney(receivable)}
                  </T>
                ) : (
                  <Skeleton w={104} h={22} r={7} style={{ backgroundColor: skelBg, marginTop: 4 }} />
                )}
                <T style={[st.cashSub, { color: prefColors.inkMuted }]}>Customers owe you</T>
              </Pressable>

              <View style={[st.cashDividerV, { backgroundColor: prefColors.line }]} />

              <Pressable onPress={() => router.push('/modules/vendors' as any)} style={[st.cashSide, st.cashSideRight]}>
                <View style={st.cashLabelRowRight}>
                  <T style={[st.cashLabel, { color: prefColors.inkSoft }]}>To pay</T>
                  <View style={[st.cashDot, { backgroundColor: accentAmber }]} />
                </View>
                {kpis ? (
                  <T style={[st.cashAmt, { color: accentAmber }]} numberOfLines={1}>
                    ₹{fmtMoney(payable)}
                  </T>
                ) : (
                  <Skeleton w={104} h={22} r={7} style={{ backgroundColor: skelBg, marginTop: 4 }} />
                )}
                <T style={[st.cashSub, { color: prefColors.inkMuted }]}>You owe suppliers</T>
              </Pressable>
            </View>

            {/* Proportional visual split bar */}
            <View style={[st.splitTrack, isDark && { backgroundColor: 'rgba(251,191,36,0.18)' }]}>
              <View style={[st.splitCollect, { width: `${collectShare}%`, backgroundColor: isDark ? '#34D399' : lux.emerald }]} />
              <View style={[st.splitPay, isDark && { backgroundColor: accentAmber }]} />
            </View>

            <View style={st.cashFoot}>
              <View
                style={[
                  st.netPill,
                  netBalance >= 0
                    ? { backgroundColor: isDark ? 'rgba(52,211,153,0.14)' : lux.emeraldTint }
                    : { backgroundColor: isDark ? 'rgba(251,191,36,0.14)' : lux.amberTint },
                ]}
              >
                <Ionicons
                  name={netBalance >= 0 ? 'trending-up-outline' : 'trending-down-outline'}
                  size={13}
                  color={netBalance >= 0 ? accentGreen : accentAmber}
                />
                <T style={[st.netPillTxt, { color: netBalance >= 0 ? accentGreen : accentAmber }]}>
                  {kpis
                    ? netBalance >= 0
                      ? `Net +₹${fmtMoney(netBalance)} in your favour`
                      : `Net ₹${fmtMoney(Math.abs(netBalance))} to settle`
                    : 'Calculating cash position…'}
                </T>
              </View>
            </View>
          </View>

          {/* 3-Column Tappable Mini Pulse */}
          <View style={st.pulseRow}>
            <MiniPulseCard
              label="Today buy"
              icon="cart-outline"
              tint={iconBg(lux.slateTint)}
              fg={isDark ? '#93C5FD' : lux.slate}
              value={kpis ? `₹${fmtMoney(Number(kpis.TodayPurchases.total ?? 0))}` : null}
              sub={kpis ? `${kpis.TodayPurchases.count} bills` : null}
              onPress={() => router.push('/modules/purchase' as any)}
              colors={prefColors}
              skelBg={skelBg}
            />
            <MiniPulseCard
              label="Low stock"
              icon="alert-circle-outline"
              tint={iconBg(lowStockCount && lowStockCount > 0 ? lux.redTint : lux.emeraldTint)}
              fg={lowStockCount && lowStockCount > 0 ? accentRed : accentGreen}
              value={lowStockCount !== null ? fmtNum(lowStockCount) : null}
              sub={lowStockCount !== null ? (lowStockCount > 0 ? 'reorder' : 'all healthy') : null}
              onPress={() => router.push('/modules/products' as any)}
              colors={prefColors}
              skelBg={skelBg}
            />
            <MiniPulseCard
              label="Pending"
              icon="time-outline"
              tint={iconBg(pendingTotal && pendingTotal > 0 ? lux.amberTint : lux.surfaceSoft)}
              fg={pendingTotal && pendingTotal > 0 ? accentAmber : prefColors.inkMuted}
              value={pendingTotal !== null ? fmtNum(pendingTotal) : null}
              sub={pendingTotal !== null ? 'open docs' : null}
              onPress={() => router.push('/modules/invoices' as any)}
              colors={prefColors}
              skelBg={skelBg}
            />
          </View>

          {/* Quick Actions — Full-Width Role-Aware Strip */}
          {(() => {
            const qaItems = [
              { key: 'products', icon: 'pricetag-outline', label: 'Products', tint: iconBg(lux.emeraldTint), fg: accentGreen, perm: ['products', 'inventory'], href: '/modules/products' },
              { key: 'moves', icon: 'swap-vertical-outline', label: 'Moves', tint: iconBg(lux.slateTint), fg: isDark ? '#93C5FD' : lux.slate, perm: ['stockmovements', 'inventory', 'products'], href: '/modules/moves' },
              { key: 'customers', icon: 'people-outline', label: 'Customers', tint: iconBg(lux.tealTint), fg: isDark ? '#5EEAD4' : lux.teal, perm: ['customers'], href: '/modules/customers' },
              { key: 'payments', icon: 'card-outline', label: 'Payments', tint: iconBg(lux.amberTint), fg: accentAmber, perm: ['payments'], href: '/modules/payments' },
            ].filter((q) => canViewModule(session, q.perm));
            if (qaItems.length === 0) return null;
            return (
              <>
                <LuxSection title="Quick actions" colors={prefColors} isDark={isDark} />
                <Reveal delay={90}>
                  <View style={st.actions}>
                    {qaItems.map((q) => (
                      <QuickAction
                        key={q.key}
                        icon={q.icon}
                        label={q.label}
                        tint={q.tint}
                        fg={q.fg}
                        onPress={() => router.push(q.href as any)}
                        colors={prefColors}
                      />
                    ))}
                  </View>
                </Reveal>
              </>
            );
          })()}

          {/* Recent Transactions */}
          <LuxSection
            title="Jump back in"
            action="View all"
            onAction={() => router.push('/modules/moves' as any)}
            colors={prefColors}
            isDark={isDark}
          />
          <Reveal delay={110}>
            <View style={[st.recentCard, { backgroundColor: prefColors.surface, borderColor: prefColors.cardBorder }]}>
              {!recent && Array.from({ length: 4 }).map((_, i) => (
                <View key={i} style={[st.recentSkeleton, i > 0 && [st.txDivided, { borderTopColor: prefColors.line }]]}>
                  <Skeleton w={38} h={38} r={12} style={{ backgroundColor: skelBg }} />
                  <View style={st.skelCol}>
                    <Skeleton w="58%" h={13} r={6} style={{ backgroundColor: skelBg }} />
                    <Skeleton w="38%" h={10} r={5} style={{ backgroundColor: skelBg }} />
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 6 }}>
                    <Skeleton w={64} h={14} r={6} style={{ backgroundColor: skelBg }} />
                    <Skeleton w={46} h={16} r={8} style={{ backgroundColor: skelBg }} />
                  </View>
                </View>
              ))}
              {(recent ?? []).slice(0, 6).map((t, i) => {
                const meta = TX_ICON[t.TransType] ?? { name: 'document-text-outline', bg: lux.surfaceSoft, fg: lux.inkMuted };
                const baseTone = DOC_TONE[t.DocStatus] ?? DOC_TONE.Draft;
                const tone = isDark ? { bg: 'rgba(255,255,255,0.08)', fg: baseTone.fg === lux.inkMuted ? prefColors.inkSoft : baseTone.fg } : baseTone;
                return (
                  <Pressable key={`${t.UniqueNumber}-${i}`} onPress={() => router.push('/modules/moves' as any)}>
                    <View style={[st.tx, i > 0 && [st.txDivided, { borderTopColor: prefColors.line }]]}>
                      <View style={[st.txIcon, { backgroundColor: iconBg(meta.bg) }]}>
                        <Ionicons name={meta.name as never} size={18} color={isDark && meta.fg === lux.inkMuted ? prefColors.inkSoft : meta.fg} />
                      </View>
                      <View style={st.txMain}>
                        <T style={[st.txParty, { color: prefColors.ink }]} numberOfLines={1}>{t.Name || t.TransType}</T>
                        <T style={[st.txMeta, { color: prefColors.inkMuted }]}>{t.UniqueNumber} · {String(t.TransDate ?? '').slice(0, 10)}</T>
                      </View>
                      <View style={st.txRight}>
                        <T style={[st.txAmt, { color: prefColors.ink }]}>₹{fmtMoney(Number(t.NetAmount))}</T>
                        <Pill text={String(t.DocStatus)} tone={tone} />
                      </View>
                    </View>
                  </Pressable>
                );
              })}
              {recent && recent.length === 0 && (
                <T style={[st.empty, { color: prefColors.inkMuted }]}>No transactions yet this year.</T>
              )}
            </View>
          </Reveal>

          <T style={[st.footer, { color: prefColors.inkMuted }]}>Rishika 2K Enterprises · {session?.Org.OrgName || 'R2K One'}</T>
        </ScrollView>
      </SafeAreaView>
      <ProcessingOverlay visible={refreshing && hasLoaded} message="Loading dashboard…" />
    </View>
  );
}

/* ── Local Luxury Components ── */

function LuxSection({
  title, action, onAction, colors, isDark,
}: {
  title: string; action?: string; onAction?: () => void; colors: AppPalette; isDark: boolean;
}) {
  const accent = isDark ? '#6EE7B7' : lux.emerald;
  return (
    <View style={st.secRow}>
      <T style={[st.secTitle, { color: colors.ink }]}>{title}</T>
      {action && onAction && (
        <Pressable onPress={onAction} hitSlop={8} style={st.secActionBtn} accessibilityRole="button">
          <T style={[st.secAction, { color: accent }]}>{action}</T>
          <Ionicons name="chevron-forward" size={13} color={accent} />
        </Pressable>
      )}
    </View>
  );
}

function CompareBar({
  label, value, pct, color, muted,
}: {
  label: string;
  value: string;
  pct: number;
  color: string;
  muted?: boolean;
}) {
  return (
    <View style={st.cmpRow}>
      <T style={[st.cmpLbl, muted && st.cmpLblMuted]}>{label}</T>
      <View style={st.cmpTrack}>
        <View style={[st.cmpFill, { width: `${pct}%`, backgroundColor: color }]} />
      </View>
      <T style={[st.cmpVal, muted && st.cmpValMuted]}>{value}</T>
    </View>
  );
}

function MiniPulseCard({
  label, icon, tint, fg, value, sub, onPress, colors, skelBg,
}: {
  label: string;
  icon: string;
  tint: string;
  fg: string;
  value: string | null;
  sub: string | null;
  onPress: () => void;
  colors: AppPalette;
  skelBg: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        st.pulseCard,
        { backgroundColor: colors.surface, borderColor: colors.cardBorder },
        pressed && { opacity: 0.85 },
      ]}
    >
      <View style={[st.pulseIcon, { backgroundColor: tint }]}>
        <Ionicons name={icon as never} size={15} color={fg} />
      </View>
      <T style={[st.pulseLbl, { color: colors.inkMuted }]} numberOfLines={1}>{label}</T>
      {value !== null ? (
        <T style={[st.pulseVal, { color: colors.ink }]} numberOfLines={1} adjustsFontSizeToFit>{value}</T>
      ) : (
        <Skeleton w="72%" h={16} r={6} style={{ backgroundColor: skelBg, marginVertical: 2 }} />
      )}
      {sub !== null ? (
        <T style={[st.pulseSub, { color: colors.inkMuted }]} numberOfLines={1}>{sub}</T>
      ) : (
        <Skeleton w="52%" h={10} r={5} style={{ backgroundColor: skelBg, marginTop: 2 }} />
      )}
    </Pressable>
  );
}

function QuickAction({
  icon, label, tint, fg, onPress, colors,
}: {
  icon: string; label: string; tint: string; fg: string; onPress: () => void; colors: AppPalette;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        st.qaWrap,
        st.qa,
        { backgroundColor: colors.surface, borderColor: colors.cardBorder },
        pressed && { opacity: 0.84, transform: [{ scale: 0.96 }] },
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={[st.qaIcon, { backgroundColor: tint }]}>
        <Ionicons name={icon as never} size={19} color={fg} />
      </View>
      <T style={[st.qaLbl, { color: colors.ink }]} numberOfLines={1} adjustsFontSizeToFit>{label}</T>
    </Pressable>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: lux.canvas },
  safe: { flex: 1 },
  scroll: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 118 },

  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headLeft: { flex: 1, minWidth: 0 },
  hello: { fontFamily: font.med, fontSize: 13.5, color: lux.goldText, letterSpacing: 0.2 },
  name: { fontFamily: font.serif, fontSize: 30, lineHeight: 34, color: lux.ink, letterSpacing: -0.5, marginTop: 1 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  metaDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: lux.emerald },
  date: { fontFamily: font.med, fontSize: 12, color: lux.inkMuted },

  avatar: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: lux.emerald,
    borderWidth: 1,
    borderColor: lux.gold,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    ...cardShadow,
  },
  avatarLogoWrap: {
    backgroundColor: KEEP_WHITE,
    borderColor: lux.line,
    padding: 4,
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarTxt: { color: '#FFFFFF', fontSize: 20, fontFamily: font.serif },

  heroWrap: { marginTop: 20 },
  hero: {
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: lux.heroBorder,
    overflow: 'hidden',
    ...heroShadow,
  },
  heroGlow: {
    position: 'absolute',
    top: -48,
    right: -40,
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: 'rgba(16, 130, 82, 0.20)',
  },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  heroTitleCol: { flex: 1, minWidth: 0 },
  heroEyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heroLabel: { fontFamily: font.semi, fontSize: 10.5, letterSpacing: 1.1, textTransform: 'uppercase', color: lux.gold },
  heroLiveDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.38)' },
  heroDateChip: { fontFamily: font.med, fontSize: 11, color: 'rgba(255,255,255,0.62)' },
  heroValue: { fontFamily: font.serif, fontSize: 40, lineHeight: 44, color: '#FFFFFF', letterSpacing: -0.9, marginTop: 6 },
  heroSubline: { fontFamily: font.med, fontSize: 11.5, color: 'rgba(255,255,255,0.68)', marginTop: 3 },
  heroSkeleton: { marginTop: 6, opacity: 0.22 },
  heroBillPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.11)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  heroBillTxt: { fontFamily: font.semi, fontSize: 11.5, color: 'rgba(255, 255, 255, 0.92)' },

  heroDivider: { height: 1, backgroundColor: 'rgba(255, 255, 255, 0.10)', marginTop: 16, marginBottom: 14 },

  monthHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  monthTitle: { fontFamily: font.semi, fontSize: 10, letterSpacing: 0.9, color: 'rgba(255,255,255,0.58)' },
  compareList: { gap: 8 },
  cmpRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cmpLbl: { width: 68, fontFamily: font.semi, fontSize: 11.5, color: '#FFFFFF' },
  cmpLblMuted: { color: 'rgba(255,255,255,0.65)', fontFamily: font.med },
  cmpTrack: { flex: 1, height: 8, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.09)', overflow: 'hidden' },
  cmpFill: { height: '100%', borderRadius: 6 },
  cmpVal: { minWidth: 74, textAlign: 'right', fontFamily: font.bold, fontSize: 12, color: '#FFFFFF' },
  cmpValMuted: { color: 'rgba(255,255,255,0.72)', fontFamily: font.med },
  compareInsight: { fontFamily: font.med, fontSize: 11, color: 'rgba(200, 169, 107, 0.92)', marginTop: 2 },
  trend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  trendUp: { backgroundColor: 'rgba(52, 211, 153, 0.14)', borderColor: 'rgba(52, 211, 153, 0.28)' },
  trendDown: { backgroundColor: 'rgba(253, 164, 175, 0.14)', borderColor: 'rgba(253, 164, 175, 0.28)' },
  trendTxt: { fontFamily: font.bold, fontSize: 11 },

  secRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 10 },
  secTitle: { fontFamily: font.bold, fontSize: 15.5, color: lux.ink, letterSpacing: -0.2 },
  secActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  secAction: { fontFamily: font.semi, fontSize: 12.5, color: lux.emerald },

  cashCard: {
    backgroundColor: lux.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: lux.line,
    padding: 14,
    ...cardShadow,
  },
  cashRow: { flexDirection: 'row', alignItems: 'center' },
  cashSide: { flex: 1, minWidth: 0 },
  cashSideRight: { alignItems: 'flex-end' },
  cashLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cashLabelRowRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cashDot: { width: 7, height: 7, borderRadius: 3.5 },
  cashLabel: { fontFamily: font.semi, fontSize: 11.5, color: lux.inkSoft },
  cashAmt: { fontFamily: font.serif, fontSize: 24, lineHeight: 28, letterSpacing: -0.4, marginTop: 3 },
  cashSub: { fontFamily: font.med, fontSize: 10.5, color: lux.inkMuted, marginTop: 1 },
  cashDividerV: { width: 1, height: 44, backgroundColor: lux.line, marginHorizontal: 14 },

  splitTrack: {
    flexDirection: 'row',
    height: 7,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: lux.amberTint,
    marginTop: 12,
  },
  splitCollect: { backgroundColor: lux.emerald, height: '100%' },
  splitPay: { flex: 1, backgroundColor: lux.amber, height: '100%', opacity: 0.72 },

  cashFoot: { marginTop: 10, alignItems: 'flex-start' },
  netPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  netPillPos: { backgroundColor: lux.emeraldTint },
  netPillNeg: { backgroundColor: lux.amberTint },
  netPillTxt: { fontFamily: font.semi, fontSize: 11 },

  pulseRow: { flexDirection: 'row', gap: 9, marginTop: 10 },
  pulseCard: {
    flex: 1,
    minWidth: 0,
    backgroundColor: lux.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: lux.line,
    padding: 11,
    ...cardShadow,
  },
  pulseIcon: { width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center', marginBottom: 7 },
  pulseLbl: { fontFamily: font.semi, fontSize: 10.5, color: lux.inkMuted },
  pulseVal: { fontFamily: font.serif, fontSize: 20, lineHeight: 24, color: lux.ink, marginTop: 1 },
  pulseSub: { fontFamily: font.med, fontSize: 10, color: lux.inkFaint, marginTop: 1 },

  actions: { flexDirection: 'row', gap: 9 },
  qaWrap: { flex: 1, minWidth: 0 },
  qa: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: lux.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: lux.line,
    paddingHorizontal: 6,
    paddingVertical: 12,
    ...cardShadow,
  },
  qaIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  qaLbl: { fontFamily: font.semi, fontSize: 11.5, color: lux.ink, textAlign: 'center' },

  recentCard: {
    backgroundColor: lux.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: lux.line,
    paddingHorizontal: 6,
    paddingVertical: 4,
    ...cardShadow,
  },
  recentSkeleton: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  skelCol: { flex: 1, gap: 6 },
  tx: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 10, paddingVertical: 12 },
  txDivided: { borderTopWidth: 1, borderTopColor: lux.line },
  txIcon: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  txMain: { flex: 1, minWidth: 0 },
  txParty: { fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  txMeta: { fontFamily: font.med, fontSize: 11.5, color: lux.inkMuted, marginTop: 2 },
  txRight: { alignItems: 'flex-end', gap: 5 },
  txAmt: { fontFamily: font.bold, fontSize: 14, color: lux.ink },
  empty: { textAlign: 'center', color: lux.inkMuted, padding: 24, fontFamily: font.med },

  footer: { textAlign: 'center', color: lux.inkFaint, fontSize: 11.5, marginTop: 24, fontFamily: font.med },
});
