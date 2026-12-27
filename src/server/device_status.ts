// This device's side of X-Control's own devices: it keeps the rows about itself current from each plugin's device
// feature, and answers the commands other devices ask of it, which X-App has checked against this device's list.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { PluginHost } from "@x-tech-laboratories/x-app/plugins";
import type { SqlDatabase } from "@x-tech-laboratories/x-app/sql";

import { feature_commands, is_feature_command, offered_key, offered_plugin, state_scopes, type CommandSender, type FeatureCommandName, type FeatureCommandRunner } from "../shared/device_status/features.ts";
import { forget_own_status, write_own_status } from "../shared/device_status/store.ts";
import type { ThisDeviceMethods } from "../shared/device_status/api.ts";
import type { ControlPluginApi, DeviceFeature } from "./plugins/api.ts";

// ── Options ──────────────────────────────────────────────────────────────────

export interface DeviceStatusOptions {
  database: () => SqlDatabase;
  plugins: PluginHost<ControlPluginApi>;
  // This device's sync id; empty until sync has given it one, and nothing is written before.
  device_id: () => string;
  // After it wrote rows, so the pages hear of it and sync sends them.
  wrote: () => void;
  // How often the values are read again; once a minute unless a test says otherwise.
  every_ms?: number;
  log: (message: string) => void;
}

export interface DeviceStatus extends FeatureCommandRunner {
  // Reads every plugin's values now and writes the ones that changed.
  refresh(): Promise<void>;
  // Reads one plugin's values now and writes the ones that changed, as when a notification is shown or closed.
  refresh_plugin(plugin_id: string): Promise<void>;
  // Writes at once when sync has given this device an id, or a new one, since the last pass, as after its first link.
  catch_up(): Promise<void>;
  stop(): void;
}

// ── Keeper ───────────────────────────────────────────────────────────────────

export function start_device_status(options: DeviceStatusOptions): DeviceStatus {
  const features = (): { plugin_id: string; value: DeviceFeature }[] => options.plugins.providers("device_feature");
  let running: Promise<void> | null = null;
  let written_as = "";

  async function read_and_write(): Promise<void> {
    const database = options.database();
    const me = options.device_id();
    written_as = me;
    let changed = false;
    const reported: string[] = [offered_plugin];
    for (const { plugin_id, value } of features()) {
      const scope = state_scopes[plugin_id];
      if (!value.state || scope === undefined) continue;
      try {
        const values = await value.state();
        reported.push(plugin_id);
        changed = write_own_status(database, me, plugin_id, scope, values) || changed;
      } catch (error) {
        options.log(`${plugin_id} could not read its state: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    const offered = Object.keys(feature_commands).filter((name) => command_of(name as FeatureCommandName) !== null);
    changed = write_own_status(database, me, offered_plugin, "", { [offered_key]: offered }) || changed;
    changed = forget_own_status(database, me, reported) || changed;
    if (changed) options.wrote();
  }

  // Only the one plugin's rows, leaving the others as they are.
  async function read_and_write_one(plugin_id: string): Promise<void> {
    const me = options.device_id();
    const scope = state_scopes[plugin_id];
    const feature = features().find((each) => each.plugin_id === plugin_id)?.value;
    if (!me || scope === undefined || !feature?.state) return;
    if (write_own_status(options.database(), me, plugin_id, scope, await feature.state())) options.wrote();
  }

  // One pass at a time; a pass asked for while one runs waits for it, then runs again.
  async function one_at_a_time(pass: () => Promise<void>): Promise<void> {
    while (running) await running;
    running = pass().finally(() => (running = null));
    return running;
  }
  const refresh = (): Promise<void> => one_at_a_time(read_and_write);

  function command_of(name: FeatureCommandName): ((args: Record<string, unknown>, from: CommandSender) => unknown) | null {
    const { plugin } = feature_commands[name];
    return features().find((each) => each.plugin_id === plugin)?.value.commands?.[name] ?? null;
  }

  const timer = setInterval(() => void refresh().catch((error: unknown) => options.log(`device status: ${String(error)}`)), options.every_ms ?? 60_000);
  const unwatch = options.plugins.watch.subscribe(() => void refresh().catch(() => undefined));

  return {
    refresh,
    refresh_plugin: (plugin_id) => one_at_a_time(() => read_and_write_one(plugin_id)),
    catch_up: () => (options.device_id() === written_as ? Promise.resolve() : refresh()),
    async run_feature_command(name, args, from) {
      const run = command_of(name);
      if (!run) throw new Error(`The ${feature_commands[name].plugin} plugin is off on this device.`);
      const given = args && typeof args === "object" && !Array.isArray(args) ? (args as Record<string, unknown>) : {};
      const result = await run(given, from);
      // What the command changed is written before the answer goes back, rather than at the next minute.
      await refresh().catch((error: unknown) => options.log(`device status after ${name}: ${String(error)}`));
      return result;
    },
    stop() {
      clearInterval(timer);
      unwatch();
    },
  };
}

// ── This device ──────────────────────────────────────────────────────────────

// What this device's own page asks of it, run by the same plugins as another device's command.
export function this_device_methods(status: FeatureCommandRunner, me: () => CommandSender): ThisDeviceMethods {
  return {
    run_own_command: async (command, args) => {
      if (!is_feature_command(command)) throw new Error(`There is no command ${command}.`);
      if ("from_others_only" in feature_commands[command]) throw new Error(`${feature_commands[command].label} is for another device to ask of this one.`);
      return status.run_feature_command(command, args, me());
    },
  };
}
