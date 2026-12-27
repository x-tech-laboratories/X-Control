// Notifications: the ones this computer shows now, as its status for the owner's other X-Control devices, one row each
// from when it is shown until it closes; they may dismiss them.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { notification_manifest } from "../../shared/plugins/manifests.ts";
import { notice_key, notice_limits, type NoticeStatus } from "../../shared/device_status/features.ts";
import type { DesktopNotice, ShownNotice } from "../system/services.ts";
import type { ControlPluginApi } from "./api.ts";
import { names_in } from "./helpers.ts";

// ── Reading ──────────────────────────────────────────────────────────────────

// Whether a notification is reported to other devices: never X-Control's own, so none loops, nor an empty one, nor one of an app the user listed.
export function is_reported(notice: DesktopNotice, skipped: readonly string[] = []): boolean {
  const app = notice.app.toLowerCase();
  if (app === "x-control" || (!notice.title && !notice.body)) return false;
  return !skipped.some((name) => name.toLowerCase() === app);
}

function clipped(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}

export function notice_status(notice: ShownNotice, at: number): NoticeStatus {
  return { app: clipped(notice.app, notice_limits.title), title: clipped(notice.title, notice_limits.title), body: clipped(notice.body, notice_limits.body), at, actions: notice.actions.slice(0, 5).map((label) => clipped(label, 40)) };
}

// ── Plugin ───────────────────────────────────────────────────────────────────

export const notification_plugin = define_plugin<ControlPluginApi>({
  ...notification_manifest,
  start(context) {
    // The notifications shown now, oldest first, each written at once as it is shown and removed as it closes.
    const { notices } = context.services.system;
    const shown = new Map<number, NoticeStatus>();
    const stop_tracking = notices.track({
      shown(notice) {
        if (!is_reported(notice, names_in(context.settings().skip_apps))) return;
        shown.delete(notice.id);
        shown.set(notice.id, notice_status(notice, Date.now()));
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
      if (!Number.isInteger(id) || !shown.has(id)) throw new Error("This computer shows no such notification now.");
      return id;
    };
    context.provide("device_feature", "notification", {
      state: () => Object.fromEntries([...shown].map(([id, status]) => [`${notice_key}${id}`, status])),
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
      },
    });
  },
});
