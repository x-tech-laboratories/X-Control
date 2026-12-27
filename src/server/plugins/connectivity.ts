// Connection: whether this device is online and on which network, and a phone's SIMs, as its status for the owner's other X-Control devices.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { connectivity_manifest } from "../../shared/plugins/manifests.ts";
import { sim_key } from "../../shared/device_status/features.ts";
import type { SystemServices } from "../system/services.ts";
import type { ControlPluginApi } from "./api.ts";

// ── Reading ──────────────────────────────────────────────────────────────────

// Online when a network card other than loopback is up with an address; the signal is left out, as it moves all the time.
export async function computer_connectivity(system: SystemServices): Promise<Record<string, unknown>> {
  // A phone tells it directly, with the kind of network it is on.
  if (system.connectivity) {
    const reading = await system.connectivity();
    // The signal in whole bars, read once a minute, so a small change writes nothing.
    const sims = Object.fromEntries(((await system.sims?.()) ?? []).map(({ slot, ...sim }) => [`${sim_key}${slot}`, sim]));
    return { online: reading.online, network: reading.network, wifi_network: reading.wifi_network, ...sims };
  }
  const [interfaces, wifi] = await Promise.all([system.readings.interfaces(), system.readings.wifi()]);
  const online = interfaces.some((card) => card.name !== "lo" && card.is_up && card.addresses.length > 0);
  return { online, wifi_network: wifi?.network ?? null };
}

// ── Plugin ───────────────────────────────────────────────────────────────────

export const connectivity_plugin = define_plugin<ControlPluginApi>({
  ...connectivity_manifest,
  start(context) {
    context.provide("device_feature", "connectivity_report", { state: () => computer_connectivity(context.services.system) });
    const unwatch = context.services.system.watch?.("connectivity", () => context.services.status_changed("connectivity_report"));
    if (unwatch) context.on_stop(unwatch);
  },
});
