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
import { findmyphone_plugin } from "./plugins/findmyphone.ts";
import { mpris_plugin } from "./plugins/mpris.ts";
import { notification_plugin } from "./plugins/notification.ts";
import { ping_plugin } from "./plugins/ping.ts";
import { systemvolume_plugin } from "./plugins/systemvolume.ts";
import { android_services } from "./system/android.ts";

// ── Plugins ──────────────────────────────────────────────────────────────────

// The plugins a phone runs; the rest need a computer or a later Android service.
export const phone_plugins: ControlPlugin[] = [ping_plugin, battery_plugin, clipboard_plugin, findmyphone_plugin, connectivity_plugin, systemvolume_plugin, notification_plugin, mpris_plugin];

// ── Services ─────────────────────────────────────────────────────────────────

// What X-App's daemon runs beside its calls on the phone, chosen when the bridge to Android is there.
export async function phone_services(context: HostContext): Promise<HostServices> {
  const bridge = phone_bridge();
  if (!bridge) throw new Error("X-Control's phone daemon runs only on a phone, with X-App's bridge to Android.");
  return host_control(context, { system: android_services(bridge), plugins: phone_plugins });
}
