import { describe, expect, test } from "vitest";

import { in_kb, names_in, percent, rate_tracker } from "../src/server/plugins/helpers.ts";
import { is_virtual, main_address } from "../src/server/plugins/network.ts";
import { idle_since } from "../src/server/plugins/session.ts";

describe("readings", () => {
  test("works out rates between readings of a counter", () => {
    const rate = rate_tracker();
    expect(rate("eth0", 1000, 0)).toBeNull();
    expect(rate("eth0", 3000, 2000)).toBe(1000);
    // A counter that starts again gives no rate.
    expect(rate("eth0", 10, 3000)).toBeNull();
    expect(in_kb(1499)).toBe(1);
    expect(in_kb(null)).toBeNull();
  });

  test("gives whole percentages, and none of nothing", () => {
    expect(percent(1, 3)).toBe(33);
    expect(percent(0, 0)).toBeNull();
  });

  test("picks the address others reach this computer at, never a container's", () => {
    expect(is_virtual("docker0")).toBe(true);
    expect(is_virtual("enp3s0")).toBe(false);
    expect(main_address([{ name: "docker0", is_up: true, addresses: ["172.17.0.1"], received_bytes: 0, sent_bytes: 0 }, { name: "eth0", is_up: true, addresses: ["fe80::1", "10.0.0.5"], received_bytes: 0, sent_bytes: 0 }])).toBe("10.0.0.5");
    expect(main_address([])).toBeNull();
  });

  test("says since when a session is idle, the same answer while it stays idle", () => {
    expect(idle_since(null, 10, 100_000)).toBeNull();
    expect(idle_since(null, null, 100_000)).toBeNull();
    expect(idle_since(null, 90, 100_000)).toBe(10_000);
    expect(idle_since(10_000, 151, 160_000)).toBe(10_000);
    expect(idle_since(10_000, 70, 200_000)).toBe(130_000);
  });

  test("splits the names a user typed", () => {
    expect(names_in("nginx.service, sshd.service nginx.service")).toEqual(["nginx.service", "sshd.service"]);
    expect(names_in(undefined)).toEqual([]);
  });
});
