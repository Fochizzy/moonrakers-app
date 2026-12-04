import type { AlertButton, AlertStatic } from "react-native";

// React Native Web ships Alert.alert as an empty function, so in a browser every
// confirm-style flow in the app (finish game, delete group, discard a draft...)
// would silently do nothing and its callbacks would never run. This queue backs
// a browser replacement for Alert.alert that keeps React Native's contract:
// pressing any button dismisses the dialog, then runs that button's onPress.

export type WebAlertOptions = NonNullable<Parameters<AlertStatic["alert"]>[3]>;

export type WebAlertRequest = {
  id: number;
  title: string;
  message: string | null;
  buttons: AlertButton[];
  options: WebAlertOptions | null;
};

type QueueListener = (queue: readonly WebAlertRequest[]) => void;

export type BrowserDialogs = {
  alert?: (message?: string) => void;
  confirm?: (message?: string) => boolean;
};

const DEFAULT_BUTTONS: AlertButton[] = [{ text: "OK" }];

let nextAlertId = 1;
let alertQueue: WebAlertRequest[] = [];
const queueListeners = new Set<QueueListener>();

function emitQueue() {
  for (const listener of queueListeners) {
    listener(alertQueue);
  }
}

export function normalizeAlertButtons(
  buttons?: readonly (AlertButton | null | undefined)[] | null,
): AlertButton[] {
  const usable = Array.isArray(buttons)
    ? buttons.filter((button): button is AlertButton => Boolean(button))
    : [];

  return usable.length ? usable : DEFAULT_BUTTONS;
}

function runButton(button: AlertButton | null | undefined) {
  (button?.onPress as (() => void) | undefined)?.();
}

/**
 * Last-resort path for an alert raised before the in-app dialog host mounts:
 * the browser's own dialogs, mapped onto React Native's button semantics.
 */
export function resolveWithBrowserDialogs(
  request: Pick<WebAlertRequest, "title" | "message" | "buttons">,
  dialogs: BrowserDialogs = globalThis as BrowserDialogs,
) {
  const text = [request.title, request.message].filter(Boolean).join("\n\n");
  const buttons = normalizeAlertButtons(request.buttons);

  if (buttons.length === 1) {
    dialogs.alert?.(text);
    runButton(buttons[0]);
    return;
  }

  const cancelButton =
    buttons.find((button) => button.style === "cancel") ?? buttons[0] ?? null;
  const confirmButton =
    [...buttons].reverse().find((button) => button !== cancelButton) ?? null;
  const confirmed = dialogs.confirm ? dialogs.confirm(text) : false;

  runButton(confirmed ? confirmButton : cancelButton);
}

/** Drop-in for Alert.alert on web; installed by installWebAlert(). */
export function showWebAlert(
  title: string,
  message?: string,
  buttons?: AlertButton[],
  options?: WebAlertOptions,
) {
  const request: WebAlertRequest = {
    id: nextAlertId++,
    title: String(title ?? ""),
    message: message ? String(message) : null,
    buttons: normalizeAlertButtons(buttons),
    options: options ?? null,
  };

  if (queueListeners.size === 0) {
    resolveWithBrowserDialogs(request);
    return;
  }

  alertQueue = [...alertQueue, request];
  emitQueue();
}

function takeRequest(id: number) {
  const request = alertQueue.find((entry) => entry.id === id) ?? null;
  if (!request) {
    return null;
  }

  alertQueue = alertQueue.filter((entry) => entry.id !== id);
  emitQueue();
  return request;
}

/** Dismisses the dialog first, then runs the chosen button, as React Native does. */
export function pressWebAlertButton(id: number, buttonIndex: number) {
  const request = takeRequest(id);
  runButton(request?.buttons[buttonIndex]);
}

/**
 * Escape key. A lone acknowledgement button or an explicit cancel button is
 * pressed; otherwise the dialog only closes when it was opened as cancelable
 * (Android's tap-outside behavior). A destructive choice is never implied.
 */
export function cancelWebAlert(id: number) {
  const request = alertQueue.find((entry) => entry.id === id);
  if (!request) {
    return;
  }

  if (request.buttons.length === 1) {
    pressWebAlertButton(id, 0);
    return;
  }

  const cancelIndex = request.buttons.findIndex(
    (button) => button.style === "cancel",
  );
  if (cancelIndex >= 0) {
    pressWebAlertButton(id, cancelIndex);
    return;
  }

  dismissCancelableWebAlert(id);
}

/** Backdrop press: only a cancelable alert closes, mirroring Android. */
export function dismissCancelableWebAlert(id: number) {
  const request = alertQueue.find((entry) => entry.id === id);
  if (!request?.options?.cancelable) {
    return;
  }

  takeRequest(id);
  request.options.onDismiss?.();
}

export function subscribeWebAlerts(listener: QueueListener) {
  queueListeners.add(listener);
  listener(alertQueue);

  return () => {
    queueListeners.delete(listener);
  };
}

export function getWebAlertQueue(): readonly WebAlertRequest[] {
  return alertQueue;
}

/** Points Alert.alert at the in-app dialog. Call once, on web only. */
export function installWebAlert(target: Pick<AlertStatic, "alert">) {
  target.alert = showWebAlert;
}
