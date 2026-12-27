// Session: who is signed in, since when the session has been idle, and whether the camera, microphone or speakers are
// in use, as this computer's status for the owner's other X-Control devices.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { session_manifest } from "../../shared/plugins/manifests.ts";
import type { ControlPluginApi } from "./api.ts";

// ── Idle ─────────────────────────────────────────────────────────────────────

// A session untouched for less than this is in use, in seconds.
const idle_after = 60;
const idle_slack_ms = 5000;

// Since when the session has been idle, in milliseconds, or null while in use; the last answer is kept while it still fits.
export function idle_since(last: number | null, seconds: number | null, now: number): number | null {
  if (seconds === null || seconds < idle_after) return null;
  const since = now - seconds * 1000;
  return last !== null && Math.abs(since - last) <= idle_slack_ms ? last : since;
}

// ── Plugin ───────────────────────────────────────────────────────────────────

export const session_plugin = define_plugin<ControlPluginApi>({
  ...session_manifest,
  start(context) {
    const { readings } = context.services.system;
    let idle: number | null = null;
    context.provide("device_feature", "session", {
      async state() {
        const [in_use, seconds] = await Promise.all([readings.devices_in_use(), readings.idle_seconds()]);
        idle = idle_since(idle, seconds, Date.now());
        return { user: readings.user(), idle_since: idle, camera: in_use.camera, microphone: in_use.microphone, speakers: in_use.speakers };
      },
    });
  },
});
