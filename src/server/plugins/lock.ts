// Lock: whether this computer's session or this phone is locked, as its status for the owner's other X-Control devices,
// which may ask to lock it; a phone only once its user allows X-Control to.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { lock_manifest } from "../../shared/plugins/manifests.ts";
import { access_key } from "../../shared/device_status/features.ts";
import type { ControlPluginApi } from "./api.ts";

// ── Plugin ───────────────────────────────────────────────────────────────────

export const lock_plugin = define_plugin<ControlPluginApi>({
  ...lock_manifest,
  start(context) {
    const { session, watch } = context.services.system;
    const unwatch = watch?.("lock", () => context.services.status_changed("lock"));
    if (unwatch) context.on_stop(unwatch);
    let is_allowed = true;
    context.provide("device_feature", "lock", {
      async state() {
        if (!session.is_allowed) return { locked: await session.is_locked() };
        is_allowed = await session.is_allowed();
        return { locked: await session.is_locked(), [access_key]: is_allowed };
      },
      offers: () => is_allowed,
      commands: {
        lock_session: async (_args, from) => {
          context.services.log(`${from.name ?? from.id} locks this device`);
          await session.lock();
          return { locked: true };
        },
      },
    });
  },
});
