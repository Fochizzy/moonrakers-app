import * as Haptics from "expo-haptics";

function run(effect: () => Promise<void>) {
  // Expo selects the device or browser implementation. Feedback is optional
  // on systems without a vibration motor.
  return effect().catch(() => {});
}

/** Light tick for incrementing a counter, toggling a chip, cycling a choice. */
export function selectionFeedback() {
  run(() => Haptics.selectionAsync());
}

/** Medium thud for a committed action: saving a turn, confirming an edit. */
export function commitFeedback() {
  void commitFeedbackAsync();
}

/** Wait for commit feedback before starting an animation or transition. */
export async function commitFeedbackAsync() {
  return run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
}

/** Heavy notification for finishing a game. */
export function successFeedback() {
  run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
}

/** Buzz for a rejected action: invalid turn, blocked submit. */
export function warningFeedback() {
  run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
}
