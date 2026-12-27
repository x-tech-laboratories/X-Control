import { describe, expect, it } from "vitest";

import { conformance_findings, item_findings, read_only_findings } from "@x-tech-laboratories/x-app/app/conformance";

import { app, type ControlStoreMethods } from "../src/app.ts";
import { control_pages } from "../src/web/pages.tsx";

const seed = (calls: unknown): void => {
  const store = calls as ControlStoreMethods;
  store.save_command({ name: "Lock screen", command: "loginctl lock-session" });
};

describe("the Application Standard", () => {
  it("finds nothing in the app's description", () => {
    expect(conformance_findings(app, control_pages)).toEqual([]);
  });

  it("changes nothing in a call named as a read", async () => {
    expect(await read_only_findings(app, { seed })).toEqual([]);
  });

  it("answers the standard item calls in shape", async () => {
    expect(await item_findings(app, { seed })).toEqual([]);
  });
});
