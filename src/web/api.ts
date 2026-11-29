// The page's one way to the data, on X-App's base page, whichever host it runs on: X-Control's calls typed, each of
// the devices', readings' and System Bridge's calls sent to the host table that answers it, a watch every view reloads
// on when anything changed, and calls run with their failure shown as a toast.

// ── Imports ──────────────────────────────────────────────────────────────────

import { calls as base_calls, data_watch, host_table, page, page_hooks, set_page_api } from "@x-tech-laboratories/x-app/app/web/page";
import type { Client } from "@x-tech-laboratories/x-app/electron/bridge";
import { use_resource, type Resource } from "@x-tech-laboratories/x-app/web/react/states";
import { attempt_value, show_error, succeeds } from "@x-tech-laboratories/x-app/web/react/toasts";

import type { ControlStoreMethods } from "../app.ts";
import { computer_method_names, type ComputerMethods } from "../shared/computer/api.ts";
import { device_method_names, type DeviceMethods } from "../shared/devices/api.ts";
import { system_bridge_method_names, type SystemBridgeMethods } from "../shared/system_bridge/api.ts";

export { data_watch, page, set_page_api, show_error, succeeds };

// ── Calls ────────────────────────────────────────────────────────────────────

// Every call the page makes: the data's, and those its host answers itself.
export type ControlMethods = ControlStoreMethods & DeviceMethods & ComputerMethods & SystemBridgeMethods;

// The host table each of the host's own calls is sent to.
const table_of_call: Record<string, string> = Object.fromEntries([
  ...device_method_names.map((name) => [name, "devices"]),
  ...computer_method_names.map((name) => [name, "computer"]),
  ...system_bridge_method_names.map((name) => [name, "system_bridge"]),
]);

// Where the host does not let this viewer reach a table, its calls say so.
function unreachable(table: string): () => Promise<never> {
  return async () => {
    throw new Error(`This ${page().host === "web" ? "server" : "computer"} does not let you reach its ${table.replace("_", " ")}.`);
  };
}

// Every call, such as calls().list_devices(), looked up by name as it is made.
export function calls(): Client<ControlMethods> {
  return new Proxy({} as Client<ControlMethods>, {
    get: (_target, name) => {
      if (typeof name !== "string" || name === "then") return undefined;
      const table = table_of_call[name];
      if (table === undefined) return (base_calls() as Record<string, unknown>)[name];
      const client = host_table(table) as Record<string, unknown> | null;
      return client?.[name] ?? unreachable(table);
    },
  });
}

// Saves one setting, such as set_setting("history_days", 90).
export async function set_setting(key: string, value: unknown): Promise<void> {
  await calls().set_setting(key as never, value as never);
}

// Runs a call and shows its failure as a toast, giving undefined back then.
export const attempt = attempt_value;

// ── Hooks ────────────────────────────────────────────────────────────────────

const hooks = page_hooks<ControlStoreMethods>();

// Loads with the page's calls and loads again quietly whenever the data or a device changed.
export function use_data<Data>(load: (api: Client<ControlMethods>) => Promise<Data>, dependencies: unknown[] = []): Resource<Data> {
  return use_resource(() => load(calls()), dependencies, { watch: data_watch });
}

// Every setting, the ones never set at their defaults.
export const use_settings = hooks.use_settings as () => Resource<Record<string, unknown>>;
