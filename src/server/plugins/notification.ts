// Notifications: the ones this device shows now, as its status for the owner's other X-Control devices, one row each
// from when it is shown until it closes; they may dismiss them, and where the device allows it press a button or reply.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { notification_manifest } from "../../shared/plugins/manifests.ts";
import { access_key, notice_key, notice_limits, type NoticeStatus } from "../../shared/device_status/features.ts";
import type { DesktopNotice, ShownNotice } from "../system/services.ts";
import type { ControlPluginApi } from "./api.ts";
import { text_arg } from "./helpers.ts";

// ── Reading ──────────────────────────────────────────────────────────────────

// Whether a notification is reported to other devices: never X-Control's own, so none loops, nor an empty one, nor one of an app the user listed.
export function is_reported(notice: DesktopNotice, skipped: readonly string[] = []): boolean {
  const app = notice.app.toLowerCase();
  if (app === "x-control" || (!notice.title && !notice.body)) return false;
  return !skipped.some((name) => name.toLowerCase() === app);
}

// The apps a user listed, split at commas alone, since an app's name may hold spaces.
export function apps_in(text: unknown): string[] {
  return typeof text === "string" ? text.split(",").map((name) => name.trim()).filter(Boolean) : [];
}

function clipped(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}

export function notice_status(notice: ShownNotice, at: number): NoticeStatus {
  return { app: clipped(notice.app, notice_limits.title), title: clipped(notice.title, notice_limits.title), body: clipped(notice.body, notice_limits.body), at, actions: notice.actions.slice(0, 5).map(action_label), ...(notice.can_reply ? { can_reply: true } : {}) };
}

const action_label = (label: string): string => clipped(label, 40);

const same_but_time = (first: NoticeStatus, second: NoticeStatus): boolean => JSON.stringify({ ...first, at: 0 }) === JSON.stringify({ ...second, at: 0 });

// ── Plugin ───────────────────────────────────────────────────────────────────

export const notification_plugin = define_plugin<ControlPluginApi>({
  ...notification_manifest,
  start(context) {
    // The notifications shown now, oldest first, each written at once as it is shown and removed as it closes.
    const { notices, notice_access, watch } = context.services.system;
    const shown = new Map<number, { status: NoticeStatus; notice: ShownNotice }>();
    const unwatch = watch?.("notice_access", () => context.services.status_changed("notification"));
    if (unwatch) context.on_stop(unwatch);
    const stop_tracking = notices.track({
      shown(notice) {
        if (!is_reported(notice, apps_in(context.settings().skip_apps))) return;
        const status = notice_status(notice, notice.at ?? Date.now());
        // One shown again with the same words keeps its time, so its row is not written again.
        const before = shown.get(notice.id);
        if (before && same_but_time(before.status, status)) return void shown.set(notice.id, { status: before.status, notice });
        shown.delete(notice.id);
        shown.set(notice.id, { status, notice });
        while (shown.size > notice_limits.count) shown.delete(shown.keys().next().value!);
        context.services.status_changed("notification");
      },
      closed(id) {
        if (shown.delete(id)) context.services.status_changed("notification");
      },
    });
    context.on_stop(stop_tracking);
    const id_arg = (args: Record<string, unknown>): number => {
      const id = Number(args.id);
      if (!Number.isInteger(id) || !shown.has(id)) throw new Error("This device shows no such notification now.");
      return id;
    };
    context.provide("device_feature", "notification", {
      async state() {
        // Asked first: a phone answers once it has listed what it shows.
        const allowed = (await notice_access?.is_allowed()) ?? null;
        const rows = Object.fromEntries([...shown].map(([id, { status }]) => [`${notice_key}${id}`, status]));
        return allowed === null ? rows : { ...rows, [access_key]: allowed };
      },
      commands: {
        notification_dismiss: async (args) => {
          const id = id_arg(args);
          await notices.dismiss(id);
          shown.delete(id);
          return { dismissed: 1 };
        },
        notification_dismiss_all: async () => {
          const ids = [...shown.keys()];
          for (const id of ids) {
            await notices.dismiss(id);
            shown.delete(id);
          }
          return { dismissed: ids.length };
        },
        ...(notices.act && {
          notification_act: async (args) => {
            const id = id_arg(args);
            const label = text_arg(args, "action");
            // The row's label may be cut; the notification's own is pressed.
            const action = shown.get(id)!.notice.actions.find((each) => action_label(each) === label);
            if (action === undefined) throw new Error(`The notification has no button ${label} now.`);
            await notices.act!(id, action);
            return { pressed: label };
          },
        }),
        ...(notices.reply && {
          notification_reply: async (args) => {
            const id = id_arg(args);
            const text = text_arg(args, "text");
            if (!shown.get(id)!.notice.can_reply) throw new Error("The notification takes no reply.");
            await notices.reply!(id, text);
            return { replied: true };
          },
        }),
      },
    });
  },
});
