import React, { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  View,
  type AlertButton,
} from "react-native";

import Text from "@/components/ui/Text";
import {
  cancelWebAlert,
  dismissCancelableWebAlert,
  pressWebAlertButton,
  subscribeWebAlerts,
  type WebAlertRequest,
} from "@/lib/web/webAlert";

// Renders Alert.alert calls in the browser build (see lib/web/webAlert.ts).
// Mounted once by the root layout, on web only. Alerts queue up and show one
// at a time, in the order they were raised.

const BUTTON_TONES = {
  default: {
    backgroundColor: "rgba(168,85,247,0.28)",
    borderColor: "rgba(96,165,250,0.34)",
    color: "#F8FBFF",
  },
  cancel: {
    backgroundColor: "rgba(255,255,255,0.06)",
    borderColor: "rgba(148,163,184,0.28)",
    color: "#DCE8FF",
  },
  destructive: {
    backgroundColor: "rgba(239,68,68,0.2)",
    borderColor: "rgba(248,113,113,0.5)",
    color: "#FECACA",
  },
} as const;

function buttonTone(button: AlertButton) {
  return BUTTON_TONES[button.style ?? "default"] ?? BUTTON_TONES.default;
}

function WebAlertDialog({ request }: { request: WebAlertRequest }) {
  const stacked = request.buttons.length > 2;

  return (
    <Modal
      transparent
      visible
      animationType="fade"
      onRequestClose={() => cancelWebAlert(request.id)}
    >
      <View style={styles.backdrop}>
        <Pressable
          accessible={false}
          focusable={false}
          onPress={() => dismissCancelableWebAlert(request.id)}
          style={StyleSheet.absoluteFill}
        />
        <View
          accessibilityRole="alert"
          accessibilityLabel={request.title}
          style={styles.card}
        >
          {request.title ? (
            <Text style={styles.title}>{request.title}</Text>
          ) : null}
          {request.message ? (
            <Text style={styles.message}>{request.message}</Text>
          ) : null}

          <View style={[styles.actions, stacked && styles.actionsStacked]}>
            {request.buttons.map((button, index) => {
              const tone = buttonTone(button);
              const label = button.text?.trim() || "OK";

              return (
                <Pressable
                  key={`${request.id}-${index}`}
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

  useEffect(() => subscribeWebAlerts(setQueue), []);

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
    paddingHorizontal: 24,
    backgroundColor: "rgba(2, 4, 12, 0.72)",
  },
  card: {
    width: "100%",
    maxWidth: 400,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(96,165,250,0.28)",
    backgroundColor: "rgba(6,10,22,0.98)",
    paddingHorizontal: 22,
    paddingVertical: 22,
    gap: 12,
  },
  title: {
    color: "#FFFFFF",
    fontSize: 19,
    fontWeight: "900",
  },
  message: {
    color: "#DCE8FF",
    fontSize: 15,
    lineHeight: 22,
  },
  actions: {
    flexDirection: "row",
    gap: 10,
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
