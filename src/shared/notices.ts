// The kinds of things X-Control tells its user while the page is not in front of them, each with a switch of its own.

// ── Kinds ────────────────────────────────────────────────────────────────────

export const notice_kinds = [
  { kind: "ping", label: "Pings", hint: "A device pings this one." },
  { kind: "file_received", label: "Links and text received", hint: "A device shares a link or text with this one." },
  { kind: "find_my_device", label: "Find my device", hint: "A device rings this one to find it." },
  { kind: "call", label: "Calls", hint: "A linked phone that shows its calls here rings, or missed one." },
  { kind: "battery_low", label: "Low batteries", hint: "A device's battery falls to the level you chose on its page." },
  { kind: "mirrored_notification", label: "Other devices' notifications", hint: "A linked X-Control device shows a notification, where you chose to see its notifications here." },
] as const;

export type NoticeKind = (typeof notice_kinds)[number]["kind"];

export interface Notice {
  kind: NoticeKind;
  // A newer notice with the same key replaces the older one.
  key: string;
  title: string;
  body: string;
  // The page's route the notice opens, such as "#/devices/<id>".
  route?: string;
  urgency?: "low" | "normal" | "critical";
}

// Each kind's switch under Settings → Desktop app, and on a phone working on a computer elsewhere, on unless turned off.
export const notice_switches: Record<string, { default: boolean; label: string; hint: string }> = Object.fromEntries(notice_kinds.map((entry) => [`notify_${entry.kind}`, { default: true, label: entry.label, hint: entry.hint }]));
