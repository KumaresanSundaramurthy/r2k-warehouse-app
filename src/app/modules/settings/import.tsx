import { Stack } from 'expo-router';
import { StyleSheet } from 'react-native';

import { font, lux, luxShadow } from '@/lib/appTheme';
import { ModuleHeader, moduleStyles as ms } from '@/lib/ModuleUI';
import { T } from '@/lib/T';
import { Ionicons, ScrollView, View } from '@/lib/ThemeUI';

const TYPES = [
  { icon: 'people-outline', title: 'Customers', desc: 'Bulk import customer directory with GSTIN & opening balances' },
  { icon: 'storefront-outline', title: 'Vendors', desc: 'Upload supplier accounts, contacts & credit terms' },
  { icon: 'pricetag-outline', title: 'Products & Opening Stock', desc: 'Import catalog items, HSN, prices & stock quantities' },
];

export default function DataImportSettings() {
  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <ModuleHeader title="Data Import" subtitle="Bulk Excel & CSV migration" backFallback="/me" badgeIcon="cloud-upload-outline" />

      <ScrollView contentContainerStyle={st.scroll} showsVerticalScrollIndicator={false}>
        <View style={st.notice}>
          <Ionicons name="laptop-outline" size={22} color={lux.emeraldDeep} />
          <View style={{ flex: 1, gap: 2 }}>
            <T style={st.noticeTitle}>Best done on Desktop Web ERP</T>
            <T style={st.noticeSub}>Column mapping, validation preview & bulk upload run fastest on your R2K One browser dashboard.</T>
          </View>
        </View>

        {TYPES.map((t) => (
          <View key={t.title} style={st.card}>
            <View style={st.iconBox}><Ionicons name={t.icon as never} size={20} color={lux.emerald} /></View>
            <View style={{ flex: 1, gap: 2 }}>
              <T style={st.title}>{t.title}</T>
              <T style={st.desc}>{t.desc}</T>
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 118, gap: 12 },
  notice: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 15, borderRadius: 16, backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine },
  noticeTitle: { fontFamily: font.bold, fontSize: 13.5, color: lux.emeraldDeep },
  noticeSub: { fontFamily: font.med, fontSize: 12, lineHeight: 17, color: lux.inkSoft },
  card: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, borderRadius: 16, backgroundColor: lux.white, borderWidth: 1, borderColor: lux.line, ...luxShadow },
  iconBox: { width: 42, height: 42, borderRadius: 13, backgroundColor: lux.canvas, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: font.bold, fontSize: 14, color: lux.ink },
  desc: { fontFamily: font.med, fontSize: 12, color: lux.inkMuted, lineHeight: 17 },
});
