// Written by x-app-bundle-migrations from the migration folders beside it; run it again after drizzle-kit generate.

import type { DrizzleMigration } from "@x-tech-laboratories/x-app/drizzle";

export const migrations: DrizzleMigration[] = [
  {
    "name": "20261225171000_start",
    "statements": [
      "CREATE TABLE `device_status` (\n\t`device` text NOT NULL,\n\t`plugin` text NOT NULL,\n\t`key` text NOT NULL,\n\t`scope` text DEFAULT '' NOT NULL,\n\t`value` text NOT NULL,\n\t`changed_at` integer NOT NULL,\n\tCONSTRAINT `device_status_pk` PRIMARY KEY(`device`, `plugin`, `key`)\n);"
    ]
  }
];
