// Services: whether each systemd unit named in the plugin's settings runs, as this computer's status for the owner's
// other X-Control devices, which may start and stop those units and no others.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { unit_key, type UnitStatus } from "../../shared/device_status/features.ts";
import { system_services_manifest } from "../../shared/plugins/manifests.ts";
import type { ControlPluginApi } from "./api.ts";
import { names_in, text_arg } from "./helpers.ts";

// ── Plugin ───────────────────────────────────────────────────────────────────

export const system_services_plugin = define_plugin<ControlPluginApi>({
  ...system_services_manifest,
  start(context) {
    const { units } = context.services.system;
    // The units the user named, by the id other devices ask for them with, such as "user:syncthing.service".
    const named = (): Map<string, { unit: string; user: boolean }> => {
      const { system_units, user_units } = context.settings();
      const all = [...names_in(system_units).map((unit) => ({ unit, user: false })), ...names_in(user_units).map((unit) => ({ unit, user: true }))];
      return new Map(all.map((each) => [`${each.user ? "user" : "system"}:${each.unit}`, each]));
    };
    context.provide("device_feature", "system_services", {
      async state() {
        const found = [...named()].map(async ([id, { unit, user }]) => {
          const state = await units.state(unit, user);
          return [`${unit_key}${id}`, { unit, user, state, running: ["active", "reloading", "activating"].includes(state) } satisfies UnitStatus] as const;
        });
        return Object.fromEntries(await Promise.all(found));
      },
      commands: {
        service_set_running: async (args, from) => {
          const id = text_arg(args, "service");
          const service = named().get(id);
          if (!service) throw new Error("This computer's Services plugin names no such service.");
          if (typeof args.running !== "boolean") throw new Error("running is needed, as true or false.");
          context.services.log(`${from.name ?? from.id} ${args.running ? "starts" : "stops"} ${service.unit}`);
          await units.set_running(service.unit, service.user, args.running);
          return { running: args.running };
        },
      },
    });
  },
});
