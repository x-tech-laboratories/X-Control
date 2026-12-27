// An Android phone's calls, SIMs, text messages, contacts and lock for X-Control's plugins, through the Java handlers in
// src/java; Android gives each only once the user granted its permissions, which the phone's own page asks for.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { PhoneBridge } from "@x-tech-laboratories/x-app/phone_bridge";

import { part_permissions, type AskedPart } from "../../shared/device_status/access.ts";
import type { CallServices, ContactServices, MessageServices, SystemServices } from "./services.ts";

// ── Handlers ─────────────────────────────────────────────────────────────────

export const phone_handlers = {
  permission_state: "permission.state",
  calls_read: "calls.read",
  calls_watch: "calls.watch",
  calls_silence: "calls.silence",
  sims_read: "sim.read",
  messages_list: "messages.list",
  messages_watch: "messages.watch",
  messages_send: "messages.send",
  contacts_list: "contacts.list",
  contacts_watch: "contacts.watch",
  lock_read: "lock.read",
  lock_now: "lock.now",
  lock_watch: "lock.watch",
  share_show: "share.show",
} as const;

// X-App's event once a permission was granted or refused.
export const permission_event = "permission.changed";

// ── Shapes ───────────────────────────────────────────────────────────────────

type Given = Record<string, unknown>;

const listed = (value: unknown): Given[] => (Array.isArray(value) ? value.filter((entry): entry is Given => entry !== null && typeof entry === "object") : []);
const text_of = (value: unknown): string => (typeof value === "string" ? value : "");
const text_or_null = (value: unknown): string | null => text_of(value) || null;
const number_of = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);

// ── Services ─────────────────────────────────────────────────────────────────

export interface AndroidPhone {
  calls: CallServices;
  messages: MessageServices;
  contacts: ContactServices;
  sims: NonNullable<SystemServices["sims"]>;
  session: SystemServices["session"];
  show_shared: NonNullable<SystemServices["show_shared"]>;
}

export function android_phone(bridge: PhoneBridge): AndroidPhone {
  // Whether every permission of the part is granted.
  const allowed = (part: AskedPart) => async (): Promise<boolean> => {
    const names = part_permissions[part];
    const states = await bridge.call<Given>(phone_handlers.permission_state, { names });
    return names.every((name) => states?.[name] === "granted" || states?.[name] === "not_needed");
  };
  const lock_state = async (): Promise<Given> => (await bridge.call<Given>(phone_handlers.lock_read)) ?? {};

  return {
    calls: {
      is_allowed: allowed("calls"),
      async read(most_missed, since) {
        const given = (await bridge.call<Given>(phone_handlers.calls_read, { missed: most_missed, after: since })) ?? {};
        const call = given.call as Given | null | undefined;
        return {
          call: call ? { state: call.state === "ringing" ? "ringing" : "talking", number: text_or_null(call.number), name: text_or_null(call.name), since: number_of(call.since) } : null,
          missed: listed(given.missed).map((entry) => ({ id: String(entry.id), number: text_or_null(entry.number), name: text_or_null(entry.name), at: number_of(entry.at) })),
        };
      },
      silence: async () => void (await bridge.call(phone_handlers.calls_silence)),
    },
    messages: {
      is_allowed: allowed("messages"),
      async list(limits) {
        const given = await bridge.call(phone_handlers.messages_list, { conversations: limits.conversations, messages: limits.messages, length: limits.body });
        return listed(given).map((entry) => ({ id: String(entry.id), conversation: String(entry.thread), number: text_of(entry.number), body: text_of(entry.body), at: number_of(entry.at), is_sent: entry.sent === true, is_read: entry.read !== false }));
      },
      send: async (number, text) => void (await bridge.call(phone_handlers.messages_send, { number, text })),
    },
    contacts: {
      is_allowed: allowed("contacts"),
      async list(count) {
        const given = await bridge.call(phone_handlers.contacts_list, { count });
        return listed(given).map((entry) => ({ id: String(entry.id), name: text_of(entry.name), numbers: Array.isArray(entry.numbers) ? entry.numbers.filter((number): number is string => typeof number === "string") : [] }));
      },
    },
    // None where the phone has no SIM or the handler is missing.
    sims: async () => listed(await bridge.call(phone_handlers.sims_read).catch(() => [])).map((sim) => ({ slot: number_of(sim.slot), carrier: text_of(sim.carrier), signal: typeof sim.signal === "number" ? sim.signal : null })),
    session: {
      is_locked: async () => (await lock_state()).locked === true,
      is_allowed: async () => (await lock_state()).allowed === true,
      lock: async () => void (await bridge.call(phone_handlers.lock_now)),
      unlock: async () => {
        throw new Error("Android lets no app unlock the phone.");
      },
    },
    show_shared: async (item) => void (await bridge.call(phone_handlers.share_show, { key: item.key, title: item.title, text: item.text, link: item.is_link })),
  };
}
