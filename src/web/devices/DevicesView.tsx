// The Devices page: the owner's X-Control devices, this one and every one linked through sync, each a card built from
// what it says about itself and leading to its own page.

// ── Imports ──────────────────────────────────────────────────────────────────

import { Card, Cards, PageHeading } from "@x-tech-laboratories/x-app/web/react/layout";
import { Empty, Loaded } from "@x-tech-laboratories/x-app/web/react/states";

import { battery_text, device_summary, ReachBadge } from "./device_words.tsx";
import { reported_of, use_known_devices, type KnownDevice, type Reported } from "./known_devices.ts";

// ── Words ────────────────────────────────────────────────────────────────────

const words = {
  title: "Devices",
  subtitle: "This device and the others running X-Control that you linked.",
  alone: "No other devices yet",
  link: "Link one in Settings, under Sync",
  elsewhere: "No devices to show from here",
  elsewhere_hint: "This window works on a daemon elsewhere. Open X-Control on that device to see its devices.",
};

// ── Page ─────────────────────────────────────────────────────────────────────

function DeviceCard({ device, reported }: { device: KnownDevice; reported: Reported }) {
  const battery = battery_text(reported.get("battery"));
  return <Card title={device.name} subtitle={device_summary(device, battery ? `Battery ${battery}` : null)} href={`#/devices/${device.id}`} badge={<ReachBadge device={device} />} />;
}

export function DevicesView() {
  const resource = use_known_devices();
  return (
    <>
      <PageHeading title={words.title} subtitle={words.subtitle} />
      <Loaded resource={resource}>
        {({ devices, rows }) =>
          devices.length === 0 ? (
            <Empty title={words.elsewhere} hint={words.elsewhere_hint} />
          ) : (
            <>
              <Cards>
                {devices.map((device) => (
                  <DeviceCard key={device.id} device={device} reported={reported_of(rows, device.id)} />
                ))}
              </Cards>
              {devices.length === 1 && <Empty title={words.alone} hint={<a href="#/settings">{words.link}</a>} />}
            </>
          )
        }
      </Loaded>
    </>
  );
}
