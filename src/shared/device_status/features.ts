// What X-Control's plugins offer its other devices linked through X-App, the same on the daemon and the page: the
// permission scopes, the Data scope each plugin's rows about its own device are in, and the commands other devices
// may ask, each in a Commands scope. The daemon's plugins answer them; see docs/architecture.md.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { PermissionScopes } from "@x-tech-laboratories/x-app/permissions";

// ── Scopes ───────────────────────────────────────────────────────────────────

// The parts of X-Control granted apart, the same names in Data and in Commands; a sensitive one is never in Standard.
const scope_list = {
  status: { label: "Battery, network and load" },
  find: { label: "Ping and ring" },
  clipboard: { label: "Clipboard" },
  media: { label: "Media" },
  power: { label: "Suspend and shut down", sensitive: true },
  notifications: { label: "Notifications" },
  share: { label: "Share links and files" },
  run: { label: "Run commands", sensitive: true },
  messages: { label: "Messages", sensitive: true },
  calls: { label: "Calls", sensitive: true },
  contacts: { label: "Contacts", sensitive: true },
  lock: { label: "Lock", sensitive: true },
} as const;

export type ControlScope = keyof typeof scope_list;

export const control_scopes = Object.keys(scope_list) as ControlScope[];

// Notifications are sensitive as data, as X-App's docs/permissions.md has it; dismissing one is an ordinary command.
const sensitive_data: readonly ControlScope[] = ["notifications"];

// The scopes with something to read but nothing to ask, and the other way round.
const only_data: readonly ControlScope[] = ["contacts"];
const only_commands: readonly ControlScope[] = ["lock"];

// A lost phone must still lock when it next connects, and power or run still matters ten minutes later; every other waits X-App's two minutes.
const command_waits: Partial<Record<ControlScope, string>> = { power: "10m", run: "10m", lock: "7d" };

// The Data scopes, which the rows are in.
export const data_scopes = control_scopes.filter((scope) => !only_commands.includes(scope));

export const control_permission_scopes: PermissionScopes = {
  data: Object.fromEntries(data_scopes.map((scope) => [scope, { ...scope_list[scope], ...(sensitive_data.includes(scope) ? { sensitive: true } : {}) }])),
  commands: Object.fromEntries(control_scopes.filter((scope) => !only_data.includes(scope)).map((scope) => [scope, { ...scope_list[scope], ...(command_waits[scope] ? { wait: command_waits[scope] } : {}) }])),
};

// ── State ────────────────────────────────────────────────────────────────────

// The Data scope of each plugin's rows about its own device; a plugin not named here reports nothing.
export const state_scopes: Readonly<Record<string, ControlScope>> = {
  battery: "status",
  connectivity_report: "status",
  mpris: "media",
  systemvolume: "media",
  lock: "power",
  power: "power",
  session: "power",
  notification: "notifications",
  telephony: "calls",
  sms: "messages",
  contacts: "contacts",
  runcommand: "run",
  system_services: "run",
  processor: "status",
  disks: "status",
  network: "status",
  temperatures: "status",
};

// What the notification plugin reports under the key notice:<id>, for each notification the computer shows now.
export interface NoticeStatus {
  app: string;
  title: string;
  body: string;
  // When it was shown, in milliseconds, and its buttons' labels.
  at: number;
  actions: string[];
  // Whether it takes a written reply.
  can_reply?: boolean;
}

export const notice_key = "notice:";

// What a plugin that needs its user's leave reports on a phone, such as notifications or calls: whether it has it.
export const access_key = "access";

// What a phone's own page opens for that: Android's switch for notification access, what Android says about X-Control, and its question whether X-Control may lock the phone.
export const access_settings = ["notification_access", "app_info", "lock"] as const;

export type AccessSetting = (typeof access_settings)[number];

// How many notifications a device reports, the newest kept, and how long a title and a text may be.
export const notice_limits = { count: 50, title: 200, body: 500 };

// The local settings of what this device does for another, by its id: showing its notifications here, warning of its battery at a percentage, sending it what is copied here, and pausing players or lowering speakers during its calls.
export const mirrors_setting = "notification_mirrors";
export const battery_warnings_setting = "battery_warnings";
export const clipboard_setting = "clipboard_devices";
export const call_pause_setting = "call_pause_devices";
export const call_lower_setting = "call_lower_devices";

// What the telephony plugin reports on a phone: the call ringing or under way, under the key call, and each missed one of the last days.
export interface CallStatus {
  state: "ringing" | "talking";
  // Null where the caller hides it or Android does not say, and the name null for a number not among the contacts.
  number: string | null;
  name: string | null;
  since: number;
}

export interface MissedCallStatus {
  number: string | null;
  name: string | null;
  at: number;
}

export const call_key = "call";
export const missed_key = "missed:";
export const missed_limits = { count: 20, days: 7 };

// What the sms plugin reports on a phone: the newest conversations, and the newest messages of each as rows of their own.
export interface ConversationStatus {
  numbers: string[];
  unread: number;
}

export interface MessageStatus {
  conversation: string;
  body: string;
  at: number;
  is_sent: boolean;
}

export const conversation_key = "conversation:";
export const message_key = "message:";
export const message_limits = { conversations: 20, messages: 20, body: 1000 };
// The longest message sent for another device, about ten parts.
export const longest_message = 1500;

// What the contacts plugin reports on a phone, a row for each contact with a number, no picture among them.
export interface ContactStatus {
  name: string;
  numbers: string[];
}

export const contact_key = "contact:";
export const contact_limits = { count: 1000, name: 100, numbers: 10 };

// What the connection plugin reports on a phone for each SIM, its signal from 0 to 4 bars.
export interface SimStatus {
  carrier: string;
  signal: number | null;
}

export const sim_key = "sim:";

// A phone number by the last nine of its digits, so "+44 7946 000000" matches "07946 000000".
export function number_key(number: string): string {
  return number.replace(/\D/g, "").slice(-9);
}

// What the runcommand plugin reports under the key saved: each saved command's id and name, never its command line.
export interface SavedCommandStatus {
  id: string;
  name: string;
}

export const saved_commands_key = "saved";

// What the lock plugin reports, under the key locked, and the power plugin, under profile, brightness and kept_awake.
export interface PowerProfiles {
  active: string;
  available: string[];
}

// What a media player reports under the key player:<name>; its position runs from a start, never rewritten as it plays.
export interface PlayerStatus {
  title: string;
  artist: string;
  album: string;
  is_playing: boolean;
  // In milliseconds, and from 0 to 100.
  length: number;
  volume: number;
  can_seek: boolean;
  can_go_next: boolean;
  can_go_previous: boolean;
  position: PlayerPosition;
}

// The position at a moment, moving at a rate: 0 while paused, and while playing 1, or the player's own speed.
export interface PlayerPosition {
  at: number;
  ms: number;
  rate: number;
}

// Where a player is now, from its reported position.
export function position_now(position: PlayerPosition, now: number = Date.now()): number {
  return Math.max(0, position.ms + position.rate * (now - position.at));
}

// What a speaker reports under the key sink:<name>.
export interface SinkStatus {
  description: string;
  volume: number;
  max_volume: number;
  muted: boolean;
  is_default: boolean;
}

export const player_key = "player:";
export const sink_key = "sink:";

// What the processor plugin reports under the keys processor, memory and gpu:<id>, beside started and restart_needed; shares are whole percentages.
export interface ProcessorStatus {
  model: string;
  cores: number;
  busy: number;
  // The load average over the last minute.
  load: number;
}

export interface MemoryStatus {
  used: number | null;
  total_gib: number;
  // Null without swap.
  swap_used: number | null;
}

export interface GpuStatus {
  name: string;
  busy: number | null;
  memory_used: number | null;
}

export const gpu_key = "gpu:";

// What the disks plugin reports under the key disk:<mount>, and under traffic for all disks together, in kB a second.
export interface DiskStatus {
  used: number | null;
  total_gib: number;
  free_gib: number;
}

export interface DiskTrafficStatus {
  read_kb: number | null;
  written_kb: number | null;
}

export const disk_key = "disk:";

// What the network plugin reports under the keys card:<name> and wifi, beside the computer's address under address.
export interface NetworkCardStatus {
  download_kb: number | null;
  upload_kb: number | null;
}

export interface WifiStatus {
  network: string | null;
  signal_dbm: number | null;
}

export const card_key = "card:";

// What the temperatures plugin reports under the key sensor:<id>.
export interface SensorStatus {
  label: string;
  celsius: number;
}

export const sensor_key = "sensor:";

// What the services plugin reports under the key service:<id>, such as service:user:syncthing.service.
export interface UnitStatus {
  unit: string;
  // Whether it is one of the user's own units rather than the system's.
  user: boolean;
  // As systemd names it, such as "active" or "failed".
  state: string;
  running: boolean;
}

export const unit_key = "service:";

// The rows each device writes about itself in the ordinary part of Data: the commands it answers now, and its name.
export const offered_plugin = "device";
export const offered_key = "commands";
export const name_key = "name";

// ── Commands ─────────────────────────────────────────────────────────────────

export interface FeatureCommandSpec {
  // The plugin that answers it; off there, the command fails.
  plugin: string;
  scope: ControlScope;
  label: string;
  description: string;
  // Whether it takes words from the person asking, such as the text for a clipboard.
  text?: { label: string; button: string; arg?: string };
  // A command the page draws on the card of that part, with what it needs, rather than as a button of its own.
  drawn_in?: "media" | "speakers" | "power" | "notifications" | "run" | "services" | "calls" | "messages";
  // A command that stops the computer or ends the session, which the page asks about before sending.
  confirm?: string;
  // A command that makes sense only from another device, such as ringing one to find it.
  from_others_only?: true;
}

// Every command an X-Control device may ask of another, by name; X-App's own ping only checks that it answers.
export const feature_commands = {
  send_ping: { plugin: "ping", scope: "find", label: "Ping", description: "Shows a notification on the device; takes message, the words to show instead of Ping!.", from_others_only: true },
  ring: { plugin: "findmyphone", scope: "find", label: "Ring", description: "Rings the device loudly, so it can be found.", from_others_only: true },
  set_clipboard: { plugin: "clipboard", scope: "clipboard", label: "Send to clipboard", description: "Puts text on the device's clipboard.", text: { label: "Text for its clipboard", button: "Send" }, from_others_only: true },
  media_play: { plugin: "mpris", scope: "media", label: "Play", description: "Plays a media player; takes player.", drawn_in: "media" },
  media_pause: { plugin: "mpris", scope: "media", label: "Pause", description: "Pauses a media player; takes player.", drawn_in: "media" },
  media_play_pause: { plugin: "mpris", scope: "media", label: "Play or pause", description: "Plays a paused media player or pauses a playing one; takes player.", drawn_in: "media" },
  media_next: { plugin: "mpris", scope: "media", label: "Next", description: "Skips to the next track; takes player.", drawn_in: "media" },
  media_previous: { plugin: "mpris", scope: "media", label: "Previous", description: "Goes back to the previous track; takes player.", drawn_in: "media" },
  media_set_position: { plugin: "mpris", scope: "media", label: "Seek", description: "Moves a media player to a position; takes player and position in milliseconds.", drawn_in: "media" },
  media_set_volume: { plugin: "mpris", scope: "media", label: "Player volume", description: "Sets a media player's volume; takes player and volume from 0 to 100.", drawn_in: "media" },
  speaker_set_volume: { plugin: "systemvolume", scope: "media", label: "Speaker volume", description: "Sets a speaker's volume; takes sink and volume from 0 to its max_volume.", drawn_in: "speakers" },
  speaker_set_muted: { plugin: "systemvolume", scope: "media", label: "Mute", description: "Mutes or unmutes a speaker; takes sink and muted.", drawn_in: "speakers" },
  speaker_make_default: { plugin: "systemvolume", scope: "media", label: "Use this speaker", description: "Makes a speaker the one sound plays on; takes sink.", drawn_in: "speakers" },
  lock_session: { plugin: "lock", scope: "lock", label: "Lock", description: "Locks the computer's session, or the phone.", drawn_in: "power" },
  power_suspend: { plugin: "power", scope: "power", label: "Suspend", description: "Suspends the computer.", drawn_in: "power", confirm: "suspend" },
  power_hibernate: { plugin: "power", scope: "power", label: "Hibernate", description: "Hibernates the computer.", drawn_in: "power", confirm: "hibernate" },
  power_restart: { plugin: "power", scope: "power", label: "Restart", description: "Restarts the computer.", drawn_in: "power", confirm: "restart" },
  power_shutdown: { plugin: "power", scope: "power", label: "Shut down", description: "Shuts the computer down.", drawn_in: "power", confirm: "shut down" },
  power_set_profile: { plugin: "power", scope: "power", label: "Power profile", description: "Sets the power profile; takes profile, one of those it reports.", drawn_in: "power" },
  power_set_brightness: { plugin: "power", scope: "power", label: "Screen brightness", description: "Sets the screen's brightness; takes brightness from 1 to 100.", drawn_in: "power" },
  power_keep_awake: { plugin: "power", scope: "power", label: "Keep awake", description: "Keeps the computer from sleeping, or lets it; takes on.", drawn_in: "power" },
  notification_dismiss: { plugin: "notification", scope: "notifications", label: "Dismiss", description: "Closes one of the device's notifications; takes id, as its row names it.", drawn_in: "notifications" },
  notification_act: { plugin: "notification", scope: "notifications", label: "Press a button", description: "Presses one of a notification's buttons, where the device can; takes id and action, the button's label as the row has it.", drawn_in: "notifications" },
  // A reply speaks as the owner, so it is in the sensitive scope of messages rather than beside dismissing.
  notification_reply: { plugin: "notification", scope: "messages", label: "Reply", description: "Replies to a notification whose row has can_reply; takes id and text.", drawn_in: "notifications" },
  notification_dismiss_all: { plugin: "notification", scope: "notifications", label: "Dismiss all", description: "Closes every notification the device shows.", drawn_in: "notifications" },
  silence_ringer: { plugin: "telephony", scope: "calls", label: "Silence", description: "Mutes the phone's ringtone until the call ringing now is answered or over.", drawn_in: "calls" },
  send_message: { plugin: "sms", scope: "messages", label: "Send a message", description: "Sends a text message (SMS) through the phone; takes number and text.", drawn_in: "messages" },
  run_saved_command: { plugin: "runcommand", scope: "run", label: "Run", description: "Runs one of the computer's saved commands; takes id, as its saved list names it, and never a command line.", drawn_in: "run" },
  service_set_running: { plugin: "system_services", scope: "run", label: "Start or stop a service", description: "Starts or stops one of the services the computer's Services plugin names; takes service, the id its service row has after service:, and running.", drawn_in: "services" },
  type_text: { plugin: "desktop_controls", scope: "run", label: "Type", description: "Types text on the computer, into the field that has the focus there; takes text.", text: { label: "Text to type there", button: "Type" }, from_others_only: true },
  share_text: { plugin: "share", scope: "share", label: "Share text", description: "Sends text to the device, which shows it and puts it on the clipboard as its share settings say, or on a phone when its notification is tapped; takes text.", text: { label: "Text to share", button: "Share" }, from_others_only: true },
  share_link: { plugin: "share", scope: "share", label: "Share a link", description: "Sends a link to the device, which shows it and opens it as its share settings say, or on a phone when its notification is tapped; takes url.", text: { label: "Link to open there", button: "Open", arg: "url" }, from_others_only: true },
} as const satisfies Record<string, FeatureCommandSpec>;

export type FeatureCommandName = keyof typeof feature_commands;

export function is_feature_command(name: string): name is FeatureCommandName {
  return Object.hasOwn(feature_commands, name);
}

// ── Running ──────────────────────────────────────────────────────────────────

// What the daemon hands X-App as its services' own part, so a command asked of this device reaches its plugins.
// The device that asked: its id, and its name as this device's own list of devices has it, when it has one.
export interface CommandSender {
  id: string;
  name?: string;
}

export interface FeatureCommandRunner {
  run_feature_command(name: FeatureCommandName, args: unknown, from: CommandSender): Promise<unknown>;
}

function runner_of(own: unknown): FeatureCommandRunner {
  const runner = own as Partial<FeatureCommandRunner> | undefined;
  if (typeof runner?.run_feature_command !== "function") throw new Error("This device runs no X-Control daemon to answer it.");
  return runner as FeatureCommandRunner;
}

// The commands as define_app takes them, each run by the daemon's plugins through its services.
export const control_commands = Object.fromEntries(
  Object.entries(feature_commands).map(([name, spec]) => [
    name,
    { scope: spec.scope, handler: (args: unknown, context: { from: string; from_name?: string; services: () => { own?: unknown } }) =>
      runner_of(context.services().own).run_feature_command(name as FeatureCommandName, args, { id: context.from, ...(context.from_name ? { name: context.from_name } : {}) }) },
  ]),
);
