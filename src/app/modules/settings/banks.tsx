/**
 * Settings → Bank & Cash (`/modules/settings/banks`) — CI3 parity:
 * account cards, tap-to-reveal current balance, add / edit / delete,
 * set default and fund transfer.
 */
import { Stack } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, StyleSheet } from 'react-native';

import { ApiError, deleteBankDetail, getBankBalance, getBankList, setDefaultBank } from '@/lib/api';
import { fmtIndian, font, lux, luxShadow } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { BankFormSheet, CashOpeningSheet, TransferSheet } from '@/lib/BankSheets';
import { BrandLoader, ProcessingOverlay } from '@/lib/BrandLoader';
import { ModuleEmptyState, ModuleHeader, moduleStyles as ms } from '@/lib/ModuleUI';
import { T } from '@/lib/T';
import { FlatList, Ionicons, Pressable, View } from '@/lib/ThemeUI';
import { useToast } from '@/lib/Toast';

type Bank = Record<string, any>;
type Balance = { value?: number; loading?: boolean; shown: boolean };

const nameOf = (b: Bank) => (Number(b.IsCash) === 1 ? 'Cash' : [b.BankName, b.AccountName].filter(Boolean).join(' · ') || 'Bank account');
const masked = (no: string) => (no ? `${'•'.repeat(Math.max(0, Math.min(no.length - 4, 8)))} ${no.slice(-4)}` : '');

export default function BanksSettings() {
  const { session } = useAuth();
  const toast = useToast();
  const dateFmt = session?.GenSettings?.ListDateFormat ?? 'd M Y';
  const [rows, setRows] = useState<Bank[]>([]);
  const [balances, setBalances] = useState<Record<number, Balance>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [formUID, setFormUID] = useState<number | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [cashOpening, setCashOpening] = useState<number | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!session) return;
    if (!silent) setLoading(true);
    setError('');
    try {
      setRows(await getBankList(session));
      setBalances({});
    } catch (e: any) {
      setError(e instanceof ApiError ? e.message : 'Failed to load bank & cash accounts.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [session]);

  useEffect(() => { load(); }, [load]);

  /* Hidden until tapped, as on the web; fetched once, then just shown / hidden */
  const toggleBalance = async (uid: number) => {
    const current = balances[uid];
    if (!session || current?.loading) return;
    if (current?.value !== undefined) {
      setBalances((p) => ({ ...p, [uid]: { ...current, shown: !current.shown } }));
      return;
    }
    setBalances((p) => ({ ...p, [uid]: { loading: true, shown: false } }));
    try {
      const value = await getBankBalance(session, uid);
      setBalances((p) => ({ ...p, [uid]: { value, shown: true } }));
    } catch (e: any) {
      setBalances((p) => ({ ...p, [uid]: { shown: false } }));
      toast.error(e instanceof ApiError ? e.message : 'Could not get the balance.');
    }
  };

  const run = async (message: string, action: () => Promise<any>) => {
    setBusy(message);
    try {
      const res = await action();
      toast.success(String(res?.Message ?? 'Done.'));
      await load(true);
    } catch (e: any) {
      toast.error(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy('');
    }
  };

  const confirmDelete = (bank: Bank) => {
    if (!session) return;
    Alert.alert('Delete bank account?', nameOf(bank), [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => run('Deleting account…', () => deleteBankDetail(session, Number(bank.BankAccountUID))) },
    ]);
  };

  const saved = () => {
    setFormUID(null);
    setTransferOpen(false);
    setCashOpening(null);
    load(true);
  };

  const renderBank = ({ item }: { item: Bank }) => {
    const uid = Number(item.BankAccountUID);
    const isCash = Number(item.IsCash ?? 0) === 1;
    const isDefault = Number(item.IsDefault ?? 0) === 1;
    const balance = balances[uid];
    const shown = !!balance?.shown && balance.value !== undefined;
    const facts: Array<[string, string]> = isCash ? [] : [
      ['Account holder', String(item.AccountName ?? '')],
      ['Account number', masked(String(item.AccountNumber ?? ''))],
      ['IFSC', String(item.IFSC ?? '')],
      ['UPI ID', String(item.UPIId ?? '')],
    ];

    return (
      <View style={[st.card, isDefault && st.cardDefault]}>
        <View style={st.head}>
          <View style={[st.iconBox, { backgroundColor: isCash ? lux.amberTint : lux.sageTint }]}>
            <Ionicons name={isCash ? 'cash-outline' : 'business-outline'} size={19} color={isCash ? lux.amber : lux.emerald} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T style={st.name} numberOfLines={1}>{isCash ? 'Cash' : String(item.BankName || 'Bank account')}</T>
            <T style={st.meta} numberOfLines={1}>{isCash ? 'Cash collected or paid directly' : String(item.BranchName || '—')}</T>
          </View>
          {isDefault && <View style={st.defPill}><T style={st.defTxt}>Default</T></View>}
        </View>

        {!isCash && (
          <View style={st.facts}>
            {facts.map(([label, value]) => (
              <View key={label} style={st.fact}>
                <T style={st.factLabel}>{label}</T>
                <T style={st.factValue} numberOfLines={1}>{value || '—'}</T>
              </View>
            ))}
          </View>
        )}

        <Pressable onPress={() => toggleBalance(uid)} style={st.balance} accessibilityRole="button" accessibilityLabel={shown ? 'Hide balance' : 'Show balance'}>
          <T style={st.balLabel}>Current balance</T>
          {balance?.loading ? (
            <ActivityIndicator size="small" color={lux.emerald} />
          ) : (
            <View style={st.balRight}>
              <T style={[st.balValue, shown && Number(balance?.value) < 0 && { color: lux.red }]}>
                {shown ? `${Number(balance?.value) < 0 ? '-' : ''}₹${fmtIndian(Math.abs(Number(balance?.value)))}` : '₹ ••••••'}
              </T>
              <Ionicons name={shown ? 'eye-off-outline' : 'eye-outline'} size={16} color={lux.inkMuted} />
            </View>
          )}
        </Pressable>

          <View style={st.actions}>
            {!isDefault ? (
              <Pressable onPress={() => session && run('Updating default…', () => setDefaultBank(session, uid))} style={st.linkBtn}>
                <Ionicons name="checkmark-circle-outline" size={16} color={lux.emeraldDeep} />
                <T style={st.linkTxt}>Set as default</T>
              </Pressable>
            ) : <View />}
            {isCash ? (
              <Pressable onPress={() => setCashOpening(Number(item.OpeningBalance ?? 0))} style={st.linkBtn}>
                <Ionicons name="create-outline" size={16} color={lux.emeraldDeep} />
                <T style={st.linkTxt}>Opening balance</T>
              </Pressable>
            ) : (
              <View style={st.iconActions}>
                <Pressable onPress={() => setFormUID(uid)} style={st.actBtn} accessibilityLabel="Edit account">
                  <Ionicons name="create-outline" size={17} color={lux.emeraldDeep} />
                </Pressable>
                {!isDefault && (
                  <Pressable onPress={() => confirmDelete(item)} style={st.actBtn} accessibilityLabel="Delete account">
                    <Ionicons name="trash-outline" size={17} color={lux.red} />
                  </Pressable>
                )}
              </View>
            )}
          </View>
      </View>
    );
  };

  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <ModuleHeader
        title="Bank & Cash"
        subtitle={`${rows.length} ${rows.length === 1 ? 'account' : 'accounts'}  ·  UPI & Balances`}
        backFallback="/me"
        actionLabel="New"
        actionIcon="add"
        onAction={() => setFormUID(0)}
        actionAccessibilityLabel="Add bank account"
      />

      {rows.length > 1 && (
        <View style={ms.pad}>
          <Pressable onPress={() => setTransferOpen(true)} style={st.transferBtn}>
            <Ionicons name="swap-horizontal-outline" size={17} color={lux.emeraldDeep} />
            <T style={st.linkTxt}>Transfer funds</T>
          </Pressable>
        </View>
      )}

      <View style={{ flex: 1, marginTop: 12 }}>
        {loading ? (
          <View style={ms.center}><BrandLoader message="Loading accounts…" /></View>
        ) : error ? (
          <View style={ms.center}>
            <T style={ms.errTxt}>{error}</T>
            <Pressable onPress={() => load()} style={ms.retryBtn}><T style={ms.retryTxt}>Retry</T></Pressable>
          </View>
        ) : (
          <FlatList
            data={rows}
            extraData={balances}
            keyExtractor={(r, i) => String(r.BankAccountUID ?? i)}
            ItemSeparatorComponent={() => <View style={{ height: 9 }} />}
            contentContainerStyle={[ms.listBody, rows.length === 0 && { flexGrow: 1 }]}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(true); }} tintColor={lux.emerald} colors={[lux.emerald]} />}
            ListEmptyComponent={
              <ModuleEmptyState
                icon="card-outline"
                title="No bank or cash accounts"
                subtitle="Add a bank account to use it in transactions"
                actionLabel="Add Bank Account"
                onAction={() => setFormUID(0)}
              />
            }
            renderItem={renderBank}
          />
        )}
      </View>

      {!!session && (
        <>
          <BankFormSheet uid={formUID} session={session} onClose={() => setFormUID(null)} onSaved={saved} />
          <CashOpeningSheet current={cashOpening} session={session} onClose={() => setCashOpening(null)} onSaved={saved} />
          <TransferSheet
            visible={transferOpen}
            accounts={rows.map((r) => ({ uid: Number(r.BankAccountUID), name: nameOf(r) }))}
            session={session}
            dateFmt={dateFmt}
            onClose={() => setTransferOpen(false)}
            onSaved={saved}
          />
        </>
      )}
      <ProcessingOverlay visible={!!busy} message={busy} />
    </View>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: lux.white, borderRadius: 16, padding: 13, gap: 11, borderWidth: 1, borderColor: lux.line, ...luxShadow },
  cardDefault: { borderColor: lux.emerald, borderWidth: 1.5 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  iconBox: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: font.bold, fontSize: 14.5, color: lux.ink },
  meta: { fontFamily: font.med, fontSize: 11.5, color: lux.inkMuted, marginTop: 1 },
  defPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: lux.sageTint },
  defTxt: { fontFamily: font.bold, fontSize: 10, color: lux.emeraldDeep },
  facts: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 9, borderTopWidth: 1, borderTopColor: lux.line, paddingTop: 10 },
  fact: { width: '50%', paddingRight: 8 },
  factLabel: { fontFamily: font.med, fontSize: 10, color: lux.inkFaint },
  factValue: { fontFamily: font.semi, fontSize: 12, color: lux.ink, marginTop: 1 },
  balance: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40, paddingHorizontal: 11,
    borderRadius: 11, backgroundColor: lux.canvas, borderWidth: 1, borderColor: lux.line,
  },
  balLabel: { fontFamily: font.med, fontSize: 11.5, color: lux.inkMuted },
  balRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  balValue: { fontFamily: font.bold, fontSize: 14.5, color: lux.ink },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  linkBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 5 },
  linkTxt: { fontFamily: font.bold, fontSize: 12, color: lux.emeraldDeep },
  iconActions: { flexDirection: 'row', gap: 8 },
  actBtn: {
    width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center',
    backgroundColor: lux.canvas, borderWidth: 1, borderColor: lux.line,
  },
  transferBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, height: 42, borderRadius: 12,
    backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine,
  },
});
