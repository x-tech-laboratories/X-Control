// What X-Control's plugins ask of the computer the daemon runs on, such as its clipboard, its battery or its media
// players, so a plugin never talks to the desktop itself and tests can hand in a computer of their own.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { AccessSetting, CallStatus, MissedCallStatus, SimStatus } from "../../shared/device_status/features.ts";

// ── Media ────────────────────────────────────────────────────────────────────

export interface MediaPlayer {
  // The player's own name, such as "firefox" or "spotify".
  name: string;
  title: string;
  artist: string;
  album: string;
  is_playing: boolean;
  // In milliseconds, and how fast it moves while playing, 1 where the player does not say.
  position: number;
  rate?: number;
  length: number;
  // From 0 to 100.
  volume: number;
  can_play: boolean;
  can_pause: boolean;
  can_go_next: boolean;
  can_go_previous: boolean;
  can_seek: boolean;
}

export type MediaAction = "Play" | "Pause" | "PlayPause" | "Stop" | "Next" | "Previous";

export interface MediaServices {
  list_players(): Promise<MediaPlayer[]>;
  act(player: string, action: MediaAction): Promise<void>;
  set_volume(player: string, volume: number): Promise<void>;
  // Moves to a position, in milliseconds.
  set_position(player: string, position: number): Promise<void>;
}

// ── Volume ───────────────────────────────────────────────────────────────────

export interface AudioSink {
  name: string;
  description: string;
  // From 0 to max_volume.
  volume: number;
  max_volume: number;
  muted: boolean;
  is_default: boolean;
}

export interface VolumeServices {
  list_sinks(): Promise<AudioSink[]>;
  set_volume(sink: string, volume: number): Promise<void>;
  set_muted(sink: string, muted: boolean): Promise<void>;
  make_default(sink: string): Promise<void>;
}

// ── Input ────────────────────────────────────────────────────────────────────

// Keys a device can press by name, as X11 names them; anything else is typed as text.
export const special_keys = ["BackSpace", "Tab", "Return", "Left", "Up", "Right", "Down", "Prior", "Next", "Home", "End", "Delete", "Escape", "Sys_Req", "Scroll_Lock", "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12"] as const;

export type SpecialKey = (typeof special_keys)[number];

export type Modifier = "ctrl" | "alt" | "shift" | "super";

export type MouseButton = "left" | "middle" | "right";

// The pointer and keyboard of the computer, driven by a device used as its touchpad and keyboard.
export interface InputServices {
  move(dx: number, dy: number): Promise<void>;
  // "double" clicks twice; "press" and "release" hold the button and let it go, for dragging.
  click(button: MouseButton, how: "click" | "double" | "press" | "release"): Promise<void>;
  scroll(dx: number, dy: number): Promise<void>;
  key(key: SpecialKey | string, modifiers: Modifier[]): Promise<void>;
  type(text: string): Promise<void>;
}

// ── Readings ─────────────────────────────────────────────────────────────────

export interface CpuReading {
  // How busy the processor was since the last reading, from 0 to 100, overall and per core.
  busy: number;
  cores_busy: number[];
  // The load averages over 1, 5 and 15 minutes.
  load: [number, number, number];
  cores: number;
  model: string;
}

export interface MemoryReading {
  total_bytes: number;
  available_bytes: number;
  swap_total_bytes: number;
  swap_free_bytes: number;
}

export interface DiskReading {
  // Where it is mounted, such as "/" or "/home".
  mount: string;
  device: string;
  file_system: string;
  total_bytes: number;
  free_bytes: number;
}

// What a disk has read and written since the computer started, for rates worked out between readings.
export interface DiskCounters {
  device: string;
  read_bytes: number;
  written_bytes: number;
}

export interface NetworkInterface {
  name: string;
  is_up: boolean;
  addresses: string[];
  // Since the computer started.
  received_bytes: number;
  sent_bytes: number;
}

export interface WifiReading {
  interface: string;
  network: string | null;
  signal_dbm: number | null;
}

export interface TemperatureReading {
  // Stable across restarts, such as "k10temp_tctl".
  id: string;
  label: string;
  celsius: number;
}

export interface GpuReading {
  id: string;
  name: string;
  busy: number | null;
  memory_used_bytes: number | null;
  memory_total_bytes: number | null;
}

// Whether a program is using the camera, the microphone or the speakers now.
export interface DevicesInUse {
  camera: boolean;
  microphone: boolean;
  speakers: boolean;
}

// What the computer is: its name, its system and its maker's description.
export interface SystemInfo {
  hostname: string;
  kernel_version: string;
  // The distribution's version, such as "26.11".
  platform_version: string;
  // The firmware's description of the machine, each field null where it says nothing.
  device: { manufacturer: string | null; model: string | null; version: string | null; board_vendor: string | null; board_name: string | null; bios_vendor: string | null; bios_version: string | null; chassis_type: string | null };
}

export interface ProcessReading {
  id: number;
  name: string;
  status: string | null;
  // The owner, when it is this user or root; null for anyone else.
  username: string | null;
  // Resident memory in bytes.
  memory_bytes: number | null;
}

export interface ComputerReadings {
  system_info(): Promise<SystemInfo>;
  processes(): Promise<ProcessReading[]>;
  cpu(): Promise<CpuReading>;
  memory(): Promise<MemoryReading>;
  disks(): Promise<DiskReading[]>;
  disk_counters(): Promise<DiskCounters[]>;
  interfaces(): Promise<NetworkInterface[]>;
  // Null without a wireless card.
  wifi(): Promise<WifiReading | null>;
  temperatures(): Promise<TemperatureReading[]>;
  gpus(): Promise<GpuReading[]>;
  // Seconds since the computer started.
  uptime(): Promise<number>;
  // Whether an update waits for a restart to take effect, such as a new kernel.
  restart_needed(): Promise<boolean>;
  user(): string;
  devices_in_use(): Promise<DevicesInUse>;
  // Seconds since the user last touched the keyboard or mouse, or null where the session does not say.
  idle_seconds(): Promise<number | null>;
}

// ── Power ────────────────────────────────────────────────────────────────────

export type PowerAction = "shutdown" | "restart" | "suspend" | "hibernate";

export interface PowerServices {
  act(action: PowerAction): Promise<void>;
  // Null where power-profiles-daemon is not running.
  profiles(): Promise<{ active: string; available: string[] } | null>;
  set_profile(name: string): Promise<void>;
  // The screen's brightness from 0 to 100, or null without a backlight that can be set.
  brightness(): Promise<number | null>;
  set_brightness(percent: number): Promise<void>;
  // Keeps the computer from sleeping or blanking its screen while on.
  keep_awake(on: boolean): Promise<void>;
  is_kept_awake(): boolean;
}

// ── Services ─────────────────────────────────────────────────────────────────

// A systemd unit of the system, or of the user when "user" is true.
export interface UnitServices {
  state(unit: string, user: boolean): Promise<string>;
  set_running(unit: string, user: boolean, running: boolean): Promise<void>;
}

// ── Desktop notifications ────────────────────────────────────────────────────

// A notification a program on this computer showed, as the desktop's notification server was asked to.
export interface DesktopNotice {
  app: string;
  title: string;
  body: string;
  urgency: "low" | "normal" | "critical";
}

// A notification the desktop shows now, by the id its notification server gave it, with its buttons' labels.
export interface ShownNotice extends DesktopNotice {
  id: number;
  actions: string[];
  // Whether it takes a written reply, and when it was shown, in milliseconds, where the device says so.
  can_reply?: boolean;
  at?: number;
}

// Told when a notification is shown with its id, and when it closes, however it closed.
export interface NoticeTracker {
  shown(notice: ShownNotice): void;
  closed(id: number): void;
}

export interface DesktopNotices {
  // Follows each notification from when it is shown until it closes; returns the function that stops following.
  track(tracker: NoticeTracker): () => void;
  // Closes a notification the desktop shows, by its id, as if it were dismissed there.
  dismiss(id: number): Promise<void>;
  // Presses the button with the label, and sends a written reply; absent where the system lets no other program do it.
  act?(id: number, action: string): Promise<void>;
  reply?(id: number, text: string): Promise<void>;
}

// The access a phone's user gives before it shows other apps' notifications and media players.
export interface NoticeAccess {
  // Null where the device cannot say.
  is_allowed(): Promise<boolean | null>;
  // Opens the system's screen for the access, or the one about X-Control, on the device itself.
  open_setting(setting: AccessSetting): Promise<void>;
}

// ── A phone's own parts ──────────────────────────────────────────────────────

// A part of the phone its user allows apart, with Android's permissions for it.
export interface AllowedPart {
  is_allowed(): Promise<boolean>;
}

export interface CallServices extends AllowedPart {
  // The call ringing or under way, and at most that many missed since the moment, the newest first.
  read(most_missed: number, since: number): Promise<{ call: CallStatus | null; missed: (MissedCallStatus & { id: string })[] }>;
  // Mutes the ringtone until the call is answered or over.
  silence(): Promise<void>;
}

export interface TextMessage {
  id: string;
  conversation: string;
  // Who it came from or went to.
  number: string;
  body: string;
  at: number;
  is_sent: boolean;
  is_read: boolean;
}

export interface MessageServices extends AllowedPart {
  // The newest messages of the newest conversations, each text cut at the length.
  list(limits: { conversations: number; messages: number; body: number }): Promise<TextMessage[]>;
  send(number: string, text: string): Promise<void>;
}

export interface ContactServices extends AllowedPart {
  list(count: number): Promise<{ id: string; name: string; numbers: string[] }[]>;
}

// Something another device shared, for a device that cannot open it or copy it by itself.
export interface SharedItem {
  key: string;
  title: string;
  text: string;
  is_link: boolean;
}

// ── Computer ─────────────────────────────────────────────────────────────────

export interface BatteryReading {
  // From 0 to 100.
  charge: number;
  is_charging: boolean;
}

// Whether the device is online and how, as a phone tells it; a computer's comes from its readings instead.
export interface ConnectivityReading {
  online: boolean;
  // The kind of network the device is on, such as "wifi" or "cellular", or null while offline.
  network: "wifi" | "cellular" | "ethernet" | "vpn" | "other" | null;
  // The Wi-Fi network's name, or null where it is not on Wi-Fi or may not read the name.
  wifi_network: string | null;
}

// What a device tells of itself as it changes, so its rows are written at once rather than at the next minute's read.
export type SystemChange = "battery" | "connectivity" | "media" | "notice_access" | "calls" | "messages" | "contacts" | "lock";

export interface SystemServices {
  clipboard: {
    read(): Promise<string | null>;
    write(text: string): Promise<void>;
    // Whether what it holds was marked as a password by the program it was copied in; absent where nothing tells.
    is_secret?(): Promise<boolean>;
    // Whether it can be read at any time, so what is copied can be sent on; a phone's cannot.
    can_follow: boolean;
  };
  // Null on a computer without a battery.
  battery(): Promise<BatteryReading | null>;
  session: {
    is_locked(): Promise<boolean>;
    lock(): Promise<void>;
    unlock(): Promise<void>;
    // Whether the user allows locking, where the device needs it, as a phone does.
    is_allowed?(): Promise<boolean>;
  };
  media: MediaServices;
  volume: VolumeServices;
  input: InputServices;
  readings: ComputerReadings;
  power: PowerServices;
  units: UnitServices;
  notices: DesktopNotices;
  // Runs a command line the user wrote, as their own shell would.
  run_shell(command: string): Promise<{ exit_code: number; output: string }>;
  // Opens a link or a file in the program the desktop picks.
  open(target: string): Promise<void>;
  // Plays a loud sound so the computer can be found.
  ring(): Promise<void>;
  // Whether it is online, where the device tells it directly, as a phone does; absent on a computer.
  connectivity?(): Promise<ConnectivityReading>;
  // Whether the user allows notification access, where the device needs it, as a phone does; absent on a computer.
  notice_access?: NoticeAccess;
  // What only a phone has: its calls, text messages, contacts and SIMs, by slot.
  calls?: CallServices;
  messages?: MessageServices;
  contacts?: ContactServices;
  sims?(): Promise<(SimStatus & { slot: number })[]>;
  // Shows a shared link or text for the user to open or copy, where the device lets nothing else do it; absent on a computer.
  show_shared?(item: SharedItem): Promise<void>;
  // Runs the listener when that part of the device changes; absent where nothing tells of changes.
  watch?(change: SystemChange, listener: () => void): () => void;
}
