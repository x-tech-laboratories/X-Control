// The Commands page: the command lines your other devices may run on this computer, added, edited, ordered and removed,
// the devices allowed to run them seeing their names.

// ── Imports ──────────────────────────────────────────────────────────────────

import { useMemo, useState } from "react";
import { confirm_dialog } from "@x-tech-laboratories/x-app/web/react/dialog";
import { EditIcon } from "@x-tech-laboratories/x-app/web/react/icons";
import { PageHeading } from "@x-tech-laboratories/x-app/web/react/layout";
import { RowActionButton } from "@x-tech-laboratories/x-app/web/react/row_actions";
import { SpecDialog, type FormSpec } from "@x-tech-laboratories/x-app/web/react/spec_form";
import { Empty, Loaded } from "@x-tech-laboratories/x-app/web/react/states";
import { DataTable, type TableColumn } from "@x-tech-laboratories/x-app/web/react/table";

import type { Command, CommandDraft } from "../../shared/commands/store.ts";
import { calls, succeeds, use_data } from "../api.ts";

// ── Editing ──────────────────────────────────────────────────────────────────

const command_form: FormSpec<CommandDraft> = {
  sections: [
    {
      heading: null,
      fields: [
        { kind: "text", key: "name", label: "Name", hint: "What devices show, such as Lock screen." },
        { kind: "text", key: "command", label: "Command", hint: "Run by sh as you, such as loginctl lock-session." },
      ],
    },
  ],
};

const command_columns: TableColumn<Command>[] = [
  { label: "Name", id: "name", cell: (command) => command.name, text: (command) => command.name },
  { label: "Command", id: "command", cell: (command) => <code className="command-line">{command.command}</code>, text: (command) => command.command },
];

function remove(command: Command): void {
  confirm_dialog({
    title: `Remove ${command.name}?`,
    message: "Devices can no longer run it. History can bring it back.",
    confirm_label: "Remove",
    danger: true,
    run: async () => void (await calls().remove_command(command.id)),
  });
}

// Moves the dragged command step by step to its new place in the order.
async function reorder_commands(before: Command[], after: Command[]): Promise<void> {
  const before_index = new Map(before.map((command, index) => [command.id, index]));
  const moved = after
    .map((command, index) => ({ id: command.id, delta: index - (before_index.get(command.id) ?? index) }))
    .filter((item) => item.delta !== 0)
    .sort((first, second) => Math.abs(second.delta) - Math.abs(first.delta))[0];
  if (!moved) return;
  const step = Math.sign(moved.delta);
  for (let count = 0; count < Math.abs(moved.delta); count++) {
    await calls().move_command(moved.id, step);
  }
}

// ── Page ─────────────────────────────────────────────────────────────────────

export function CommandsView() {
  const commands = use_data((api) => api.list_commands());
  const [editing, set_editing] = useState<{ command: Command | null } | null>(null);
  const row_actions = useMemo(
    () => (command: Command) => <RowActionButton icon={EditIcon} label={`Edit ${command.name}`} title="Edit" on_click={() => set_editing({ command })} />,
    [],
  );

  return (
    <>
      <PageHeading title="Commands" subtitle="Command lines your other devices can run on this computer, such as locking the screen." />
      <Loaded resource={commands}>
        {(list) => (
          <>
            <DataTable
              caption="Commands"
              columns={command_columns}
              rows={list}
              row_key={(command) => command.id}
              row_label={(command) => command.name}
              on_add={() => set_editing({ command: null })}
              add_label="Add a command"
              on_reorder={(next) => void succeeds(() => reorder_commands(list, next))}
              row_actions={row_actions}
              on_remove={remove}
              on_row_click={(command, event) => !(event.target as Element).closest("button, a, input, select") && set_editing({ command })}
            />
            {list.length === 0 && <Empty title="No commands yet" hint="Add one, and your devices allowed to run commands show it on this computer's page." />}
          </>
        )}
      </Loaded>
      {editing && (
        <SpecDialog
          title={editing.command ? "Edit command" : "Add a command"}
          spec={command_form}
          initial={{ name: editing.command?.name ?? "", command: editing.command?.command ?? "" }}
          can_save={(draft) => Boolean(draft.name.trim() && draft.command.trim())}
          on_save={async (draft) => {
            if (await succeeds(() => calls().save_command({ id: editing.command?.id, name: draft.name, command: draft.command }), editing.command ? "Command saved." : "Command added.")) {
              set_editing(null);
            }
          }}
          on_cancel={() => set_editing(null)}
          wide={false}
        />
      )}
    </>
  );
}
