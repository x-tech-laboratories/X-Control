// Media players: this device's players as its status for the owner's other X-Control devices, which may play, pause,
// skip, seek and set their volume.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { mpris_manifest } from "../../shared/plugins/manifests.ts";
import type { MediaAction, MediaPlayer } from "../system/services.ts";
import { access_key, player_key, position_now, type PlayerPosition, type PlayerStatus } from "../../shared/device_status/features.ts";
import type { ControlPluginApi } from "./api.ts";
import { text_arg } from "./helpers.ts";

// ── Status ─────────────────────────────────────────────────────────────────

// How far a reading may stray from where the last position predicts before it is written again, in milliseconds.
const position_slack_ms = 2000;

// The last position kept while the reading still matches it, so a playing track's row is not rewritten as it plays.
export function steady_position(last: PlayerPosition | undefined, player: MediaPlayer, now: number): PlayerPosition {
  const rate = player.is_playing ? (player.rate ?? 1) : 0;
  if (last && last.rate === rate && Math.abs(position_now(last, now) - player.position) <= position_slack_ms) return last;
  return { at: now, ms: player.position, rate };
}

export function player_status(player: MediaPlayer, position: PlayerPosition): PlayerStatus {
  return { title: player.title, artist: player.artist, album: player.album, is_playing: player.is_playing, length: player.length, volume: player.volume, can_seek: player.can_seek, can_go_next: player.can_go_next, can_go_previous: player.can_go_previous, position };
}

function number_arg(args: Record<string, unknown>, key: string, lowest: number, highest: number): number {
  const value = args[key];
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`${key} is needed, as a number.`);
  return Math.round(Math.min(highest, Math.max(lowest, value)));
}

// ── Plugin ───────────────────────────────────────────────────────────────────

export const mpris_plugin = define_plugin<ControlPluginApi>({
  ...mpris_manifest,
  start(context) {
    const { media, notice_access, watch } = context.services.system;
    // Where the device tells of a change, as a phone does, the rows are written at once.
    for (const change of ["media", "notice_access"] as const) {
      const unwatch = watch?.(change, () => context.services.status_changed("mpris"));
      if (unwatch) context.on_stop(unwatch);
    }

    // Each player's last reported position, read once a minute and after each command.
    const positions = new Map<string, PlayerPosition>();
    const act = (action: MediaAction) => async (args: Record<string, unknown>) => {
      await media.act(text_arg(args, "player"), action);
      return { done: action };
    };
    context.provide("device_feature", "mpris", {
      async state() {
        const now = Date.now();
        const players = await media.list_players();
        const allowed = (await notice_access?.is_allowed()) ?? null;
        const values: Record<string, unknown> = allowed === null ? {} : { [access_key]: allowed };
        for (const player of players) {
          const position = steady_position(positions.get(player.name), player, now);
          positions.set(player.name, position);
          values[`${player_key}${player.name}`] = player_status(player, position);
        }
        for (const name of positions.keys()) if (!players.some((player) => player.name === name)) positions.delete(name);
        return values;
      },
      commands: {
        media_play: act("Play"),
        media_pause: act("Pause"),
        media_play_pause: act("PlayPause"),
        media_next: act("Next"),
        media_previous: act("Previous"),
        media_set_position: async (args) => {
          const position = number_arg(args, "position", 0, Number.MAX_SAFE_INTEGER);
          await media.set_position(text_arg(args, "player"), position);
          return { position };
        },
        media_set_volume: async (args) => {
          const volume = number_arg(args, "volume", 0, 100);
          await media.set_volume(text_arg(args, "player"), volume);
          return { volume };
        },
      },
    });
  },
});
