// Settings → System Bridge: the server Home Assistant's System Bridge integration reaches this computer through, its
// port, how it stands, and the keys and pairing codes clients sign in with.

// ── Imports ──────────────────────────────────────────────────────────────────

import { useState } from "react";
import { CommitInput } from "@x-tech-laboratories/x-app/web/react/controls";
import { CopyButton } from "@x-tech-laboratories/x-app/web/react/copy_button";
import { confirm_dialog, Dialog, open_dialog } from "@x-tech-laboratories/x-app/web/react/dialog";
import { SettingRow, type SettingsSection } from "@x-tech-laboratories/x-app/web/react/layout";
import { SettingRows } from "@x-tech-laboratories/x-app/web/react/setting_rows";

import { control_shown } from "../../shared/settings_shown.ts";
import type { SystemBridgeStatus } from "../../shared/system_bridge/api.ts";
import { attempt, calls, set_setting, use_data } from "../api.ts";

// ── Status ───────────────────────────────────────────────────────────────────

export function system_bridge_summary(status: SystemBridgeStatus): string {
  if (status.state === "off") return "Off";
  if (status.state === "failed") return `Could not listen on port ${status.port}: ${status.error}`;
  const clients = status.clients === 1 ? "1 client signed in" : `${status.clients} clients signed in`;
  return `Listening on port ${status.port}, ${clients}.`;
}

function StatusRow() {
  const status = use_data((api) => api.get_system_bridge_status());
  return status.data ? (
    <SettingRow label="Status" hint={`Clients know this computer as ${status.data.uuid}.`}>
      <span>{system_bridge_summary(status.data)}</span>
    </SettingRow>
  ) : null;
}

// ── Keys ─────────────────────────────────────────────────────────────────────

const close_label = "Close";

function show_secret_dialog(title: string, secret: string, copy_label: string, copied_text: string, note: string): void {
  open_dialog((close) => (
    <Dialog
      title={title}
      on_close={close}
      buttons={
        <>
          <CopyButton text={secret} label={copy_label} copied_text={copied_text} />
          <button type="button" className="accent solid" onClick={close}>
            {close_label}
          </button>
        </>
      }
    >
      <p>
        <code className="shared-value">{secret}</code>
      </p>
      <p className="muted">{note}</p>
    </Dialog>
  ));
}

function Keys() {
  const keys = use_data((api) => api.list_system_bridge_keys());
  const [name, set_name] = useState("Home Assistant");
  const create = async (): Promise<void> => {
    const made = await attempt(() => calls().create_system_bridge_key(name));
    if (made) {
      show_secret_dialog(
        `Key for ${made.view.name}`,
        made.key,
        "Copy key",
        "Key copied.",
        "Copy it now: it is not shown again. In Home Assistant, add the System Bridge integration with this computer's address and paste the key as the token.",
      );
    }
  };
  const pair = async (): Promise<void> => {
    const code = await attempt(() => calls().create_system_bridge_pairing_code());
    if (code) {
      show_secret_dialog(
        "Pairing code",
        code.code,
        "Copy code",
        "Pairing code copied.",
        `Type it as the token when Home Assistant asks; it works once, until ${new Date(code.expires_at).toLocaleTimeString()}.`,
      );
    }
  };
  const remove = (id: string, label: string): void =>
    confirm_dialog({ title: `Remove the key for ${label}?`, message: "The client using it can no longer sign in.", confirm_label: "Remove", danger: true, run: () => calls().remove_system_bridge_key(id) });
  return (
    <>
      <SettingRow label="Pair a client" hint="A code Home Assistant trades for a key of its own, good for ten minutes.">
        <button type="button" onClick={() => void pair()}>
          Make a pairing code
        </button>
      </SettingRow>
      <SettingRow label="New key" hint="A key to paste into a client by hand.">
        <div className="button-list">
          <CommitInput aria-label="Key for" value={name} on_commit={(event) => set_name(event.currentTarget.value)} />
          <button type="button" onClick={() => void create()}>
            Make a key
          </button>
        </div>
      </SettingRow>
      {(keys.data ?? []).map((key) => (
        <SettingRow key={key.id} label={key.name} hint={`Made ${new Date(key.created_at).toLocaleString()}.`}>
          <button type="button" onClick={() => remove(key.id, key.name)}>
            Remove
          </button>
        </SettingRow>
      ))}
    </>
  );
}

// ── Section ──────────────────────────────────────────────────────────────────

const system_bridge_keys = ["system_bridge.enabled", "system_bridge.port"];

// The switch and port as the server runs, since the server's config file can turn it on where Settings says nothing.
function RunRows({ settings }: { settings: Record<string, unknown> }) {
  const status = use_data((api) => api.get_system_bridge_status());
  const effective = status.data ? { ...settings, "system_bridge.enabled": status.data.state !== "off", "system_bridge.port": status.data.port } : settings;
  return <SettingRows specs={control_shown} keys={system_bridge_keys} settings={effective} set_setting={set_setting} />;
}

export function system_bridge_section(settings: Record<string, unknown>): SettingsSection {
  return {
    id: "system-bridge",
    heading: "System Bridge",
    hint: "Let Home Assistant's System Bridge integration read and control this computer, as the System Bridge app does. Home Assistant finds it on the network.",
    content: (
      <>
        <RunRows settings={settings} />
        <StatusRow />
        <Keys />
      </>
    ),
  };
}
