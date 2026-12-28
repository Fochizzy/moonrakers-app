import React, { useState, type ReactNode } from "react";
import { Image, Modal, ScrollView, StyleSheet, View, useWindowDimensions, type ImageStyle, type StyleProp } from "react-native";
import { flightCardThumbnail } from "@moonrakers/analytics-contract";
import ActionButton from "@/components/ui/ActionButton";
import Text from "@/components/ui/Text";
import { colors } from "@/theme/colors";

type PictureProps = { uri: string | null; label: string; description?: string; full?: boolean; style?: StyleProp<ImageStyle> };

export function CardPicture({ uri, label, description, full = false, style }: PictureProps) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const [size, setSize] = useState<{ uri: string; ratio: number } | null>(null);
  const source = uri && (full ? uri : flightCardThumbnail(uri));
  if (!source || failedSource === source) {
    return <View style={styles.fallback}>
      <Text variant="caption">Art unavailable</Text>
      {description && <Text style={styles.fallbackText}>{description}</Text>}
    </View>;
  }
  return (
    <Image
      accessibilityLabel={label + " card artwork" + (description ? ". " + description : "")}
      accessibilityIgnoresInvertColors
      source={{ uri: source }}
      resizeMode="contain"
      style={[full && { width: "100%", aspectRatio: size?.uri === source ? size.ratio : 1 }, style]}
      onLoad={full ? ({ nativeEvent }) => {
        // Native supplies source dimensions. React Native Web forwards the loaded image's event.
        const target = (nativeEvent as { target?: { naturalWidth?: number; naturalHeight?: number } }).target;
        const width = nativeEvent.source?.width ?? target?.naturalWidth;
        const height = nativeEvent.source?.height ?? target?.naturalHeight;
        if (width && height) setSize({ uri: source, ratio: width / height });
      } : undefined}
      onError={() => setFailedSource(source)}
    />
  );
}

export function CardArtworkDialog({ title, uri, description, onClose, children }: {
  title: string; uri: string | null; description?: string; onClose: () => void; children?: ReactNode;
}) {
  const { width } = useWindowDimensions();
  const [artWidth, setArtWidth] = useState(0);
  const [zoom, setZoom] = useState(false);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.overlay, width < 600 && styles.phoneOverlay]}>
        <View accessibilityViewIsModal style={[styles.dialog, width < 600 && styles.phoneDialog]}>
          <Text variant="sectionTitle">{title}</Text>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.contents}>
            <View onLayout={event => setArtWidth(event.nativeEvent.layout.width)}>
              {zoom && artWidth > 0 ? (
                <ScrollView horizontal nestedScrollEnabled directionalLockEnabled>
                  <CardPicture uri={uri} label={title} description={description} full style={{ width: artWidth * 2 }} />
                </ScrollView>
              ) : <CardPicture uri={uri} label={title} description={description} full />}
            </View>
            {children}
          </ScrollView>
          <View style={styles.buttons}>
            {!!uri && <ActionButton title={zoom ? "Fit picture" : "Zoom 2×"} variant="ghost"
              style={styles.button} onPress={() => setZoom(!zoom)} />}
            <ActionButton title="Close card" variant="primary" style={styles.button} onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fallback: { alignItems: "center", justifyContent: "center", gap: 5, padding: 8 },
  fallbackText: { fontSize: 17, lineHeight: 25, color: colors.text.primary },
  overlay: { flex: 1, justifyContent: "center", padding: 16, backgroundColor: colors.background.deep },
  phoneOverlay: { paddingHorizontal: 6 },
  dialog: { width: "100%", maxWidth: 660, maxHeight: "96%", alignSelf: "center", gap: 10,
    padding: 16, borderRadius: 14, backgroundColor: colors.surface.card },
  phoneDialog: { paddingHorizontal: 8 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  contents: { gap: 14 },
  buttons: { flexDirection: "row", gap: 8 },
  button: { flex: 1, minWidth: 0 },
});
