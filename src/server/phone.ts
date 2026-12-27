// X-Control's daemon on an Android phone: the plugins a phone can serve, each through Android's own services over
// X-App's bridge, keeping this phone's rows for its other X-Control devices and answering their commands.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { HostContext, HostServices } from "@x-tech-laboratories/x-app/app/services";
import { phone_bridge } from "@x-tech-laboratories/x-app/phone_bridge";

import { host_control } from "./control.ts";
import type { ControlPlugin } from "./plugins/api.ts";
import { battery_plugin } from "./plugins/battery.ts";
import { clipboard_plugin } from "./plugins/clipboard.ts";
import { connectivity_plugin } from "./plugins/connectivity.ts";
import { contacts_plugin } from "./plugins/contacts.ts";
import { findmyphone_plugin } from "./plugins/findmyphone.ts";
import { lock_plugin } from "./plugins/lock.ts";
import { mpris_plugin } from "./plugins/mpris.ts";
import { notification_plugin } from "./plugins/notification.ts";
import { ping_plugin } from "./plugins/ping.ts";
import { share_plugin } from "./plugins/share.ts";
import { sms_plugin } from "./plugins/sms.ts";
import { systemvolume_plugin } from "./plugins/systemvolume.ts";
import { telephony_plugin } from "./plugins/telephony.ts";
import { android_services } from "./system/android.ts";

// ── Plugins ──────────────────────────────────────────────────────────────────

// The plugins a phone runs; the rest need a computer or a later Android service.
export const phone_plugins: ControlPlugin[] = [ping_plugin, battery_plugin, clipboard_plugin, findmyphone_plugin, connectivity_plugin, systemvolume_plugin, notification_plugin, mpris_plugin, share_plugin, lock_plugin, telephony_plugin, sms_plugin, contacts_plugin];

// ── Services ─────────────────────────────────────────────────────────────────

// What X-App's daemon runs beside its calls on the phone, chosen when the bridge to Android is there.
export async function phone_services(context: HostContext): Promise<HostServices> {
  const bridge = phone_bridge();
  if (!bridge) throw new Error("X-Control's phone daemon runs only on a phone, with X-App's bridge to Android.");
  // Its maker's name for the model, such as "Pixel 9", as Android keeps the one its user gave it to itself.
  const info = await bridge.call<{ model?: unknown }>("device.info").catch(() => null);
  const name = typeof info?.model === "string" && info.model ? { name: info.model } : {};
  return host_control(context, { system: android_services(bridge), plugins: phone_plugins, ...name });
}
