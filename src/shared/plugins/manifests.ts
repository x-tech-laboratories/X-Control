// X-Control as the plugin host knows it, and the manifest of every bundled plugin: the daemon's side and the page's
// side of a plugin share one manifest, so turning it off on the Plugins page stops both.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { AppInfo, PluginManifest } from "@x-tech-laboratories/x-app/plugins";

import package_json from "../../../package.json" with { type: "json" };

// ── App ──────────────────────────────────────────────────────────────────────

export const app_info: AppInfo = { id: "x-control", version: package_json.version };

// The setting holding every plugin's on or off and its own settings.
export const plugins_setting = "plugins";

// The kinds of plugins the app takes, by what they do, as its Plugins page groups them.
export const plugin_kinds = [
  { id: "status", label: "Status", description: "Readings of this device your others can see, such as its battery, disks or network." },
  { id: "control", label: "Control", description: "What your other devices can control on this one, such as its media, speakers or power." },
  { id: "communication", label: "Communication", description: "This device's notifications on your others." },
  { id: "files", label: "Sharing", description: "Links, text and the clipboard your other devices send to this one." },
] as const;

export type PluginKind = (typeof plugin_kinds)[number]["id"];

function bundled(id: string, kind: PluginKind, name: string, description: string, settings: PluginManifest["settings"] = []): PluginManifest {
  return { id, name, version: package_json.version, description, app: app_info.id, kind, settings };
}

// ── Bundled plugins ──────────────────────────────────────────────────────────

export const ping_manifest = bundled("ping", "status", "Ping", "Let your other devices show a ping here, to check this one is there.");

export const battery_manifest = bundled("battery", "status", "Battery", "Show your other devices this one's battery.");

export const clipboard_manifest = bundled("clipboard", "files", "Clipboard", "Let your other devices put text on this one's clipboard.");

export const notification_manifest = bundled("notification", "communication", "Notifications", "Show this device's notifications on your other devices, which can dismiss them, and on a phone press their buttons and reply.", [
  { key: "skip_apps", label: "Apps to leave out", hint: "App names separated by commas, as their notifications give them, such as Thunderbird.", type: "text", default: "" },
]);

export const findmyphone_manifest = bundled("findmyphone", "control", "Find my device", "Let your other devices ring this one to find it.");

export const share_manifest = bundled("share", "files", "Share", "Take links and text your other devices send.", [
  { key: "open_links", label: "Open shared links", hint: "Open a link another device shares in the browser.", type: "switch", default: true },
  { key: "copy_text", label: "Copy shared text", hint: "Put text another device shares on this computer's clipboard.", type: "switch", default: true },
]);

export const runcommand_manifest = bundled("runcommand", "control", "Run commands", "Let your other devices run the commands listed under Commands.");

export const connectivity_manifest = bundled("connectivity_report", "status", "Connection", "Show your other devices whether this one is online and on which Wi-Fi network.");

export const lock_manifest = bundled("lock", "control", "Lock", "Show your other devices whether this computer is locked, and let them lock it.");

export const mpris_manifest = bundled("mpris", "control", "Media players", "Let your other devices see and control this device's media players.");

export const systemvolume_manifest = bundled("systemvolume", "control", "System volume", "Let your other devices see and control this one's speakers.");

export const processor_manifest = bundled("processor", "status", "Processor and memory", "Show your other devices this computer's processor, graphics and memory load, and when it started.");

export const disks_manifest = bundled("disks", "status", "Disks", "Show your other devices how full each disk is, and how fast they read and write.");

export const network_manifest = bundled("network", "status", "Network", "Show your other devices this computer's address, each network card's traffic and its Wi-Fi signal.", [
  { key: "virtual_interfaces", label: "Virtual network cards", hint: "Also read containers' and virtual machines' network cards, such as docker0 or virbr0.", type: "switch", default: false },
]);

export const temperatures_manifest = bundled("temperatures", "status", "Temperatures", "Show your other devices the temperatures of the processor, disks and other parts.");

export const power_manifest = bundled("power", "control", "Power", "Let your other devices shut down, restart or suspend this computer, keep it awake, and set its power profile and screen brightness.");

export const session_manifest = bundled("session", "status", "Session", "Show your other devices who is signed in, since when this computer is idle, and whether its camera, microphone or speakers are in use.");

export const desktop_controls_manifest = bundled("desktop_controls", "control", "Remote typing", "Let your other devices type text on this computer.");

export const system_services_manifest = bundled("system_services", "control", "Services", "Let your other devices see whether the systemd services you name run, and start and stop them.", [
  { key: "system_units", label: "System services", hint: "Unit names separated by commas, such as nginx.service. Starting and stopping them needs the right to.", type: "text", default: "" },
  { key: "user_units", label: "Your services", hint: "Your own units separated by commas, such as syncthing.service.", type: "text", default: "" },
]);

export const bundled_manifests: PluginManifest[] = [
  ping_manifest,
  battery_manifest,
  clipboard_manifest,
  notification_manifest,
  findmyphone_manifest,
  share_manifest,
  runcommand_manifest,
  connectivity_manifest,
  lock_manifest,
  mpris_manifest,
  systemvolume_manifest,
  processor_manifest,
  disks_manifest,
  network_manifest,
  temperatures_manifest,
  power_manifest,
  session_manifest,
  desktop_controls_manifest,
  system_services_manifest,
];
