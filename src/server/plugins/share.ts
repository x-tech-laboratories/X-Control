// Share: a link another of the owner's X-Control devices sends opens in the browser here, and text goes on the
// clipboard, each told to the user; on a phone both wait in a notification that opens or copies them.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { share_manifest } from "../../shared/plugins/manifests.ts";
import type { CommandSender, ControlPluginApi } from "./api.ts";
import { text_arg } from "./helpers.ts";

// ── Plugin ───────────────────────────────────────────────────────────────────

export const share_plugin = define_plugin<ControlPluginApi>({
  ...share_manifest,
  start(context) {
    const { system } = context.services;
    const { show_shared } = system;

    // A received link is told to the user and opened, and text told and copied, as the share settings say.
    const take_link = async (url: string, notify: (title: string, body: string) => void, sender: string): Promise<void> => {
      notify(`${sender} shared a link`, url);
      if (context.settings().open_links !== false) await system.open(url).catch(() => undefined);
    };
    const take_text = async (text: string, notify: (title: string, body: string) => void, sender: string): Promise<void> => {
      notify(`${sender} shared text`, text.slice(0, 200));
      if (context.settings().copy_text !== false) await system.clipboard.write(text).catch(() => undefined);
    };

    // Links and text from X-Control's own devices, named as this device's list of devices names the sender.
    const from_device = (from: CommandSender) => (title: string, body: string): void =>
      context.services.notify({ kind: "file_received", key: `share:${from.id}:${Date.now()}`, title, body, route: "#/devices" });
    const sender_of = (from: CommandSender): string => from.name ?? "Another of your devices";
    context.provide("device_feature", "share", {
      commands: {
        share_link: async (args, from) => {
          const url = text_arg(args, "url");
          // Only web links, so another device cannot open a local file or start a program's own link handler here.
          if (!/^https?:\/\/\S+$/i.test(url)) throw new Error("Only http and https links are opened.");
          if (show_shared) {
            await show_shared({ key: `share:${from.id}:${Date.now()}`, title: `${sender_of(from)} shared a link`, text: url, is_link: true });
            return { shown: true };
          }
          await take_link(url, from_device(from), sender_of(from));
          return { opened: context.settings().open_links !== false };
        },
        share_text: async (args, from) => {
          const text = text_arg(args, "text");
          if (show_shared) {
            await show_shared({ key: `share:${from.id}:${Date.now()}`, title: `${sender_of(from)} shared text`, text, is_link: false });
            return { shown: true };
          }
          await take_text(text, from_device(from), sender_of(from));
          return { copied: context.settings().copy_text !== false };
        },
      },
    });
  },
});
