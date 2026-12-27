// Processor and memory: how busy the processor and graphics cards are, the memory and swap in use, when the computer
// started and whether an update waits for a restart, as its status for the owner's other X-Control devices.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { gpu_key, type GpuStatus, type MemoryStatus, type ProcessorStatus } from "../../shared/device_status/features.ts";
import { processor_manifest } from "../../shared/plugins/manifests.ts";
import type { ControlPluginApi } from "./api.ts";
import { in_gib, percent } from "./helpers.ts";

// ── Plugin ───────────────────────────────────────────────────────────────────

// How far the start, worked out from the uptime, may stray before it is written again, in milliseconds.
const started_slack_ms = 60_000;

export const processor_plugin = define_plugin<ControlPluginApi>({
  ...processor_manifest,
  start(context) {
    const { readings } = context.services.system;
    let started = 0;
    context.provide("device_feature", "processor", {
      async state() {
        const [cpu, memory, gpus, uptime, restart_needed] = await Promise.all([readings.cpu(), readings.memory(), readings.gpus().catch(() => []), readings.uptime(), readings.restart_needed()]);
        const now_started = Date.now() - uptime * 1000;
        if (Math.abs(now_started - started) > started_slack_ms) started = Math.round(now_started);
        const values: Record<string, unknown> = {
          processor: { model: cpu.model, cores: cpu.cores, busy: Math.round(cpu.busy), load: Math.round(cpu.load[0] * 10) / 10 } satisfies ProcessorStatus,
          memory: { used: percent(memory.total_bytes - memory.available_bytes, memory.total_bytes), total_gib: in_gib(memory.total_bytes), swap_used: percent(memory.swap_total_bytes - memory.swap_free_bytes, memory.swap_total_bytes) } satisfies MemoryStatus,
          started,
          restart_needed,
        };
        for (const gpu of gpus) {
          values[`${gpu_key}${gpu.id}`] = { name: gpu.name, busy: gpu.busy === null ? null : Math.round(gpu.busy), memory_used: gpu.memory_used_bytes === null || !gpu.memory_total_bytes ? null : percent(gpu.memory_used_bytes, gpu.memory_total_bytes) } satisfies GpuStatus;
        }
        return values;
      },
    });
  },
});
