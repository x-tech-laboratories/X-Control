// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { FileButton } from "../src/web/settings/sections.tsx";

afterEach(cleanup);

describe("FileButton", () => {
  test("opens a hidden picker that never takes focus, and hands over the picked file's text", async () => {
    const on_text = vi.fn();
    render(<FileButton label="Import" accept=".json" on_text={on_text} />);
    const picker = screen.getByLabelText<HTMLInputElement>("Import");
    expect(picker.type).toBe("file");
    expect(picker.hidden).toBe(true);
    expect(picker.closest("label")).toBeNull();
    const click = vi.spyOn(picker, "click");
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    expect(click).toHaveBeenCalled();
    fireEvent.change(picker, { target: { files: [new File(['{"commands":[]}'], "commands.json")] } });
    await vi.waitFor(() => expect(on_text).toHaveBeenCalledWith('{"commands":[]}'));
  });
});
