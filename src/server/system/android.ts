// What X-Control's plugins ask of an Android phone, through X-App's bridge to the Java handlers in src/java: the
// battery, the network, ringing, the clipboard, the media volume, in android_notices.ts other apps' notifications and
// players, and in android_phone.ts calls, messages, contacts and the lock; notices go through X-App's host, as on a computer. Anything the phone does not offer yet answers as a
// computer without it would, so a plugin whose service is missing offers nothing.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { PhoneBridge } from "@x-tech-laboratories/x-app/phone_bridge";

import { android_media, android_notices, media_handlers, notice_events } from "./android_notices.ts";
import { android_phone, permission_event, phone_handlers } from "./android_phone.ts";
import type { AudioSink, BatteryReading, ConnectivityReading, SystemChange, SystemServices } from "./services.ts";

// ── Handlers ─────────────────────────────────────────────────────────────────

// The Java handlers' names, as the classes in src/java register them, and the events they send.
export const android_handlers = {
  battery_read: "battery.read",
  battery_watch: "battery.watch",
  connectivity_read: "connectivity.read",
  connectivity_watch: "connectivity.watch",
  ring_start: "ring.start",
  clipboard_read: "clipboard.read",
  clipboard_write: "clipboard.write",
  volume_read: "volume.media",
  volume_set: "volume.set_media",
  volume_set_muted: "volume.set_media_muted",
} as const;

export const android_events: Record<SystemChange, string> = { battery: "battery.changed", connectivity: "connectivity.changed", media: "media.changed", notice_access: notice_events.access_changed, calls: "calls.changed", messages: "messages.changed", contacts: "contacts.changed", lock: "lock.changed" };

// The changes Java can watch for only once their permission is granted.
const gated_changes: readonly SystemChange[] = ["calls", "messages", "contacts"];

// The one speaker a phone offers: its media stream.
export const media_sink = "media";

// ── Shapes ───────────────────────────────────────────────────────────────────

interface MediaVolume {
  volume: number;
  max_volume: number;
  muted: boolean;
}

// ── Services ─────────────────────────────────────────────────────────────────

function unsupported(what: string): () => Promise<never> {
  return async () => {
    throw new Error(`${what} is not offered on Android yet.`);
  };
}

const network_kinds: readonly ConnectivityReading["network"][] = ["wifi", "cellular", "ethernet", "vpn", "other"];

function as_connectivity(value: unknown): ConnectivityReading {
  const given = (value ?? {}) as Record<string, unknown>;
  const network = network_kinds.find((kind) => kind === given.network) ?? null;
  const wifi_network = typeof given.wifi_network === "string" && given.wifi_network ? given.wifi_network : null;
  return { online: given.online === true, network, wifi_network };
}

function as_battery(value: unknown): BatteryReading | null {
  const given = (value ?? {}) as Record<string, unknown>;
  if (typeof given.charge !== "number" || !Number.isFinite(given.charge) || given.charge < 0) return null;
  return { charge: Math.round(Math.min(100, given.charge)), is_charging: given.is_charging === true };
}

export function android_services(bridge: PhoneBridge, log: (message: string) => void = (message) => console.warn(message)): SystemServices {
  // Each change Java is asked to watch for once, the first time a plugin listens.
  const watching = new Set<SystemChange>();
  const watch_handlers: Partial<Record<SystemChange, string>> = { battery: android_handlers.battery_watch, connectivity: android_handlers.connectivity_watch, media: media_handlers.watch, calls: phone_handlers.calls_watch, messages: phone_handlers.messages_watch, contacts: phone_handlers.contacts_watch, lock: phone_handlers.lock_watch };
  const phone = android_phone(bridge);
  const { notices, access } = android_notices(bridge, log);

  const media_volume = async (): Promise<MediaVolume> => {
    const given = (await bridge.call<Record<string, unknown>>(android_handlers.volume_read)) ?? {};
    const max_volume = typeof given.max_volume === "number" && given.max_volume > 0 ? given.max_volume : 0;
    if (!max_volume) throw new Error("The phone did not say its media volume.");
    return { volume: typeof given.volume === "number" ? given.volume : 0, max_volume, muted: given.muted === true };
  };
  const only_media = (sink: string): void => {
    if (sink !== media_sink) throw new Error(`This phone has no speaker ${sink}.`);
  };

  return {
    clipboard: {
      // Android lets an app read the clipboard only while it is in front, so nothing copied is followed.
      can_follow: false,
      read: async () => {
        const text = await bridge.call<unknown>(android_handlers.clipboard_read);
        return typeof text === "string" ? text : null;
      },
      write: async (text) => void (await bridge.call(android_handlers.clipboard_write, { text })),
    },
    battery: () => bridge.call(android_handlers.battery_read).then(as_battery, () => null),
    connectivity: async () => as_connectivity(await bridge.call(android_handlers.connectivity_read)),
    session: phone.session,
    calls: phone.calls,
    messages: phone.messages,
    contacts: phone.contacts,
    sims: phone.sims,
    show_shared: phone.show_shared,
    media: android_media(bridge, log),
    volume: {
      // The media stream's volume as one speaker, from 0 to the phone's own steps; none where the handler is missing.
      list_sinks: async (): Promise<AudioSink[]> => {
        try {
          const media = await media_volume();
          return [{ name: media_sink, description: "Media", volume: media.volume, max_volume: media.max_volume, muted: media.muted, is_default: true }];
        } catch (error) {
          log(`media volume: ${error instanceof Error ? error.message : String(error)}`);
          return [];
        }
      },
      set_volume: async (sink, volume) => {
        only_media(sink);
        await bridge.call(android_handlers.volume_set, { volume: Math.round(volume) });
      },
      set_muted: async (sink, muted) => {
        only_media(sink);
        await bridge.call(android_handlers.volume_set_muted, { muted });
      },
      make_default: async (sink) => only_media(sink),
    },
    input: { move: unsupported("Pointer control"), click: unsupported("Pointer control"), scroll: unsupported("Pointer control"), key: unsupported("Typing"), type: unsupported("Typing") },
    readings: {
      system_info: unsupported("System information"),
      processes: async () => [],
      cpu: unsupported("The processor's reading"),
      memory: unsupported("The memory's reading"),
      disks: async () => [],
      disk_counters: async () => [],
      interfaces: async () => [],
      wifi: async () => null,
      temperatures: async () => [],
      gpus: async () => [],
      uptime: unsupported("Uptime"),
      restart_needed: async () => false,
      user: () => "",
      devices_in_use: async () => ({ camera: false, microphone: false, speakers: false }),
      idle_seconds: async () => null,
    },
    power: {
      act: unsupported("Power control"),
      profiles: async () => null,
      set_profile: unsupported("Power profiles"),
      brightness: async () => null,
      set_brightness: unsupported("Brightness"),
      keep_awake: unsupported("Keeping awake"),
      is_kept_awake: () => false,
    },
    units: { state: async () => "unknown", set_running: unsupported("Services") },
    notices,
    notice_access: access,
    run_shell: unsupported("Running commands"),
    open: unsupported("Opening links"),
    // Plays the alarm sound until the notification it shows is stopped.
    ring: async () => void (await bridge.call(android_handlers.ring_start)),
    watch(change, listener) {
      const stop = bridge.on(android_events[change], () => listener());
      // The notification access is told of without asking.
      const handler = watch_handlers[change];
      const start = (): void => {
        if (!handler || watching.has(change)) return;
        watching.add(change);
        bridge.call(handler).catch((error: unknown) => {
          watching.delete(change);
          log(`${change} changes: ${error instanceof Error ? error.message : String(error)}`);
        });
      };
      start();
      if (!gated_changes.includes(change)) return stop;
      // Asked for again once the user answered, and read again, as what the plugin may read changed with it.
      const stop_permissions = bridge.on(permission_event, () => {
        start();
        listener();
      });
      return () => {
        stop();
        stop_permissions();
      };
    },
  };
}
