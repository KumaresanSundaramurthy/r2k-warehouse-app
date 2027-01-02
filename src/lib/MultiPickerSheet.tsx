/**
 * Searchable multi-select overlay for filter fields whose list can grow long.
 * Same look as CustomerPickerSheet; options are loaded each time it opens.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';

import { app, font } from '@/lib/appTheme';
import { BrandLoader } from '@/lib/BrandLoader';
import { Sheet } from '@/lib/invoiceKit';
import { T } from '@/lib/T';
import { FlatList, Ionicons, Pressable, TextInput, View } from '@/lib/ThemeUI';

export type PickerOption = { id: number; label: string };

export function MultiPickerSheet({ visible, title, noun, selectedIds, load, onDone, onClose }: {
  visible: boolean;
  title: string;
  /** Plural, lower case: used in the search box and empty states */
  noun: string;
  selectedIds: number[];
  load: () => Promise<PickerOption[]>;
  onDone: (picked: PickerOption[]) => void;
  onClose: () => void;
}) {
  const [term, setTerm] = useState('');
  const [options, setOptions] = useState<PickerOption[]>([]);
  const [picked, setPicked] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!visible) return;
    setTerm('');
    setPicked(selectedIds);
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    setLoading(true);
    setError('');
    load()
      .then((list) => { if (alive) setOptions(list); })
      .catch((e: any) => { if (alive) setError(e?.message ?? `Could not load ${noun}.`); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [visible, attempt]);

  const shown = useMemo(() => {
    const q = term.trim().toLowerCase();
    return q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  }, [options, term]);

  const toggle = (id: number) => setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <Sheet
      visible={visible}
      title={title}
      subtitle={picked.length ? `${picked.length} selected` : 'You can pick more than one'}
      onClose={onClose}
      footer={
        <View style={st.foot}>
          <Pressable onPress={() => setPicked([])} style={st.clearBtn} accessibilityRole="button">
            <T style={st.clearTxt}>Clear</T>
          </Pressable>
          <Pressable
            onPress={() => onDone(options.filter((o) => picked.includes(o.id)))}
            disabled={loading || !!error}
            style={[st.doneBtn, (loading || !!error) && { opacity: 0.5 }]}
            accessibilityRole="button"
          >
            <T style={st.doneTxt}>Done</T>
          </Pressable>
        </View>
      }
    >
      <View style={st.search}>
        <Ionicons name="search-outline" size={17} color={app.ink3} />
        <TextInput
          value={term}
          onChangeText={setTerm}
          placeholder={`Search ${noun}…`}
          placeholderTextColor={app.ink3}
          style={st.searchInput}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />
        {!!term && (
          <Pressable onPress={() => setTerm('')} hitSlop={10} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={17} color={app.ink4} />
          </Pressable>
        )}
      </View>

      {loading ? (
        <View style={st.state}><BrandLoader message={`Loading ${noun}…`} size={44} /></View>
      ) : error ? (
        <View style={st.state}>
          <T style={[st.stateTxt, { color: app.red }]}>{error}</T>
          <Pressable onPress={() => setAttempt((n) => n + 1)} style={st.clearBtn}><T style={st.clearTxt}>Retry</T></Pressable>
        </View>
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(o) => String(o.id)}
          style={st.list}
          contentContainerStyle={{ gap: 6, paddingBottom: 6 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={<View style={st.state}><T style={st.stateTxt}>No {noun} found</T></View>}
          renderItem={({ item }) => {
            const on = picked.includes(item.id);
            return (
              <Pressable
                onPress={() => toggle(item.id)}
                style={[st.row, on && st.rowOn]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={item.label}
              >
                <T style={st.label} numberOfLines={1}>{item.label}</T>
                <Ionicons name={on ? 'checkbox' : 'square-outline'} size={20} color={on ? '#1B6B46' : app.ink4} />
              </Pressable>
            );
          }}
        />
      )}
    </Sheet>
  );
}

const st = StyleSheet.create({
  search: {
    height: 46, borderRadius: 14, backgroundColor: app.surfaceSunken,
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12,
  },
  searchInput: { flex: 1, fontSize: 13.5, fontFamily: font.med, color: app.ink, padding: 0, height: '100%' },
  list: { maxHeight: 380, marginTop: 10 },
  state: { alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 26 },
  stateTxt: { fontSize: 12.5, fontFamily: font.med, color: app.ink3 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 12,
    borderRadius: 15, backgroundColor: app.surface, borderWidth: 1, borderColor: 'rgba(238,232,223,0.8)',
  },
  rowOn: { backgroundColor: '#EEF4F0', borderColor: '#1B6B46' },
  label: { flex: 1, fontSize: 13.5, fontFamily: font.semi, color: app.ink },
  foot: { flexDirection: 'row', gap: 10 },
  clearBtn: {
    height: 44, paddingHorizontal: 22, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#D7E3DB',
  },
  clearTxt: { fontFamily: font.bold, fontSize: 13, color: '#2F453A' },
  doneBtn: { flex: 1, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1B6B46' },
  doneTxt: { fontFamily: font.bold, fontSize: 13, color: '#FFFFFF' },
});
