// X-Control's own settings under General: how long history keeps changes. The base app adds the rest, including this
// device's name and its linked devices under Sync.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { PageSettingsProps } from "@x-tech-laboratories/x-app/app/web/app_page";
import type { SettingsSection } from "@x-tech-laboratories/x-app/web/react/layout";
import { SettingRows } from "@x-tech-laboratories/x-app/web/react/setting_rows";

import { control_shown } from "../../shared/settings_shown.ts";

// ── Sections ─────────────────────────────────────────────────────────────────

// X-Control's own sections under General, before the base's Desktop app, Sync, Backups and Import and export.
export function general_sections({ settings, set_setting }: PageSettingsProps): SettingsSection[] {
  return [
    {
      id: "history",
      heading: "History",
      hint: "Every change to a run command is kept, to look back on or restore under History.",
      content: <SettingRows specs={control_shown} keys={["history_days"]} settings={settings} set_setting={set_setting} />,
    },
  ];
}
