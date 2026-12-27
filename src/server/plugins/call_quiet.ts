// This computer kept quiet while a phone rings or a call is under way: its players paused and its speakers turned down,
// then put back as they were once the call ends, unless the user changed them in between.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { SystemServices } from "../system/services.ts";

// ── Quiet ────────────────────────────────────────────────────────────────────

export interface Quiet {
  pause: boolean;
  lower: boolean;
}

// How loud lowered speakers are, as a share of full volume.
export const lowered_share = 0.15;

export interface CallQuiet {
  // Brings the computer in line with what is wanted now; neither puts everything back.
  apply(wanted: Quiet): Promise<void>;
}

export function create_call_quiet(system: Pick<SystemServices, "volume" | "media">): CallQuiet {
  // The speaker lowered, as it was before and as it was set.
  let lowered: { sink: string; volume: number; set_volume: number } | null = null;
  // The players paused here; null while none are kept paused.
  let paused: string[] | null = null;

  async function pause(): Promise<void> {
    paused = [];
    for (const player of await system.media.list_players().catch(() => [])) {
      if (!player.is_playing) continue;
      await system.media.act(player.name, "Pause").then(() => paused?.push(player.name), () => undefined);
    }
  }

  async function play_again(): Promise<void> {
    const names = paused ?? [];
    paused = null;
    if (names.length === 0) return;
    const playing = new Map((await system.media.list_players().catch(() => [])).map((player) => [player.name, player.is_playing]));
    // Only players still paused are played again; one the user started or closed is left alone.
    for (const name of names) if (playing.get(name) === false) await system.media.act(name, "Play").catch(() => undefined);
  }

  async function lower(): Promise<void> {
    const sinks = await system.volume.list_sinks().catch(() => []);
    const sink = sinks.find((entry) => entry.is_default) ?? sinks[0];
    if (!sink) return;
    const set_volume = Math.min(sink.volume, Math.round(sink.max_volume * lowered_share));
    await system.volume.set_volume(sink.name, set_volume).then(() => (lowered = { sink: sink.name, volume: sink.volume, set_volume }), () => undefined);
  }

  async function raise(): Promise<void> {
    const was = lowered;
    lowered = null;
    if (!was) return;
    const sink = (await system.volume.list_sinks().catch(() => [])).find((entry) => entry.name === was.sink);
    if (sink?.volume === was.set_volume) await system.volume.set_volume(sink.name, was.volume).catch(() => undefined);
  }

  // One change at a time, in the order asked.
  let running: Promise<void> = Promise.resolve();
  return {
    apply(wanted) {
      running = running.then(async () => {
        if (wanted.pause && paused === null) await pause();
        if (!wanted.pause && paused !== null) await play_again();
        if (wanted.lower && lowered === null) await lower();
        if (!wanted.lower && lowered !== null) await raise();
      });
      return running;
    },
  };
}
