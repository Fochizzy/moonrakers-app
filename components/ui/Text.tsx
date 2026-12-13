import React from 'react';
import {
  Text as RNText,
  TextProps as RNTextProps,
  StyleSheet,
  TextStyle,
  StyleProp,
} from 'react-native';
import { useTheme } from '@/theme';

import { colors as themeColors, palette as themePalette } from '@/theme/colors';
type Variant =
  | 'title'
  | 'subtitle'
  | 'body'
  | 'caption'
  | 'eyebrow'
  | 'sectionTitle'
  | 'metricLabel'
  | 'metricValue'
  | 'pageTitle'
  | 'heroSubtitle'
  | 'utilityLabel'
  | 'button';

type Props = RNTextProps & {
  variant?: Variant;
  style?: StyleProp<TextStyle>;
  children?: React.ReactNode;
};

export default function Text({
  variant = 'body',
  style,
  children,
  ...props
}: Props) {
  const theme = useTheme();

  return (
    <RNText
      style={[
        styles.base,
        { color: theme.colors.text.primary, fontFamily: theme.fonts.family.sans },
        themedStyles(theme)[variant],
        style,
      ]}
      {...props}
    >
      {children}
    </RNText>
  );
}

function themedStyles(theme: ReturnType<typeof useTheme>) {
  return {
    title: {
      ...theme.text.title,
      color: theme.colors.text.primary,
    },
    subtitle: {
      ...theme.text.subtitle,
      color: theme.colors.text.primary,
    },
    body: {
      ...theme.text.body,
      color: themeColors.text.body,
    },
    caption: {
      ...theme.text.caption,
      color: themeColors.text.secondary,
    },
    eyebrow: {
      fontSize: 11,
      lineHeight: 16,
      fontWeight: '800' as const,
      color: themeColors.text.label,
      letterSpacing: 0.8,
      textTransform: 'uppercase' as const,
    },
    sectionTitle: {
      fontSize: 16,
      lineHeight: 20,
      fontWeight: '800' as const,
      color: themeColors.text.primary,
    },
    metricLabel: {
      fontSize: 11,
      lineHeight: 14,
      fontWeight: '800' as const,
      color: themeColors.text.subtle,
      textTransform: 'uppercase' as const,
      letterSpacing: 0.35,
    },
    metricValue: {
      fontVariant: ['tabular-nums'],
      fontSize: 16,
      lineHeight: 20,
      fontWeight: '800' as const,
      color: themeColors.text.primary,
    },
    pageTitle: {
      fontSize: 24,
      lineHeight: 30,
      fontWeight: '800' as const,
      color: themeColors.text.primary,
    },
    heroSubtitle: {
      fontSize: 14,
      lineHeight: 19,
      fontWeight: '600' as const,
      color: themePalette.slate[200],
    },
    utilityLabel: {
      fontSize: 11,
      lineHeight: 14,
      fontWeight: '800' as const,
      color: themeColors.text.body,
      letterSpacing: 0.2,
      textTransform: 'uppercase' as const,
    },
    button: {
      fontSize: 14,
      lineHeight: 19,
      fontWeight: '800' as const,
      color: themeColors.text.primary,
      letterSpacing: 0.2,
      textTransform: 'uppercase' as const,
    },
  } satisfies Record<Variant, TextStyle>;
}

const styles = StyleSheet.create({
  base: {
    includeFontPadding: false,
  },
});


