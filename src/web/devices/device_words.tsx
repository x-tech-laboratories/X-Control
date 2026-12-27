// How a device's kind, its reach and its main readings are put in words, the same on its card and on its page.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { DeviceKind } from "@x-tech-laboratories/x-app/sync_protocol";
import { WordBadge, type StateWord } from "@x-tech-laboratories/x-app/web/react/badges";

import { sim_key, type SimStatus } from "../../shared/device_status/features.ts";
import { named_values } from "./DeviceMedia.tsx";
import type { KnownDevice } from "./known_devices.ts";

// ── Words ────────────────────────────────────────────────────────────────────

const kind_words: Record<DeviceKind, string> = { computer: "Computer", phone: "Phone", always_on: "Always on" };

const reach_words: Record<KnownDevice["state"], StateWord> = { idle: "online", syncing: "online", offline: "offline", failed: "failed" };

// This device or not, then its kind where it told it, then anything more.
export function device_summary(device: KnownDevice, ...more: (string | null)[]): string {
  return [device.is_this_device ? "This device" : null, device.kind ? kind_words[device.kind] : null, ...more].filter(Boolean).join(" · ");
}

export function ReachBadge({ device }: { device: KnownDevice }) {
  return <WordBadge word={reach_words[device.state]} />;
}

// ── Readings ─────────────────────────────────────────────────────────────────

export function battery_text(values: Map<string, unknown> | undefined): string | null {
  const charge = values?.get("charge");
  if (typeof charge !== "number") return null;
  return `${charge}%${values?.get("is_charging") === true ? ", charging" : ""}`;
}

export function network_text(values: Map<string, unknown> | undefined): string | null {
  if (!values?.has("online")) return null;
  if (values.get("online") !== true) return "Offline";
  const wifi = values.get("wifi_network");
  return typeof wifi === "string" && wifi ? `Online, on ${wifi}` : "Online";
}

// Each SIM with its carrier and its signal, numbered where the phone has more than one.
export function sim_facts(values: Map<string, unknown> | undefined): [string, string][] {
  const sims = named_values<SimStatus>(values, sim_key);
  return sims.map(([, sim], index) => [sims.length > 1 ? `SIM ${index + 1}` : "SIM", `${sim.carrier || "No service"}${sim.signal === null ? "" : `, ${sim.signal} of 4 bars`}`]);
}
