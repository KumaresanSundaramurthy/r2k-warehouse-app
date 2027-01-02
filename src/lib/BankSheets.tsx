/**
 * Bank & Cash sheets: add / edit account and fund transfer.
 * Same fields and rules as CI3 Settings → Bank Accounts.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { ApiError, Session, getBankDetail, lookupIfsc, saveBankDetail, setCashOpeningBalance, transferFunds } from '@/lib/api';
import { font, lux } from '@/lib/appTheme';
import { fmtDate } from '@/lib/datePresets';
import { CalendarSheet, todayYmd } from '@/lib/invoiceKit';
import { FilterPill, FormSheet } from '@/lib/ModuleUI';
import { T } from '@/lib/T';
import { Ionicons, Pressable, TextInput, View } from '@/lib/ThemeUI';
import { useToast } from '@/lib/Toast';

const EMPTY = {
  AccountName: '', AccountNumber: '', ConfirmAccountNumber: '', IFSC: '', BankName: '', BranchName: '',
  UPIId: '', UPINumber: '', OpeningBalance: '', IsDefault: false,
  /* Not on the form, but the API overwrites it on save, so an edit must send it back */
  Notes: '',
};

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <View style={st.field}>
      <T style={st.label}>{label}{required && <T style={st.req}> *</T>}</T>
      {children}
    </View>
  );
}

/** uid: null = closed, 0 = add, otherwise edit */
export function BankFormSheet({ uid, session, onClose, onSaved }: {
  uid: number | null;
  session: Session;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [showNumber, setShowNumber] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState('');
  const editing = !!uid;

  const set = (key: keyof typeof EMPTY, value: string | boolean) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setError('');
  };

  useEffect(() => {
    if (uid === null) return;
    setForm(EMPTY);
    setError('');
    setShowNumber(false);
    setLoading(uid > 0);
    if (!uid) return;
    let alive = true;
    getBankDetail(session, uid)
      .then((d) => {
        if (!alive) return;
        setForm({
          ...EMPTY,
          AccountName: String(d.AccountName ?? ''),
          AccountNumber: String(d.AccountNumber ?? ''),
          IFSC: String(d.IFSC ?? ''),
          BankName: String(d.BankName ?? ''),
          BranchName: String(d.BranchName ?? ''),
          UPIId: String(d.UPIId ?? ''),
          UPINumber: String(d.UPINumber ?? ''),
          IsDefault: Number(d.IsDefault ?? 0) === 1,
          OpeningBalance: Number(d.OpeningBalance ?? 0) ? String(Number(d.OpeningBalance)) : '',
          Notes: String(d.Notes ?? ''),
        });
        setLoading(false);
      })
      /* Stays "loading" so an empty form can never be saved over the account */
      .catch((e: any) => { if (alive) setError(e instanceof ApiError ? e.message : 'Could not load the account.'); });
    return () => { alive = false; };
  }, [uid]);

  const fetchIfsc = async () => {
    const code = form.IFSC.trim().toUpperCase();
    if (code.length !== 11) { setError('Enter the 11-character IFSC code first.'); return; }
    setFetching(true);
    try {
      const found = await lookupIfsc(code);
      if (!found) setError('No bank found for this IFSC code.');
      else {
        setForm((prev) => ({ ...prev, BankName: found.bank, BranchName: found.branch }));
        setError('');
      }
    } catch {
      setError('Could not fetch bank details. Fill them in yourself.');
    } finally {
      setFetching(false);
    }
  };

  const save = async () => {
    if (loading) return;
    const v = (k: keyof typeof EMPTY) => String(form[k]).trim();
    const missing =
      !v('AccountName') ? 'Account holder name is required.'
        : !v('AccountNumber') ? 'Account number is required.'
          : !editing && v('AccountNumber') !== v('ConfirmAccountNumber') ? 'Account numbers do not match.'
            : !v('IFSC') ? 'IFSC code is required.'
              : !v('BankName') ? 'Bank name is required.'
                : !v('BranchName') ? 'Branch name is required.'
                  : v('OpeningBalance') && !Number.isFinite(Number(v('OpeningBalance'))) ? 'Opening balance must be a number.'
                    : '';
    if (missing) { setError(missing); return; }
    setSaving(true);
    try {
      const res = await saveBankDetail(session, {
        ...form,
        BankAccountUID: uid ?? 0,
        IFSC: v('IFSC').toUpperCase(),
        OpeningBalance: Number(v('OpeningBalance') || 0),
        IsDefault: form.IsDefault ? 1 : 0,
      });
      toast.success(String(res.Message ?? 'Bank account saved.'));
      onSaved();
    } catch (e: any) {
      setError(e instanceof ApiError ? e.message : 'Could not save the account.');
    } finally {
      setSaving(false);
    }
  };

  const input = (key: 'AccountName' | 'AccountNumber' | 'ConfirmAccountNumber' | 'IFSC' | 'BankName' | 'BranchName' | 'UPIId' | 'UPINumber' | 'OpeningBalance', props: Record<string, unknown>) => (
    <TextInput
      value={form[key]}
      onChangeText={(t: string) => set(key, key === 'IFSC' ? t.toUpperCase() : t)}
      placeholderTextColor={lux.inkFaint}
      autoCorrect={false}
      style={st.input}
      {...props}
    />
  );

  return (
    <FormSheet
      visible={uid !== null}
      title={editing ? 'Edit Bank Account' : 'Add Bank Account'}
      subtitle={editing ? 'Correct mistakes only' : 'Bank and UPI details'}
      icon="business-outline"
      onClose={onClose}
      onSave={save}
      saving={saving}
      saveLabel={editing ? 'Update' : 'Save'}
    >
      {editing && (
        <View style={st.note}>
          <Ionicons name="information-circle-outline" size={16} color={lux.goldDeep} />
          <T style={st.noteTxt}>
            Edit only to fix a wrong number, IFSC or name. Changing the bank here affects past transactions; for a new bank, add a new account.
          </T>
        </View>
      )}
      {!!error && <T style={st.error}>{error}</T>}
      {loading ? (
        <ActivityIndicator color={lux.emerald} style={{ paddingVertical: 30 }} />
      ) : (
        <>
          <Field label="Account holder name" required>{input('AccountName', { placeholder: 'Name on the account', maxLength: 100 })}</Field>
          <Field label="Account number" required>
            <View style={st.row}>
              <View style={{ flex: 1 }}>{input('AccountNumber', { placeholder: 'Bank account number', maxLength: 50, secureTextEntry: !showNumber })}</View>
              <Pressable onPress={() => setShowNumber((s) => !s)} style={st.sideBtn} accessibilityLabel={showNumber ? 'Hide account number' : 'Show account number'}>
                <Ionicons name={showNumber ? 'eye-off-outline' : 'eye-outline'} size={18} color={lux.emeraldDeep} />
              </Pressable>
            </View>
          </Field>
          {!editing && (
            <Field label="Confirm account number" required>{input('ConfirmAccountNumber', { placeholder: 'Type it again', maxLength: 50 })}</Field>
          )}
          <Field label="IFSC code" required>
            <View style={st.row}>
              <View style={{ flex: 1 }}>{input('IFSC', { placeholder: 'e.g. HDFC0001234', maxLength: 20, autoCapitalize: 'characters' })}</View>
              <Pressable onPress={fetchIfsc} disabled={fetching} style={st.sideBtn}>
                <T style={st.sideTxt}>{fetching ? '…' : 'Fetch'}</T>
              </Pressable>
            </View>
          </Field>
          <Field label="Bank name" required>{input('BankName', { placeholder: 'e.g. HDFC Bank', maxLength: 100 })}</Field>
          <Field label="Branch name" required>{input('BranchName', { placeholder: 'Bank branch', maxLength: 100 })}</Field>
          <Field label="Opening balance (optional)">{input('OpeningBalance', { placeholder: '0.00', maxLength: 15, keyboardType: 'decimal-pad' })}</Field>
          <Field label="UPI ID (optional)">{input('UPIId', { placeholder: 'yourname@okhdfc', maxLength: 100, autoCapitalize: 'none' })}</Field>
          <Field label="UPI number (optional)">{input('UPINumber', { placeholder: 'Linked mobile number', maxLength: 50, keyboardType: 'phone-pad' })}</Field>
          <Pressable onPress={() => set('IsDefault', !form.IsDefault)} style={st.check} accessibilityRole="checkbox" accessibilityState={{ checked: form.IsDefault }}>
            <Ionicons name={form.IsDefault ? 'checkbox' : 'square-outline'} size={20} color={form.IsDefault ? lux.emerald : lux.inkMuted} />
            <View style={{ flex: 1 }}>
              <T style={st.checkTxt}>Set as default account</T>
              <T style={st.checkSub}>Pre-selected on all transactions</T>
            </View>
          </Pressable>
        </>
      )}
    </FormSheet>
  );
}

/** current: null = closed, otherwise the cash account's saved opening balance */
export function CashOpeningSheet({ current, session, onClose, onSaved }: {
  current: number | null;
  session: Session;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (current === null) return;
    setAmount(current ? String(current) : '');
    setError('');
  }, [current]);

  const save = async () => {
    if (!amount.trim() || !Number.isFinite(Number(amount))) { setError('Enter a valid amount.'); return; }
    setSaving(true);
    try {
      const res = await setCashOpeningBalance(session, Number(amount));
      toast.success(String(res.Message ?? 'Opening balance saved.'));
      onSaved();
    } catch (e: any) {
      setError(e instanceof ApiError ? e.message : 'Could not save the opening balance.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormSheet
      visible={current !== null}
      title="Cash Opening Balance"
      subtitle="Cash in hand before your first entry"
      icon="cash-outline"
      onClose={onClose}
      onSave={save}
      saving={saving}
    >
      {!!error && <T style={st.error}>{error}</T>}
      <Field label="Opening balance" required>
        <TextInput value={amount} onChangeText={(t: string) => { setAmount(t); setError(''); }} placeholder="0.00" placeholderTextColor={lux.inkFaint} keyboardType="decimal-pad" maxLength={15} style={st.input} />
      </Field>
    </FormSheet>
  );
}

export type TransferAccount = { uid: number; name: string };

export function TransferSheet({ visible, accounts, session, dateFmt, onClose, onSaved }: {
  visible: boolean;
  accounts: TransferAccount[];
  session: Session;
  dateFmt: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(0);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayYmd());
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [calendar, setCalendar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  /* Reset only on a fresh open, not when coming back from the calendar */
  useEffect(() => {
    if (!visible) return;
    setFrom(0); setTo(0); setAmount(''); setDate(todayYmd()); setReference(''); setNotes(''); setError('');
  }, [visible]);

  const save = async () => {
    const value = Number(amount);
    const missing =
      !from ? 'Choose the account to move money from.'
        : !to ? 'Choose the account to move money to.'
          : from === to ? 'From and To cannot be the same account.'
            : !(value > 0) ? 'Enter an amount greater than zero.'
              : '';
    if (missing) { setError(missing); return; }
    setSaving(true);
    try {
      const res = await transferFunds(session, {
        FromBankUID: from, ToBankUID: to, Amount: value, TransferDate: date,
        ReferenceNo: reference.trim(), Notes: notes.trim(),
      });
      toast.success(String(res.Message ?? 'Funds transferred.'));
      onSaved();
    } catch (e: any) {
      setError(e instanceof ApiError ? e.message : 'Could not transfer the funds.');
    } finally {
      setSaving(false);
    }
  };

  const picker = (selected: number, onPick: (uid: number) => void) => (
    <View style={st.pills}>
      {accounts.map((a) => (
        <FilterPill key={a.uid} label={a.name} active={selected === a.uid} onPress={() => { onPick(a.uid); setError(''); }} />
      ))}
    </View>
  );

  return (
    <>
      <FormSheet
        visible={visible && !calendar}
        title="Transfer Funds"
        subtitle="Move money between your accounts"
        icon="swap-horizontal-outline"
        onClose={() => { if (!calendar) onClose(); }}
        onSave={save}
        saving={saving}
        saveLabel="Transfer"
      >
        {!!error && <T style={st.error}>{error}</T>}
        <Field label="From account" required>{picker(from, setFrom)}</Field>
        <Field label="To account" required>{picker(to, setTo)}</Field>
        <Field label="Amount" required>
          <TextInput value={amount} onChangeText={(t: string) => { setAmount(t); setError(''); }} placeholder="0.00" placeholderTextColor={lux.inkFaint} keyboardType="decimal-pad" style={st.input} />
        </Field>
        <Field label="Transfer date" required>
          <Pressable onPress={() => setCalendar(true)} style={st.dateRow}>
            <T style={st.dateTxt}>{fmtDate(date, dateFmt)}</T>
            <Ionicons name="calendar-outline" size={17} color={lux.emerald} />
          </Pressable>
        </Field>
        <Field label="Reference no (optional)">
          <TextInput value={reference} onChangeText={setReference} placeholder="UTR / cheque number" placeholderTextColor={lux.inkFaint} maxLength={100} style={st.input} />
        </Field>
        <Field label="Notes (optional)">
          <TextInput value={notes} onChangeText={setNotes} placeholder="Remarks" placeholderTextColor={lux.inkFaint} maxLength={500} style={st.input} />
        </Field>
      </FormSheet>
      <CalendarSheet
        visible={visible && calendar}
        title="Transfer date"
        value={date}
        onClose={() => setCalendar(false)}
        onSelect={(ymd) => { setDate(ymd); setCalendar(false); }}
      />
    </>
  );
}

const st = StyleSheet.create({
  field: { marginBottom: 12 },
  label: { fontFamily: font.semi, fontSize: 11.5, color: lux.inkSoft, marginBottom: 5 },
  req: { color: lux.red },
  input: {
    height: 44, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 0,
    backgroundColor: lux.white, borderWidth: 1, borderColor: lux.line, fontFamily: font.med, fontSize: 13.5, color: lux.ink,
  },
  row: { flexDirection: 'row', gap: 8 },
  sideBtn: {
    height: 44, minWidth: 52, paddingHorizontal: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
    backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine,
  },
  sideTxt: { fontFamily: font.bold, fontSize: 12.5, color: lux.emeraldDeep },
  check: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  checkTxt: { fontFamily: font.bold, fontSize: 13, color: lux.ink },
  checkSub: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted },
  note: { flexDirection: 'row', gap: 8, padding: 10, borderRadius: 12, backgroundColor: lux.goldSoft, marginBottom: 12 },
  noteTxt: { flex: 1, fontFamily: font.med, fontSize: 11.5, lineHeight: 16, color: lux.goldDeep },
  error: { fontFamily: font.semi, fontSize: 12, color: lux.red, marginBottom: 10 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  dateRow: {
    height: 44, borderRadius: 12, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: lux.white, borderWidth: 1, borderColor: lux.line,
  },
  dateTxt: { fontFamily: font.med, fontSize: 13.5, color: lux.ink },
});
