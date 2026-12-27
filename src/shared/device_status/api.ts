// The call that runs one of X-Control's commands on this device itself, for its own page: X-App carries commands to
// other devices only, so what a page does on its own device goes through its daemon here.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { ApiSpec } from "@x-tech-laboratories/x-app/api_spec";

import { text } from "@x-tech-laboratories/x-app/api_schemas";
import { access_settings, feature_commands, type AccessSetting, type FeatureCommandName } from "./features.ts";

// ── Calls ────────────────────────────────────────────────────────────────────

export interface ThisDeviceMethods {
  run_own_command(command: string, args: Record<string, unknown>): Promise<unknown>;
  open_access_setting(setting: AccessSetting): Promise<void>;
  read_clipboard(): Promise<string | null>;
}

export const this_device_method_names = ["run_own_command", "open_access_setting", "read_clipboard"] as const satisfies readonly (keyof ThisDeviceMethods)[];

const own_commands = (Object.keys(feature_commands) as FeatureCommandName[]).filter((name) => !("from_others_only" in feature_commands[name]));

export const this_device_api: ApiSpec<ThisDeviceMethods> = {
  run_own_command: {
    description: `Runs one of X-Control's commands on the device the daemon runs on, at once. A token needs the command's Commands scope, as a linked device would. ${own_commands.map((name) => `${name} (commands.${feature_commands[name].scope}:use): ${feature_commands[name].description}`).join(" ")}`,
    params: [
      { name: "command", schema: text("The command's name, such as media_pause; list_device_status gives the ones this device answers now, under the key commands.") },
      { name: "args", schema: { type: "object", description: "The command's arguments by name, such as { player: \"music\" }; {} for none." } },
    ],
    destructive: true,
    // The daemon checks the caller's grants for the command asked, whose scope only its name tells.
    grant: [],
  },
  open_access_setting: {
    description: "Opens the phone's own screen for the notification access X-Control needs there, its screen about X-Control or its question whether X-Control may lock it; the user answers on the phone.",
    params: [{ name: "setting", schema: { type: "string", enum: [...access_settings], description: "Which screen to open." } }],
    page_only: true,
  },
  read_clipboard: {
    description: "The text on this device's clipboard, or null for none; a phone gives it only while X-Control is in front.",
    params: [],
    page_only: true,
  },
};
