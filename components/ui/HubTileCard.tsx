import { palette as themePalette } from "@/theme/colors";
import React, { useState } from "react";
import { Link, type Href } from "expo-router";
import { Pressable, StyleProp, StyleSheet, View, ViewStyle, useWindowDimensions, type ImageSourcePropType } from "react-native";

import ArtworkButtonIcon from "@/components/ui/ArtworkButtonIcon";
import Text from "@/components/ui/Text";
import { MOONRAKERS_PALETTE } from "@/theme/moonrakersPalette";
import type { AppIconKey } from "@/utils/iconAccess";

type HubTileCardProps = {
  description?: string;
  emphasis?: "default" | "large";
  iconKey?: AppIconKey | null;
  artwork?: ImageSourcePropType;
  layout?: "graphic" | "text" | "graphic-horizontal";
  title: string;
  href: Href;
  badge?: string;
  style?: StyleProp<ViewStyle>;
};

export default function HubTileCard({
  description,
  emphasis = "default",
  iconKey,
  artwork,
  layout,
  title,
  href,
  badge,
  style,
}: HubTileCardProps) {
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [focused, setFocused] = useState(false);
  const { height } = useWindowDimensions();
  const isLarge = emphasis === "large";
  const resolvedLayout = layout ?? (iconKey ? "graphic" : "text");
  const isHorizontal = resolvedLayout === "graphic-horizontal";
  const isTextOnly = resolvedLayout === "text";
  const compact = height < 680;
  const iconSize = compact
    ? (isHorizontal ? 54 : 58)
    : isLarge
      ? (isHorizontal ? 82 : 94)
      : (isHorizontal ? 72 : 80);

  return (
    <Link href={href} push asChild>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={[title, description, badge].filter(Boolean).join(". ")}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={StyleSheet.flatten([
          styles.card,
          isLarge ? styles.cardLarge : null,
          isHorizontal && styles.cardHorizontalGraphic,
          isTextOnly && styles.cardText,
          style,
          compact && styles.cardCompact,
          hovered && styles.cardHovered,
          pressed && styles.cardPressed,
          focused && styles.cardFocused,
        ])}
      >
        {iconKey ? (
          <ArtworkButtonIcon
            iconKey={iconKey}
            artwork={artwork}
            size={iconSize}
            highlighted={hovered || focused}
            pressed={pressed}
          />
        ) : null}

        <View style={[styles.content, isHorizontal && styles.contentHorizontalGraphic]}>
          <View
            style={[
              styles.copy,
              isLarge && styles.copyLarge,
              (isTextOnly || isHorizontal) && styles.copyLeft,
            ]}
          >
            <Text
              variant="sectionTitle"
              style={[
                styles.title,
                isLarge && styles.titleLarge,
                isHorizontal && styles.textLeft,
              ]}
            >
              {title}
            </Text>
            {description ? (
              <Text
                variant="caption"
                numberOfLines={2}
                style={[
                  styles.description,
                  isLarge && styles.descriptionLarge,
                  (isTextOnly || isHorizontal) && styles.textLeft,
                ]}
              >
                {description}
              </Text>
            ) : null}
          </View>

          {badge ? (
            <View style={[styles.badge, isHorizontal && styles.badgeHorizontalGraphic]}>
              <Text style={styles.badgeText}>{badge}</Text>
            </View>
          ) : null}
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  card: {
    flexBasis: "48%",
    minHeight: 196,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: `${MOONRAKERS_PALETTE.alloy}38`,
    borderTopColor: `${MOONRAKERS_PALETTE.accent}64`,
    borderBottomColor: MOONRAKERS_PALETTE.deep,
    borderBottomWidth: 5,
    backgroundColor: MOONRAKERS_PALETTE.surface,
    paddingHorizontal: 16,
    paddingVertical: 18,
    gap: 16,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  cardLarge: {
    borderRadius: 26,
    paddingHorizontal: 18,
    paddingVertical: 20,
    gap: 18,
  },
  cardCompact: {
    paddingVertical: 7,
    gap: 6,
  },
  cardHovered: {
    backgroundColor: MOONRAKERS_PALETTE.raised,
    borderColor: MOONRAKERS_PALETTE.steel,
  },
  cardPressed: {
    backgroundColor: MOONRAKERS_PALETTE.background,
    transform: [{ translateY: 2 }, { scale: 0.99 }],
  },
  cardFocused: {
    borderColor: MOONRAKERS_PALETTE.accent,
    borderTopColor: MOONRAKERS_PALETTE.accent,
  },
  cardText: {
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  cardHorizontalGraphic: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    gap: 18,
  },
  content: {
    width: "100%",
    gap: 12,
    alignItems: "center",
  },
  contentHorizontalGraphic: {
    flex: 1,
    width: "auto",
    minWidth: 0,
    alignItems: "flex-start",
    justifyContent: "center",
  },
  copy: {
    width: "100%",
    gap: 6,
    alignItems: "center",
  },
  copyLarge: {
    gap: 10,
  },
  copyLeft: {
    alignItems: "flex-start",
  },
  title: {
    textAlign: "center",
  },
  titleLarge: {
    fontSize: 20,
    lineHeight: 24,
  },
  description: {
    textAlign: "center",
    lineHeight: 18,
  },
  descriptionLarge: {
    fontSize: 16,
    lineHeight: 21,
  },
  textLeft: {
    textAlign: "left",
  },
  badge: {
    marginTop: "auto",
    alignSelf: "center",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  badgeHorizontalGraphic: {
    marginTop: 0,
    alignSelf: "flex-start",
  },
  badgeText: {
    color: themePalette.slate[100],
    fontSize: 12,
    fontWeight: "800",
  },
});
