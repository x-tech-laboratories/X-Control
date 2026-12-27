// Clipboard: another of the owner's X-Control devices can put text on this one's clipboard, and what is copied on this
// computer goes to each device chosen on its page. Android lets no app read a phone's clipboard while another is in
// front, so a phone only takes text, and sends its own by hand from its page.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { clipboard_setting } from "../../shared/device_status/features.ts";
import { clipboard_manifest } from "../../shared/plugins/manifests.ts";
import type { ControlPluginApi } from "./api.ts";
import { text_arg } from "./helpers.ts";

// ── Limits ───────────────────────────────────────────────────────────────────

// Polled, since a desktop clipboard has no change event a program outside it can follow.
export const clipboard_every_ms = 1000;
// Longer text stays on this computer.
const longest_sent = 100_000;

// ── Plugin ───────────────────────────────────────────────────────────────────

export const clipboard_plugin = define_plugin<ControlPluginApi>({
  ...clipboard_manifest,
  start(context) {
    const { system, others, ask_device, log } = context.services;
    const { clipboard } = system;
    // What the clipboard held at the last look, or another device put on it, which is never sent on; undefined before the first look.
    let last: string | null | undefined;

    context.provide("device_feature", "clipboard", {
      commands: {
        set_clipboard: async (args) => {
          const text = text_arg(args, "text");
          last = text;
          await clipboard.write(text);
          return { length: text.length };
        },
      },
    });

    if (!clipboard.can_follow || !ask_device) return;
    let is_looking = false;
    async function look(): Promise<void> {
      const devices = others.chosen(clipboard_setting);
      // What was copied while no device was chosen is not sent once one is.
      if (devices.length === 0) return void (last = undefined);
      const now = await clipboard.read();
      if (now === last) return;
      const is_first = last === undefined;
      last = now;
      if (is_first || !now || now.length > longest_sent || (await clipboard.is_secret?.())) return;
      // Each device on its own, as one that is off answers only once the request has run out.
      for (const device of devices) ask_device!(device, "set_clipboard", { text: now }).catch((error: unknown) => log(`the clipboard did not reach ${others.name_of(device)}: ${error instanceof Error ? error.message : String(error)}`));
    }
    const timer = setInterval(() => {
      if (is_looking) return;
      is_looking = true;
      void look().catch(() => undefined).finally(() => (is_looking = false));
    }, clipboard_every_ms);
    context.on_stop(() => clearInterval(timer));
  },
});
