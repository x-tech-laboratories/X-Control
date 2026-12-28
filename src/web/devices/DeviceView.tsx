// One device's page, the same for this device, another computer and a phone: its readings, then a card for each thing
// it reports or lets be done, such as its players, speakers, power, notifications and saved commands.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { ReactNode } from "react";
import type { DevicePermissions } from "@x-tech-laboratories/x-app/permissions";
import { GridCard, type CardSizing } from "@x-tech-laboratories/x-app/web/react/card_grid";
import { AddNameForm } from "@x-tech-laboratories/x-app/web/react/forms";
import { Facts, PageHeading, Toolbar, type Fact } from "@x-tech-laboratories/x-app/web/react/layout";
import { Empty, Loaded } from "@x-tech-laboratories/x-app/web/react/states";

import { feature_commands, player_key, saved_commands_key, sink_key, type FeatureCommandName, type SavedCommandStatus } from "../../shared/device_status/features.ts";
import type { StatusRow } from "../../shared/device_status/store.ts";
import { succeeds } from "../api.ts";
import { battery_text, device_summary, network_text, ReachBadge, sim_facts } from "./device_words.tsx";
import { DeviceAccess, missing_access } from "./DeviceAccess.tsx";
import { DeviceGrid, LayoutControls, use_device_layout } from "./DeviceGrid.tsx";
import { DeviceHere, here_rows } from "./DeviceHere.tsx";
import { DevicePlayers, DeviceSpeakers, named_values } from "./DeviceMedia.tsx";
import { call_lines, DeviceCalls, DeviceMessages, has_messages } from "./DeviceMessages.tsx";
import { DeviceNotices, has_notices } from "./DeviceNotices.tsx";
import { DevicePower, has_power, lock_text } from "./DevicePower.tsx";
import { DeviceServices, disk_facts, load_facts, network_facts, session_facts, temperature_facts, units_of } from "./DeviceReadings.tsx";
import { offered_by, reported_of, run_on, use_known_devices, type KnownDevice } from "./known_devices.ts";

// ── Words ────────────────────────────────────────────────────────────────────

const words = {
  access: "Needs your permission",
  here: "On this device",
  calls: "Calls",
  messages: "Messages",
  battery: "Battery",
  connection: "Connection",
  session: "Session",
  players: "Media players",
  speakers: "Speakers",
  power: "Session and power",
  notifications: "Notifications",
  saved: "Saved commands",
  commands: "Commands",
  load: "Processor and memory",
  disks: "Disks",
  network: "Network",
  temperatures: "Temperatures",
  use: "In use",
  services: "Services",
  unknown: "No such device",
  unknown_hint: "It may have been removed under Sync in Settings.",
};

const run_title = (name: string): string => `Run ${name}`;
const told_nothing = (device: KnownDevice): string => (device.is_this_device ? "This device has nothing to show yet; turn on plugins such as Battery in Settings, under Plugins." : `${device.name} has told this device nothing it may see yet.`);

// ── Commands ─────────────────────────────────────────────────────────────────

// The commands no other card draws: a button each, and a field for each that takes words.
function CommandButtons({ device, names }: { device: KnownDevice; names: FeatureCommandName[] }) {
  const buttons = names.filter((name) => !("text" in feature_commands[name]));
  const forms = names.filter((name) => "text" in feature_commands[name]);
  return (
    <>
      {buttons.length > 0 && (
        <Toolbar>
          {buttons.map((name) => (
            <button key={name} type="button" title={feature_commands[name].description} onClick={() => void succeeds(() => run_on(device, name), `${feature_commands[name].label}: done.`)}>
              {feature_commands[name].label}
            </button>
          ))}
        </Toolbar>
      )}
      {forms.map((name) => {
        const spec = feature_commands[name] as { text: { label: string; button: string; arg?: string }; label: string };
        return <AddNameForm key={name} label={spec.text.label} button={spec.text.button} class_name="send-field" on_add={(text) => succeeds(() => run_on(device, name, { [spec.text.arg ?? "text"]: text }), `${spec.label}: done.`)} />;
      })}
    </>
  );
}

function saved_of(values: Map<string, unknown> | undefined): SavedCommandStatus[] {
  const listed = values?.get(saved_commands_key);
  return Array.isArray(listed) ? (listed as SavedCommandStatus[]).filter((each) => typeof each?.id === "string" && typeof each.name === "string") : [];
}

// The device's saved commands, each a button that runs that one there by its id.
function SavedCommands({ device, saved }: { device: KnownDevice; saved: SavedCommandStatus[] }) {
  return (
    <Toolbar>
      {saved.map((command) => (
        <button key={command.id} type="button" title={run_title(command.name)} onClick={() => void succeeds(() => run_on(device, "run_saved_command", { id: command.id }), `${command.name}: done.`)}>
          {command.name}
        </button>
      ))}
    </Toolbar>
  );
}

// ── Cards ────────────────────────────────────────────────────────────────────

interface DeviceCard {
  id: string;
  title: string;
  size: CardSizing;
  content: ReactNode;
}

const table_size: CardSizing = { default: { w: 12, h: 6 }, min: { w: 6, h: 4 } };

// A half-width card tall enough for its title and the lines it holds, so nothing is cut off until the user resizes it.
const size_for = (lines: number): CardSizing => ({ default: { w: 6, h: Math.min(10, Math.max(3, Math.ceil(1.3 + lines))) }, min: { w: 4, h: 3 } });

// ── Page ─────────────────────────────────────────────────────────────────────

function DeviceBody({ device, rows, access }: { device: KnownDevice; rows: readonly StatusRow[]; access: DevicePermissions | undefined }) {
  const layout = use_device_layout(`x-control-device-layout-${device.id}`);
  const reported = reported_of(rows, device.id);
  const names = offered_by(device, reported, access);
  const offered = new Set(names);
  // What a command changed comes back with the device's rows, and a failure as a toast.
  const ask = (name: FeatureCommandName, args: Record<string, unknown>): Promise<void> => succeeds(() => run_on(device, name, args)).then(() => undefined);

  const reading = (label: string, text: string | null): Fact | null => (text ? [label, text] : null);
  const facts = [reading(words.battery, battery_text(reported.get("battery"))), reading(words.connection, network_text(reported.get("connectivity_report"))), reading(words.session, lock_text(reported.get("lock"))), ...sim_facts(reported.get("connectivity_report"))];
  const missing = missing_access(reported);
  const here = here_rows(device, reported, offered);
  const saved = offered.has("run_saved_command") ? saved_of(reported.get("runcommand")) : [];
  const others = names.filter((name) => !("drawn_in" in feature_commands[name]));
  const others_lines = 1 + others.filter((name) => "text" in feature_commands[name]).length * 0.85;
  const players = named_values(reported.get("mpris"), player_key).length;
  const speakers = named_values(reported.get("systemvolume"), sink_key).length;
  const units = units_of(reported.get("system_services")).length;
  const facts_card = (id: string, title: string, rows: Fact[]): DeviceCard | false => rows.length > 0 && { id, title, size: size_for(rows.length * 0.75), content: <Facts rows={rows} layout="rows" /> };
  const cards: (DeviceCard | false)[] = [
    missing.length > 0 && { id: "access", title: words.access, size: size_for(device.is_this_device ? 3 + missing.length * 1.5 : 2), content: <DeviceAccess device={device} missing={missing} /> },
    call_lines(reported) > 0 && { id: "calls", title: words.calls, size: size_for(call_lines(reported)), content: <DeviceCalls device={device} reported={reported} offered={offered} /> },
    has_messages(reported, offered) && { id: "messages", title: words.messages, size: table_size, content: <DeviceMessages device={device} reported={reported} offered={offered} /> },
    players > 0 && { id: "players", title: words.players, size: size_for(players * 1.25), content: <DevicePlayers values={reported.get("mpris")} offered={offered} ask={ask} /> },
    speakers > 0 && { id: "speakers", title: words.speakers, size: size_for(speakers * 1.25), content: <DeviceSpeakers values={reported.get("systemvolume")} offered={offered} ask={ask} /> },
    has_power(reported.get("power"), offered) && { id: "power", title: words.power, size: size_for(reported.has("power") ? 4 : 1), content: <DevicePower device_name={device.name} power={reported.get("power")} offered={offered} ask={ask} /> },
    others.length > 0 && { id: "commands", title: words.commands, size: size_for(others_lines), content: <CommandButtons device={device} names={others} /> },
    has_notices(device, reported.get("notification"), offered) && { id: "notifications", title: words.notifications, size: table_size, content: <DeviceNotices device={device} values={reported.get("notification")} offered={offered} ask={ask} /> },
    here.length > 0 && { id: "here", title: words.here, size: size_for(here.length * 1.4), content: <DeviceHere device={device} rows={here} /> },
    saved.length > 0 && { id: "saved", title: words.saved, size: size_for(Math.ceil(saved.length / 3)), content: <SavedCommands device={device} saved={saved} /> },
    facts_card("load", words.load, load_facts(reported.get("processor"))),
    facts_card("disks", words.disks, disk_facts(reported.get("disks"))),
    facts_card("network", words.network, network_facts(reported.get("network"))),
    facts_card("temperatures", words.temperatures, temperature_facts(reported.get("temperatures"))),
    facts_card("use", words.use, session_facts(reported.get("session"))),
    units > 0 && { id: "services", title: words.services, size: size_for(units), content: <DeviceServices values={reported.get("system_services")} offered={offered} ask={ask} /> },
  ];
  const shown = cards.filter((card): card is DeviceCard => card !== false);
  const has_facts = facts.some(Boolean);

  return (
    <>
      <PageHeading title={device.name} subtitle={<span className="inline-row"><ReachBadge device={device} /> {device_summary(device)}</span>} actions={shown.length > 0 && <LayoutControls editing={layout.editing} on_toggle={layout.toggle_editing} on_reset={layout.reset} />} />
      {has_facts && <div className="device-facts"><Facts rows={facts} /></div>}
      {!has_facts && shown.every((card) => card.id === "commands" || card.id === "here") && <p className="muted">{told_nothing(device)}</p>}
      {shown.length > 0 && (
        <DeviceGrid
          items={shown}
          id_of={(card) => card.id}
          name_of={(card) => card.title}
          render_card={(card) => <GridCard title={card.title}>{card.content}</GridCard>}
          label={`${device.name} cards`}
          places={layout.places}
          on_places_change={layout.set_places}
          size_of={(card) => card.size}
          editable={layout.editing}
        />
      )}
    </>
  );
}

// The page of the device with the id, or of this device under "this", as older links have it.
export function DeviceDetail({ id }: { id: string }) {
  const resource = use_known_devices();
  return (
    <Loaded resource={resource}>
      {({ devices, rows, access }) => {
        const device = devices.find((each) => (id === "this" ? each.is_this_device : each.id === id));
        if (!device) return <Empty title={words.unknown} hint={words.unknown_hint} />;
        return <DeviceBody key={device.id} device={device} rows={rows} access={access.find((entry) => entry.device === device.id)} />;
      }}
    </Loaded>
  );
}
