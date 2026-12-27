// Disks: how full each mounted disk is, and how fast the disks read and write together, as this computer's status for
// the owner's other X-Control devices.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { disk_key, type DiskStatus, type DiskTrafficStatus } from "../../shared/device_status/features.ts";
import { disks_manifest } from "../../shared/plugins/manifests.ts";
import type { ControlPluginApi } from "./api.ts";
import { in_gib, in_kb, percent, rate_tracker } from "./helpers.ts";

// ── Plugin ───────────────────────────────────────────────────────────────────

export const disks_plugin = define_plugin<ControlPluginApi>({
  ...disks_manifest,
  start(context) {
    const { readings } = context.services.system;
    const rate = rate_tracker();
    context.provide("device_feature", "disks", {
      async state() {
        const [disks, counters] = await Promise.all([readings.disks(), readings.disk_counters()]);
        const sum = (key: "read_bytes" | "written_bytes"): number => counters.reduce((total, disk) => total + disk[key], 0);
        const now = Date.now();
        return {
          ...Object.fromEntries(disks.map((disk) => [`${disk_key}${disk.mount}`, { used: percent(disk.total_bytes - disk.free_bytes, disk.total_bytes), total_gib: in_gib(disk.total_bytes), free_gib: in_gib(disk.free_bytes) } satisfies DiskStatus])),
          ...(counters.length > 0 ? { traffic: { read_kb: in_kb(rate("read", sum("read_bytes"), now)), written_kb: in_kb(rate("written", sum("written_bytes"), now)) } satisfies DiskTrafficStatus } : {}),
        };
      },
    });
  },
});
