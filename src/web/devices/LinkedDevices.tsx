// X-Control's other devices, linked through X-App's sync: each one drawn from the rows it writes about itself and the
// commands it says it answers, so every kind of device gets the same section: its facts, its players and speakers, and
// a button for each other command.

// ── Imports ──────────────────────────────────────────────────────────────────

import { check_permission, type DevicePermissions } from "@x-tech-laboratories/x-app/permissions";
import type { PeerStatus } from "@x-tech-laboratories/x-app/sync_protocol";
import { ask_and_follow } from "@x-tech-laboratories/x-app/web/requests";
import { AddNameForm } from "@x-tech-laboratories/x-app/web/react/forms";
import { Facts, Section, Toolbar } from "@x-tech-laboratories/x-app/web/react/layout";
import { Empty, Loaded, use_resource } from "@x-tech-laboratories/x-app/web/react/states";

import { feature_commands, is_feature_command, offered_key, offered_plugin, saved_commands_key, type FeatureCommandName, type SavedCommandStatus } from "../../shared/device_status/features.ts";
import type { StatusRow } from "../../shared/device_status/store.ts";
import { calls, data_watch, page, succeeds } from "../api.ts";
import { app } from "../../app.ts";
import { LinkedPlayers, LinkedSpeakers } from "./LinkedMedia.tsx";
import { LinkedNotices } from "./LinkedNotices.tsx";
import { LinkedPower, lock_text } from "./LinkedPower.tsx";

// ── Words ────────────────────────────────────────────────────────────────────

const told_nothing = (name: string): string => `${name} has told this device nothing it may see yet.`;

const saved_heading = "Saved commands";
const run_title = (name: string): string => `Run ${name} there`;

const refused_words: Record<string, string> = { refused: "it was refused", failed: "it failed", ran_out: "it got no answer in time" };

// The values a device reported, by plugin and key.
type Reported = Map<string, Map<string, unknown>>;

function reported_of(rows: readonly StatusRow[], device: string): Reported {
  const by_plugin: Reported = new Map();
  for (const row of rows.filter((each) => each.device === device)) {
    if (!by_plugin.has(row.plugin)) by_plugin.set(row.plugin, new Map());
    by_plugin.get(row.plugin)!.set(row.key, row.value);
  }
  return by_plugin;
}

export function battery_text(values: Map<string, unknown> | undefined): string | null {
  const charge = values?.get("charge");
  if (typeof charge !== "number") return null;
  return `${charge}%${values?.get("is_charging") === true ? ", charging" : ""}`;
}

export function network_text(values: Map<string, unknown> | undefined): string | null {
  if (!values?.has("online")) return null;
  if (values.get("online") !== true) return "Offline";
  const wifi = values.get("wifi_network");
  return typeof wifi === "string" && wifi ? `Online, on ${wifi}` : "Online";
}

// The commands a device says it answers now, in X-Control's order.
function offered_of(reported: Reported): FeatureCommandName[] {
  const named = reported.get(offered_plugin)?.get(offered_key);
  const list = Array.isArray(named) ? named.filter((name): name is string => typeof name === "string") : [];
  return (Object.keys(feature_commands) as FeatureCommandName[]).filter((name) => list.includes(name) && is_feature_command(name));
}

// ── Commands ─────────────────────────────────────────────────────────────────

// Asks the device and follows the request to its end, failing with the reason unless it was done.
async function ask(device: PeerStatus, name: FeatureCommandName, args?: unknown): Promise<void> {
  const client = page().device;
  if (!client) throw new Error("This page cannot ask other devices.");
  const { view } = await ask_and_follow(client, device.device, name, args);
  if (view?.state === "done") return;
  const state = view?.state ?? "failed";
  throw new Error(`${feature_commands[name].label} on ${device.name}: ${refused_words[state] ?? state}${view?.reason ? ` (${view.reason})` : ""}.`);
}

function CommandButtons({ device, offered }: { device: PeerStatus; offered: FeatureCommandName[] }) {
  const own = offered.filter((name) => !("drawn_in" in feature_commands[name]));
  const buttons = own.filter((name) => !("text" in feature_commands[name]));
  const forms = own.filter((name) => "text" in feature_commands[name]);
  return (
    <>
      {buttons.length > 0 && (
        <Toolbar>
          {buttons.map((name) => (
            <button key={name} type="button" title={feature_commands[name].description} onClick={() => void succeeds(() => ask(device, name), `${feature_commands[name].label}: done.`)}>
              {feature_commands[name].label}
            </button>
          ))}
        </Toolbar>
      )}
      {forms.map((name) => {
        const spec = feature_commands[name] as { text: { label: string; button: string; arg?: string }; label: string };
        return <AddNameForm key={name} label={spec.text.label} button={spec.text.button} class_name="send-field" on_add={(text) => succeeds(() => ask(device, name, { [spec.text.arg ?? "text"]: text }), `${spec.label}: done.`)} />;
      })}
    </>
  );
}

// The other device's saved commands, each a button that asks it to run that one by its id.
function SavedCommands({ device, values, offered }: { device: PeerStatus; values: Map<string, unknown> | undefined; offered: ReadonlySet<FeatureCommandName> }) {
  const listed = values?.get(saved_commands_key);
  const saved = Array.isArray(listed) ? (listed as SavedCommandStatus[]).filter((each) => typeof each?.id === "string" && typeof each.name === "string") : [];
  if (saved.length === 0 || !offered.has("run_saved_command")) return null;
  return (
    <div className="linked-media" role="group" aria-label={saved_heading}>
      <h4>{saved_heading}</h4>
      <Toolbar>
        {saved.map((command) => (
          <button key={command.id} type="button" title={run_title(command.name)} onClick={() => void succeeds(() => ask(device, "run_saved_command", { id: command.id }), `${command.name}: done.`)}>
            {command.name}
          </button>
        ))}
      </Toolbar>
    </div>
  );
}

// ── Access ─────────────────────────────────────────────────────────────────

// Whether the other device's published list lets this one ask in a scope; true when that list is unknown.
export function may_ask(access: DevicePermissions | undefined, scope: string, now: number = Date.now()): boolean {
  const allows = access?.allows_this_device;
  if (!allows) return true;
  const list = allows.grants.map((grant) => ({ ...grant, holder: "this" }));
  return check_permission(list, { holder: "this", domain: "commands", level: "use", scope, at: now }, app.permission_scopes) !== "refused";
}

// ── Section ──────────────────────────────────────────────────────────────────

function LinkedDevice({ device, rows, access }: { device: PeerStatus; rows: readonly StatusRow[]; access: DevicePermissions | undefined }) {
  const reported = reported_of(rows, device.device);
  const offered = offered_of(reported).filter((name) => may_ask(access, feature_commands[name].scope));
  const battery = battery_text(reported.get("battery"));
  const network = network_text(reported.get("connectivity_report"));
  const session = lock_text(reported.get("lock"));
  const facts: [string, string][] = [...(battery ? [["Battery", battery] as [string, string]] : []), ...(network ? [["Network", network] as [string, string]] : []), ...(session ? [["Session", session] as [string, string]] : [])];
  const has_facts = facts.length > 0;
  const offered_set = new Set(offered);
  const has_media = [...(reported.get("mpris")?.keys() ?? []), ...(reported.get("systemvolume")?.keys() ?? []), ...(reported.get("power")?.keys() ?? []), ...(reported.get("notification")?.keys() ?? []), ...(reported.get("runcommand")?.keys() ?? [])].length > 0;
  // A media command fails with its reason as a toast; what it changed comes back with the device's rows.
  const ask_quietly = (name: FeatureCommandName, args: Record<string, unknown>) => void succeeds(() => ask(device, name, args));
  return (
    <Section title={device.name} level={3} class_name="linked-device">
      {has_facts || has_media ? has_facts && <Facts rows={facts} /> : <p className="muted">{told_nothing(device.name)}</p>}
      <LinkedPlayers values={reported.get("mpris")} offered={offered_set} ask={ask_quietly} />
      <LinkedSpeakers values={reported.get("systemvolume")} offered={offered_set} ask={ask_quietly} />
      <LinkedPower device_name={device.name} power={reported.get("power")} offered={offered_set} ask={(name, args) => succeeds(() => ask(device, name, args)).then(() => undefined)} />
      <LinkedNotices device={device.device} values={reported.get("notification")} offered={offered_set} ask={(name, args) => succeeds(() => ask(device, name, args)).then(() => undefined)} />
      <SavedCommands device={device} values={reported.get("runcommand")} offered={offered_set} />
      <CommandButtons device={device} offered={offered} />
    </Section>
  );
}

export function LinkedDevicesSection() {
  const client = page().device;
  const resource = use_resource(
    async () => {
      if (!client) return null;
      // What each device allows this one, from its published list; none where this page cannot read the lists.
      const [status, rows, access] = await Promise.all([client.get_sync_status(), calls().list_device_status(), Promise.resolve().then(() => calls().list_device_permissions()).catch(() => [] as DevicePermissions[])]);
      return { peers: status.peers, rows, access };
    },
    [client],
    { watch: data_watch },
  );
  if (!client) return null;
  return (
    <Section title="Your X-Control devices" level={2}>
      <Loaded resource={resource}>
        {(loaded) =>
          !loaded || loaded.peers.length === 0 ? (
            <Empty title="No other X-Control devices yet" hint="Link X-Control on another computer in Settings, under Sync." />
          ) : (
            <>
              {loaded.peers.map((peer) => (
                <LinkedDevice key={peer.device} device={peer} rows={loaded.rows} access={loaded.access.find((entry) => entry.device === peer.device)} />
              ))}
            </>
          )
        }
      </Loaded>
    </Section>
  );
}
