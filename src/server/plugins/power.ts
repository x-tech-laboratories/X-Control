// Power: this computer's power profile, screen brightness and whether it is kept awake, as its status for the owner's
// other X-Control devices, which may set them and suspend, hibernate, restart or shut it down.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { power_manifest } from "../../shared/plugins/manifests.ts";
import type { PowerAction } from "../system/services.ts";
import type { PowerProfiles } from "../../shared/device_status/features.ts";
import type { ControlPluginApi, CommandSender } from "./api.ts";

// ── Plugin ───────────────────────────────────────────────────────────────────

export const power_plugin = define_plugin<ControlPluginApi>({
  ...power_manifest,
  start(context) {
    const { power } = context.services.system;
    // A switch left on would hold the inhibitor after the plugin is gone.
    context.on_stop(() => (power.is_kept_awake() ? power.keep_awake(false) : undefined));
    const act = (action: PowerAction, name: string) => async (_args: Record<string, unknown>, from: CommandSender) => {
      context.services.log(`${name} asked for by ${from.name ?? from.id}`);
      await power.act(action);
      return { done: action };
    };
    context.provide("device_feature", "power", {
      async state() {
        const [profiles, brightness] = await Promise.all([power.profiles().catch(() => null), power.brightness().catch(() => null)]);
        return { profile: profiles satisfies PowerProfiles | null, brightness, kept_awake: power.is_kept_awake() };
      },
      commands: {
        power_suspend: act("suspend", "Suspend"),
        power_hibernate: act("hibernate", "Hibernate"),
        power_restart: act("restart", "Restart"),
        power_shutdown: act("shutdown", "Shut down"),
        power_set_profile: async (args) => {
          const name = typeof args.profile === "string" ? args.profile : "";
          const profiles = await power.profiles();
          if (!profiles) throw new Error("This computer has no power profiles.");
          if (!profiles.available.includes(name)) throw new Error(`The power profile is one of ${profiles.available.join(", ")}.`);
          await power.set_profile(name);
          return { profile: name };
        },
        power_set_brightness: async (args) => {
          const percent = args.brightness;
          if (typeof percent !== "number" || !Number.isFinite(percent)) throw new Error("brightness is needed, as a number from 1 to 100.");
          if ((await power.brightness()) === null) throw new Error("This computer has no screen brightness to set.");
          const set = Math.round(Math.min(100, Math.max(1, percent)));
          await power.set_brightness(set);
          return { brightness: set };
        },
        power_keep_awake: async (args) => {
          await power.keep_awake(args.on === true);
          return { kept_awake: args.on === true };
        },
      },
    });
  },
});
