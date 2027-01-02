/* Pickers of the price list form: several groups / customers, or one product. */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet } from 'react-native';

import { InvoiceProduct, Session, searchInvoiceProducts } from '@/lib/api';
import { font, lux } from '@/lib/appTheme';
import { Sheet } from '@/lib/invoiceKit';
import { T } from '@/lib/T';
import { Ionicons, Pressable, TextInput, View } from '@/lib/ThemeUI';

export type PickOption = { id: number; text: string };

const SearchBox = ({ value, onChange, placeholder }: { value: string; onChange: (t: string) => void; placeholder: string }) => (
  <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={lux.inkFaint} style={st.search} />
);

export function MultiPickSheet({ visible, title, options, loading, selected, onToggle, onClose }: {
  visible: boolean;
  title: string;
  options: PickOption[];
  loading: boolean;
  selected: number[];
  onToggle: (id: number) => void;
  onClose: () => void;
}) {
  const [term, setTerm] = useState('');
  const shown = options.filter((o) => o.text.toLowerCase().includes(term.trim().toLowerCase()));
  return (
    <Sheet visible={visible} title={title} subtitle={`${selected.length} selected`} onClose={onClose}>
      <SearchBox value={term} onChange={setTerm} placeholder="Search…" />
      <ScrollView style={st.list} keyboardShouldPersistTaps="handled">
        {loading ? <ActivityIndicator color={lux.emerald} style={st.note} /> : null}
        {!loading && !shown.length ? <T style={st.note}>Nothing found.</T> : null}
        {shown.slice(0, 150).map((o) => {
          const on = selected.includes(o.id);
          return (
            <Pressable key={o.id} onPress={() => onToggle(o.id)} style={st.row}>
              <Ionicons name={on ? 'checkbox' : 'square-outline'} size={19} color={on ? lux.emerald : lux.inkFaint} />
              <T style={st.name} numberOfLines={1}>{o.text}</T>
            </Pressable>
          );
        })}
      </ScrollView>
    </Sheet>
  );
}

export function ProductPickSheet({ visible, session, taken, onPick, onClose }: {
  visible: boolean;
  session: Session;
  taken: number[];
  onPick: (product: InvoiceProduct) => void;
  onClose: () => void;
}) {
  const [term, setTerm] = useState('');
  const [rows, setRows] = useState<InvoiceProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    setLoading(true);
    const timer = setTimeout(() => {
      searchInvoiceProducts(session, term)
        .then((list) => { if (alive) { setRows(list); setError(''); } })
        .catch((e: any) => { if (alive) setError(e?.message ?? 'Could not load products.'); })
        .finally(() => { if (alive) setLoading(false); });
    }, 280);
    return () => { alive = false; clearTimeout(timer); };
  }, [visible, term]);

  return (
    <Sheet visible={visible} title="Select Product" onClose={onClose}>
      <SearchBox value={term} onChange={setTerm} placeholder="Search products…" />
      <ScrollView style={st.list} keyboardShouldPersistTaps="handled">
        {loading ? <ActivityIndicator color={lux.emerald} style={st.note} /> : null}
        {!loading && (error || !rows.length) ? <T style={st.note}>{error || 'No products found.'}</T> : null}
        {rows.map((p) => {
          const used = taken.includes(p.id);
          return (
            <Pressable key={p.id} disabled={used} onPress={() => onPick(p)} style={[st.row, used && { opacity: 0.45 }]}>
              <T style={st.name} numberOfLines={2}>{p.itemName}</T>
              {used ? <T style={st.added}>Added</T> : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </Sheet>
  );
}

const st = StyleSheet.create({
  search: { height: 43, borderRadius: 11, borderWidth: 1, borderColor: '#DCE5DE', backgroundColor: '#F7F9F7', paddingHorizontal: 12, margin: 12, fontFamily: font.med, fontSize: 13.5, color: lux.ink },
  list: { maxHeight: 380, paddingHorizontal: 12, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: '#EAEFEA' },
  name: { flex: 1, fontFamily: font.semi, fontSize: 13.5, color: lux.ink },
  added: { fontFamily: font.bold, fontSize: 10.5, color: lux.inkMuted },
  note: { textAlign: 'center', paddingVertical: 18, fontFamily: font.med, fontSize: 12.5, color: lux.inkMuted },
});
