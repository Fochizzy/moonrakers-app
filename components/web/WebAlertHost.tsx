import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type AlertButton,
  type ViewProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Text from "@/components/ui/Text";
import { palette } from "@/theme/colors";
import { MOONRAKERS_PALETTE } from "@/theme/moonrakersPalette";
import {
  ALERT_BUTTON_GAP,
  alertButtonLabel,
  cancelWebAlert,
  dismissCancelableWebAlert,
  pickInitialFocusIndex,
  pressWebAlertButton,
  shouldStackAlertButtons,
  subscribeWebAlerts,
  type WebAlertRequest,
} from "@/lib/web/webAlert";

// Renders Alert.alert calls in the browser build (see lib/web/webAlert.ts).
// Mounted once by the root layout, on web only. Alerts queue up and show one
// at a time, in the order they were raised.

const BUTTON_TONES = {
  default: {
    backgroundColor: MOONRAKERS_PALETTE.accent,
    borderColor: MOONRAKERS_PALETTE.accent,
    color: MOONRAKERS_PALETTE.onAccent,
  },
  cancel: {
    backgroundColor: MOONRAKERS_PALETTE.raised,
    borderColor: `${MOONRAKERS_PALETTE.alloy}45`,
    color: MOONRAKERS_PALETTE.secondaryText,
  },
  destructive: {
    backgroundColor: "rgba(239,68,68,0.2)",
    borderColor: "rgba(248,113,113,0.5)",
    color: palette.red[200],
  },
} as const;

const CARD_MAX_WIDTH = 400;
const CARD_PADDING = 22;
const SIDE_GUTTER = 16;
const VERTICAL_GUTTER = 24;

// react-native-web passes onClick through to the DOM node. A Pressable would
// always carry a tabIndex, and the modal's focus trap would then park keyboard
// focus on this invisible layer instead of a button.
const BackdropLayer = View as unknown as React.ComponentType<
  ViewProps & { onClick?: () => void }
>;

function buttonTone(button: AlertButton) {
  return BUTTON_TONES[button.style ?? "default"] ?? BUTTON_TONES.default;
}

function WebAlertDialog({ request }: { request: WebAlertRequest }) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const focusButtonRef = useRef<View>(null);
  const [shown, setShown] = useState(false);

  const labels = request.buttons.map(alertButtonLabel);
  const cardWidth = Math.min(
    CARD_MAX_WIDTH,
    windowWidth - insets.left - insets.right - SIDE_GUTTER * 2,
  );
  const stacked = shouldStackAlertButtons(labels, cardWidth - CARD_PADDING * 2);
  const focusIndex = pickInitialFocusIndex(request.buttons);

  // The modal's focus trap activates when the fade-in ends (onShow) and grabs
  // the first focusable element. This effect runs after it in the same commit
  // and moves focus to the safe choice, so Enter means Cancel, not Delete.
  useEffect(() => {
    if (shown) {
      focusButtonRef.current?.focus();
    }
  }, [shown]);

  // Until the fade-in ends, focus would stay on the button that raised the
  // alert, behind the backdrop, so a second Enter or Space (a double press or
  // key repeat) would raise the same alert again. Let go of it right away.
  useLayoutEffect(() => {
    if (typeof document === "undefined") {
      return;
    }
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== document.body) {
      active.blur?.();
    }
  }, []);

  return (
    <Modal
      transparent
      visible
      animationType="fade"
      onShow={() => setShown(true)}
      onRequestClose={() => cancelWebAlert(request.id)}
    >
      <View
        style={[
          styles.backdrop,
          {
            paddingTop: VERTICAL_GUTTER + insets.top,
            paddingBottom: VERTICAL_GUTTER + insets.bottom,
            paddingLeft: SIDE_GUTTER + insets.left,
            paddingRight: SIDE_GUTTER + insets.right,
          },
        ]}
      >
        <BackdropLayer
          style={StyleSheet.absoluteFill}
          onClick={() => dismissCancelableWebAlert(request.id)}
        />
        <View
          accessibilityRole="alert"
          accessibilityLabel={request.title}
          style={styles.card}
        >
          {/* A long message scrolls inside the card; the buttons stay put. */}
          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
          >
            {request.title ? (
              <Text style={styles.title}>{request.title}</Text>
            ) : null}
            {request.message ? (
              <Text selectable style={styles.message}>
                {request.message}
              </Text>
            ) : null}
          </ScrollView>

          <View style={[styles.actions, stacked && styles.actionsStacked]}>
            {request.buttons.map((button, index) => {
              const tone = buttonTone(button);
              const label = alertButtonLabel(button);

              return (
                <Pressable
                  key={`${request.id}-${index}`}
                  ref={index === focusIndex ? focusButtonRef : undefined}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  onPress={() => pressWebAlertButton(request.id, index)}
                  style={({ pressed }) => [
                    styles.button,
                    !stacked && styles.buttonInRow,
                    {
                      backgroundColor: tone.backgroundColor,
                      borderColor: tone.borderColor,
                      opacity: pressed ? 0.78 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.buttonText, { color: tone.color }]}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

export default function WebAlertHost() {
  const [queue, setQueue] = useState<readonly WebAlertRequest[]>([]);

  // Layout phase, so the host is listening before any screen's mount effects
  // can raise an alert (which would otherwise fall back to window.confirm).
  useLayoutEffect(() => subscribeWebAlerts(setQueue), []);

  const current = queue[0] ?? null;
  if (!current) {
    return null;
  }

  // Keyed by id so back-to-back alerts mount fresh and stack above any modal
  // that was opened in between.
  return <WebAlertDialog key={current.id} request={current} />;
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: `${MOONRAKERS_PALETTE.deep}B8`,
  },
  card: {
    width: "100%",
    maxWidth: CARD_MAX_WIDTH,
    maxHeight: "100%",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: `${MOONRAKERS_PALETTE.accent}47`,
    backgroundColor: MOONRAKERS_PALETTE.surface,
    padding: CARD_PADDING,
    gap: 12,
  },
  body: {
    flexGrow: 0,
    flexShrink: 1,
  },
  bodyContent: {
    gap: 12,
  },
  title: {
    color: MOONRAKERS_PALETTE.text,
    fontSize: 19,
    fontWeight: "900",
  },
  message: {
    color: MOONRAKERS_PALETTE.secondaryText,
    fontSize: 15,
    lineHeight: 22,
  },
  actions: {
    flexDirection: "row",
    gap: ALERT_BUTTON_GAP,
    marginTop: 6,
  },
  actionsStacked: {
    flexDirection: "column",
  },
  button: {
    minHeight: 48,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  buttonInRow: {
    flex: 1,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: "900",
    textAlign: "center",
  },
});
