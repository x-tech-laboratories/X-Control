// An Android phone's notifications and media players for X-Control's plugins, through the Java handlers in src/java:
// Android shows both only once the user allows notification access, so each is empty until then.

// ── Imports ──────────────────────────────────────────────────────────────────

import { createHash } from "node:crypto";

import type { PhoneBridge } from "@x-tech-laboratories/x-app/phone_bridge";

import type { AccessSetting } from "../../shared/device_status/features.ts";
import type { DesktopNotices, MediaPlayer, MediaServices, NoticeAccess, NoticeTracker, ShownNotice } from "./services.ts";

// ── Handlers ─────────────────────────────────────────────────────────────────

export const notice_handlers = {
  access: "notices.access",
  list: "notices.list",
  dismiss: "notices.dismiss",
  act: "notices.act",
  reply: "notices.reply",
  open_access: "notices.open_access",
  open_app_info: "notices.open_app_info",
} as const;

// What each of the phone's screens is opened by.
export const setting_handlers: Record<AccessSetting, string> = { notification_access: notice_handlers.open_access, app_info: notice_handlers.open_app_info, lock: "lock.allow" };

export const notice_events = { shown: "notice.shown", closed: "notice.closed", access_changed: "notices.access_changed" } as const;

export const media_handlers = { list: "media.list", watch: "media.watch", act: "media.act", set_position: "media.set_position", set_volume: "media.set_volume" } as const;

// ── Shapes ───────────────────────────────────────────────────────────────────

const text_of = (value: unknown): string => (typeof value === "string" ? value : "");
const number_of = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);

// Android names a notification by a text; its number is made from it, so it stays the same after the daemon starts again.
export function notice_id(key: string): number {
  return createHash("sha256").update(key).digest().readUIntBE(0, 6);
}

function as_notice(value: unknown): { key: string; notice: ShownNotice } | null {
  const given = (value ?? {}) as Record<string, unknown>;
  const key = text_of(given.key);
  if (!key) return null;
  const actions = Array.isArray(given.actions) ? given.actions.filter((label): label is string => typeof label === "string" && label !== "") : [];
  return { key, notice: { id: notice_id(key), app: text_of(given.app), title: text_of(given.title), body: text_of(given.body), urgency: "normal", actions, can_reply: given.can_reply === true, ...(number_of(given.at) > 0 ? { at: number_of(given.at) } : {}) } };
}

function as_player(value: unknown): MediaPlayer[] {
  const given = (value ?? {}) as Record<string, unknown>;
  const name = text_of(given.name);
  if (!name) return [];
  const can = (key: string): boolean => given[key] === true;
  return [{ name, title: text_of(given.title), artist: text_of(given.artist), album: text_of(given.album), is_playing: can("is_playing"), position: number_of(given.position), rate: number_of(given.rate) || 1, length: number_of(given.length), volume: number_of(given.volume), can_play: can("can_play"), can_pause: can("can_pause"), can_go_next: can("can_go_next"), can_go_previous: can("can_go_previous"), can_seek: can("can_seek") }];
}

// ── Notifications ────────────────────────────────────────────────────────────

export function android_notices(bridge: PhoneBridge, log: (message: string) => void): { notices: DesktopNotices; access: NoticeAccess } {
  const trackers = new Set<NoticeTracker>();
  // Android's own key of each notification shown now, by its number.
  const keys = new Map<number, string>();
  let is_listening = false;
  // The last list asked of Android, which whoever reads the notifications waits for.
  let listed: Promise<void> = Promise.resolve();

  const shown = (value: unknown): number | null => {
    const read = as_notice(value);
    if (!read) return null;
    keys.set(read.notice.id, read.key);
    for (const tracker of trackers) tracker.shown(read.notice);
    return read.notice.id;
  };
  const closed = (id: number): void => {
    if (keys.delete(id)) for (const tracker of trackers) tracker.closed(id);
  };

  async function list(): Promise<void> {
    try {
      const values = await bridge.call<unknown>(notice_handlers.list);
      const now = new Set((Array.isArray(values) ? values : []).map(shown));
      for (const id of keys.keys()) if (!now.has(id)) closed(id);
    } catch (error) {
      log(`notifications: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  function listen(): void {
    if (is_listening) return;
    is_listening = true;
    bridge.on(notice_events.shown, shown);
    bridge.on(notice_events.closed, (value) => closed(notice_id(text_of((value as Record<string, unknown> | null)?.key))));
    // Allowed or taken away: every notification shown now appears, or goes.
    bridge.on(notice_events.access_changed, () => void (listed = list()));
  }

  const key_of = (id: number): string => {
    const key = keys.get(id);
    if (key === undefined) throw new Error("This phone shows no such notification now.");
    return key;
  };

  return {
    notices: {
      track(tracker) {
        trackers.add(tracker);
        listen();
        listed = list();
        return () => void trackers.delete(tracker);
      },
      dismiss: async (id) => void (await bridge.call(notice_handlers.dismiss, { key: key_of(id) })),
      act: async (id, action) => void (await bridge.call(notice_handlers.act, { key: key_of(id), action })),
      reply: async (id, text) => void (await bridge.call(notice_handlers.reply, { key: key_of(id), text })),
    },
    access: {
      async is_allowed() {
        await listed;
        return bridge.call(notice_handlers.access).then((allowed) => allowed === true, () => null);
      },
      open_setting: async (setting) => void (await bridge.call(setting_handlers[setting])),
    },
  };
}

// ── Media ────────────────────────────────────────────────────────────────────

export function android_media(bridge: PhoneBridge, log: (message: string) => void): MediaServices {
  return {
    async list_players() {
      try {
        const values = await bridge.call<unknown>(media_handlers.list);
        return (Array.isArray(values) ? values : []).flatMap(as_player);
      } catch (error) {
        log(`media players: ${error instanceof Error ? error.message : String(error)}`);
        return [];
      }
    },
    act: async (player, action) => void (await bridge.call(media_handlers.act, { player, action })),
    set_volume: async (player, volume) => void (await bridge.call(media_handlers.set_volume, { player, volume: Math.round(volume) })),
    set_position: async (player, position) => void (await bridge.call(media_handlers.set_position, { player, position: Math.round(position) })),
  };
}
