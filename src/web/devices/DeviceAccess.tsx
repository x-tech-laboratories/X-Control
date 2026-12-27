// What a phone needs its user to allow before X-Control shows a part of it: said on every device's page of the phone,
// with a button for each part on the phone's own page that asks Android for it.

// ── Imports ──────────────────────────────────────────────────────────────────

import { open_app_settings, request_permissions } from "@x-tech-laboratories/x-app/app/web/phone_permissions";
import { SettingRow, Toolbar } from "@x-tech-laboratories/x-app/web/react/layout";

import { part_permissions, type AskedPart } from "../../shared/device_status/access.ts";
import { access_key, type AccessSetting } from "../../shared/device_status/features.ts";
import { calls, show_error, succeeds } from "../api.ts";
import type { KnownDevice, Reported } from "./known_devices.ts";

// ── Parts ────────────────────────────────────────────────────────────────────

type Part = AskedPart | "notifications" | "lock";

// Each part with the plugins that report whether it is allowed, what it is called, and what it gives and to whom.
const parts: Record<Part, { plugins: string[]; label: string; hint: string }> = {
  notifications: { plugins: ["notification", "mpris"], label: "Notifications and media", hint: "Shows this phone's notifications and media players on the devices you grant them." },
  calls: { plugins: ["telephony"], label: "Calls", hint: "Shows who rings and the calls you missed on the devices you grant Calls." },
  messages: { plugins: ["sms"], label: "Messages", hint: "Shows the newest text messages on the devices you grant Messages, and sends those you write there." },
  contacts: { plugins: ["contacts"], label: "Contacts", hint: "Shows names instead of numbers, here in calls and on the devices you grant Contacts." },
  lock: { plugins: ["lock"], label: "Lock", hint: "Lets the devices you grant it lock this phone, which then needs its PIN, not a fingerprint." },
};

const part_names = Object.keys(parts) as Part[];

// ── Words ────────────────────────────────────────────────────────────────────

const words = {
  why: "Android gives X-Control each of these only once you allow it.",
  restricted: "If Android says a setting is restricted, or asks nothing, open App info, tap ⋮ at the top, choose Allow restricted settings, then try again.",
  allow: "Allow",
  app_info: "App info",
  refused: "Android no longer asks for this. Open Permissions there and allow it.",
};

// Lower-cased only at its start, so a name inside keeps its own letters.
const in_a_list = (labels: string[]): string => labels.map((label, index) => (index === 0 ? label : label.toLowerCase())).join(", ");
const elsewhere = (name: string, missing: Part[]): string => `Not allowed on ${name} yet: ${in_a_list(missing.map((part) => parts[part].label))}. To allow them, open X-Control on it, then its own page under Devices.`;

// ── Access ───────────────────────────────────────────────────────────────────

// The parts the device said its user has not allowed; a computer never says so.
export function missing_access(reported: Reported): Part[] {
  return part_names.filter((part) => parts[part].plugins.some((plugin) => reported.get(plugin)?.get(access_key) === false));
}

const open = (setting: AccessSetting): Promise<boolean> => succeeds(() => calls().open_access_setting(setting));

async function allow(part: Part): Promise<void> {
  if (part === "notifications") return void (await open("notification_access"));
  if (part === "lock") return void (await open("lock"));
  await succeeds(async () => {
    const states = await request_permissions(part_permissions[part]);
    if (!Object.values(states).includes("denied_for_good")) return;
    show_error(words.refused);
    await open_app_settings();
  });
}

export function DeviceAccess({ device, missing }: { device: KnownDevice; missing: Part[] }) {
  if (!device.is_this_device) return <p>{elsewhere(device.name, missing)}</p>;
  return (
    <>
      <p>{words.why}</p>
      {missing.map((part) => (
        <SettingRow key={part} label={parts[part].label} hint={parts[part].hint}>
          <button type="button" className="accent solid" aria-label={`${words.allow} ${parts[part].label}`} onClick={() => void allow(part)}>
            {words.allow}
          </button>
        </SettingRow>
      ))}
      <p className="muted small">{words.restricted}</p>
      <Toolbar>
        <button type="button" onClick={() => void open("app_info")}>
          {words.app_info}
        </button>
      </Toolbar>
    </>
  );
}
