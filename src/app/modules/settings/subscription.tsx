import { Stack } from 'expo-router';
import { StyleSheet } from 'react-native';

import { font, lux, luxShadow } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { DetailInfoRow, DetailSection } from '@/lib/DetailSheet';
import { ModuleHeader, moduleStyles as ms } from '@/lib/ModuleUI';
import { T } from '@/lib/T';
import { Ionicons, ScrollView, View } from '@/lib/ThemeUI';

export default function SubscriptionSettings() {
  const { session } = useAuth();
  const sub = session?.Subscription;
  const active = sub && !['Expired', 'Cancelled', 'Suspended'].includes(sub.Status);

  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <ModuleHeader title="Subscription" subtitle="Workspace plan & validity" backFallback="/me" badgeIcon="ribbon-outline" />

      <ScrollView contentContainerStyle={st.scroll} showsVerticalScrollIndicator={false}>
        <View style={st.heroCard}>
          <View style={st.iconBox}><Ionicons name="ribbon" size={26} color={lux.goldDeep} /></View>
          <T style={st.planName}>{sub?.PlanName || 'R2K One Workspace'}</T>
          <View style={[st.statusPill, { backgroundColor: active ? lux.sageTint : lux.redTint }]}>
            <T style={[st.statusTxt, { color: active ? lux.emeraldDeep : lux.red }]}>{active ? 'Active' : (sub?.Status || 'Unknown')}</T>
          </View>
        </View>

        <DetailSection title="PLAN DETAILS">
          <DetailInfoRow label="Organisation" value={session?.Org.OrgName} />
          <DetailInfoRow label="Plan" value={sub?.PlanName || 'Standard'} divided />
          <DetailInfoRow label="Status" value={sub?.Status || 'Active'} divided />
          <DetailInfoRow label="Valid Until" value={sub?.EndDate ? String(sub.EndDate).slice(0, 10) : '—'} divided />
        </DetailSection>

        <View style={st.noteCard}>
          <T style={st.noteTxt}>To upgrade, renew, or download GST billing invoices for your subscription, visit Settings → Billing on the R2K One web app.</T>
        </View>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 118, gap: 12 },
  heroCard: { backgroundColor: lux.goldSoft, borderRadius: 20, padding: 20, alignItems: 'center', gap: 8, borderWidth: 1, borderColor: lux.goldLine, ...luxShadow },
  iconBox: { width: 54, height: 54, borderRadius: 17, backgroundColor: '#F5E7C3', alignItems: 'center', justifyContent: 'center' },
  planName: { fontFamily: font.serif, fontSize: 26, color: lux.goldDeep },
  statusPill: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999 },
  statusTxt: { fontFamily: font.bold, fontSize: 11.5 },
  noteCard: { backgroundColor: lux.white, borderRadius: 15, padding: 14, borderWidth: 1, borderColor: lux.line },
  noteTxt: { fontFamily: font.med, fontSize: 12.5, lineHeight: 18, color: lux.inkMuted },
});
