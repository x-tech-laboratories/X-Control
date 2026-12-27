// The owner's X-Control devices as every page draws them: this one and each one linked through X-App's sync, with the
// rows each writes about itself, and a command run on any of them, whichever it is.

// ── Imports ──────────────────────────────────────────────────────────────────

import { check_permission, type DevicePermissions } from "@x-tech-laboratories/x-app/permissions";
import type { DeviceKind, PeerState, SyncStatus } from "@x-tech-laboratories/x-app/sync_protocol";
import { use_resource, type Resource } from "@x-tech-laboratories/x-app/web/react/states";
import { ask_and_follow } from "@x-tech-laboratories/x-app/web/requests";

import { app } from "../../app.ts";
import { feature_commands, is_feature_command, offered_key, offered_plugin, type FeatureCommandName } from "../../shared/device_status/features.ts";
import type { StatusRow } from "../../shared/device_status/store.ts";
import { calls, data_watch, page } from "../api.ts";

// ── Devices ──────────────────────────────────────────────────────────────────

export interface KnownDevice {
  // Its X-App device id, the same one its rows are about.
  id: string;
  name: string;
  kind: DeviceKind | undefined;
  is_this_device: boolean;
  // How the last sync with it went; this device is always idle.
  state: PeerState;
}

export interface KnownDevices {
  devices: KnownDevice[];
  rows: StatusRow[];
  // What each device lets this one ask, where this page can read the lists.
  access: DevicePermissions[];
}

// This device first, then the linked ones by name.
export function devices_of(status: Pick<SyncStatus, "device" | "name" | "kind" | "peers">): KnownDevice[] {
  const linked = status.peers
    .map((peer): KnownDevice => ({ id: peer.device, name: peer.name, kind: peer.kind, is_this_device: false, state: peer.state }))
    .sort((first, second) => first.name.localeCompare(second.name));
  return [{ id: status.device, name: status.name, kind: status.kind, is_this_device: true, state: "idle" }, ...linked];
}

// A device going offline changes no data, so the list is read again now and then as well.
const reread = { watch: data_watch, refresh_in_milliseconds: 10_000 };

// The devices alone, for the sidebar; none where this page works on a daemon elsewhere, whose sync it cannot read.
export function use_device_names(): Resource<KnownDevice[]> {
  const client = page().device;
  return use_resource(async () => (client ? devices_of(await client.get_sync_status()) : []), [client], reread);
}

export function use_known_devices(): Resource<KnownDevices> {
  const client = page().device;
  return use_resource(
    async () => {
      if (!client) return { devices: [], rows: [], access: [] };
      const [status, rows, access] = await Promise.all([client.get_sync_status(), calls().list_device_status(), Promise.resolve().then(() => calls().list_device_permissions()).catch(() => [] as DevicePermissions[])]);
      return { devices: devices_of(status), rows, access };
    },
    [client],
    reread,
  );
}

// ── Rows ─────────────────────────────────────────────────────────────────────

// The values a device reported, by plugin and key.
export type Reported = Map<string, Map<string, unknown>>;

export function reported_of(rows: readonly StatusRow[], device: string): Reported {
  const by_plugin: Reported = new Map();
  for (const row of rows.filter((each) => each.device === device)) {
    if (!by_plugin.has(row.plugin)) by_plugin.set(row.plugin, new Map());
    by_plugin.get(row.plugin)!.set(row.key, row.value);
  }
  return by_plugin;
}

// ── Commands ─────────────────────────────────────────────────────────────────

// Whether the other device's published list lets this one ask in a scope; true when that list is unknown.
function may_ask(access: DevicePermissions | undefined, scope: string, now: number = Date.now()): boolean {
  const allows = access?.allows_this_device;
  if (!allows) return true;
  const list = allows.grants.map((grant) => ({ ...grant, holder: "this" }));
  return check_permission(list, { holder: "this", domain: "commands", level: "use", scope, at: now }, app.permission_scopes) !== "refused";
}

// The commands to draw for a device, in X-Control's order: those it answers now, that it lets this one ask, and on
// this device those that make sense from itself.
export function offered_by(device: KnownDevice, reported: Reported, access: DevicePermissions | undefined): FeatureCommandName[] {
  const named = reported.get(offered_plugin)?.get(offered_key);
  const list = Array.isArray(named) ? named.filter((name): name is string => typeof name === "string") : [];
  return (Object.keys(feature_commands) as FeatureCommandName[]).filter((name) => {
    if (!list.includes(name) || !is_feature_command(name)) return false;
    return device.is_this_device ? !("from_others_only" in feature_commands[name]) : may_ask(access, feature_commands[name].scope);
  });
}

const refused_words: Record<string, string> = { refused: "it was refused", failed: "it failed", ran_out: "it got no answer in time" };

// Runs a command on the device: here at once, or asked of another and followed to its end, failing with the reason.
export async function run_on(device: KnownDevice, name: FeatureCommandName, args?: Record<string, unknown>): Promise<void> {
  if (device.is_this_device) return void (await calls().run_own_command(name, args ?? {}));
  const client = page().device;
  if (!client) throw new Error("This page cannot ask other devices.");
  const { view } = await ask_and_follow(client, device.id, name, args);
  if (view?.state === "done") return;
  const state = view?.state ?? "failed";
  throw new Error(`${feature_commands[name].label} on ${device.name}: ${refused_words[state] ?? state}${view?.reason ? ` (${view.reason})` : ""}.`);
}
