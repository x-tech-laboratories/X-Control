// Network: this computer's address, each network card's traffic and its Wi-Fi signal, as its status for the owner's
// other X-Control devices.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { card_key, type NetworkCardStatus, type WifiStatus } from "../../shared/device_status/features.ts";
import { network_manifest } from "../../shared/plugins/manifests.ts";
import type { NetworkInterface } from "../system/services.ts";
import type { ControlPluginApi } from "./api.ts";
import { in_kb, rate_tracker } from "./helpers.ts";

// ── Interfaces ───────────────────────────────────────────────────────────────

// Cards that containers, virtual machines and VPN bridges make.
export function is_virtual(name: string): boolean {
  return /^(docker|veth|br-|virbr|vnet|lxc|lxd|podman|cni|flannel|cali|kube|tap)/.test(name);
}

// The address other computers on the network reach this one at: the first IPv4 address of a card that is up.
export function main_address(interfaces: NetworkInterface[]): string | null {
  for (const card of interfaces) {
    if (!card.is_up || is_virtual(card.name)) continue;
    const ipv4 = card.addresses.find((address) => /^\d+\.\d+\.\d+\.\d+$/.test(address));
    if (ipv4) return ipv4;
  }
  return null;
}

// ── Plugin ───────────────────────────────────────────────────────────────────

export const network_plugin = define_plugin<ControlPluginApi>({
  ...network_manifest,
  start(context) {
    const { readings } = context.services.system;
    const rate = rate_tracker();
    context.provide("device_feature", "network", {
      async state() {
        const [interfaces, wifi] = await Promise.all([readings.interfaces(), readings.wifi().catch(() => null)]);
        const shown = interfaces.filter((card) => card.is_up && card.name !== "lo" && (context.settings().virtual_interfaces === true || !is_virtual(card.name)));
        return {
          address: main_address(interfaces),
          ...(wifi ? { wifi: { network: wifi.network, signal_dbm: wifi.signal_dbm } satisfies WifiStatus } : {}),
          ...Object.fromEntries(shown.map((card) => [`${card_key}${card.name}`, { download_kb: in_kb(rate(`${card.name}.received`, card.received_bytes)), upload_kb: in_kb(rate(`${card.name}.sent`, card.sent_bytes)) } satisfies NetworkCardStatus])),
        };
      },
    });
  },
});
