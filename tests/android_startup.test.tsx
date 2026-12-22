// @vitest-environment jsdom
import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import "@x-tech-laboratories/x-app/web/react/test_stubs";
import { render_app } from "@x-tech-laboratories/x-app/app/web/app_page";

import { control_pages } from "../src/web/pages.tsx";
import { forget_page_plugins } from "../src/web/plugins.tsx";

// ── Setup ────────────────────────────────────────────────────────────────────

let root: HTMLDivElement;

beforeEach(() => {
  forget_page_plugins();
  localStorage.clear();
  root = document.createElement("div");
  root.id = "app";
  document.body.appendChild(root);
});

afterEach(() => {
  cleanup();
  root.remove();
  delete (window as { Capacitor?: unknown }).Capacitor;
  vi.unstubAllGlobals();
  location.hash = "";
});

// ── Android startup ──────────────────────────────────────────────────────────

describe("Android startup", () => {
  test("phone_notifications resolves without hitting Capacitor's plugin proxy .then trap", async () => {
    const notifications = await control_pages.phone_notifications!();
    expect("then" in notifications).toBe(false);
    expect(typeof notifications.checkPermissions).toBe("function");
    expect(typeof notifications.schedule).toBe("function");
    expect(typeof notifications.addListener).toBe("function");
  });

  test("render_app shows the first-connection screen on Android", async () => {
    (window as { Capacitor?: unknown }).Capacitor = { getPlatform: () => "android" };
    vi.stubGlobal("Notification", { permission: "granted", requestPermission: async () => "granted" });
    const console_error = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      await render_app(control_pages, root);
      await waitFor(() => expect(screen.getByText("Connect to X-Control")).toBeTruthy());
    } finally {
      console_error.mockRestore();
    }
  });
});
