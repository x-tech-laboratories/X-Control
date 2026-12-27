// Another X-Control device's notifications shown on this computer's desktop as well, for each device the local
// notification_mirrors setting names: each one is shown as it arrives and taken back once that device closes it.

// ── Imports ──────────────────────────────────────────────────────────────────

import { read_setting } from "@x-tech-laboratories/x-app/settings";
import type { SqlDatabase } from "@x-tech-laboratories/x-app/sql";

import { mirrors_setting, notice_key, type NoticeStatus } from "../shared/device_status/features.ts";
import type { Notice } from "../shared/notices.ts";

// ── Options ──────────────────────────────────────────────────────────────────

export interface NoticeMirrorOptions {
  database: () => SqlDatabase;
  // This device's sync id, whose own rows are never shown again here.
  device_id: () => string;
  notify: (notice: Notice) => void;
  withdraw: (key: string) => void;
}

export interface NoticeMirror {
  // Brings what is shown in line with the rows and the setting, after either changed.
  follow(): void;
  stop(): void;
}

interface NoticeRow {
  device: string;
  key: string;
  value: string;
}

// ── Mirror ───────────────────────────────────────────────────────────────────

export function mirrored_devices(database: SqlDatabase): string[] {
  const value = read_setting(database, mirrors_setting);
  return Array.isArray(value) ? value.filter((device): device is string => typeof device === "string") : [];
}

export function start_notice_mirror(options: NoticeMirrorOptions): NoticeMirror {
  // What is shown here, by its notice key; and the devices already looked at, whose notifications from before are not shown.
  const shown = new Set<string>();
  const seen_devices = new Set<string>();

  function rows_of(database: SqlDatabase, devices: string[]): { key: string; device: string; status: NoticeStatus }[] {
    if (devices.length === 0) return [];
    const rows = database.prepare(`SELECT device, key, value FROM device_status WHERE plugin = 'notification' AND device IN (${devices.map(() => "?").join(", ")})`).all(...devices) as unknown as NoticeRow[];
    return rows.flatMap((row) => {
      if (!row.key.startsWith(notice_key)) return [];
      try {
        const status = JSON.parse(row.value) as NoticeStatus;
        // A notification X-Control itself showed is never shown again, so nothing goes round between two devices.
        if (typeof status?.app !== "string" || status.app.toLowerCase() === "x-control") return [];
        return [{ key: `mirror:${row.device}:${row.key.slice(notice_key.length)}`, device: row.device, status }];
      } catch {
        return [];
      }
    });
  }

  function follow(): void {
    const database = options.database();
    const me = options.device_id();
    const devices = mirrored_devices(database).filter((device) => device !== me);
    const now = rows_of(database, devices);
    const wanted = new Set(now.map((row) => row.key));
    for (const key of shown) {
      if (wanted.has(key)) continue;
      shown.delete(key);
      options.withdraw(key);
    }
    for (const row of now) {
      if (shown.has(row.key)) continue;
      shown.add(row.key);
      // A device just turned on starts from what it shows next, not from everything it shows already.
      if (!seen_devices.has(row.device)) continue;
      options.notify({ kind: "mirrored_notification", key: row.key, title: [row.status.app, row.status.title].filter(Boolean).join(": "), body: row.status.body, route: `#/devices/${row.device}` });
    }
    for (const device of devices) seen_devices.add(device);
    for (const device of seen_devices) if (!devices.includes(device)) seen_devices.delete(device);
  }

  return {
    follow,
    stop() {
      for (const key of shown) options.withdraw(key);
      shown.clear();
    },
  };
}
