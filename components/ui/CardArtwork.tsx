import React, { useState, type ReactNode } from "react";
import { Image, Modal, ScrollView, StyleSheet, View, useWindowDimensions, type ImageStyle, type StyleProp } from "react-native";
import { flightCardThumbnail } from "@moonrakers/analytics-contract";
import ActionButton from "@/components/ui/ActionButton";
import Text from "@/components/ui/Text";
import { colors } from "@/theme/colors";

type PictureProps = { uri: string | null; label: string; full?: boolean; style?: StyleProp<ImageStyle> };

export function CardPicture({ uri, label, full = false, style }: PictureProps) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const source = uri && (full ? uri : flightCardThumbnail(uri));
  if (!source || failedSource === source) {
    return <View style={styles.fallback}><Text variant="caption">Art unavailable</Text></View>;
  }
  return (
    <Image
      accessibilityLabel={label + " card artwork"}
      accessibilityIgnoresInvertColors
      source={{ uri: source }}
      resizeMode="contain"
      style={style}
      onError={() => setFailedSource(source)}
    />
  );
}

export function CardArtworkDialog({ title, uri, onClose, children }: {
  title: string; uri: string | null; onClose: () => void; children?: ReactNode;
}) {
  const { height } = useWindowDimensions();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View accessibilityViewIsModal style={styles.dialog}>
          <Text variant="sectionTitle">{title}</Text>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.contents}>
            <CardPicture uri={uri} label={title} full style={{ width: "100%", height: Math.min(420, height * 0.52) }} />
            {children}
          </ScrollView>
          <ActionButton title="Close card" variant="primary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fallback: { alignItems: "center", justifyContent: "center", padding: 5 },
  overlay: { flex: 1, justifyContent: "center", padding: 16, backgroundColor: colors.background.deep },
  dialog: { width: "100%", maxWidth: 520, maxHeight: "93%", alignSelf: "center", gap: 10,
    padding: 16, borderRadius: 14, backgroundColor: colors.surface.card },
  scroll: { flexGrow: 0, flexShrink: 1 },
  contents: { gap: 14 },
});
