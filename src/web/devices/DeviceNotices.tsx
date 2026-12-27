// A device's notifications, drawn from the rows it writes for each one it shows now, with dismiss
// and dismiss all where it offers them, each opening in a dialog with its whole text, its buttons and a reply field where
// the device can press and reply, and, for another device, the switch that shows them on this computer's desktop too.

// ── Imports ──────────────────────────────────────────────────────────────────

import { useState } from "react";
import { Switch } from "@x-tech-laboratories/x-app/web/react/controls";
import { Dialog } from "@x-tech-laboratories/x-app/web/react/dialog";
import { AddNameForm } from "@x-tech-laboratories/x-app/web/react/forms";
import { SettingRow, Toolbar } from "@x-tech-laboratories/x-app/web/react/layout";
import { DataTable, type TableColumn } from "@x-tech-laboratories/x-app/web/react/table";

import { mirrors_setting, notice_key, type FeatureCommandName, type NoticeStatus } from "../../shared/device_status/features.ts";
import { page, set_setting, succeeds, use_settings } from "../api.ts";
import { named_values } from "./DeviceMedia.tsx";
import { run_on, type KnownDevice } from "./known_devices.ts";

// ── Words ────────────────────────────────────────────────────────────────────

const words = {
  caption: "Notifications",
  dismiss: "Dismiss",
  dismiss_all: "Dismiss all",
  reply: "Reply",
  replied: "Reply sent.",
  mirror: "Show its notifications here",
  mirror_hint: "Each one it shows appears on this computer's desktop too, and goes when it closes there.",
};

type NoticeRow = NoticeStatus & { id: string };

const time_text = (at: number): string => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const pressed = (label: string): string => `${label}: done.`;

const columns: TableColumn<NoticeRow>[] = [
  { label: "App", cell: (row) => row.app || "—", sort: (row) => row.app },
  { label: "Title", cell: (row) => row.title || "—", sort: (row) => row.title },
  { label: "Text", cell: (row) => row.body || "—", sort: (row) => row.body },
  { label: "Shown", cell: (row) => time_text(row.at), sort: (row) => row.at },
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

function notices_of(values: Map<string, unknown> | undefined): NoticeRow[] {
  return named_values<NoticeStatus>(values, notice_key)
    .map(([id, status]) => ({ ...status, id }))
    .sort((first, second) => second.at - first.at);
}

// Mirroring shows another device's notifications on the desktop the daemon runs on, which a page on a server has not got.
function can_mirror_from(device: KnownDevice, offered: ReadonlySet<FeatureCommandName>): boolean {
  return !device.is_this_device && page().host === "desktop" && offered.has("notification_dismiss");
}

export function has_notices(device: KnownDevice, values: Map<string, unknown> | undefined, offered: ReadonlySet<FeatureCommandName>): boolean {
  return notices_of(values).length > 0 || can_mirror_from(device, offered);
}

// One notification with its whole text, and what the device lets this one do with it.
function NoticeDialog({ device, notice, offered, on_close }: { device: KnownDevice; notice: NoticeRow; offered: ReadonlySet<FeatureCommandName>; on_close: () => void }) {
  const send = (name: FeatureCommandName, args: Record<string, unknown>, done?: string): Promise<boolean> => succeeds(() => run_on(device, name, { id: Number(notice.id), ...args }), done);
  return (
    <Dialog
      title={notice.title || notice.app}
      subtitle={[notice.app, time_text(notice.at)].filter(Boolean).join(" · ")}
      on_close={on_close}
      buttons={offered.has("notification_dismiss") && <button type="button" onClick={() => void send("notification_dismiss", {}).then((done) => done && on_close())}>{words.dismiss}</button>}
    >
      <p className="notice-text">{notice.body}</p>
      {offered.has("notification_act") && notice.actions.length > 0 && (
        <Toolbar>
          {notice.actions.map((label, index) => (
            <button key={`${index} ${label}`} type="button" onClick={() => void send("notification_act", { action: label }, pressed(label))}>
              {label}
            </button>
          ))}
        </Toolbar>
      )}
      {offered.has("notification_reply") && notice.can_reply && <AddNameForm label={words.reply} button={words.reply} class_name="send-field" on_add={(text) => send("notification_reply", { text }, words.replied)} />}
    </Dialog>
  );
}

export function DeviceNotices({ device, values, offered, ask }: { device: KnownDevice; values: Map<string, unknown> | undefined; offered: ReadonlySet<FeatureCommandName>; ask: Ask }) {
  const rows = notices_of(values);
  const [open_id, set_open_id] = useState<string | null>(null);
  // Closed by itself once the device stops showing the notification.
  const open = rows.find((row) => row.id === open_id);
  return (
    <div>
      {open && <NoticeDialog device={device} notice={open} offered={offered} on_close={() => set_open_id(null)} />}
      {can_mirror_from(device, offered) && <MirrorSwitch device={device.id} />}
      {rows.length > 0 && (
        <DataTable
          caption={words.caption}
          columns={columns}
          rows={rows}
          row_key={(row) => row.id}
          row_label={(row) => row.title || row.app}
          on_row_click={(row) => set_open_id(row.id)}
          // The rows come and go with the device's notifications, so no layout is kept for them.
          remember={false}
          tools={offered.has("notification_dismiss_all") ? <button type="button" onClick={() => void ask("notification_dismiss_all", {})}>{words.dismiss_all}</button> : undefined}
          {...(offered.has("notification_dismiss")
            ? {
                row_actions: (row: NoticeRow) => (
                  <>
                    {row.can_reply && offered.has("notification_reply") && (
                      <button type="button" aria-label={`${words.reply} to ${row.title || row.app}`} onClick={() => set_open_id(row.id)}>
                        {words.reply}
                      </button>
                    )}
                    <button type="button" aria-label={`${words.dismiss} ${row.title || row.app}`} onClick={() => void ask("notification_dismiss", { id: Number(row.id) })}>
                      {words.dismiss}
                    </button>
                  </>
                ),
              }
            : {})}
        />
      )}
    </div>
  );
}
