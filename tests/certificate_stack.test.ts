// The desktop daemon makes this device's KDE Connect certificate on @peculiar/x509 and starts.

import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, test } from "vitest";

const folders: string[] = [];
afterEach(() => folders.splice(0).forEach((folder) => rmSync(folder, { recursive: true, force: true })));

describe("this device's KDE Connect certificate", () => {
  test("the desktop daemon starts and makes its certificate", async () => {
    const folder = mkdtempSync(join(tmpdir(), "x-control-daemon-"));
    folders.push(folder);
    const home = join(folder, "home");
    mkdirSync(home);
    const entry = fileURLToPath(new URL("../src/daemon/main.ts", import.meta.url));
    // A dev profile keeps it off KDE Connect's usual ports and discovery.
    const env = { PATH: process.env.PATH, HOME: home, XDG_CONFIG_HOME: home, XDG_DATA_HOME: home, XDG_STATE_HOME: home, XDG_CACHE_HOME: home, XDG_RUNTIME_DIR: folder, X_CONTROL_DEV: "1", X_CONTROL_DB: join(folder, "x-control.db"), X_CONTROL_SOCKET: join(folder, "d.sock") };
    const daemon = spawn(process.execPath, [entry], { env, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    const started = await new Promise<boolean>((resolve) => {
      const read = (chunk: Buffer) => {
        output += chunk.toString();
        if (output.includes("x-control daemon on")) resolve(true);
      };
      daemon.stdout.on("data", read);
      daemon.stderr.on("data", read);
      daemon.once("exit", () => resolve(false));
      setTimeout(() => resolve(false), 15_000);
    });
    if (daemon.exitCode === null && daemon.signalCode === null) {
      const stopped = new Promise((resolve) => daemon.once("exit", resolve));
      daemon.kill("SIGKILL");
      await stopped;
    }
    expect(output).not.toContain("Cannot get schema");
    expect(started, output).toBe(true);
  }, 30_000);
});
