// Remote typing: another of the owner's X-Control devices can type text on this computer, into the field that has the
// focus.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { desktop_controls_manifest } from "../../shared/plugins/manifests.ts";
import type { ControlPluginApi } from "./api.ts";
import { text_arg } from "./helpers.ts";

// ── Plugin ───────────────────────────────────────────────────────────────────

export const desktop_controls_plugin = define_plugin<ControlPluginApi>({
  ...desktop_controls_manifest,
  start(context) {
    context.provide("device_feature", "desktop_controls", {
      commands: {
        type_text: async (args, from) => {
          const text = text_arg(args, "text");
          context.services.log(`${from.name ?? from.id} types on this computer`);
          await context.services.system.input.type(text);
          return { length: text.length };
        },
      },
    });
  },
});
