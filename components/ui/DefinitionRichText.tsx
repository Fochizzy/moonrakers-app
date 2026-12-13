import React, { useMemo, useState } from "react";
import {
  StyleProp,
  StyleSheet,
  TextStyle,
} from "react-native";
import { usePathname, useRouter } from "expo-router";

import DefinitionPreviewModal from "@/components/ui/DefinitionPreviewModal";
import DefinitionTermText from "@/components/ui/DefinitionTermText";
import Text from "@/components/ui/Text";
import {
  findDefinitionTextSegments,
} from "@/utils/definitionCatalog";
import {
  buildDefinitionsRoute,
  resolveDefinitionSourceLabel,
} from "@/utils/appRoutes";

type DefinitionRichTextProps = Omit<React.ComponentProps<typeof Text>, "children"> & {
  text: string;
  style?: StyleProp<TextStyle>;
  /**
   * How glossary terms look. `inline` (default for running copy) adds a soft
   * underline; `quiet` (default for titles, labels and values) keeps terms
   * tappable but visually plain, so headings and stat rows don't turn into a
   * wall of links.
   */
  linkAppearance?: "inline" | "quiet";
};

type TextVariant = NonNullable<React.ComponentProps<typeof Text>["variant"]>;

const INLINE_LINK_VARIANTS = new Set<TextVariant>([
  "body",
  "caption",
  "subtitle",
  "heroSubtitle",
]);

export default function DefinitionRichText({
  style,
  text,
  variant = "body",
  linkAppearance,
  ...textProps
}: DefinitionRichTextProps) {
  const appearance =
    linkAppearance ?? (INLINE_LINK_VARIANTS.has(variant) ? "inline" : "quiet");
  const termStyle = appearance === "inline" ? styles.linkText : styles.quietLinkText;
  const router = useRouter();
  const pathname = usePathname();
  const [previewTarget, setPreviewTarget] = useState<{
    metric?: string | null;
    category?: string | null;
  } | null>(null);
  const sourceLabel = resolveDefinitionSourceLabel(pathname);
  const segments = useMemo(() => findDefinitionTextSegments(text), [text]);

  const [soleSegment] = segments;

  if (segments.length === 1 && soleSegment !== undefined) {
    const segment = soleSegment;

    if (segment.type === "term") {
      return (
        <DefinitionTermText
          {...textProps}
          category={segment.category ?? null}
          containerStyle={styles.fullTermContainer}
          label={segment.text}
          metric={segment.metric ?? null}
          quiet={appearance === "quiet"}
          style={[style, termStyle]}
          variant={variant}
        />
      );
    }

    return (
      <Text {...textProps} variant={variant} style={style}>
        {segment.text}
      </Text>
    );
  }

  return (
    <>
      <Text {...textProps} variant={variant} style={style}>
        {segments.map((segment, index) => {
          if (segment.type === "text") {
            return <React.Fragment key={`text-${index}`}>{segment.text}</React.Fragment>;
          }

          return (
            <Text
              key={`term-${segment.metric ?? segment.category ?? index}-${index}`}
              variant={variant}
              onLongPress={() =>
                setPreviewTarget({
                  metric: segment.metric ?? null,
                  category: segment.category ?? null,
                })
              }
              onPress={() =>
                router.push(
                  buildDefinitionsRoute({
                    metric: segment.metric ?? null,
                    category: segment.category ?? null,
                    sourceLabel,
                  }),
                )
              }
              style={[style, termStyle]}
            >
              {segment.text}
            </Text>
          );
        })}
      </Text>

      <DefinitionPreviewModal
        visible={Boolean(previewTarget)}
        metric={previewTarget?.metric ?? null}
        category={previewTarget?.category ?? null}
        sourceLabel={sourceLabel}
        onRequestClose={() => setPreviewTarget(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  fullTermContainer: {
    alignSelf: "stretch",
    maxWidth: "100%",
    minWidth: 0,
  },
  linkText: {
    textDecorationLine: "underline",
    textDecorationColor: "rgba(147, 197, 253, 0.45)",
  },
  quietLinkText: {
    textDecorationLine: "none",
  },
});
