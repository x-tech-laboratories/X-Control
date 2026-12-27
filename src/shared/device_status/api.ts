// The call that runs one of X-Control's commands on this device itself, for its own page: X-App carries commands to
// other devices only, so what a page does on its own device goes through its daemon here.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { ApiSpec } from "@x-tech-laboratories/x-app/api_spec";

import { text } from "@x-tech-laboratories/x-app/api_schemas";
import { feature_commands, type FeatureCommandName } from "./features.ts";

// ── Calls ────────────────────────────────────────────────────────────────────

export interface ThisDeviceMethods {
  run_own_command(command: string, args: Record<string, unknown>): Promise<unknown>;
}

export const this_device_method_names = ["run_own_command"] as const satisfies readonly (keyof ThisDeviceMethods)[];

const own_commands = (Object.keys(feature_commands) as FeatureCommandName[]).filter((name) => !("from_others_only" in feature_commands[name]));

export const this_device_api: ApiSpec<ThisDeviceMethods> = {
  run_own_command: {
    description: `Runs one of X-Control's commands on the device the daemon runs on, at once. ${own_commands.map((name) => `${name}: ${feature_commands[name].description}`).join(" ")}`,
    params: [
      { name: "command", schema: text("The command's name, such as power_suspend; list_device_status gives the ones this device answers now, under the key commands.") },
      { name: "args", schema: { type: "object", description: "The command's arguments by name, such as { player: \"music\" }; {} for none." } },
    ],
    destructive: true,
  },
};
