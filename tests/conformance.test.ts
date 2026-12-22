import { describe, expect, it } from "vitest";

import { conformance_findings, read_only_findings } from "@x-tech-laboratories/x-app/app/conformance";

import { app } from "../src/app.ts";

describe("the Application Standard", () => {
  it("finds nothing in the app's description", () => {
    expect(conformance_findings(app)).toEqual([]);
  });

  it("changes nothing in a call named as a read", async () => {
    expect(await read_only_findings(app)).toEqual([]);
  });
});
