// X-Control's own settings under General: this device's name, how long history keeps changes, the link to Home
// Assistant, and the System Bridge server. The base app adds the rest, including Import and export.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { PageSettingsProps } from "@x-tech-laboratories/x-app/app/web/app_page";
import { CommitInput } from "@x-tech-laboratories/x-app/web/react/controls";
import { SettingRow, type SettingsSection } from "@x-tech-laboratories/x-app/web/react/layout";
import { SettingRows } from "@x-tech-laboratories/x-app/web/react/setting_rows";
import { Loaded } from "@x-tech-laboratories/x-app/web/react/states";

import { control_shown } from "../../shared/settings_shown.ts";
import { calls, set_setting, succeeds, use_data } from "../api.ts";
import { home_assistant_summary } from "../computer/ComputerView.tsx";
import { system_bridge_section } from "./SystemBridgeSettings.tsx";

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

const home_assistant_keys = ["home_assistant.enabled", "home_assistant.broker", "home_assistant.username", "home_assistant.password", "home_assistant.discovery_prefix", "home_assistant.base_topic", "home_assistant.interval"];

function home_assistant_section(settings: Record<string, unknown>): SettingsSection {
  return {
    id: "home-assistant",
    heading: "Home Assistant",
    hint: "Publish this computer's readings and controls, under This computer, to Home Assistant over MQTT, as LNXlink does. Each computer links on its own.",
    content: (
      <>
        <SettingRows specs={control_shown} keys={home_assistant_keys} settings={settings} set_setting={set_setting} />
        <HomeAssistantStatusRow />
      </>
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
  ];
}
