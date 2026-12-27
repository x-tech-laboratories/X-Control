// What Android's share sheet handed to X-Control, waiting for the device it goes to: the text or link, and a button for
// each linked device that takes it. Nothing is sent before one is pressed, as any app or page can open this one.

// ── Imports ──────────────────────────────────────────────────────────────────

import { useState } from "react";
import { PageHeading, SettingRow } from "@x-tech-laboratories/x-app/web/react/layout";
import { Empty, Loaded } from "@x-tech-laboratories/x-app/web/react/states";

import type { FeatureCommandName } from "../../shared/device_status/features.ts";
import { succeeds } from "../api.ts";
import { device_summary } from "./device_words.tsx";
import { offered_by, reported_of, run_on, use_known_devices, type KnownDevice } from "./known_devices.ts";

// ── Words ────────────────────────────────────────────────────────────────────

const words = {
  title: "Send to a device",
  nothing: "Nothing to send",
  nothing_hint: "Choose X-Control in another app's share menu to send its text or link from here.",
  no_device: "No device takes it",
  no_device_hint: "Link another device under Sync in Settings, with its Share plugin on and Share links and files granted to this one.",
  send: "Send",
  sent: "Sent",
};

// ── Page ─────────────────────────────────────────────────────────────────────

const is_link = (text: string): boolean => /^https?:\/\/\S+$/i.test(text);

function TargetRow({ device, command, text }: { device: KnownDevice; command: FeatureCommandName; text: string }) {
  const [state, set_state] = useState<"ready" | "sending" | "sent">("ready");
  const send = async () => {
    set_state("sending");
    const sent = await succeeds(() => run_on(device, command, command === "share_link" ? { url: text } : { text }), `Sent to ${device.name}.`);
    set_state(sent ? "sent" : "ready");
  };
  return (
    <SettingRow label={device.name} hint={device_summary(device)}>
      <button type="button" className="accent solid" aria-label={`${words.send} to ${device.name}`} disabled={state !== "ready"} onClick={() => void send()}>
        {state === "sent" ? words.sent : words.send}
      </button>
    </SettingRow>
  );
}

export function SendPage({ text }: { text: string }) {
  const resource = use_known_devices();
  if (!text) return <Empty title={words.nothing} hint={words.nothing_hint} />;
  const command: FeatureCommandName = is_link(text) ? "share_link" : "share_text";
  return (
    <>
      <PageHeading title={words.title} />
      <p className="notice-text shared-text">{text}</p>
      <Loaded resource={resource}>
        {({ devices, rows, access }) => {
          const targets = devices.filter((device) => !device.is_this_device && offered_by(device, reported_of(rows, device.id), access.find((entry) => entry.device === device.id)).includes(command));
          if (targets.length === 0) return <Empty title={words.no_device} hint={words.no_device_hint} />;
          return targets.map((device) => <TargetRow key={device.id} device={device} command={command} text={text} />);
        }}
      </Loaded>
    </>
  );
}
