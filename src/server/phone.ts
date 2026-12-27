// X-Control's daemon on an Android phone: the plugins a phone can serve, each through Android's own services over
// X-App's bridge, keeping this phone's rows for its other X-Control devices and answering their commands. KDE Connect,
// Bluetooth, this computer's readings, Home Assistant's MQTT link and the System Bridge server never start here, and
// their host tables answer as a computer with all of them off would.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { HostContext, HostServices } from "@x-tech-laboratories/x-app/app/services";
import { phone_bridge } from "@x-tech-laboratories/x-app/phone_bridge";
import { create_plugin_host, type PluginHost } from "@x-tech-laboratories/x-app/plugins";
import { write_setting } from "@x-tech-laboratories/x-app/settings";
import type { SqlDatabase } from "@x-tech-laboratories/x-app/sql";
import type { DataChange } from "@x-tech-laboratories/x-app/sync_protocol";

import type { ComputerMethods } from "../shared/computer/api.ts";
import type { DeviceMethods } from "../shared/devices/api.ts";
import type { Notice } from "../shared/notices.ts";
import { app_info, plugin_kinds, plugins_setting } from "../shared/plugins/manifests.ts";
import type { SystemBridgeMethods } from "../shared/system_bridge/api.ts";
import { app_notice } from "./app_notice.ts";
import { start_device_status, this_device_methods, type DeviceStatus } from "./device_status.ts";
import { follow_plugin_records, plugin_records } from "./plugin_records.ts";
import type { ControlPlugin, ControlPluginApi } from "./plugins/api.ts";
import { battery_plugin } from "./plugins/battery.ts";
import { clipboard_plugin } from "./plugins/clipboard.ts";
import { connectivity_plugin } from "./plugins/connectivity.ts";
import { findmyphone_plugin } from "./plugins/findmyphone.ts";
import { ping_plugin } from "./plugins/ping.ts";
import { systemvolume_plugin } from "./plugins/systemvolume.ts";
import { android_services } from "./system/android.ts";
import type { SystemServices } from "./system/services.ts";

// ── Plugins ──────────────────────────────────────────────────────────────────

// The plugins a phone runs, each offering its device feature; the rest need a computer or a later Android service.
export const phone_plugins: ControlPlugin[] = [ping_plugin, battery_plugin, clipboard_plugin, findmyphone_plugin, connectivity_plugin, systemvolume_plugin];

// ── Host tables ──────────────────────────────────────────────────────────────

const not_on_phone = (what: string) => async (): Promise<never> => {
  throw new Error(`${what} does not run on the phone yet.`);
};

// The host tables a computer answers, answered as one with KDE Connect, Home Assistant and System Bridge off.
export function phone_tables(identity: { id: () => string; name: string }): { devices: DeviceMethods; computer: ComputerMethods; system_bridge: SystemBridgeMethods } {
  const kde_connect = not_on_phone("KDE Connect");
  return {
    devices: {
      get_this_device: async () => ({ id: identity.id(), name: identity.name, type: "phone", tcp_port: 0, fingerprint: "", discovery: false, bluetooth: { state: "off", error: null } }),
      rename_this_device: kde_connect,
      list_devices: async () => [],
      get_device: kde_connect,
      list_device_actions: async () => [],
      run_device_action: kde_connect,
      pair_device: kde_connect,
      accept_pairing: kde_connect,
      reject_pairing: kde_connect,
      unpair_device: kde_connect,
      refresh_devices: async () => undefined,
      connect_address: kde_connect,
    },
    computer: {
      list_readings: async () => [],
      set_control: not_on_phone("This computer's controls"),
      get_home_assistant_status: async () => ({ state: "off", broker: null, error: null, base_topic: null, entities: 0, connected_at: null }),
    },
    system_bridge: {
      get_system_bridge_status: async () => ({ state: "off", port: null, clients: 0, uuid: "", error: null }),
      list_system_bridge_keys: async () => [],
      create_system_bridge_key: not_on_phone("System Bridge"),
      remove_system_bridge_key: not_on_phone("System Bridge"),
      create_system_bridge_pairing_code: not_on_phone("System Bridge"),
    },
  };
}

// ── Core ─────────────────────────────────────────────────────────────────────

export interface PhoneControlOptions {
  database: () => SqlDatabase;
  system: SystemServices;
  // Tells the user through X-App's host, which shows it as an Android notification where its kind's switch is on.
  notify: (notice: Notice) => void;
  withdraw: (key: string) => void;
  // This device's sync id; empty until sync has given it one.
  device_id: () => string;
  // A device or plugin changed; the pages fetch again.
  on_change: () => void;
  // The core wrote synced rows itself, such as this phone's status.
  wrote: () => void;
  status_every_ms?: number;
  log?: (message: string) => void;
}

export interface PhoneControl {
  plugins: PluginHost<ControlPluginApi>;
  device_status: DeviceStatus;
  after_change(change: DataChange | null): Promise<void>;
  stop(): Promise<void>;
}

export async function start_phone_control(options: PhoneControlOptions): Promise<PhoneControl> {
  const log = options.log ?? ((message: string) => console.warn(message));
  let device_status_now: DeviceStatus | null = null;
  const plugins = create_plugin_host<ControlPluginApi>({
    app: app_info,
    kinds: [...plugin_kinds],
    storage: {
      read: () => plugin_records(options.database()),
      write: (records) => write_setting(options.database(), plugins_setting, records),
    },
    services: {
      system: options.system,
      notify: options.notify,
      withdraw: options.withdraw,
      // Nothing lands in a folder on the phone yet: files come over KDE Connect, which does not run here.
      downloads_folder: () => "",
      mounts_folder: () => "",
      devices: () => [],
      commands: () => [],
      log,
      status_changed: (plugin_id) => void device_status_now?.refresh_plugin(plugin_id).catch((error: unknown) => log(`${plugin_id} status: ${String(error)}`)),
    },
    on_error: (plugin_id, error) => log(`plugin ${plugin_id}: ${error instanceof Error ? error.message : String(error)}`),
  });
  for (const plugin of phone_plugins) await plugins.add(plugin, "built_in");
  await plugins.start();
  plugins.watch.subscribe(() => options.on_change());
  const device_status = start_device_status({ database: options.database, plugins, device_id: options.device_id, wrote: options.wrote, ...(options.status_every_ms ? { every_ms: options.status_every_ms } : {}), log });
  device_status_now = device_status;
  await device_status.refresh();
  return {
    plugins,
    device_status,
    async after_change(change) {
      if (change === null || change.tables.includes("settings")) await follow_plugin_records(plugins, options.database());
    },
    async stop() {
      device_status.stop();
      await plugins.stop();
    },
  };
}

// ── Services ─────────────────────────────────────────────────────────────────

// What X-App's daemon runs beside its calls on the phone, chosen when the bridge to Android is there.
export async function phone_services(context: HostContext): Promise<HostServices> {
  const bridge = phone_bridge();
  if (!bridge) throw new Error("X-Control's phone daemon runs only on a phone, with X-App's bridge to Android.");
  const device_id = context.device_id ?? (() => "");
  const control = await start_phone_control({ database: context.database, system: android_services(bridge), notify: (notice) => context.notify(app_notice(notice)), withdraw: (key) => context.withdraw(key), device_id, on_change: () => context.announce(), wrote: () => context.wrote() });
  let stopped = false;
  return {
    tables: {
      ...Object.fromEntries(Object.entries(phone_tables({ id: device_id, name: context.device_name })).map(([name, methods]) => [name, { methods }])),
      this_device: { methods: this_device_methods(control.device_status, () => ({ id: device_id(), name: context.device_name })) },
    },
    own: control.device_status,
    after_remote_change: () => {
      if (!stopped) void control.device_status.catch_up().catch((error: unknown) => console.warn("device status:", error));
    },
    after_change: (change) => {
      if (!stopped) void control.after_change(change).catch((error: unknown) => console.warn("after a change:", error));
    },
    stop: async () => {
      stopped = true;
      await control.stop();
    },
  };
}
