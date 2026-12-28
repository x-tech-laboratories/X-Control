// Every plugin X-Control ships for a computer, those a phone alone reports through among them only where they also do something here, in the order Settings' Plugins section lists them.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { ControlPlugin } from "./api.ts";
import { battery_plugin } from "./battery.ts";
import { clipboard_plugin } from "./clipboard.ts";
import { connectivity_plugin } from "./connectivity.ts";
import { desktop_controls_plugin } from "./desktop_controls.ts";
import { disks_plugin } from "./disks.ts";
import { findmyphone_plugin } from "./findmyphone.ts";
import { lock_plugin } from "./lock.ts";
import { mpris_plugin } from "./mpris.ts";
import { network_plugin } from "./network.ts";
import { notification_plugin } from "./notification.ts";
import { ping_plugin } from "./ping.ts";
import { power_plugin } from "./power.ts";
import { processor_plugin } from "./processor.ts";
import { runcommand_plugin } from "./runcommand.ts";
import { session_plugin } from "./session.ts";
import { share_plugin } from "./share.ts";
import { system_services_plugin } from "./system_services.ts";
import { systemvolume_plugin } from "./systemvolume.ts";
import { telephony_plugin } from "./telephony.ts";
import { temperatures_plugin } from "./temperatures.ts";

// ── Plugins ──────────────────────────────────────────────────────────────────

export const bundled_plugins: ControlPlugin[] = [
  ping_plugin,
  battery_plugin,
  clipboard_plugin,
  notification_plugin,
  telephony_plugin,
  findmyphone_plugin,
  share_plugin,
  runcommand_plugin,
  connectivity_plugin,
  lock_plugin,
  mpris_plugin,
  systemvolume_plugin,
  processor_plugin,
  disks_plugin,
  network_plugin,
  temperatures_plugin,
  power_plugin,
  session_plugin,
  desktop_controls_plugin,
  system_services_plugin,
];
