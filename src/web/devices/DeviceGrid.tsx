// Shared CardGrid wrapper and Edit / Done / Reset layout controls for This Device and paired device pages.

// ── Imports ──────────────────────────────────────────────────────────────────

import { useState, type ReactNode } from "react";
import { CardGrid, default_card_breakpoints, use_card_layout, type CardPlace, type CardSizing } from "@x-tech-laboratories/x-app/web/react/card_grid";

// ── Layout state ─────────────────────────────────────────────────────────────

// Keeps a device page's card layout in localStorage alongside its edit-mode toggle.
export function use_device_layout(storage_key: string) {
  const layout = use_card_layout(storage_key);
  const [editing, set_editing] = useState(false);
  return { ...layout, editing, toggle_editing: () => set_editing((on) => !on) };
}

const layout_labels = {
  edit: "Edit layout",
  reset: "Reset layout",
  done: "Done",
};

// Heading actions for entering layout edit mode and resetting cards back to their defaults.
export function LayoutControls({ editing, on_toggle, on_reset }: { editing: boolean; on_toggle: () => void; on_reset: () => void }) {
  if (!editing) {
    return (
      <button type="button" onClick={on_toggle}>
        {layout_labels.edit}
      </button>
    );
  }
  return (
    <>
      <button type="button" onClick={on_reset}>
        {layout_labels.reset}
      </button>
      <button type="button" className="accent" onClick={on_toggle}>
        {layout_labels.done}
      </button>
    </>
  );
}

// ── Grid ─────────────────────────────────────────────────────────────────────

interface DeviceGridProps<Item> {
  items: Item[];
  id_of: (item: Item) => string;
  name_of: (item: Item) => string;
  render_card: (item: Item) => ReactNode;
  label: string;
  places: CardPlace[];
  on_places_change: (places: CardPlace[]) => void;
  size_of?: (item: Item) => CardSizing | undefined;
  editable: boolean;
  width?: number;
}

// Responsive CardGrid configured with X-App's default breakpoints for device plugin cards.
export function DeviceGrid<Item>({ items, id_of, name_of, render_card, label, places, on_places_change, size_of, editable, width }: DeviceGridProps<Item>) {
  return (
    <CardGrid
      items={items}
      id_of={id_of}
      name_of={name_of}
      render_card={render_card}
      label={label}
      places={places}
      on_places_change={on_places_change}
      breakpoints={default_card_breakpoints}
      size_of={size_of}
      editable={editable}
      width={width}
    />
  );
}
