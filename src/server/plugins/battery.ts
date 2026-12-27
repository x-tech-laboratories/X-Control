// Battery: this device's charge, and whether it charges, as its status for the owner's other X-Control devices; and
// here, a warning when another device's runs low, for each one chosen.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { battery_manifest } from "../../shared/plugins/manifests.ts";
import { battery_warnings_setting } from "../../shared/device_status/features.ts";
import type { ControlPluginApi } from "./api.ts";

// A low reading older than this when first seen, as after a night offline, is not told of.
const news_ms = 30 * 60_000;

// ── Plugin ───────────────────────────────────────────────────────────────────

export const battery_plugin = define_plugin<ControlPluginApi>({
  ...battery_manifest,
  start(context) {
    const { system, others } = context.services;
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

    // ── Other devices' batteries ───────────────────────────────────────────

    // The devices whose low battery was told of, until it is charging or above the level again, and those looked at before.
    const low = new Set<string>();
    const seen = new Set<string>();
    context.hook("devices.changed", () => {
      const levels = others.choices(battery_warnings_setting);
      const rows = others.rows("battery");
      for (const row of rows) {
        if (row.key !== "charge" || typeof row.value !== "number") continue;
        const { device, value: charge } = row;
        const level = levels[device];
        const is_charging = rows.some((each) => each.device === device && each.key === "is_charging" && each.value === true);
        const is_low = typeof level === "number" && charge <= level && !is_charging;
        const is_news = seen.has(device) || Date.now() - row.changed_at < news_ms;
        seen.add(device);
        if (!is_low) {
          if (low.delete(device)) context.services.withdraw(`battery:${device}`);
          continue;
        }
        if (low.has(device)) continue;
        low.add(device);
        if (is_news) context.services.notify({ kind: "battery_low", key: `battery:${device}`, title: `${others.name_of(device)}'s battery is low`, body: `${charge}% left.`, route: `#/devices/${device}` });
      }
    });
  },
});
