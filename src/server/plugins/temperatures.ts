// Temperatures: each temperature sensor the kernel lists, such as the processor package or an NVMe disk, as this
// computer's status for the owner's other X-Control devices.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { sensor_key, type SensorStatus } from "../../shared/device_status/features.ts";
import { temperatures_manifest } from "../../shared/plugins/manifests.ts";
import type { ControlPluginApi } from "./api.ts";

// ── Plugin ───────────────────────────────────────────────────────────────────

export const temperatures_plugin = define_plugin<ControlPluginApi>({
  ...temperatures_manifest,
  start(context) {
    context.provide("device_feature", "temperatures", {
      async state() {
        const sensors = await context.services.system.readings.temperatures();
        return Object.fromEntries(sensors.map((sensor) => [`${sensor_key}${sensor.id}`, { label: sensor.label, celsius: Math.round(sensor.celsius) } satisfies SensorStatus]));
      },
    });
  },
});
