// The kinds of things X-Control tells its user while the page is not in front of them, each with a switch of its own.

// ── Kinds ────────────────────────────────────────────────────────────────────

export const notice_kinds = [
  { kind: "pair_request", label: "Pairing requests", hint: "A device asks to pair with this one." },
  { kind: "ping", label: "Pings", hint: "A device pings this one." },
  { kind: "phone_notification", label: "Phone notifications", hint: "Notifications from a paired phone, shown here as well." },
  { kind: "call", label: "Calls", hint: "A paired phone rings or misses a call." },
  { kind: "battery_low", label: "Low battery", hint: "A paired device's battery runs low." },
  { kind: "file_received", label: "Files and links received", hint: "A device shares a file, a link or text with this one." },
  { kind: "find_my_device", label: "Find my device", hint: "A device rings this one to find it." },
  { kind: "mirrored_notification", label: "Other devices' notifications", hint: "A linked X-Control device shows a notification, where you chose to see its notifications here." },
  { kind: "remote_message", label: "Messages from Home Assistant", hint: "Home Assistant sends this computer a notification." },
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
