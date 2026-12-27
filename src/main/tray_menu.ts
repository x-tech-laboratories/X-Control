// What the tray shows above the base app's Show and Quit rows, worked out apart from Electron: each linked X-Control
// device with its battery, opening its page.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { AppTrayRows } from "@x-tech-laboratories/x-app/app/desktop";
import { tray_groups, type TrayRow } from "@x-tech-laboratories/x-app/electron/tray";
import type { PeerStatus, SyncStatus } from "@x-tech-laboratories/x-app/sync_protocol";

import type { StatusRow } from "../shared/device_status/store.ts";

// ── Menu ─────────────────────────────────────────────────────────────────────

const is_online = (peer: PeerStatus): boolean => peer.state === "idle" || peer.state === "syncing";

// A device as one line: its name, then its battery or that it is away.
export function device_label(peer: PeerStatus, rows: readonly StatusRow[]): string {
  if (!is_online(peer)) return `${peer.name} — offline`;
  const reading = (key: string): unknown => rows.find((row) => row.device === peer.device && row.plugin === "battery" && row.key === key)?.value;
  const charge = reading("charge");
  return typeof charge === "number" ? `${peer.name} — ${charge}%${reading("is_charging") === true ? " charging" : ""}` : peer.name;
}

// A row for each linked device, and the tooltip saying how many are online.
export function tray_view(peers: readonly PeerStatus[], rows: readonly StatusRow[], open: (route: string) => void): { tooltip: string; rows: TrayRow[] } {
  const linked = peers.map((peer): TrayRow => ({ kind: "item", label: device_label(peer, rows), run: () => open(`#/devices/${peer.device}`) }));
  const online = peers.filter(is_online).length;
  return { tooltip: `X-Control — ${online} ${online === 1 ? "device" : "devices"} online`, rows: tray_groups(linked) };
}

// The tray's own rows, read from the daemon the window works on.
export const tray_rows: AppTrayRows = async ({ call, open }) => {
  // A daemon elsewhere does not tell this window of its devices, so the tray then shows only the base app's rows.
  const status = (await call("device/get_sync_status").catch(() => null)) as SyncStatus | null;
  if (!status) return { rows: [] };
  return tray_view(status.peers, (await call("list_device_status")) as StatusRow[], open);
};
