// Calls: a phone's ringing call, the one under way and those missed, as its status for the owner's other X-Control
// devices, which may silence its ringtone; and here, being told of another phone's calls, with this computer's players
// paused or its speakers lowered meanwhile where the user chose so for that phone.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { access_key, call_key, call_lower_setting, call_pause_setting, missed_key, missed_limits, type CallStatus, type MissedCallStatus } from "../../shared/device_status/features.ts";
import { telephony_manifest } from "../../shared/plugins/manifests.ts";
import type { ControlPluginApi } from "./api.ts";
import { create_call_quiet } from "./call_quiet.ts";

// ── Times ────────────────────────────────────────────────────────────────────

const day_ms = 86_400_000;
// A ring or a missed call told of later than this, as after a night offline, is only on the phone's page.
const news_ms = 10 * 60_000;

export const caller_of = (call: Pick<CallStatus, "name" | "number">): string => call.name ?? call.number ?? "Unknown caller";

// ── Plugin ───────────────────────────────────────────────────────────────────

export const telephony_plugin = define_plugin<ControlPluginApi>({
  ...telephony_manifest,
  start(context) {
    const { system, others } = context.services;
    const { calls } = system;

    if (calls) {
      const unwatch = system.watch?.("calls", () => context.services.status_changed("telephony"));
      if (unwatch) context.on_stop(unwatch);
      let is_allowed = false;
      context.provide("device_feature", "telephony", {
        async state() {
          is_allowed = await calls.is_allowed();
          if (!is_allowed) return { [access_key]: false };
          const { call, missed } = await calls.read(missed_limits.count, Date.now() - missed_limits.days * day_ms);
          return { [access_key]: true, ...(call ? { [call_key]: call } : {}), ...Object.fromEntries(missed.map(({ id, ...each }) => [`${missed_key}${id}`, each])) };
        },
        offers: () => is_allowed,
        commands: {
          silence_ringer: async () => {
            await calls.silence();
            return { silenced: true };
          },
        },
      });
    }

    // ── Another phone's calls ──────────────────────────────────────────────

    const quiet = create_call_quiet(system);
    // The notices shown for a ringing phone, by device, and each missed call told of.
    const ringing = new Map<string, number>();
    const told = new Set<string>();

    async function follow(): Promise<void> {
      const rows = others.rows("telephony");
      const active = rows.filter((row) => row.key === call_key && row.value !== null).map((row) => ({ device: row.device, call: row.value as CallStatus }));
      for (const device of ringing.keys()) {
        if (active.some((each) => each.device === device && each.call.state === "ringing")) continue;
        ringing.delete(device);
        context.services.withdraw(`call:${device}`);
      }
      for (const { device, call } of active) {
        if (call.state !== "ringing" || Date.now() - call.since > news_ms) continue;
        // Told again once the caller is known, as Android gives the number a moment after the ring.
        const shown = `${call.since} ${caller_of(call)}`;
        if (told.has(`${device} ${shown}`)) continue;
        told.add(`${device} ${shown}`);
        ringing.set(device, call.since);
        context.services.notify({ kind: "call", key: `call:${device}`, title: `${caller_of(call)} is calling`, body: `On ${others.name_of(device)}.`, route: `#/devices/${device}`, urgency: "critical" });
      }
      for (const row of rows.filter((each) => each.key.startsWith(missed_key))) {
        const call = row.value as MissedCallStatus | null;
        const key = `missed:${row.device}:${row.key.slice(missed_key.length)}`;
        if (!call || told.has(key)) continue;
        told.add(key);
        if (Date.now() - call.at > news_ms) continue;
        context.services.notify({ kind: "call", key, title: `Missed call from ${caller_of(call)}`, body: `On ${others.name_of(row.device)}.`, route: `#/devices/${row.device}` });
      }
      const during = (setting: string): boolean => others.chosen(setting).some((device) => active.some((each) => each.device === device));
      await quiet.apply({ pause: during(call_pause_setting), lower: during(call_lower_setting) });
    }

    context.hook("devices.changed", follow);
    context.on_stop(() => quiet.apply({ pause: false, lower: false }));
  },
});
