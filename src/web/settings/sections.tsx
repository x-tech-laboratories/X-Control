// X-Control's own settings under General: this device's name, how long history keeps changes, the link to Home
// Assistant, the System Bridge server, the plugins, and its run commands as a file. The base app adds the rest.

// ── Imports ──────────────────────────────────────────────────────────────────

import { type ReactNode } from "react";
import type { PageSettingsProps } from "@x-tech-laboratories/x-app/app/web/app_page";
import { save_text } from "@x-tech-laboratories/x-app/web/files";
import { CommitInput, FileButton } from "@x-tech-laboratories/x-app/web/react/controls";
import { confirm_dialog } from "@x-tech-laboratories/x-app/web/react/dialog";
import { SettingRow, type SettingsSection } from "@x-tech-laboratories/x-app/web/react/layout";
import { SettingRows } from "@x-tech-laboratories/x-app/web/react/setting_rows";
import { Loaded } from "@x-tech-laboratories/x-app/web/react/states";
import { toast } from "@x-tech-laboratories/x-app/web/react/toasts";

import { control_shown } from "../../shared/settings_shown.ts";
import { attempt, calls, set_setting, succeeds, use_data } from "../api.ts";
import { home_assistant_summary } from "../computer/ComputerView.tsx";
import { PluginRows } from "../plugins.tsx";
import { system_bridge_section } from "./SystemBridgeSettings.tsx";

// ── Files ────────────────────────────────────────────────────────────────────

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

// ── Sections ─────────────────────────────────────────────────────────────────

function ThisDeviceName() {
  const device = use_data((api) => api.get_this_device());
  return (
    <Loaded resource={device}>
      {(found) => (
        <SettingRow label="Name" hint="What other devices show for this one.">
          <CommitInput aria-label="Name" value={found.name} on_commit={(event) => void succeeds(() => calls().rename_this_device(event.currentTarget.value), "Renamed.")} />
        </SettingRow>
      )}
    </Loaded>
  );
}

// This computer's link to Home Assistant over MQTT, with how it stands now.
function HomeAssistantStatusRow() {
  const status = use_data((api) => api.get_home_assistant_status());
  return status.data ? (
    <SettingRow label="Status" hint="Home Assistant lists the entities under a device named after this computer.">
      <span>{status.data.state === "off" ? "Off" : home_assistant_summary(status.data)}</span>
    </SettingRow>
  ) : null;
}

function home_assistant_section(settings: Record<string, unknown>): SettingsSection {
  const text = (key: string): string => (typeof settings[key] === "string" ? (settings[key] as string) : "");
  const field = (key: string, label: string, hint: string, placeholder: string, type = "text"): ReactNode => (
    <SettingRow label={label} hint={hint}>
      <CommitInput aria-label={label} type={type} autoComplete={type === "password" ? "new-password" : "off"} placeholder={placeholder} value={text(key)} on_commit={(event) => void set_setting(key, event.currentTarget.value.trim())} />
    </SettingRow>
  );
  return {
    id: "home-assistant",
    heading: "Home Assistant",
    hint: "Publish this computer's readings and controls, under This computer, to Home Assistant over MQTT, as LNXlink does. Each computer links on its own.",
    content: (
      <>
        <SettingRows specs={control_shown} keys={["home_assistant.enabled"]} settings={settings} set_setting={set_setting} />
        {field("home_assistant.broker", "Broker", "The broker's address, as mqtt:// or mqtts:// with its port.", "mqtt://homeassistant.local:1883")}
        {field("home_assistant.username", "Name", "The name X-Control signs in to the broker with.", "")}
        {field("home_assistant.password", "Password", "Kept on this computer and never shown again.", "", "password")}
        {field("home_assistant.discovery_prefix", "Discovery prefix", "The topic Home Assistant reads MQTT discovery from.", "homeassistant")}
        {field("home_assistant.base_topic", "Base topic", "The topic readings are published under, followed by this computer's id.", "x-control")}
        <SettingRows specs={control_shown} keys={["home_assistant.interval"]} settings={settings} set_setting={set_setting} />
        <HomeAssistantStatusRow />
      </>
    ),
  };
}

// Imports run commands after the user picks which copy wins where a command differs.
async function import_commands(file: string): Promise<void> {
  const preview = await attempt(() => calls().lookup_command_import(file));
  if (!preview) return;
  const finish = async (differing: "mine" | "theirs"): Promise<void> => {
    const report = await attempt(() => calls().import_commands(file, differing));
    if (report) toast(`${report.added} added, ${report.replaced} replaced, ${report.kept} kept as they were.`, { tone: "good" });
  };
  if (preview.differing.length === 0) return finish("mine");
  confirm_dialog({
    title: "Replace commands that differ?",
    message: `${preview.differing.length} of the file's commands differ from the ones kept here: ${preview.differing.map((entry) => entry.kept.name).join(", ")}. Replace them with the file's, or keep yours. ${preview.added.length} new ones are added either way.`,
    confirm_label: "Use the file's",
    run: () => finish("theirs"),
  });
}

function commands_file_section(): SettingsSection {
  const export_commands = async (format: "json" | "csv"): Promise<void> => {
    const text = await attempt(() => calls().export_commands(format));
    if (text !== undefined) save_text(`x-control-commands-${today()}.${format}`, text, format === "json" ? "application/json" : "text/csv");
  };
  return {
    id: "commands-file",
    heading: "Run commands file",
    hint: "Take your run commands to another X-Control, or bring them back, as X-Control's JSON or as CSV.",
    content: (
      <SettingRow label="Run commands" hint="As X-Control's JSON or as CSV.">
        <div className="button-list">
          <button type="button" onClick={() => void export_commands("json")}>Export JSON</button>
          <button type="button" onClick={() => void export_commands("csv")}>Export CSV</button>
          <FileButton label="Import…" picker_label="Run commands file" accept=".json,.csv,application/json,text/csv" on_text={(text) => void import_commands(text)} />
        </div>
      </SettingRow>
    ),
  };
}

// ── Sections ─────────────────────────────────────────────────────────────────

// X-Control's own sections under General, before the base's Desktop app, Sync, Backups and Import and export.
export function general_sections({ settings, set_setting: save }: PageSettingsProps): SettingsSection[] {
  return [
    { id: "this-device", heading: "This device", content: <ThisDeviceName /> },
    {
      id: "history",
      heading: "History",
      hint: "Every change to a run command is kept, to look back on or restore under History.",
      content: <SettingRows specs={control_shown} keys={["history_days"]} settings={settings} set_setting={save} />,
    },
    home_assistant_section(settings),
    system_bridge_section(settings),
    { id: "plugins", heading: "Plugins", hint: "What X-Control does with your devices; turn off what you do not want. Plugins from the plugins folder run with X-Control's full rights.", content: <PluginRows /> },
    commands_file_section(),
  ];
}
