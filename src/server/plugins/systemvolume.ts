// System volume: this device's speakers as its status for the owner's other X-Control devices, which may turn them up,
// mute them or pick the one sound plays on.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_plugin } from "@x-tech-laboratories/x-app/plugins";

import { systemvolume_manifest } from "../../shared/plugins/manifests.ts";
import type { AudioSink } from "../system/services.ts";
import { sink_key, type SinkStatus } from "../../shared/device_status/features.ts";
import type { ControlPluginApi } from "./api.ts";
import { text_arg } from "./helpers.ts";

// ── Plugin ───────────────────────────────────────────────────────────────────

export const systemvolume_plugin = define_plugin<ControlPluginApi>({
  ...systemvolume_manifest,
  start(context) {
    const { volume } = context.services.system;

    const known_sink = async (args: Record<string, unknown>): Promise<AudioSink> => {
      const name = text_arg(args, "sink");
      const sink = (await volume.list_sinks()).find((each) => each.name === name);
      if (!sink) throw new Error(`This computer has no speaker ${name}.`);
      return sink;
    };
    context.provide("device_feature", "systemvolume", {
      async state() {
        const sinks = await volume.list_sinks();
        return Object.fromEntries(sinks.map((sink) => [`${sink_key}${sink.name}`, { description: sink.description, volume: sink.volume, max_volume: sink.max_volume, muted: sink.muted, is_default: sink.is_default } satisfies SinkStatus]));
      },
      commands: {
        speaker_set_volume: async (args) => {
          const sink = await known_sink(args);
          const level = args.volume;
          if (typeof level !== "number" || !Number.isFinite(level)) throw new Error("volume is needed, as a number.");
          const set = Math.round(Math.min(sink.max_volume, Math.max(0, level)));
          await volume.set_volume(sink.name, set);
          return { volume: set };
        },
        speaker_set_muted: async (args) => {
          const sink = await known_sink(args);
          await volume.set_muted(sink.name, args.muted === true);
          return { muted: args.muted === true };
        },
        speaker_make_default: async (args) => {
          const sink = await known_sink(args);
          await volume.make_default(sink.name);
          return { default: sink.name };
        },
      },
    });
  },
});
