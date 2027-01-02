/** Invoice form sections: which bank received the money, and which signature prints. */
import React from 'react';
import { ActivityIndicator, Image, StyleProp, StyleSheet, ViewStyle } from 'react-native';

import type { InvoiceBankAccount, TransSignature } from '@/lib/api';
import { app, font } from '@/lib/appTheme';
import { T } from '@/lib/T';
import { Ionicons, Pressable, ScrollView, View } from '@/lib/ThemeUI';

const masked = (no?: string | null) => (no ? `•••• ${String(no).slice(-4)}` : '');

export function BankPicker({ banks, selected, onSelect, style }: {
  banks: InvoiceBankAccount[];
  selected: number;
  onSelect: (uid: number) => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[st.bankWrap, style]}>
      <T style={st.caption}>Received in bank</T>
      {banks.length === 0 ? (
        <T style={st.hint}>No bank account added yet. Add one in Bank & Cash Accounts.</T>
      ) : (
        banks.map((b) => {
          const uid = Number(b.BankAccountUID);
          const on = uid === selected;
          return (
            <Pressable
              key={uid}
              onPress={() => onSelect(uid)}
              style={[st.bankRow, on && st.rowOn]}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${b.BankName} ${masked(b.AccountNumber)}`}
            >
              <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={19} color={on ? app.coral : app.ink4} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T style={st.bankName} numberOfLines={1}>{[b.BankName, masked(b.AccountNumber)].filter(Boolean).join('  ')}</T>
                <T style={st.bankSub} numberOfLines={1}>{[b.AccountName, b.BranchName, b.UPIId].filter(Boolean).join(' · ')}</T>
              </View>
            </Pressable>
          );
        })
      )}
    </View>
  );
}

/** signatures: null while loading. selected 0 = print without a signature. */
export function SignaturePicker({ signatures, error, selected, onSelect, onRetry }: {
  signatures: TransSignature[] | null;
  error: string;
  selected: number;
  onSelect: (uid: number) => void;
  onRetry: () => void;
}) {
  if (error) {
    return (
      <Pressable onPress={onRetry} style={st.retry}>
        <T style={[st.hint, { color: app.red }]}>{error} Tap to retry.</T>
      </Pressable>
    );
  }
  if (!signatures) return <ActivityIndicator color={app.coral} style={{ paddingVertical: 14 }} />;
  if (signatures.length === 0) return <T style={st.hint}>No signatures yet. Add one in Profile → Signatures.</T>;

  const cards: Array<TransSignature | null> = [null, ...signatures];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }} contentContainerStyle={{ gap: 9 }} keyboardShouldPersistTaps="handled">
      {cards.map((sig) => {
        const uid = sig ? Number(sig.SignatureUID) : 0;
        const on = uid === selected;
        return (
          <Pressable
            key={uid}
            onPress={() => onSelect(uid)}
            style={[st.sigCard, on && st.rowOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={sig ? sig.Label || 'Signature' : 'No signature'}
          >
            <View style={st.sigBox}>
              {sig?.ImgSrc
                ? <Image source={{ uri: sig.ImgSrc }} style={st.sigImg} resizeMode="contain" />
                : <Ionicons name={sig ? 'pencil-outline' : 'remove-circle-outline'} size={20} color={app.ink4} />}
            </View>
            <T style={st.sigName} numberOfLines={1}>{sig ? sig.Label || 'Signature' : 'None'}</T>
            {!!sig && Number(sig.IsDefault) === 1 && <T style={st.sigDefault}>Default</T>}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const st = StyleSheet.create({
  bankWrap: { marginTop: 13, gap: 8 },
  caption: { fontSize: 9.5, fontFamily: font.bold, letterSpacing: 0.9, textTransform: 'uppercase', color: app.ink3 },
  hint: { fontSize: 12, fontFamily: font.med, color: app.ink3, marginTop: 8 },
  bankRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12,
    borderRadius: 14, borderWidth: 1, borderColor: app.line, backgroundColor: app.surface,
  },
  rowOn: { borderColor: app.coral, backgroundColor: app.coralTint },
  bankName: { fontSize: 13, fontFamily: font.bold, color: app.ink },
  bankSub: { fontSize: 11, fontFamily: font.med, color: app.ink3, marginTop: 1 },
  retry: { paddingVertical: 6 },
  sigCard: { width: 124, padding: 8, borderRadius: 14, borderWidth: 1, borderColor: app.line, backgroundColor: app.surface, alignItems: 'center', gap: 4 },
  sigBox: { width: '100%', height: 54, borderRadius: 9, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  sigImg: { width: '100%', height: '100%' },
  sigName: { fontSize: 11.5, fontFamily: font.semi, color: app.ink },
  sigDefault: { fontSize: 9.5, fontFamily: font.bold, color: app.coralDeep },
});
