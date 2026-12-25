// What each X-Control device says about itself: rows of the synced device_status table, each about one device and
// written only by it. The device column puts a row in X-App's own scope for that device, and the scope column puts it
// in a declared Data scope for every other, so another device is sent it only with View there.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_feature } from "@x-tech-laboratories/x-app/app/define";
import { and, drizzle_of, eq, notInArray, synced_tables } from "@x-tech-laboratories/x-app/drizzle";
import { this_device } from "@x-tech-laboratories/x-app/permission_store";
import type { SqlDatabase } from "@x-tech-laboratories/x-app/sql";

import { control_scopes } from "./features.ts";
import { migrations } from "./migrations/index.ts";
import { device_status } from "./schema.ts";

// ── Shapes ───────────────────────────────────────────────────────────────────

export interface StatusRow {
  device: string;
  plugin: string;
  key: string;
  scope: string;
  value: unknown;
  changed_at: number;
}

// ── Reading ──────────────────────────────────────────────────────────────────

function list_device_status(database: SqlDatabase): StatusRow[] {
  return drizzle_of(database)
    .select()
    .from(device_status)
    .all()
    .map((row) => ({ ...row, value: parsed(row.value) }));
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

// ── Writing ──────────────────────────────────────────────────────────────────

// Brings this device's rows for one plugin in line with its values, a key left out removed; true when anything changed.
// It takes no device: a device writes only the rows about itself, and none before sync has given it an id.
export function write_own_status(database: SqlDatabase, plugin: string, scope: string, values: Readonly<Record<string, unknown>>, now: number = Date.now()): boolean {
  const me = this_device(database);
  if (!me) return false;
  if (scope !== "" && !(control_scopes as readonly string[]).includes(scope)) throw new Error(`${plugin} reports in the scope ${scope}, which X-Control does not declare.`);
  const rows = drizzle_of(database);
  let changed = false;
  for (const [key, value] of Object.entries(values)) {
    const text = JSON.stringify(value ?? null);
    const where = and(eq(device_status.device, me), eq(device_status.plugin, plugin), eq(device_status.key, key));
    const current = rows.select().from(device_status).where(where).get();
    if (current && current.value === text && current.scope === scope) continue;
    changed = true;
    if (current) rows.update(device_status).set({ value: text, scope, changed_at: now }).where(where).run();
    else rows.insert(device_status).values({ device: me, plugin, key, scope, value: text, changed_at: now }).run();
  }
  const keys = Object.keys(values);
  const mine = and(eq(device_status.device, me), eq(device_status.plugin, plugin), ...(keys.length > 0 ? [notInArray(device_status.key, keys)] : []));
  if (rows.select().from(device_status).where(mine).all().length > 0) {
    rows.delete(device_status).where(mine).run();
    changed = true;
  }
  return changed;
}

// Removes this device's rows of every plugin not named, such as one turned off; true when anything was removed.
export function forget_own_status(database: SqlDatabase, keep_plugins: readonly string[]): boolean {
  const me = this_device(database);
  if (!me) return false;
  const rows = drizzle_of(database);
  const gone = and(eq(device_status.device, me), ...(keep_plugins.length > 0 ? [notInArray(device_status.plugin, [...keep_plugins])] : []));
  if (rows.select().from(device_status).where(gone).all().length === 0) return false;
  rows.delete(device_status).where(gone).run();
  return true;
}

// ── Feature ──────────────────────────────────────────────────────────────────

// Each row is in the scope its scope column names for other devices, and in own for the device it is about.
export const device_status_tables = synced_tables([device_status], { device_columns: { device_status: "device" } }).map((table) => ({
  ...table,
  row_scope: { column: "scope", scopes: Object.fromEntries(control_scopes.map((scope) => [scope, scope])) },
}));

export const device_status_feature = define_feature({
  id: "device_status",
  catalogue: false,
  migrations: migrations.map((migration) => migration.statements),
  tables: device_status_tables,
  methods: { list_device_status },
  api: {
    list_device_status: {
      description: "What each linked X-Control device says about itself, as far as this device was sent it: each row its device id, plugin, key, Data scope, value and when it changed, in milliseconds.",
      params: [],
    },
  },
});
