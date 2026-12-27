// What X-Control lets its daemon's plugins reach: the values and commands each offers the owner's other devices linked
// through X-App, the hooks it may listen to, and the services of the device the daemon runs on.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { Plugin } from "@x-tech-laboratories/x-app/plugins";

import type { CommandSender, FeatureCommandName } from "../../shared/device_status/features.ts";
import type { Notice } from "../../shared/notices.ts";
import type { OtherDevices } from "../other_devices.ts";
import type { SystemServices } from "../system/services.ts";

// ── Device features ──────────────────────────────────────────────────────────

export type { CommandSender };

// What a plugin offers X-Control's other devices linked through X-App: values about this device, and commands it answers.
export interface DeviceFeature {
  // This device's values by key, read once a minute; a value is written, and synced, only when it changed.
  state?(): Record<string, unknown> | Promise<Record<string, unknown>>;
  // Whether it answers its commands now, such as once a phone's user allowed them; always when left out. Asked after state().
  offers?(): boolean;
  // Runs a command another device asked, once X-App checked the asker's grant; given its arguments and the asker's id.
  commands?: Record<string, (args: Record<string, unknown>, from: CommandSender) => unknown>;
}

// ── Services ─────────────────────────────────────────────────────────────────

export interface RunCommand {
  id: string;
  name: string;
  command: string;
}

export interface ControlServices {
  system: SystemServices;
  // Tells the user, through the desktop's notifications or the server's channels, if that kind is on.
  notify(notice: Notice): void;
  // Takes back a notice shown earlier, by its key.
  withdraw(key: string): void;
  // The run commands this device offers, from the synced catalogue.
  commands(): RunCommand[];
  log(message: string): void;
  // A plugin's values for X-Control's other devices changed outside the minute's read; they are written now.
  status_changed(plugin_id: string): void;
  // What the owner's other X-Control devices say about themselves, and what this one was told to do for each.
  others: OtherDevices;
  // Asks another device to run one of X-Control's commands, once it answers; fails with its reason. Absent without sync.
  ask_device?(device: string, command: FeatureCommandName, args: Record<string, unknown>): Promise<unknown>;
}

export interface ControlPluginApi {
  hooks: {
    // The run commands catalogue changed, so other devices can be told the new list.
    "commands.changed": () => void;
    // Another device's rows reached this one, or what this one does for the others was chosen anew; also once at the start.
    "devices.changed": () => void | Promise<void>;
  };
  providers: { device_feature: DeviceFeature };
  services: ControlServices;
}

export type ControlPlugin = Plugin<ControlPluginApi>;
