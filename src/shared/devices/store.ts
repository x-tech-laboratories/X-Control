// The tables an older X-Control kept its paired devices in. Nothing reads or writes them now; the feature stays so a
// database made before keeps its released migration steps, and what it holds.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_feature } from "@x-tech-laboratories/x-app/app/define";
import { migrations } from "./migrations/index.ts";

// ── Feature ──────────────────────────────────────────────────────────────────

export const devices_feature = define_feature({
  id: "devices",
  catalogue: false,
  migrations: migrations.map((migration) => migration.statements),
  tables: [],
  methods: {},
  api: {},
});
