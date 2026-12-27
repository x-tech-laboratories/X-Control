// X-App's test preset, with X-Control's coverage floor, which only rises.

import { defineConfig, mergeConfig } from "vitest/config";
import { vitest_config } from "@x-tech-laboratories/x-app/config/vitest";

export default mergeConfig(
  vitest_config(),
  defineConfig({
    test: {
      coverage: {
        thresholds: {
          lines: 87,
          statements: 83,
          functions: 79,
          branches: 72,
        },
      },
    },
  }),
);
