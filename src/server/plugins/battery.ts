// Battery: this device's charge, and whether it charges, as its status for the owner's other X-Control devices.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { battery_manifest } from "../../shared/plugins/manifests.ts";
import type { ControlPluginApi } from "./api.ts";

// ── Plugin ───────────────────────────────────────────────────────────────────

export const battery_plugin = define_plugin<ControlPluginApi>({
  ...battery_manifest,
  start(context) {
    const { system } = context.services;
    // Where the device tells of a change, as a phone does, the row is written at once.
    const unwatch = system.watch?.("battery", () => context.services.status_changed("battery"));
    if (unwatch) context.on_stop(unwatch);

    // None on a computer without a battery.
    context.provide("device_feature", "battery", {
      async state() {
        const reading = await system.battery();
        return reading ? { charge: reading.charge, is_charging: reading.is_charging } : {};
      },
    });
  },
});
