// The parts of a phone its user allows X-Control apart, each with what Android calls it, the same for the phone's daemon
// and for the page that asks.

// ── Permissions ──────────────────────────────────────────────────────────────

// The parts Android grants by run-time permissions, all of which a part needs; each is also listed in capacitor.config.json.
export const part_permissions = {
  calls: ["android.permission.READ_PHONE_STATE", "android.permission.READ_CALL_LOG"],
  messages: ["android.permission.READ_SMS", "android.permission.SEND_SMS"],
  contacts: ["android.permission.READ_CONTACTS"],
} as const;

export type AskedPart = keyof typeof part_permissions;
