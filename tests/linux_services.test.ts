// The Linux desktop's services with every program pretend: run_program is replaced, so each test sees the exact command
// lines and nothing on the computer running the tests is asked or changed.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const ran = vi.hoisted(() => ({ lines: [] as string[], answers: {} as Record<string, string>, stdin: null as string | null }));

vi.mock("@x-tech-laboratories/x-app/agent/programs", async (actual) => ({
  ...(await actual<object>()),
  run_program: async (argv: string[], options: { stdin?: string | null; signal?: AbortSignal } = {}) => {
    const line = argv.join(" ");
    ran.lines.push(line);
    ran.stdin = options.stdin ?? null;
    // Holding the computer awake lasts until it is let go.
    if (argv[0] === "systemd-inhibit") await new Promise((done) => options.signal?.addEventListener("abort", done));
    const known = Object.keys(ran.answers).find((start) => line.startsWith(start));
    return known === undefined ? { exit_code: 0, stdout: "", stderr: "" } : { exit_code: 0, stdout: ran.answers[known], stderr: "" };
  },
}));

const { linux_services } = await import("../src/server/system/linux.ts");

beforeEach(() => {
  ran.lines.length = 0;
  ran.answers = {};
  vi.stubEnv("WAYLAND_DISPLAY", "");
  vi.stubEnv("XDG_SESSION_ID", "7");
});
afterEach(() => vi.unstubAllEnvs());

describe("what each service runs", () => {
  test("the clipboard, by the session's own programs", async () => {
    ran.answers = { "xclip -selection clipboard -o": "copied" };
    const x11 = linux_services();
    expect(await x11.clipboard.read()).toBe("copied");
    await x11.clipboard.write("text");
    expect(ran.stdin).toBe("text");
    vi.stubEnv("WAYLAND_DISPLAY", "wayland-0");
    await linux_services().clipboard.write("text");
    expect(ran.lines).toEqual(["xclip -selection clipboard -o", "xclip -selection clipboard -i", "wl-copy"]);
    ran.answers = { "wl-paste --no-newline --type text": "typed", "wl-paste --list-types": "text/plain\nx-kde-passwordManagerHint\n" };
    expect(await linux_services().clipboard.read()).toBe("typed");
    expect(await linux_services().clipboard.is_secret?.()).toBe(true);
    ran.answers = { "wl-paste --list-types": "text/plain\n" };
    expect(await linux_services().clipboard.is_secret?.()).toBe(false);
  });

  test("media players and speakers", async () => {
    ran.answers = {
      "playerctl --list-all": "music\n",
      "playerctl -p music metadata": "Paused\tSong\tArtist\tAlbum\t1000000\t2000000\t0.4\n",
      "pactl --format=json list sinks": JSON.stringify([{ name: "out", description: "Speakers", mute: true, volume: { left: { value: 100 } } }]),
      "pactl get-default-sink": "out\n",
    };
    const { media, volume } = linux_services();
    expect(await media.list_players()).toEqual([expect.objectContaining({ name: "music", title: "Song", is_playing: false, volume: 40 })]);
    expect(await volume.list_sinks()).toEqual([expect.objectContaining({ name: "out", muted: true, is_default: true })]);
    ran.lines.length = 0;
    await media.act("music", "PlayPause");
    await media.set_volume("music", 150);
    await media.set_position("music", 90_000);
    await volume.set_volume("out", 20_000.4);
    await volume.set_muted("out", false);
    await volume.make_default("out");
    expect(ran.lines).toEqual(["playerctl -p music play-pause", "playerctl -p music volume 1", "playerctl -p music position 90", "pactl set-sink-volume out 20000", "pactl set-sink-mute out 0", "pactl set-default-sink out"]);
  });

  test("typing goes to the session's own program, with text that looks like an option kept as text", async () => {
    await linux_services().input.type("-x hello");
    vi.stubEnv("WAYLAND_DISPLAY", "wayland-0");
    await linux_services().input.type("-x hello");
    expect(ran.lines).toEqual(["xdotool type --clearmodifiers -- -x hello", "ydotool type -- -x hello"]);
  });

  test("the session, power and services", async () => {
    ran.answers = { "loginctl show-session": "yes\n", "powerprofilesctl list": "* balanced:\n  power-saver:\n", "brightnessctl -m": "x,backlight,5,50%,10\n", "systemctl --user is-active": "active\n" };
    const { session, power, units } = linux_services();
    expect(await session.is_locked()).toBe(true);
    expect(await power.profiles()).toEqual({ active: "balanced", available: ["balanced", "power-saver"] });
    expect(await power.brightness()).toBe(50);
    expect(await units.state("a.service", true)).toBe("active");
    expect(await units.state("b.service", false)).toBe("unknown");
    ran.lines.length = 0;
    await session.lock();
    await power.act("suspend");
    await power.set_profile("power-saver");
    await power.set_brightness(0);
    await units.set_running("b.service", false, true);
    await units.set_running("a.service", true, false);
    await power.keep_awake(true);
    expect(power.is_kept_awake()).toBe(true);
    await power.keep_awake(false);
    expect(power.is_kept_awake()).toBe(false);
    expect(ran.lines.slice(0, 6)).toEqual(["loginctl lock-session", "systemctl suspend", "powerprofilesctl set power-saver", "brightnessctl set 1%", "systemctl start b.service", "systemctl --user stop a.service"]);
    expect(ran.lines[6]).toMatch(/^systemd-inhibit /);
  });

  test("the user's own command line, a link and the ring", async () => {
    ran.answers = { "sh -c": "done\n" };
    const system = linux_services();
    expect(await system.run_shell("echo done")).toEqual({ exit_code: 0, output: "done" });
    await system.open("https://example.org/");
    await system.ring();
    expect(ran.lines).toEqual(["sh -c echo done", "xdg-open https://example.org/", expect.stringMatching(/^canberra-gtk-play /)]);
  });
});

describe("readings of the computer the tests run on", () => {
  test("each has its shape, from the kernel's own files", async () => {
    ran.answers = { "pactl --format=json list source-outputs": '[{"corked":false}]', "loginctl show-session": "IdleHint=no\nIdleSinceHint=0\n" };
    const { readings } = linux_services();
    const cpu = await readings.cpu();
    expect(cpu.cores).toBeGreaterThan(0);
    expect(cpu.busy).toBeLessThanOrEqual(100);
    expect((await readings.memory()).total_bytes).toBeGreaterThan(0);
    expect((await readings.disks()).every((disk) => disk.total_bytes >= disk.free_bytes)).toBe(true);
    expect((await readings.interfaces()).some((card) => card.name === "lo")).toBe(false);
    expect(await readings.uptime()).toBeGreaterThan(0);
    expect(await readings.devices_in_use()).toMatchObject({ microphone: true, speakers: false });
    expect(await readings.idle_seconds()).toBe(0);
    for (const list of [await readings.temperatures(), await readings.gpus(), await readings.disk_counters()]) expect(Array.isArray(list)).toBe(true);
  });
});
