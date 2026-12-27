// A device's power, drawn from the rows it writes about them, with the power commands it
// offers: lock it, suspend, hibernate, restart or shut it down after asking here, and set its profile, brightness and
// whether it stays awake.

// ── Imports ──────────────────────────────────────────────────────────────────

import { NumberField, Select, Switch } from "@x-tech-laboratories/x-app/web/react/controls";
import { confirm_dialog } from "@x-tech-laboratories/x-app/web/react/dialog";
import { SettingRow } from "@x-tech-laboratories/x-app/web/react/layout";

import { feature_commands, type FeatureCommandName, type PowerProfiles } from "../../shared/device_status/features.ts";

// ── Words ────────────────────────────────────────────────────────────────────

const stopping: FeatureCommandName[] = ["power_suspend", "power_hibernate", "power_restart", "power_shutdown"];

export function lock_text(values: Map<string, unknown> | undefined): string | null {
  if (!values?.has("locked")) return null;
  return values.get("locked") === true ? "Locked" : "Unlocked";
}

function profiles_of(values: Map<string, unknown> | undefined): PowerProfiles | null {
  const profiles = values?.get("profile") as PowerProfiles | null | undefined;
  return profiles && typeof profiles.active === "string" && Array.isArray(profiles.available) ? profiles : null;
}

// Asks and sends the command; the device's answer, or its refusal, comes back as a toast.
type Ask = (name: FeatureCommandName, args: Record<string, unknown>) => Promise<void>;

// ── Power ────────────────────────────────────────────────────────────────────

// The settings the device reports and takes, and the buttons it offers.
function power_parts(power: Map<string, unknown> | undefined, offered: ReadonlySet<FeatureCommandName>) {
  const profiles = profiles_of(power);
  const brightness = power?.get("brightness");
  const kept_awake = power?.get("kept_awake");
  const buttons = (["lock_session", ...stopping] as FeatureCommandName[]).filter((name) => offered.has(name));
  const has_rows = (profiles !== null && offered.has("power_set_profile")) || (typeof brightness === "number" && offered.has("power_set_brightness")) || (typeof kept_awake === "boolean" && offered.has("power_keep_awake"));
  return { profiles, brightness, kept_awake, buttons, has_rows };
}

export function has_power(power: Map<string, unknown> | undefined, offered: ReadonlySet<FeatureCommandName>): boolean {
  const { buttons, has_rows } = power_parts(power, offered);
  return has_rows || buttons.length > 0;
}

export function DevicePower({ device_name, power, offered, ask }: { device_name: string; power: Map<string, unknown> | undefined; offered: ReadonlySet<FeatureCommandName>; ask: Ask }) {
  const { profiles, brightness, kept_awake, has_rows, buttons } = power_parts(power, offered);

  const press = (name: FeatureCommandName): void => {
    const spec = feature_commands[name] as { label: string; confirm?: string };
    if (!spec.confirm) return void ask(name, {});
    confirm_dialog({ title: `${spec.label} ${device_name}?`, message: `${device_name} will ${spec.confirm} now.`, confirm_label: spec.label, danger: true, run: () => ask(name, {}) });
  };

  return (
    <div className="device-power">
      {has_rows && (
        <>
          {profiles && offered.has("power_set_profile") && (
            <SettingRow label={feature_commands.power_set_profile.label}>
              <Select label={feature_commands.power_set_profile.label} bare options={profiles.available.map((name) => [name, name] as [string, string])} value={profiles.active} on_change={(profile) => void ask("power_set_profile", { profile })} />
            </SettingRow>
          )}
          {typeof brightness === "number" && offered.has("power_set_brightness") && (
            <SettingRow label={feature_commands.power_set_brightness.label}>
              <NumberField label={feature_commands.power_set_brightness.label} bare value={brightness} min={1} max={100} step={5} unit="%" on_change={(value) => value !== null && void ask("power_set_brightness", { brightness: value })} />
            </SettingRow>
          )}
          {typeof kept_awake === "boolean" && offered.has("power_keep_awake") && (
            <SettingRow label={feature_commands.power_keep_awake.label}>
              <Switch label={feature_commands.power_keep_awake.label} checked={kept_awake} on_change={(on) => void ask("power_keep_awake", { on })} />
            </SettingRow>
          )}
        </>
      )}
      {buttons.length > 0 && (
        <div className="button-list">
          {buttons.map((name) => (
            <button key={name} type="button" title={feature_commands[name].description} onClick={() => press(name)}>
              {feature_commands[name].label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
