// This device's KDE Connect certificate is made beside X-App's peer certificate, both on one copy of @peculiar/x509.

import { spawn } from "node:child_process";
import { X509Certificate } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, test } from "vitest";

import { common_name_of, make_certificate } from "../src/server/kdeconnect/identity.ts";

const folders: string[] = [];
afterEach(() => folders.splice(0).forEach((folder) => rmSync(folder, { recursive: true, force: true })));

const device_id = "a".repeat(32);

describe("this device's certificate beside X-App's peer certificate", () => {
  test("both are made, whichever comes first", async () => {
    const { make_peer_certificate } = await import("@x-tech-laboratories/x-app/peer_certificate");
    expect(common_name_of((await make_certificate(device_id)).certificate)).toBe(device_id);
    expect(new X509Certificate((await make_peer_certificate("x-test on this computer", [])).cert).subject).toContain("x-test on this computer");
    expect(common_name_of((await make_certificate(device_id)).certificate)).toBe(device_id);
  });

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
