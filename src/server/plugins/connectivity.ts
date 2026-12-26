// Mobile network: a phone's network type and signal strength for each of its SIM cards; and whether this computer is
// online and on which wireless network, as its status for its other X-Control devices.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { connectivity_manifest } from "../../shared/plugins/manifests.ts";
import type { SignalState } from "../../shared/plugins/states.ts";
import type { SystemServices } from "../system/services.ts";
import type { ControlPluginApi } from "./api.ts";

// ── Packets ────────────────────────────────────────────────────────────────

const report_type = "kdeconnect.connectivity_report";
const request_type = "kdeconnect.connectivity_report.request";

// The report's signals, leaving out anything malformed.
export function read_signals(body: Record<string, unknown>): SignalState["signals"] {
  const raw = body.signalStrengths;
  if (!raw || typeof raw !== "object") return {};
  const signals: SignalState["signals"] = {};
  for (const [sim, value] of Object.entries(raw as Record<string, unknown>)) {
    const entry = value as { networkType?: unknown; signalStrength?: unknown };
    if (typeof entry?.signalStrength !== "number") continue;
    signals[sim] = { network: typeof entry.networkType === "string" ? entry.networkType : "", strength: entry.signalStrength };
  }
  return signals;
}

// ── This computer ──────────────────────────────────────────────────────────

// Online when a network card other than loopback is up with an address; the signal is left out, as it moves all the time.
export async function computer_connectivity(system: SystemServices): Promise<Record<string, unknown>> {
  // A phone tells it directly, with the kind of network it is on.
  if (system.connectivity) {
    const reading = await system.connectivity();
    return { online: reading.online, network: reading.network, wifi_network: reading.wifi_network };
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
    context.provide("capability", "connectivity_report", {
      incoming: [report_type],
      outgoing: [request_type],
      connected: (device) => (device.takes(request_type) ? device.send(request_type, {}) : undefined),
      packet: (device, packet) => device.set_state({ signals: read_signals(packet.body) } satisfies SignalState),
    });
  },
});
