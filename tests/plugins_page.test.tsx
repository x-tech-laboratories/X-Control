// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import "@x-tech-laboratories/x-app/web/react/test_stubs";
import type { PageApi } from "@x-tech-laboratories/x-app/app/protocol";
import { AppView } from "@x-tech-laboratories/x-app/app/web/app_page";
import { start_page_plugins } from "@x-tech-laboratories/x-app/app/web/folder_plugins";
import { page } from "@x-tech-laboratories/x-app/app/web/page";

import { set_page_api } from "../src/web/api.ts";
import { control_pages } from "../src/web/pages.tsx";
import { forget_page_plugins, page_plugin_host } from "../src/web/plugins.tsx";

// ── Setup ────────────────────────────────────────────────────────────────────

let calls: Record<string, ReturnType<typeof vi.fn>>;

function use_page(): void {
  calls = {
    get_settings: vi.fn(async () => ({ plugins: {} })),
    set_setting: vi.fn(async () => undefined),
    list_added_plugins: vi.fn(async () => []),
  };
  const table = calls as unknown as NonNullable<PageApi["tables"]>[string];
  set_page_api({ host: "desktop", calls: calls as unknown as PageApi["calls"], tables: { plugin_installs: table }, device: null, backups: null, on_change: () => () => {} });
}

beforeEach(() => forget_page_plugins());
afterEach(() => {
  cleanup();
  location.hash = "";
});

// ── Plugins ──────────────────────────────────────────────────────────────────

describe("the Plugins section of Settings", () => {
  test("groups the plugins by what they do and saves a plugin's setting from its dialog", async () => {
    use_page();
    await act(async () => void (await start_page_plugins(page_plugin_host(), page())));
    location.hash = "#/plugins";
    render(<AppView pages={control_pages} />);

    fireEvent.click(await screen.findByText("Network", { selector: "strong" }));
    expect(screen.getByRole("heading", { level: 1, name: "Settings" })).toBeTruthy();
    expect(within(screen.getByRole("navigation", { name: "Main" })).queryByText("Plugins")).toBeNull();
    const dialog = screen.getByRole("dialog", { name: "Network" });
    fireEvent.click(within(dialog).getByRole("switch", { name: /Virtual network cards/ }));
    await waitFor(() => expect(calls.set_setting).toHaveBeenCalledWith("plugins", expect.objectContaining({ network: expect.objectContaining({ settings: expect.objectContaining({ virtual_interfaces: true }) }) })));

    for (const kind of ["Status", "Control", "Communication", "Sharing"]) expect(screen.getAllByText(kind).length).toBeGreaterThan(0);
  });
});
