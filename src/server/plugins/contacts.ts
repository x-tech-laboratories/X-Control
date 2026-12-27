// Contacts: the names and numbers of a phone's contacts, as its status for the owner's other X-Control devices granted
// them, so messages show names.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { access_key, contact_key, contact_limits, type ContactStatus } from "../../shared/device_status/features.ts";
import { contacts_manifest } from "../../shared/plugins/manifests.ts";
import type { ControlPluginApi } from "./api.ts";

// ── Plugin ───────────────────────────────────────────────────────────────────

export const contacts_plugin = define_plugin<ControlPluginApi>({
  ...contacts_manifest,
  start(context) {
    const { system } = context.services;
    const { contacts } = system;
    if (!contacts) return;
    // Read again only once the phone says they changed.
    let rows: Record<string, ContactStatus> | null = null;
    const unwatch = system.watch?.("contacts", () => {
      rows = null;
      context.services.status_changed("contacts");
    });
    if (unwatch) context.on_stop(unwatch);
    context.provide("device_feature", "contacts", {
      async state() {
        if (!(await contacts.is_allowed())) return { [access_key]: false };
        if (rows === null) rows = Object.fromEntries((await contacts.list(contact_limits.count)).map(({ id, name, numbers }) => [`${contact_key}${id}`, { name: name.slice(0, contact_limits.name), numbers: [...new Set(numbers)].slice(0, contact_limits.numbers) }]));
        return { [access_key]: true, ...rows };
      },
    });
  },
});
