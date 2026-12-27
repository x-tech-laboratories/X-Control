// How Settings shows X-Control's plain settings rows: each one's label, hint and control, drawn by X-App's SettingRows.

import { shown, type SettingSpec } from "@x-tech-laboratories/x-app/settings";

import { history_days } from "./settings.ts";

// Each row's spec with its default, which an emptied number goes back to.
export const control_shown: Record<string, SettingSpec> = {
  history_days: { default: history_days, ...shown("Keep changes for", { kind: "number", min: 1, unit: "days" }, "Older changes are pruned; each command always keeps its latest.") },
};
