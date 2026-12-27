// A device's readings in words, drawn from the rows it writes once a minute: its processor and memory, disks, network,
// temperatures and session, and the services it lets others start and stop.

// ── Imports ──────────────────────────────────────────────────────────────────

import { age, duration, size } from "@x-tech-laboratories/x-app/web/format";
import { Switch } from "@x-tech-laboratories/x-app/web/react/controls";
import { SettingRow, type Fact } from "@x-tech-laboratories/x-app/web/react/layout";

import { card_key, disk_key, gpu_key, sensor_key, unit_key, type DiskStatus, type DiskTrafficStatus, type FeatureCommandName, type GpuStatus, type MemoryStatus, type NetworkCardStatus, type ProcessorStatus, type SensorStatus, type UnitStatus, type WifiStatus } from "../../shared/device_status/features.ts";
import { named_values } from "./DeviceMedia.tsx";

// ── Words ────────────────────────────────────────────────────────────────────

type Values = Map<string, unknown> | undefined;

const words = {
  processor: "Processor",
  memory: "Memory",
  swap: "Swap",
  started: "Started",
  update: "Update",
  restart_needed: "Waits for a restart",
  disk_traffic: "Reading and writing",
  address: "Address",
  wifi: "Wi-Fi",
  user: "Signed in",
  idle: "Idle for",
  in_use: "In use now",
  nothing: "Neither camera, microphone nor speakers",
};

const share = (value: number | null): string => (value === null ? "—" : `${value}%`);
// A rate the device has not read twice yet is not known.
const rate = (kb: number | null): string => (kb === null ? "—" : `${size(kb * 1000)}/s`);

// ── Readings ─────────────────────────────────────────────────────────────────

export function load_facts(values: Values): Fact[] {
  const processor = values?.get("processor") as ProcessorStatus | undefined;
  const memory = values?.get("memory") as MemoryStatus | undefined;
  const started = values?.get("started");
  const facts: Fact[] = [];
  if (processor) facts.push([words.processor, `${processor.busy}% of ${processor.cores} cores, load ${processor.load}`]);
  if (memory) facts.push([words.memory, `${share(memory.used)} of ${memory.total_gib} GiB`]);
  if (memory && memory.swap_used !== null) facts.push([words.swap, share(memory.swap_used)]);
  for (const [id, gpu] of named_values<GpuStatus>(values, gpu_key)) facts.push([`Graphics ${gpu.name || id}`, `${share(gpu.busy)}, memory ${share(gpu.memory_used)}`]);
  if (typeof started === "number") facts.push([words.started, age(started / 1000)]);
  if (values?.get("restart_needed") === true) facts.push([words.update, words.restart_needed]);
  return facts;
}

export function disk_facts(values: Values): Fact[] {
  const traffic = values?.get("traffic") as DiskTrafficStatus | undefined;
  return [
    ...named_values<DiskStatus>(values, disk_key).map(([mount, disk]): Fact => [mount, `${share(disk.used)} used, ${disk.free_gib} of ${disk.total_gib} GiB free`]),
    ...(traffic ? [[words.disk_traffic, `${rate(traffic.read_kb)}, ${rate(traffic.written_kb)}`] as Fact] : []),
  ];
}

export function network_facts(values: Values): Fact[] {
  const address = values?.get("address");
  const wifi = values?.get("wifi") as WifiStatus | undefined;
  return [
    ...(typeof address === "string" ? [[words.address, address] as Fact] : []),
    ...(wifi?.network ? [[words.wifi, `${wifi.network}${wifi.signal_dbm === null ? "" : `, ${wifi.signal_dbm} dBm`}`] as Fact] : []),
    ...named_values<NetworkCardStatus>(values, card_key).map(([name, card]): Fact => [name, `${rate(card.download_kb)} down, ${rate(card.upload_kb)} up`]),
  ];
}

export function temperature_facts(values: Values): Fact[] {
  return named_values<SensorStatus>(values, sensor_key).map(([, sensor]): Fact => [sensor.label, `${sensor.celsius} °C`]);
}

export function session_facts(values: Values): Fact[] {
  if (!values?.has("camera")) return [];
  const user = values.get("user");
  const idle = values.get("idle_since");
  const used = ["camera", "microphone", "speakers"].filter((name) => values.get(name) === true).join(", ");
  return [
    ...(typeof user === "string" && user ? [[words.user, user] as Fact] : []),
    ...(typeof idle === "number" ? [[words.idle, duration((Date.now() - idle) / 1000)] as Fact] : []),
    [words.in_use, used ? used.charAt(0).toUpperCase() + used.slice(1) : words.nothing],
  ];
}

// ── Services ─────────────────────────────────────────────────────────────────

export function units_of(values: Values): [string, UnitStatus][] {
  return named_values<UnitStatus>(values, unit_key);
}

// Each service with its state, and a switch where the device lets this one start and stop it.
export function DeviceServices({ values, offered, ask }: { values: Values; offered: ReadonlySet<FeatureCommandName>; ask: (name: FeatureCommandName, args: Record<string, unknown>) => Promise<void> }) {
  return (
    <>
      {units_of(values).map(([id, unit]) => (
        <SettingRow key={id} label={unit.unit} hint={unit.user ? `${unit.state}, the user's own` : unit.state}>
          {offered.has("service_set_running") ? <Switch label={unit.unit} checked={unit.running} on_change={(running) => void ask("service_set_running", { service: id, running })} /> : null}
        </SettingRow>
      ))}
    </>
  );
}
