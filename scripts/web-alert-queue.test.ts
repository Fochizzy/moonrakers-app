import assert from "node:assert/strict";

import {
  alertButtonLabel,
  cancelWebAlert,
  dismissCancelableWebAlert,
  getWebAlertQueue,
  installWebAlert,
  isSameAlert,
  normalizeAlertButtons,
  pickInitialFocusIndex,
  pressWebAlertButton,
  resolveWithBrowserDialogs,
  shouldStackAlertButtons,
  showWebAlert,
  subscribeWebAlerts,
  type WebAlertRequest,
} from "../lib/web/webAlert.ts";

// --- browser-dialog fallback (no host mounted yet) -----------------------------
{
  const calls: string[] = [];
  const dialogs = (confirmResult: boolean) => ({
    alert: (text?: string) => {
      calls.push(`alert:${text}`);
    },
    confirm: (text?: string) => {
      calls.push(`confirm:${text}`);
      return confirmResult;
    },
  });

  resolveWithBrowserDialogs(
    { title: "Saved", message: "All good.", buttons: [{ text: "OK", onPress: () => calls.push("ok") }] },
    dialogs(true),
  );
  assert.deepEqual(calls.splice(0), ["alert:Saved\n\nAll good.", "ok"], "one button: alert, then its onPress");

  const confirmButtons = [
    { text: "Cancel", style: "cancel" as const, onPress: () => calls.push("cancel") },
    { text: "Delete", style: "destructive" as const, onPress: () => calls.push("delete") },
  ];
  resolveWithBrowserDialogs({ title: "Delete group?", message: null, buttons: confirmButtons }, dialogs(true));
  assert.deepEqual(calls.splice(0), ["confirm:Delete group?", "delete"], "OK runs the confirming button");
  resolveWithBrowserDialogs({ title: "Delete group?", message: null, buttons: confirmButtons }, dialogs(false));
  assert.deepEqual(calls.splice(0), ["confirm:Delete group?", "cancel"], "Cancel runs the cancel button");

  resolveWithBrowserDialogs(
    {
      title: "Discard?",
      message: null,
      buttons: [
        { text: "Discard", style: "destructive", onPress: () => calls.push("discard") },
        { text: "Keep", onPress: () => calls.push("keep") },
      ],
    },
    dialogs(false),
  );
  assert.deepEqual(calls.splice(0), ["confirm:Discard?"], "the browser's Cancel never runs a destructive button");

  resolveWithBrowserDialogs(
    { title: "Pick", message: null, buttons: [{ text: "No", onPress: () => calls.push("no") }, { text: "Yes", onPress: () => calls.push("yes") }] },
    dialogs(false),
  );
  assert.deepEqual(calls.splice(0), ["confirm:Pick", "no"], "without a cancel style the first button is the way out");

  resolveWithBrowserDialogs({ title: "Hi", message: null, buttons: [] }, {});
  assert.deepEqual(calls.splice(0), [], "missing browser dialogs never throw");
}

// showWebAlert with no host listening falls back to the browser's own dialogs.
{
  const shown: string[] = [];
  const globals = globalThis as { alert?: unknown; confirm?: unknown };
  globals.confirm = (text: string) => {
    shown.push(text);
    return true;
  };
  let confirmed = false;
  showWebAlert("Finish Game?", "Records the results.", [
    { text: "Cancel", style: "cancel" },
    { text: "Submit Results", style: "destructive", onPress: () => (confirmed = true) },
  ]);
  delete globals.confirm;
  assert.deepEqual(shown, ["Finish Game?\n\nRecords the results."]);
  assert.equal(confirmed, true);
  assert.equal(getWebAlertQueue().length, 0, "nothing queues without a host");
}

// --- queue semantics with a host listening ---------------------------------------
const snapshots: Array<readonly WebAlertRequest[]> = [];
const unsubscribe = subscribeWebAlerts((queue) => snapshots.push(queue));
assert.deepEqual(snapshots.at(-1), [], "a new host receives the current queue at once");

function front() {
  const request = getWebAlertQueue()[0];
  assert.ok(request, "expected an alert on screen");
  return request;
}

// Default OK button.
showWebAlert("Heads up");
assert.equal(getWebAlertQueue().length, 1);
assert.deepEqual(front().buttons.map((button) => button.text), ["OK"], "no buttons means a lone OK");
assert.equal(front().message, null);
assert.deepEqual(normalizeAlertButtons([null, undefined]).map((button) => button.text), ["OK"]);
pressWebAlertButton(front().id, 0);
assert.equal(getWebAlertQueue().length, 0);

// Pressing a button dismisses the dialog before its onPress runs.
{
  let queueLengthDuringPress = -1;
  showWebAlert("Delete group?", "This cannot be undone.", [
    { text: "Cancel", style: "cancel" },
    {
      text: "Delete",
      style: "destructive",
      onPress: () => {
        queueLengthDuringPress = getWebAlertQueue().length;
      },
    },
  ]);
  const { id } = front();
  pressWebAlertButton(id, 1);
  assert.equal(queueLengthDuringPress, 0, "the dialog is gone when onPress runs");
  pressWebAlertButton(id, 1);
  assert.equal(queueLengthDuringPress, 0, "a second press on a dismissed alert does nothing");
}

// An alert raised from a button's onPress shows next.
{
  showWebAlert("Step one", undefined, [
    { text: "Next", onPress: () => showWebAlert("Step two") },
  ]);
  pressWebAlertButton(front().id, 0);
  assert.equal(front().title, "Step two");
  pressWebAlertButton(front().id, 0);
}

// Queue order: first raised, first shown.
{
  const order: string[] = [];
  showWebAlert("First", undefined, [{ text: "OK", onPress: () => order.push("first") }]);
  showWebAlert("Second", undefined, [{ text: "OK", onPress: () => order.push("second") }]);
  showWebAlert("Third", undefined, [{ text: "OK", onPress: () => order.push("third") }]);
  assert.deepEqual(getWebAlertQueue().map((request) => request.title), ["First", "Second", "Third"]);
  while (getWebAlertQueue().length) {
    pressWebAlertButton(front().id, 0);
  }
  assert.deepEqual(order, ["first", "second", "third"]);
  assert.deepEqual(snapshots.at(-1), [], "the host hears every change, down to an empty queue");
}

// A double press raises the same alert twice: keep one pending copy, so the
// player can't decline a delete and then confirm the duplicate by habit.
{
  const deletes: string[] = [];
  const raiseDelete = () =>
    showWebAlert("Delete Game", "This removes the game for everyone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => deletes.push("deleted") },
    ]);
  raiseDelete();
  raiseDelete();
  assert.equal(getWebAlertQueue().length, 1, "an identical pending alert is not queued twice");
  pressWebAlertButton(front().id, 0);
  assert.equal(getWebAlertQueue().length, 0);
  assert.deepEqual(deletes, []);

  raiseDelete();
  assert.equal(getWebAlertQueue().length, 1, "once answered, the same alert can be raised again");
  pressWebAlertButton(front().id, 0);

  showWebAlert("Saved");
  showWebAlert("Saved", "With details");
  showWebAlert("Saved", undefined, [{ text: "Great" }]);
  assert.equal(getWebAlertQueue().length, 3, "a different message or different buttons is a new alert");
  while (getWebAlertQueue().length) {
    pressWebAlertButton(front().id, 0);
  }

  const base = { title: "T", message: null, buttons: [{ text: "OK" }] };
  assert.equal(isSameAlert(base, { ...base, buttons: [{ text: "OK", style: "default" }] }), true);
  assert.equal(isSameAlert(base, { ...base, buttons: [{ text: "OK", style: "destructive" }] }), false);
}

// Escape semantics.
{
  const events: string[] = [];

  showWebAlert("Saved", undefined, [{ text: "Great", onPress: () => events.push("ack") }]);
  cancelWebAlert(front().id);
  assert.deepEqual(events.splice(0), ["ack"], "Escape acknowledges a lone button");

  showWebAlert("Undo last turn?", undefined, [
    { text: "Keep it", style: "cancel", onPress: () => events.push("keep") },
    { text: "Undo turn", style: "destructive", onPress: () => events.push("undo") },
  ]);
  cancelWebAlert(front().id);
  assert.deepEqual(events.splice(0), ["keep"], "Escape presses the explicit cancel button");

  showWebAlert("Choose", undefined, [
    { text: "Overwrite", style: "destructive", onPress: () => events.push("overwrite") },
    { text: "Merge", onPress: () => events.push("merge") },
  ]);
  const stuck = front().id;
  cancelWebAlert(stuck);
  assert.deepEqual(events.splice(0), [], "without a cancel button Escape never picks a choice");
  assert.equal(front().id, stuck, "a non-cancelable alert stays open on Escape");
  pressWebAlertButton(stuck, 1);
  events.splice(0);

  showWebAlert("Delete forever?", undefined, [
    { text: "Delete", style: "destructive", onPress: () => events.push("delete") },
  ]);
  const lone = front().id;
  cancelWebAlert(lone);
  assert.deepEqual(events.splice(0), [], "Escape never presses a lone destructive button");
  assert.equal(front().id, lone);
  pressWebAlertButton(lone, 0);
  events.splice(0);

  showWebAlert(
    "Choose",
    undefined,
    [
      { text: "Overwrite", style: "destructive", onPress: () => events.push("overwrite") },
      { text: "Merge", onPress: () => events.push("merge") },
    ],
    { cancelable: true, onDismiss: () => events.push("dismissed") },
  );
  cancelWebAlert(front().id);
  assert.deepEqual(events.splice(0), ["dismissed"], "a cancelable alert closes on Escape and calls onDismiss");
  assert.equal(getWebAlertQueue().length, 0);
}

// Backdrop: only a cancelable alert closes.
{
  const events: string[] = [];
  showWebAlert("Not cancelable", undefined, [
    { text: "Cancel", style: "cancel", onPress: () => events.push("cancel") },
    { text: "Go", onPress: () => events.push("go") },
  ]);
  const id = front().id;
  dismissCancelableWebAlert(id);
  assert.equal(front().id, id, "a tap outside leaves a non-cancelable alert open");
  assert.deepEqual(events, []);
  pressWebAlertButton(id, 0);
  assert.deepEqual(events.splice(0), ["cancel"]);

  showWebAlert("Cancelable", undefined, [{ text: "Go", onPress: () => events.push("go") }], {
    cancelable: true,
    onDismiss: () => events.push("dismissed"),
  });
  dismissCancelableWebAlert(front().id);
  assert.deepEqual(events.splice(0), ["dismissed"], "a tap outside closes a cancelable alert without pressing anything");
  assert.equal(getWebAlertQueue().length, 0);

  dismissCancelableWebAlert(9999);
  cancelWebAlert(9999);
  pressWebAlertButton(9999, 0);
  assert.equal(getWebAlertQueue().length, 0, "unknown ids are ignored");
}

unsubscribe();

// After the host unmounts, alerts fall back to the browser again.
{
  let ran = false;
  showWebAlert("Gone", undefined, [{ text: "OK", onPress: () => (ran = true) }]);
  assert.equal(ran, true);
  assert.equal(getWebAlertQueue().length, 0);
}

// --- dialog presentation helpers ---------------------------------------------------
assert.equal(alertButtonLabel({ text: "  Delete " }), "Delete");
assert.equal(alertButtonLabel({}), "OK");
assert.equal(alertButtonLabel(null), "OK");

assert.equal(pickInitialFocusIndex([{ text: "Delete", style: "destructive" }, { text: "Cancel", style: "cancel" }]), 1);
assert.equal(pickInitialFocusIndex([{ text: "Keep" }, { text: "Discard", style: "destructive" }]), 0);
assert.equal(pickInitialFocusIndex([{ text: "Discard", style: "destructive" }, { text: "Keep" }]), 1);
assert.equal(pickInitialFocusIndex([{ text: "OK" }]), 0);
assert.equal(pickInitialFocusIndex([{ text: "Delete", style: "destructive" }]), -1, "focus never lands on a destructive choice");

// A 320px phone leaves 244px for the row (320 - 2 * 16 gutter - 2 * 22 padding).
assert.equal(shouldStackAlertButtons(["Cancel", "Delete"], 244), false);
assert.equal(shouldStackAlertButtons(["Cancel", "Submit Results"], 244), true, "a long label stacks the buttons on a small phone");
assert.equal(shouldStackAlertButtons(["Cancel", "Submit Results"], 356), false, "the same pair fits side by side on a wide window");
assert.equal(shouldStackAlertButtons(["One", "Two", "Three"], 1000), true, "three or more buttons always stack");
assert.equal(shouldStackAlertButtons(["A very long acknowledgement label"], 100), false, "a lone button never stacks");

// --- installation -------------------------------------------------------------------
const target = { alert: (() => undefined) as typeof showWebAlert };
installWebAlert(target);
assert.equal(target.alert, showWebAlert, "Alert.alert now routes to the web queue");

console.log("web-alert-queue.test.ts passed");
