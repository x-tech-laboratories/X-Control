// Messages: a phone's newest text messages (SMS), as its status for the owner's other X-Control devices granted
// messages, which may send one through it. Picture and group messages (MMS) are left out.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { access_key, conversation_key, longest_message, message_key, message_limits, number_key, type ConversationStatus, type MessageStatus } from "../../shared/device_status/features.ts";
import { sms_manifest } from "../../shared/plugins/manifests.ts";
import type { TextMessage } from "../system/services.ts";
import type { ControlPluginApi } from "./api.ts";
import { text_arg } from "./helpers.ts";

// ── Rows ─────────────────────────────────────────────────────────────────────

// A row for each message and one for each conversation, so a new message writes only its own and its conversation's.
export function message_rows(messages: readonly TextMessage[]): Record<string, ConversationStatus | MessageStatus> {
  const rows: Record<string, ConversationStatus | MessageStatus> = {};
  for (const message of messages) {
    const key = `${conversation_key}${message.conversation}`;
    const conversation = (rows[key] ??= { numbers: [], unread: 0 }) as ConversationStatus;
    if (message.number && !conversation.numbers.some((number) => number === message.number || (number_key(number) !== "" && number_key(number) === number_key(message.number)))) conversation.numbers.push(message.number);
    if (!message.is_read && !message.is_sent) conversation.unread += 1;
    rows[`${message_key}${message.id}`] = { conversation: message.conversation, body: message.body, at: message.at, is_sent: message.is_sent };
  }
  return rows;
}

// ── Plugin ───────────────────────────────────────────────────────────────────

export const sms_plugin = define_plugin<ControlPluginApi>({
  ...sms_manifest,
  start(context) {
    const { system } = context.services;
    const { messages } = system;
    if (!messages) return;
    // Read again only once the phone says they changed.
    let rows: Record<string, unknown> | null = null;
    const unwatch = system.watch?.("messages", () => {
      rows = null;
      context.services.status_changed("sms");
    });
    if (unwatch) context.on_stop(unwatch);
    let is_allowed = false;
    context.provide("device_feature", "sms", {
      async state() {
        is_allowed = await messages.is_allowed();
        if (!is_allowed) return { [access_key]: false };
        if (rows === null) rows = message_rows(await messages.list(message_limits));
        return { [access_key]: true, ...rows };
      },
      offers: () => is_allowed,
      commands: {
        send_message: async (args, from) => {
          const number = text_arg(args, "number").trim();
          const text = text_arg(args, "text");
          if (!/^\+?[\d\s().-]*\d[\d\s().-]*$/.test(number)) throw new Error("A message goes to one phone number.");
          if (text.length > longest_message) throw new Error(`A message is at most ${longest_message} characters.`);
          context.services.log(`${from.name ?? from.id} sends a message through this phone`);
          await messages.send(number, text);
          rows = null;
          return { sent: true };
        },
      },
    });
  },
});
