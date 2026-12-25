// A linked X-Control device's notifications, drawn from the rows it writes for each one it shows now, with dismiss
// and dismiss all where it offers them, and the switch that shows its notifications on this computer's desktop too.

// ── Imports ──────────────────────────────────────────────────────────────────

import { Switch } from "@x-tech-laboratories/x-app/web/react/controls";
import { SettingRow } from "@x-tech-laboratories/x-app/web/react/layout";
import { DataTable, type TableColumn } from "@x-tech-laboratories/x-app/web/react/table";

import { mirrors_setting, notice_key, type FeatureCommandName, type NoticeStatus } from "../../shared/device_status/features.ts";
import { page, set_setting, succeeds, use_settings } from "../api.ts";
import { named_values } from "./LinkedMedia.tsx";

// ── Words ────────────────────────────────────────────────────────────────────

const words = {
  caption: "Notifications",
  dismiss: "Dismiss",
  dismiss_all: "Dismiss all",
  mirror: "Show its notifications here",
  mirror_hint: "Each one it shows appears on this computer's desktop too, and goes when it closes there.",
};

type NoticeRow = NoticeStatus & { id: string };

const columns: TableColumn<NoticeRow>[] = [
  { label: "App", cell: (row) => row.app || "—", sort: (row) => row.app },
  { label: "Title", cell: (row) => row.title || "—", sort: (row) => row.title },
  { label: "Text", cell: (row) => row.body || "—", sort: (row) => row.body },
  { label: "Shown", cell: (row) => new Date(row.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), sort: (row) => row.at },
];

type Ask = (name: FeatureCommandName, args: Record<string, unknown>) => Promise<void>;

// ── Mirror switch ────────────────────────────────────────────────────────────

function MirrorSwitch({ device }: { device: string }) {
  const settings = use_settings();
  const chosen = Array.isArray(settings.data?.[mirrors_setting]) ? (settings.data[mirrors_setting] as string[]) : [];
  const on = chosen.includes(device);
  const change = (next: boolean) => void succeeds(() => set_setting(mirrors_setting, next ? [...chosen, device] : chosen.filter((each) => each !== device)));
  return (
    <SettingRow label={words.mirror} hint={words.mirror_hint}>
      <Switch label={words.mirror} checked={on} on_change={change} />
    </SettingRow>
  );
}

// ── Notifications ────────────────────────────────────────────────────────────

export function LinkedNotices({ device, values, offered, ask }: { device: string; values: Map<string, unknown> | undefined; offered: ReadonlySet<FeatureCommandName>; ask: Ask }) {
  const rows: NoticeRow[] = named_values<NoticeStatus>(values, notice_key)
    .map(([id, status]) => ({ ...status, id }))
    .sort((first, second) => second.at - first.at);
  // Mirroring shows notifications on the desktop the daemon runs on, which a page on a server has not got.
  const can_mirror = page().host === "desktop" && (rows.length > 0 || offered.has("notification_dismiss"));
  if (rows.length === 0 && !can_mirror) return null;
  return (
    <div className="linked-media" role="group" aria-label={words.caption}>
      <h4>{words.caption}</h4>
      {can_mirror && <MirrorSwitch device={device} />}
      {rows.length > 0 && (
        <DataTable
          caption={words.caption}
          columns={columns}
          rows={rows}
          row_key={(row) => row.id}
          row_label={(row) => row.title || row.app}
          // The rows come and go with the device's notifications, so no layout is kept for them.
          remember={false}
          tools={offered.has("notification_dismiss_all") ? <button type="button" onClick={() => void ask("notification_dismiss_all", {})}>{words.dismiss_all}</button> : undefined}
          {...(offered.has("notification_dismiss")
            ? {
                row_actions: (row: NoticeRow) => (
                  <button type="button" aria-label={`${words.dismiss} ${row.title || row.app}`} onClick={() => void ask("notification_dismiss", { id: Number(row.id) })}>
                    {words.dismiss}
                  </button>
                ),
              }
            : {})}
        />
      )}
    </div>
  );
}
