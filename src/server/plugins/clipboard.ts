// Clipboard: another of the owner's X-Control devices can put text on this device's clipboard.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { clipboard_manifest } from "../../shared/plugins/manifests.ts";
import type { ControlPluginApi } from "./api.ts";
import { text_arg } from "./helpers.ts";

// ── Plugin ───────────────────────────────────────────────────────────────────

export const clipboard_plugin = define_plugin<ControlPluginApi>({
  ...clipboard_manifest,
  start(context) {
    context.provide("device_feature", "clipboard", {
      commands: {
        set_clipboard: async (args) => {
          const text = text_arg(args, "text");
          await context.services.system.clipboard.write(text);
          return { length: text.length };
        },
      },
    });
  },
});
