import React from 'react';
import { View, StyleSheet } from 'react-native';
import Text from '@/components/ui/Text';
import { ELO_BAND_COLORS, formatElo, getEloBand } from '@/utils/ratingDisplay';

type Props = {
  rating: number;
  size?: 'sm' | 'md';
  label?: string;
  uppercase?: boolean;
};

export default function RankBadge({
  rating,
  size = 'md',
  label,
  uppercase = true,
}: Props) {
  const palette = ELO_BAND_COLORS[getEloBand(rating)];
  const display = (label ?? `ELO ${formatElo(rating)}`).replace(/^@/, '');
  const text = uppercase ? display.toUpperCase() : display;

  return (
    <View
      style={[
        styles.base,
        size === 'sm' ? styles.sm : styles.md,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          shadowColor: palette.text,
        },
      ]}
    >
      <View style={[styles.dot, { backgroundColor: palette.text }]} />
      <Text
        style={[
          styles.text,
          size === 'sm' ? styles.textSm : styles.textMd,
          { color: palette.text },
        ]}
        numberOfLines={1}
      >
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  sm: {
    minHeight: 22,
    paddingHorizontal: 8,
  },
  md: {
    minHeight: 26,
    paddingHorizontal: 10,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 999,
    marginRight: 6,
  },
  text: {
    fontWeight: '800',
    letterSpacing: 0.8,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  textSm: {
    fontSize: 12,
    lineHeight: 16,
  },
  textMd: {
    fontSize: 12,
    lineHeight: 16,
  },
});

