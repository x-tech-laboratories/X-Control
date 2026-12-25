// The desktop's notifications as programs show them, read by watching the session bus for calls to
// org.freedesktop.Notifications' Notify, as Valent's fdo plugin does; busctl prints each call as a line of JSON. Each
// one is followed until it closes from the server's answer, which gives its id, and its NotificationClosed signal.

// ── Imports ──────────────────────────────────────────────────────────────────

import { run_program, whole_lines } from "@x-tech-laboratories/x-app/agent/programs";

import type { DesktopNotice, DesktopNotices, NoticeTracker, ShownNotice } from "./services.ts";

// ── Reading ──────────────────────────────────────────────────────────────────

// The notification one of busctl's JSON lines describes, or null for any other line.
export function read_notify_call(line: string): DesktopNotice | null {
  let message: { member?: unknown; payload?: { data?: unknown } };
  try {
    message = JSON.parse(line) as typeof message;
  } catch {
    return null;
  }
  if (message.member !== "Notify" || !Array.isArray(message.payload?.data)) return null;
  const [app, , , title, body, , hints] = message.payload.data as unknown[];
  const urgency = (hints as Record<string, { data?: unknown }> | undefined)?.urgency?.data;
  return {
    app: typeof app === "string" ? app : "",
    title: typeof title === "string" ? title : "",
    body: typeof body === "string" ? body : "",
    urgency: urgency === 0 ? "low" : urgency === 2 ? "critical" : "normal",
  };
}

// A notification's buttons' labels, from Notify's list of keys and labels.
function action_labels(actions: unknown): string[] {
  if (!Array.isArray(actions)) return [];
  return actions.filter((_value, index) => index % 2 === 1).filter((label): label is string => typeof label === "string" && label !== "");
}

interface BusLine {
  type?: unknown;
  member?: unknown;
  cookie?: unknown;
  reply_cookie?: unknown;
  payload?: { data?: unknown };
}

// Reads busctl's lines for Notify calls, the server's answers giving their ids, and NotificationClosed, and tells the tracker.
export function notice_line_reader(tracker: NoticeTracker): (line: string) => void {
  // Calls waiting for their answer, by the call's cookie; the oldest go once there are many.
  const waiting = new Map<number, Omit<ShownNotice, "id"> & { replaces: number }>();
  return (line) => {
    let message: BusLine;
    try {
      message = JSON.parse(line) as BusLine;
    } catch {
      return;
    }
    const data = Array.isArray(message.payload?.data) ? (message.payload.data as unknown[]) : [];
    if (message.type === "method_call" && message.member === "Notify" && typeof message.cookie === "number") {
      const notice = read_notify_call(line);
      if (!notice) return;
      waiting.set(message.cookie, { ...notice, actions: action_labels(data[5]), replaces: typeof data[1] === "number" ? data[1] : 0 });
      if (waiting.size > 100) waiting.delete(waiting.keys().next().value!);
      return;
    }
    if (message.type === "method_return" && typeof message.reply_cookie === "number") {
      const call = waiting.get(message.reply_cookie);
      if (!call) return;
      waiting.delete(message.reply_cookie);
      const id = typeof data[0] === "number" && data[0] > 0 ? data[0] : call.replaces;
      const { replaces: _replaces, ...notice } = call;
      if (id > 0) tracker.shown({ ...notice, id });
      return;
    }
    if (message.type === "signal" && message.member === "NotificationClosed" && typeof data[0] === "number") tracker.closed(data[0]);
  };
}

// ── Watching ─────────────────────────────────────────────────────────────────

const match = "type=method_call,interface=org.freedesktop.Notifications,member=Notify";
// The calls, the server's answers to them, and its signal that one closed.
const tracking_matches = [match, "type=method_return,sender=org.freedesktop.Notifications", "type=signal,interface=org.freedesktop.Notifications,member=NotificationClosed"];
const bus_path = ["org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications"];

export function linux_notices(log: (message: string) => void = () => {}): DesktopNotices {
  const listeners = new Set<(notice: DesktopNotice) => void>();
  let controller: AbortController | null = null;
  const trackers = new Set<NoticeTracker>();
  let tracking: AbortController | null = null;
  const tracked = notice_line_reader({ shown: (notice) => trackers.forEach((each) => each.shown(notice)), closed: (id) => trackers.forEach((each) => each.closed(id)) });

  // busctl runs while anyone listens, and starts again after it ends, waiting longer each time up to five minutes.
  async function run(signal: AbortSignal, matches: string[] = [match], on_line?: (line: string) => void): Promise<void> {
    let delay = 1;
    while (!signal.aborted) {
      const started = Date.now();
      const lines = whole_lines({
        write: (chunk) => {
          for (const line of String(chunk).split("\n")) {
            if (on_line) {
              on_line(line);
              continue;
            }
            const notice = read_notify_call(line);
            if (notice) for (const listener of listeners) listener(notice);
          }
        },
      });
      const result = await run_program(["busctl", "--user", "monitor", ...matches.flatMap((each) => ["--match", each]), "--json=short"], { signal, stdout: "show", out: lines, stderr: "keep", on_host: true }).catch((error: unknown) => ({ exit_code: -1, stderr: String(error), stdout: "" }));
      lines.flush();
      if (signal.aborted) return;
      if (Date.now() - started > 60_000) delay = 1;
      log(`desktop notifications: busctl ended (${result.stderr.trim().split("\n")[0] || `exit code ${result.exit_code}`}); watching again in ${delay} s`);
      await new Promise((resolve) => setTimeout(resolve, delay * 1000));
      delay = Math.min(delay * 2, 300);
    }
  }

  return {
    watch(listener) {
      listeners.add(listener);
      if (!controller) {
        controller = new AbortController();
        void run(controller.signal);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          controller?.abort();
          controller = null;
        }
      };
    },
    track(tracker) {
      trackers.add(tracker);
      if (!tracking) {
        tracking = new AbortController();
        void run(tracking.signal, tracking_matches, tracked);
      }
      return () => {
        trackers.delete(tracker);
        if (trackers.size === 0) {
          tracking?.abort();
          tracking = null;
        }
      };
    },
    async dismiss(id) {
      const result = await run_program(["busctl", "--user", "call", ...bus_path, "CloseNotification", "u", String(id)], { stdout: "keep", stderr: "keep", on_host: true });
      if (result.exit_code !== 0) throw new Error(`Could not close the notification: ${result.stderr.trim() || `exit code ${result.exit_code}`}`);
    },
  };
}
