// What X-Control's plugins offer its other devices linked through X-App, the same on the daemon and the page: the
// permission scopes, the Data scope each plugin's rows about its own device are in, and the commands other devices
// may ask, each in a Commands scope. The daemon's plugins answer them; see docs/architecture.md.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { PermissionScopes } from "@x-tech-laboratories/x-app/permissions";

// ── Scopes ───────────────────────────────────────────────────────────────────

// The parts of X-Control granted apart, the same names in Data and in Commands; a sensitive one is never in Standard.
const scope_list = {
  status: { label: "Battery and network" },
  find: { label: "Ping and ring" },
  clipboard: { label: "Clipboard" },
  media: { label: "Media" },
  power: { label: "Suspend and shut down", sensitive: true },
  notifications: { label: "Notifications" },
  share: { label: "Share links and files" },
  run: { label: "Run commands", sensitive: true },
  messages: { label: "Messages", sensitive: true },
} as const;

export type ControlScope = keyof typeof scope_list;

export const control_scopes = Object.keys(scope_list) as ControlScope[];

// A request for power or run still matters ten minutes later; every other waits X-App's two minutes.
const command_waits: Partial<Record<ControlScope, string>> = { power: "10m", run: "10m" };

export const control_permission_scopes: PermissionScopes = {
  data: Object.fromEntries(control_scopes.map((scope) => [scope, { ...scope_list[scope] }])),
  commands: Object.fromEntries(control_scopes.map((scope) => [scope, { ...scope_list[scope], ...(command_waits[scope] ? { wait: command_waits[scope] } : {}) }])),
};

// ── State ────────────────────────────────────────────────────────────────────

// The Data scope of each plugin's rows about its own device; a plugin not named here reports nothing.
export const state_scopes: Readonly<Record<string, ControlScope>> = {
  battery: "status",
  connectivity_report: "status",
};

// The row each device writes with the commands it answers now, in the ordinary part of Data.
export const offered_plugin = "device";
export const offered_key = "commands";

// ── Commands ─────────────────────────────────────────────────────────────────

export interface FeatureCommandSpec {
  // The plugin that answers it; off there, the command fails.
  plugin: string;
  scope: ControlScope;
  label: string;
  description: string;
  // Whether it takes words from the person asking, such as the text for a clipboard.
  text?: { label: string; button: string };
}

// Every command an X-Control device may ask of another, by name; X-App's own ping only checks that it answers.
export const feature_commands = {
  send_ping: { plugin: "ping", scope: "find", label: "Ping", description: "Shows a notification on the device." },
  ring: { plugin: "findmyphone", scope: "find", label: "Ring", description: "Rings the device loudly, so it can be found." },
  set_clipboard: { plugin: "clipboard", scope: "clipboard", label: "Send to clipboard", description: "Puts text on the device's clipboard.", text: { label: "Text for its clipboard", button: "Send" } },
} as const satisfies Record<string, FeatureCommandSpec>;

export type FeatureCommandName = keyof typeof feature_commands;

export function is_feature_command(name: string): name is FeatureCommandName {
  return Object.hasOwn(feature_commands, name);
}

// ── Running ──────────────────────────────────────────────────────────────────

// What the daemon hands X-App as its services' own part, so a command asked of this device reaches its plugins.
export interface FeatureCommandRunner {
  run_feature_command(name: FeatureCommandName, args: unknown, from: string): Promise<unknown>;
}

function runner_of(own: unknown): FeatureCommandRunner {
  const runner = own as Partial<FeatureCommandRunner> | undefined;
  if (typeof runner?.run_feature_command !== "function") throw new Error("This device runs no X-Control daemon to answer it.");
  return runner as FeatureCommandRunner;
}

// The commands as define_app takes them, each run by the daemon's plugins through its services.
export const control_commands = Object.fromEntries(
  Object.entries(feature_commands).map(([name, spec]) => [
    name,
    { scope: spec.scope, handler: (args: unknown, context: { from: string; services: () => { own?: unknown } }) => runner_of(context.services().own).run_feature_command(name as FeatureCommandName, args, context.from) },
  ]),
);
