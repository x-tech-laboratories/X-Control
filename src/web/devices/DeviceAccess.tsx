// What a phone needs its user to allow before it shows notifications and media players: said on every device's page of it,
// with the buttons that open Android's settings on the phone's own page.

// ── Imports ──────────────────────────────────────────────────────────────────

import { Toolbar } from "@x-tech-laboratories/x-app/web/react/layout";

import { access_key, type AccessSetting } from "../../shared/device_status/features.ts";
import { calls, succeeds } from "../api.ts";
import type { KnownDevice, Reported } from "./known_devices.ts";

// ── Words ────────────────────────────────────────────────────────────────────

const words = {
  why: "Android shows X-Control this phone's notifications and media players only once you allow notification access.",
  restricted: "If Android says the setting is restricted, open App info, tap ⋮ at the top, choose Allow restricted settings, then allow notification access again.",
  allow: "Allow notification access",
  app_info: "App info",
};

const elsewhere = (name: string): string => `${name} shows its notifications and media players here once you allow notification access there: open X-Control on it, then its own page under Devices.`;

// ── Access ───────────────────────────────────────────────────────────────────

// Whether the device said its user has not allowed notification access; a computer never says so.
export function needs_access(reported: Reported): boolean {
  return ["notification", "mpris"].some((plugin) => reported.get(plugin)?.get(access_key) === false);
}

export function DeviceAccess({ device }: { device: KnownDevice }) {
  if (!device.is_this_device) return <p>{elsewhere(device.name)}</p>;
  const open = (setting: AccessSetting) => void succeeds(() => calls().open_access_setting(setting));
  return (
    <>
      <p>{words.why}</p>
      <Toolbar>
        <button type="button" className="accent solid" onClick={() => open("notification_access")}>
          {words.allow}
        </button>
        <button type="button" onClick={() => open("app_info")}>
          {words.app_info}
        </button>
      </Toolbar>
      <p className="muted small">{words.restricted}</p>
    </>
  );
}
