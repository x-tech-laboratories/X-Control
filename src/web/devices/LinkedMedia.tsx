// A linked X-Control device's media players and speakers, drawn from the rows it writes about them, with the media
// commands it offers: play, pause, skip and seek a player, set a player's or a speaker's volume, mute or pick a speaker.

// ── Imports ──────────────────────────────────────────────────────────────────

import { useEffect, useState } from "react";
import { Badge } from "@x-tech-laboratories/x-app/web/react/badges";
import { Icon, MuteIcon, NextIcon, PauseIcon, PlayIcon, PreviousIcon, VolumeHighIcon } from "@x-tech-laboratories/x-app/web/react/icons";
import { VolumeButton } from "@x-tech-laboratories/x-app/web/react/volume";

import { player_key, position_now, sink_key, type FeatureCommandName, type PlayerStatus, type SinkStatus } from "../../shared/device_status/features.ts";

// ── Words ────────────────────────────────────────────────────────────────────

const seek_step_ms = 10_000;

const words = {
  back: "−10 s",
  forward: "+10 s",
  use_speaker: "Use this speaker",
  in_use: "In use",
};

// A time in minutes and seconds, such as 3:05.
export function clock_text(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

// The values under one prefix, by the name after it, such as each player by its name.
export function named_values<Value>(values: Map<string, unknown> | undefined, prefix: string): [string, Value][] {
  return [...(values ?? new Map<string, unknown>()).entries()]
    .filter(([key, value]) => key.startsWith(prefix) && value !== null && typeof value === "object")
    .map(([key, value]) => [key.slice(prefix.length), value as Value] as [string, Value])
    .sort(([first], [second]) => first.localeCompare(second));
}

// The time now, every second while something plays, so a playing position moves on the page.
function use_clock(running: boolean): number {
  const [now, set_now] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(() => set_now(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return running ? now : Date.now();
}

type Ask = (name: FeatureCommandName, args: Record<string, unknown>) => void;

// ── Players ──────────────────────────────────────────────────────────────────

function Player({ name, player, offered, ask, now }: { name: string; player: PlayerStatus; offered: ReadonlySet<FeatureCommandName>; ask: Ask; now: number }) {
  const position = Math.min(player.length || Infinity, position_now(player.position, now));
  const seek = (by: number) => ask("media_set_position", { player: name, position: Math.max(0, Math.round(position + by)) });
  return (
    <div className="media-player">
      <div className="linked-media-head">
        <strong>{player.title || name}</strong>
        {player.artist && <span className="muted">{player.artist}</span>}
        {player.length > 0 && <span className="muted">{`${clock_text(position)} / ${clock_text(player.length)}`}</span>}
      </div>
      <div className="media-controls" role="group" aria-label={`${name} controls`}>
        {offered.has("media_previous") && player.can_go_previous && (
          <button type="button" aria-label="Previous" onClick={() => ask("media_previous", { player: name })}>
            <Icon icon={PreviousIcon} />
          </button>
        )}
        {offered.has("media_play_pause") && (
          <button type="button" aria-label={player.is_playing ? "Pause" : "Play"} onClick={() => ask("media_play_pause", { player: name })}>
            <Icon icon={player.is_playing ? PauseIcon : PlayIcon} />
          </button>
        )}
        {offered.has("media_next") && player.can_go_next && (
          <button type="button" aria-label="Next" onClick={() => ask("media_next", { player: name })}>
            <Icon icon={NextIcon} />
          </button>
        )}
        {offered.has("media_set_position") && player.can_seek && (
          <>
            <button type="button" aria-label="Back 10 seconds" onClick={() => seek(-seek_step_ms)}>{words.back}</button>
            <button type="button" aria-label="Forward 10 seconds" onClick={() => seek(seek_step_ms)}>{words.forward}</button>
          </>
        )}
        {offered.has("media_set_volume") && <VolumeButton volume={player.volume} label={`${name} volume`} on_change={(volume) => ask("media_set_volume", { player: name, volume })} />}
      </div>
    </div>
  );
}

export function LinkedPlayers({ values, offered, ask }: { values: Map<string, unknown> | undefined; offered: ReadonlySet<FeatureCommandName>; ask: Ask }) {
  const players = named_values<PlayerStatus>(values, player_key);
  const now = use_clock(players.some(([, player]) => player.is_playing));
  if (players.length === 0) return null;
  return (
    <div className="linked-media" role="group" aria-label="Media players">
      {players.map(([name, player]) => (
        <Player key={name} name={name} player={player} offered={offered} ask={ask} now={now} />
      ))}
    </div>
  );
}

// ── Speakers ─────────────────────────────────────────────────────────────────

export function LinkedSpeakers({ values, offered, ask }: { values: Map<string, unknown> | undefined; offered: ReadonlySet<FeatureCommandName>; ask: Ask }) {
  const sinks = named_values<SinkStatus>(values, sink_key);
  if (sinks.length === 0) return null;
  return (
    <div className="linked-media" role="group" aria-label="Speakers">
      {sinks.map(([name, sink]) => {
        const label = sink.description || name;
        const percent = sink.max_volume > 0 ? Math.round((sink.volume / sink.max_volume) * 100) : 0;
        return (
          <div key={name} className="media-player">
            <div className="linked-media-head">
              <strong>{label}</strong>
              {sink.is_default && <Badge tone="info">{words.in_use}</Badge>}
            </div>
            <div className="media-controls">
              {offered.has("speaker_set_muted") && (
                <button type="button" aria-label={sink.muted ? `Unmute ${label}` : `Mute ${label}`} aria-pressed={sink.muted} onClick={() => ask("speaker_set_muted", { sink: name, muted: !sink.muted })}>
                  <Icon icon={sink.muted ? MuteIcon : VolumeHighIcon} />
                </button>
              )}
              {offered.has("speaker_set_volume") && <VolumeButton volume={percent} label={`${label} volume`} on_change={(level) => ask("speaker_set_volume", { sink: name, volume: Math.round((level / 100) * sink.max_volume) })} />}
              {offered.has("speaker_make_default") && !sink.is_default && (
                <button type="button" onClick={() => ask("speaker_make_default", { sink: name })}>
                  {words.use_speaker}
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
