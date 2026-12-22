// One device's page: whether it is paired and connected, pairing and unpairing, the quick actions its plugins offer,
// such as ringing it, and each plugin's panel, such as its notifications.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { PluginHost } from "@x-tech-laboratories/x-app/plugins";
import { StateBadge } from "@x-tech-laboratories/x-app/web/react/badges";
import { card_sizes, type CardPlace } from "@x-tech-laboratories/x-app/web/react/card_grid";
import { CopyButton } from "@x-tech-laboratories/x-app/web/react/copy_button";
import { confirm_dialog } from "@x-tech-laboratories/x-app/web/react/dialog";
import { Facts, PageHeading, Toolbar } from "@x-tech-laboratories/x-app/web/react/layout";
import { PluginSlot, use_plugins } from "@x-tech-laboratories/x-app/web/react/plugins";
import { Loaded, Skeleton } from "@x-tech-laboratories/x-app/web/react/states";

import type { DeviceActionView, DeviceView } from "../../shared/devices/model.ts";
import { calls, succeeds, use_data } from "../api.ts";
import { use_page_plugins, type PagePluginApi } from "../plugins.tsx";
import { DeviceGrid, LayoutControls, use_device_layout } from "./DeviceGrid.tsx";
import { device_summary, pair_labels, PairRequest } from "./DevicesView.tsx";
import { has_panel, panel_sizes } from "./panels.tsx";

// ── Actions ──────────────────────────────────────────────────────────────────

// Actions that need no words from the user, shown as buttons at the top; the rest live in the plugins' panels.
const quick_actions = ["ping.send", "findmyphone.ring", "clipboard.push", "lock.lock"];

function QuickActions({ device, actions }: { device: DeviceView; actions: DeviceActionView[] }) {
  const shown = actions.filter((action) => quick_actions.includes(action.id));
  if (shown.length === 0 || !device.is_connected) return null;
  return (
    <Toolbar>
      {shown.map((action) => (
        <button key={action.id} type="button" title={action.description} onClick={() => void succeeds(() => calls().run_device_action(device.id, action.id, {}), `${action.label}: done.`)}>
          {action.label}
        </button>
      ))}
    </Toolbar>
  );
}

function PairingButtons({ device }: { device: DeviceView }) {
  if (device.pair_state === "paired") {
    const unpair = () =>
      confirm_dialog({
        title: `Unpair ${device.name}?`,
        message: "It will have to be paired again before it can do anything here.",
        confirm_label: "Unpair",
        danger: true,
        run: async () => void (await calls().unpair_device(device.id)),
      });
    return (
      <button type="button" onClick={unpair}>
        Unpair
      </button>
    );
  }
  if (device.pair_state === "requested") {
    return (
      <button type="button" onClick={() => void succeeds(() => calls().reject_pairing(device.id))}>
        Cancel request
      </button>
    );
  }
  if (device.pair_state === "unpaired" && device.is_connected) {
    return (
      <button type="button" className="accent" onClick={() => void succeeds(() => calls().pair_device(device.id), `Asked ${device.name} to pair.`)}>
        Pair
      </button>
    );
  }
  return null;
}

// ── Panels ───────────────────────────────────────────────────────────────────

function LoadedPanels({ host, device, places, on_places_change, editable }: { host: PluginHost<PagePluginApi>; device: DeviceView; places: CardPlace[]; on_places_change: (places: CardPlace[]) => void; editable: boolean }) {
  const statuses = use_plugins(host);
  const names = new Map(statuses.map(({ manifest }) => [manifest.id, manifest.name]));
  const ids = [...new Set(host.slot("device_panel").map((part) => part.plugin_id))].filter((plugin_id) => has_panel(plugin_id, device));
  if (ids.length === 0) return null;
  const run = (plugin_id: string) => (action: string, args: Record<string, unknown> = {}) => calls().run_device_action(device.id, `${plugin_id}.${action}`, args);
  return (
    <DeviceGrid
      items={ids}
      id_of={(plugin_id) => plugin_id}
      name_of={(plugin_id) => names.get(plugin_id) ?? plugin_id}
      render_card={(plugin_id) => <PluginSlot host={host} name="device_panel" plugin_id={plugin_id} props={{ device, run: run(plugin_id) }} />}
      label={`${device.name} panels`}
      places={places}
      on_places_change={on_places_change}
      size_of={(plugin_id) => panel_sizes[plugin_id] ?? card_sizes.third}
      editable={editable}
    />
  );
}

function Panels({ device, places, on_places_change, editable }: { device: DeviceView; places: CardPlace[]; on_places_change: (places: CardPlace[]) => void; editable: boolean }) {
  const host = use_page_plugins();
  if (!host) return <Skeleton lines={3} />;
  return <LoadedPanels host={host} device={device} places={places} on_places_change={on_places_change} editable={editable} />;
}

// ── Page ─────────────────────────────────────────────────────────────────────

function DeviceDetailBody({ device, actions }: { device: DeviceView; actions: DeviceActionView[] }) {
  const layout = use_device_layout(`x-control-device-layout-${device.id}`);
  return (
    <>
      <PageHeading
        title={device.name}
        subtitle={
          <>
            <StateBadge labels={pair_labels} state={device.pair_state} /> {device_summary(device)}
          </>
        }
        actions={
          <>
            {device.pair_state === "paired" && <LayoutControls editing={layout.editing} on_toggle={layout.toggle_editing} on_reset={layout.reset} />}
            <PairingButtons device={device} />
          </>
        }
      />
      {device.pair_state === "incoming" && <PairRequest device={device} />}
      {device.pair_state === "requested" && (
        <p>
          Accept the request on {device.name}, checking it shows <code className="verification-key">{device.verification_key}</code>.
        </p>
      )}
      {device.pair_state === "paired" && (
        <>
          <QuickActions device={device} actions={actions} />
          {!device.is_connected && <p className="muted">{device.name} is not connected now; what it last told this computer is shown.</p>}
          <Panels device={device} places={layout.places} on_places_change={layout.set_places} editable={layout.editing} />
        </>
      )}
      <Facts
        rows={[
          ["Address", device.address ?? "Unknown"],
          ["Paired", device.paired_at ? new Date(device.paired_at).toLocaleString() : "No"],
          [
            "Fingerprint",
            device.fingerprint ? (
              <span key="fingerprint" className="inline-row">
                <code className="fingerprint">{device.fingerprint}</code>
                <CopyButton text={device.fingerprint} title="Copy fingerprint" copied_text="Fingerprint copied." />
              </span>
            ) : (
              "Unknown"
            ),
          ],
        ]}
      />
    </>
  );
}

export function DeviceDetail({ id }: { id: string }) {
  const resource = use_data(async (api) => {
    const device = await api.get_device(id);
    const actions = device.pair_state === "paired" ? await api.list_device_actions(id) : [];
    return { device, actions };
  }, [id]);
  return <Loaded resource={resource}>{({ device, actions }) => <DeviceDetailBody key={device.id} device={device} actions={actions} />}</Loaded>;
}
