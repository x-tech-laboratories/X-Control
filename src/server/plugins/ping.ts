// Ping: another of the owner's X-Control devices can ask this one to show a ping, with words of its own if it sends any.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { ping_manifest } from "../../shared/plugins/manifests.ts";
import type { ControlPluginApi } from "./api.ts";

// ── Plugin ───────────────────────────────────────────────────────────────────

export const ping_plugin = define_plugin<ControlPluginApi>({
  ...ping_manifest,
  start(context) {
    context.provide("device_feature", "ping", {
      commands: {
        send_ping: (args, from) => {
          const message = typeof args.message === "string" && args.message ? args.message : "Ping!";
          context.services.notify({ kind: "ping", key: `ping:${from.id}`, title: from.name ? `Ping from ${from.name}` : "Ping from another of your devices", body: message });
          return { shown: true };
        },
      },
    });
  },
});
