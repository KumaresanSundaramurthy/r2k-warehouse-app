import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, StyleSheet,
} from 'react-native';

import { getActivityLogPage } from '@/lib/api';
import { font, lux, luxShadow } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { ModuleEmptyState, ModuleHeader, SearchFilterRow, moduleStyles as ms } from '@/lib/ModuleUI';
import { BrandLoader } from '@/lib/BrandLoader';
import { ExportFormat, ExportSheet, exportListData } from '@/lib/exportClient';
import { T } from '@/lib/T';
import { FlatList, Ionicons, Pressable, View } from '@/lib/ThemeUI';

export default function ActivityLogSettings() {
  const { session } = useAuth();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [rows, setRows] = useState<Array<Record<string, any>>>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 280);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async (silent = false) => {
    if (!session) return;
    if (!silent) setLoading(true);
    setError('');
    try {
      const res = await getActivityLogPage(session, 1, debounced, 40);
      setRows(res.rows);
      setTotal(res.total);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load activity log.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [session, debounced]);

  useEffect(() => { load(); }, [load]);

  const handleExport = async (format: ExportFormat) => {
    if (!session || exporting) return;
    setExporting(format);
    try {
      const result = await exportListData({
        moduleUID: 700,
        type: format,
        fileBaseName: 'Activity_Log',
        orgId: session.Org.OrgUID,
        userId: session.User.UserUID,
        branchId: session.Org.BranchUID || 1,
        filter: debounced ? { Search: debounced } : {},
      });
      if (!result.cancelled) setExportOpen(false);
    } catch (e: any) {
      Alert.alert('Export failed', e?.message ?? 'Could not export activity log.');
    } finally {
      setExporting(null);
    }
  };

  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <ModuleHeader
        title="Activity Log"
        subtitle={`${total} ${total === 1 ? 'event' : 'events'}  ·  Audit Trail`}
        backFallback="/me"
        right={
          <Pressable
            onPress={() => setExportOpen(true)}
            style={({ pressed }) => [st.hdrExportBtn, pressed && { opacity: 0.8 }]}
            accessibilityRole="button"
            accessibilityLabel="Export activity log"
          >
            <Ionicons name="download-outline" size={17} color={lux.gold} />
          </Pressable>
        }
      />

      <View style={ms.pad}>
        <SearchFilterRow value={search} onChangeText={setSearch} placeholder="Search action, user or summary…" />
      </View>

      <View style={{ flex: 1, marginTop: 12 }}>
        {loading ? (
          <View style={ms.center}><BrandLoader message="Loading records…" /></View>
        ) : error ? (
          <View style={ms.center}>
            <T style={ms.errTxt}>{error}</T>
            <Pressable onPress={() => load()} style={ms.retryBtn}><T style={ms.retryTxt}>Retry</T></Pressable>
          </View>
        ) : (
          <FlatList
            data={rows}
            keyExtractor={(r, i) => String(r.LogUID ?? r.AuditUID ?? i)}
            ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
            contentContainerStyle={[ms.listBody, rows.length === 0 && { flexGrow: 1 }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(true); }} tintColor={lux.emerald} colors={[lux.emerald]} />}
            ListEmptyComponent={<ModuleEmptyState icon="time-outline" title="No activity logs found" />}
            renderItem={({ item }) => (
              <View style={st.card}>
                <View style={st.iconBox}><Ionicons name="pulse-outline" size={16} color={lux.slate} /></View>
                <View style={{ flex: 1, gap: 2 }}>
                  <T style={st.title} numberOfLines={2}>{String(item.Summary ?? item.Action ?? 'Activity')}</T>
                  <T style={st.meta} numberOfLines={1}>
                    {[item.UserName || item.PerformedBy, item.Module, String(item.CreatedOn ?? '').slice(0, 16)].filter(Boolean).join(' · ')}
                  </T>
                </View>
              </View>
            )}
          />
        )}
      </View>

      <ExportSheet
        visible={exportOpen}
        title="Export Activity Log"
        subtitle={`${total} ${total === 1 ? 'event' : 'events'}  ·  Audit Trail`}
        exporting={exporting}
        onSelect={handleExport}
        onClose={() => setExportOpen(false)}
      />
    </View>
  );
}

const st = StyleSheet.create({
  hdrExportBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 107, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: { flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: lux.white, borderRadius: 15, padding: 12, borderWidth: 1, borderColor: lux.line, ...luxShadow },
  iconBox: { width: 34, height: 34, borderRadius: 10, backgroundColor: lux.slateTint, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: font.bold, fontSize: 13, color: lux.ink },
  meta: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted },
});
