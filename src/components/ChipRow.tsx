import React from 'react';
import { ScrollView, Text, TouchableOpacity, StyleSheet } from 'react-native';
import colors from '../theme/colors';

interface Props<K extends string> {
  options: Record<K, string>;
  value: K;
  onChange: (key: K) => void;
  /** Accessibility label prefix, e.g. "Map style". */
  label: string;
}

/** A horizontal row of selectable chips. */
export default function ChipRow<K extends string>({ options, value, onChange, label }: Props<K>) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {(Object.keys(options) as K[]).map(key => {
        const active = key === value;
        return (
          <TouchableOpacity
            key={key}
            style={[styles.chip, active && styles.active]}
            onPress={() => onChange(key)}
            accessibilityLabel={`${label}: ${options[key]}`}
            accessibilityState={{ selected: active }}
          >
            <Text style={[styles.text, active && styles.activeText]}>{options[key]}</Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8, paddingVertical: 2 },
  chip: { borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  active: { backgroundColor: colors.primary, borderColor: colors.primary },
  text: { color: colors.white, fontSize: 12, fontWeight: '600' },
  activeText: { color: colors.background },
});
