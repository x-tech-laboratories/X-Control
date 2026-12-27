// Find my device: another of the owner's X-Control devices can ring this one, so it can be found.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { findmyphone_manifest } from "../../shared/plugins/manifests.ts";
import type { ControlPluginApi } from "./api.ts";

// ── Plugin ───────────────────────────────────────────────────────────────────

export const findmyphone_plugin = define_plugin<ControlPluginApi>({
  ...findmyphone_manifest,
  start(context) {
    context.provide("device_feature", "findmyphone", {
      commands: {
        ring: async () => {
          context.services.notify({ kind: "find_my_device", key: "find_my_device", title: "Here I am", body: "Another of your devices is looking for this one.", urgency: "critical" });
          await context.services.system.ring();
          return { rang: true };
        },
      },
    });
  },
});
