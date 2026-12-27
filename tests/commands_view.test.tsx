// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import "@x-tech-laboratories/x-app/web/react/test_stubs";
import type { PageApi } from "@x-tech-laboratories/x-app/app/protocol";
import { Dialogs } from "@x-tech-laboratories/x-app/web/react/dialog";

import { set_page_api } from "../src/web/api.ts";
import { CommandsView } from "../src/web/commands/CommandsView.tsx";

// ── Setup ────────────────────────────────────────────────────────────────────

let calls: Record<string, ReturnType<typeof vi.fn>>;

function use_commands(): void {
  calls = {
    list_commands: vi.fn(async () => [{ id: "c1", name: "Lock", command: "loginctl lock-session", position: 0 }]),
    save_command: vi.fn(async () => "c2"),
  };
  set_page_api({ host: "desktop", calls: calls as unknown as PageApi["calls"], device: null, backups: null, on_change: () => () => {} });
}

afterEach(cleanup);

// ── Page ─────────────────────────────────────────────────────────────────────

describe("the Commands page", () => {
  test("lists the commands and asks before removing one", async () => {
    use_commands();
    render(
      <>
        <CommandsView />
        <Dialogs />
      </>,
    );
    expect(await screen.findByText("loginctl lock-session")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete Lock" }));
    expect(await screen.findByText("Remove Lock?")).toBeTruthy();
  });

  test("adds a command through the spec dialog", async () => {
    use_commands();
    render(
      <>
        <CommandsView />
        <Dialogs />
      </>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Add a command" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Sleep" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Command" }), { target: { value: "systemctl suspend" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(calls.save_command).toHaveBeenCalledWith({ id: undefined, name: "Sleep", command: "systemctl suspend" });
  });
});
