// Lock: whether this computer's session is locked, as its status for the owner's other X-Control devices, which may ask
// to lock it.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { lock_manifest } from "../../shared/plugins/manifests.ts";
import type { ControlPluginApi } from "./api.ts";

// ── Plugin ───────────────────────────────────────────────────────────────────

export const lock_plugin = define_plugin<ControlPluginApi>({
  ...lock_manifest,
  start(context) {
    const { session } = context.services.system;
    context.provide("device_feature", "lock", {
      state: async () => ({ locked: await session.is_locked() }),
      commands: {
        lock_session: async (_args, from) => {
          context.services.log(`${from.name ?? from.id} locks this computer`);
          await session.lock();
          return { locked: true };
        },
      },
    });
  },
});
