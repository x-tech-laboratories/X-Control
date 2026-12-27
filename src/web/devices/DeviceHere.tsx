// What this device does for another one, each off until chosen and kept on this device alone: warning of its battery,
// sending it what is copied here, and quieting this computer during its calls.

// ── Imports ──────────────────────────────────────────────────────────────────

import { Select, Switch } from "@x-tech-laboratories/x-app/web/react/controls";
import { SettingRow } from "@x-tech-laboratories/x-app/web/react/layout";

import { battery_warnings_setting, call_lower_setting, call_pause_setting, clipboard_setting, type FeatureCommandName } from "../../shared/device_status/features.ts";
import { calls, page, set_setting, succeeds, use_settings } from "../api.ts";
import { run_on, type KnownDevice, type Reported } from "./known_devices.ts";

// ── Words ────────────────────────────────────────────────────────────────────

const words = {
  battery: "Warn when its battery is low",
  battery_hint: "This device tells you once it falls to the level, unless it is charging.",
  off: "Off",
  clipboard: "Send it what I copy here",
  clipboard_hint: "Text copied here goes onto its clipboard, except passwords. For the other way, turn it on there.",
  phone_clipboard: "Send this phone's clipboard",
  phone_clipboard_hint: "Not sent by itself: Android lets X-Control read it only while it is open.",
  send: "Send",
  sent: "Clipboard sent.",
  empty: "The clipboard holds no text.",
  pause: "Pause media here during its calls",
  pause_hint: "What plays on this computer pauses while it rings or is on a call, and plays again after.",
  lower: "Lower the speakers here during its calls",
  lower_hint: "This computer's speakers are turned down while it rings or is on a call, and back up after.",
};

const levels: [number, string][] = [[0, words.off], ...[10, 15, 20, 30].map((level): [number, string] => [level, `At ${level}%`])];

// ── Rows ─────────────────────────────────────────────────────────────────────

// A switch for one device in a local setting that lists devices.
export function DeviceSwitch({ setting, device, label, hint }: { setting: string; device: string; label: string; hint: string }) {
  const settings = use_settings();
  const chosen = Array.isArray(settings.data?.[setting]) ? (settings.data[setting] as string[]) : [];
  const change = (on: boolean) => void succeeds(() => set_setting(setting, on ? [...chosen, device] : chosen.filter((each) => each !== device)));
  return (
    <SettingRow label={label} hint={hint}>
      <Switch label={label} checked={chosen.includes(device)} on_change={change} />
    </SettingRow>
  );
}

function BatteryWarning({ device }: { device: string }) {
  const settings = use_settings();
  const saved = (settings.data?.[battery_warnings_setting] ?? {}) as Record<string, number>;
  const change = (level: number) => void succeeds(() => set_setting(battery_warnings_setting, Object.fromEntries([...Object.entries(saved).filter(([id]) => id !== device), ...(level > 0 ? [[device, level] as [string, number]] : [])])));
  return (
    <SettingRow label={words.battery} hint={words.battery_hint}>
      <Select label={words.battery} bare options={levels} value={saved[device] ?? 0} on_change={change} />
    </SettingRow>
  );
}

function PhoneClipboard({ device }: { device: KnownDevice }) {
  const send = () =>
    void succeeds(async () => {
      const text = await calls().read_clipboard();
      if (!text) throw new Error(words.empty);
      await run_on(device, "set_clipboard", { text });
    }, words.sent);
  return (
    <SettingRow label={words.phone_clipboard} hint={words.phone_clipboard_hint}>
      <button type="button" aria-label={words.phone_clipboard} onClick={send}>
        {words.send}
      </button>
    </SettingRow>
  );
}

// ── Card ─────────────────────────────────────────────────────────────────────

// The rows that make sense for this pair of devices: a browser on a server has no clipboard, players or speakers of the user's.
export function here_rows(device: KnownDevice, reported: Reported, offered: ReadonlySet<FeatureCommandName>): string[] {
  if (device.is_this_device) return [];
  const host = page().host;
  const takes_text = offered.has("set_clipboard");
  return [
    reported.get("battery")?.has("charge") && "battery",
    host === "desktop" && takes_text && "clipboard",
    host === "android" && takes_text && "phone_clipboard",
    ...(host === "desktop" && reported.has("telephony") ? ["pause", "lower"] : []),
  ].filter((name): name is string => typeof name === "string");
}

export function DeviceHere({ device, rows }: { device: KnownDevice; rows: string[] }) {
  const has = (name: string): boolean => rows.includes(name);
  return (
    <>
      {has("battery") && <BatteryWarning device={device.id} />}
      {has("clipboard") && <DeviceSwitch setting={clipboard_setting} device={device.id} label={words.clipboard} hint={words.clipboard_hint} />}
      {has("phone_clipboard") && <PhoneClipboard device={device} />}
      {has("pause") && <DeviceSwitch setting={call_pause_setting} device={device.id} label={words.pause} hint={words.pause_hint} />}
      {has("lower") && <DeviceSwitch setting={call_lower_setting} device={device.id} label={words.lower} hint={words.lower_hint} />}
    </>
  );
}
