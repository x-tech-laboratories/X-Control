// Run commands: the commands listed under Commands, their names reported to the owner's other X-Control devices, which
// may run one here by its id.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { saved_commands_key, type SavedCommandStatus } from "../../shared/device_status/features.ts";
import { runcommand_manifest } from "../../shared/plugins/manifests.ts";
import type { ControlPluginApi } from "./api.ts";
import { text_arg } from "./helpers.ts";

// ── Plugin ───────────────────────────────────────────────────────────────────

export const runcommand_plugin = define_plugin<ControlPluginApi>({
  ...runcommand_manifest,
  start(context) {
    const { services } = context;

    // A changed catalogue reaches the other devices at once.
    context.hook("commands.changed", () => services.status_changed("runcommand"));

    // Other devices see each saved command's id and name, and run one only by its id, never a command line.
    context.provide("device_feature", "runcommand", {
      state: () => ({ [saved_commands_key]: services.commands().map((command): SavedCommandStatus => ({ id: command.id, name: command.name })) }),
      commands: {
        run_saved_command: async (args, from) => {
          const id = text_arg(args, "id");
          const command = services.commands().find((candidate) => candidate.id === id);
          if (!command) throw new Error("This computer has no saved command with that id.");
          services.log(`${from.name ?? from.id} runs ${command.name}`);
          const result = await services.system.run_shell(command.command);
          if (result.exit_code !== 0) throw new Error(`${command.name} failed with exit code ${result.exit_code}.`);
          return { name: command.name, exit_code: result.exit_code };
        },
      },
    });
  },
});
