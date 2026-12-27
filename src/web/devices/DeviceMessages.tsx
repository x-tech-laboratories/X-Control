// A phone's calls, text messages and contacts, drawn from the rows it writes for the devices granted them: who rings,
// with a button that silences it, the calls missed, and the conversations, each opening to read and answer.

// ── Imports ──────────────────────────────────────────────────────────────────

import { useMemo, useState } from "react";
import { Badge } from "@x-tech-laboratories/x-app/web/react/badges";
import { Dialog } from "@x-tech-laboratories/x-app/web/react/dialog";
import { AddNameForm } from "@x-tech-laboratories/x-app/web/react/forms";
import { DataTable, type TableColumn } from "@x-tech-laboratories/x-app/web/react/table";

import { call_key, contact_key, conversation_key, message_key, missed_key, number_key, type CallStatus, type ContactStatus, type ConversationStatus, type FeatureCommandName, type MessageStatus, type MissedCallStatus } from "../../shared/device_status/features.ts";
import { succeeds } from "../api.ts";
import { named_values } from "./DeviceMedia.tsx";
import { run_on, type KnownDevice, type Reported } from "./known_devices.ts";

// ── Words ────────────────────────────────────────────────────────────────────

const words = {
  unknown: "Unknown caller",
  ringing: "is ringing",
  talking: "is on the phone",
  silence: "Silence",
  silenced: "Ringtone silenced.",
  missed: "Missed calls",
  conversations: "Conversations",
  you: "You: ",
  new_message: "New message",
  new_hint: "A name from its contacts, or a number.",
  to: "To",
  message: "Message",
  send: "Send",
  sent: "Message sent.",
  next: "Next",
  bound: "The newest 20 conversations with 20 messages each; picture and group messages are not shown.",
  only_text: "This conversation has more than one number, so it can only be read here.",
};

const moment = (at: number): string => new Date(at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

type Offered = ReadonlySet<FeatureCommandName>;

// ── Names ────────────────────────────────────────────────────────────────────

type NameOf = (number: string) => string;

function contacts_of(reported: Reported): ContactStatus[] {
  return named_values<ContactStatus>(reported.get("contacts"), contact_key).map(([, contact]) => contact);
}

// The contact's name for a number, or the number itself.
export function names_of(contacts: readonly ContactStatus[]): NameOf {
  const by_number = new Map(contacts.flatMap((contact) => contact.numbers.map((number) => [number_key(number), contact.name] as const)));
  return (number) => {
    const key = number_key(number);
    return (key && by_number.get(key)) || number;
  };
}

// The number meant by what was typed: a contact's by its whole name, or the number itself; null for neither.
export function number_for(contacts: readonly ContactStatus[], typed: string): string | null {
  const name = typed.trim().toLowerCase();
  const found = contacts.find((contact) => contact.name.toLowerCase() === name)?.numbers[0];
  if (found) return found;
  return /^\+?[\d\s().-]+$/.test(typed) && /\d/.test(typed) ? typed.trim() : null;
}

// ── Calls ────────────────────────────────────────────────────────────────────

type MissedRow = MissedCallStatus & { id: string };

const caller = (call: Pick<CallStatus, "name" | "number">): string => call.name ?? call.number ?? words.unknown;

const missed_columns: TableColumn<MissedRow>[] = [
  { label: "Who", cell: caller, sort: caller },
  { label: "Number", cell: (row) => row.number ?? "—", sort: (row) => row.number ?? "" },
  { label: "When", cell: (row) => moment(row.at), sort: (row) => row.at },
];

function missed_of(reported: Reported): MissedRow[] {
  return named_values<MissedCallStatus>(reported.get("telephony"), missed_key)
    .map(([id, call]) => ({ ...call, id }))
    .sort((first, second) => second.at - first.at);
}

const call_of = (reported: Reported): CallStatus | null => (reported.get("telephony")?.get(call_key) as CallStatus | undefined) ?? null;

export function call_lines(reported: Reported): number {
  return (call_of(reported) ? 1 : 0) + (missed_of(reported).length > 0 ? Math.min(8, 2.5 + missed_of(reported).length * 0.9) : 0);
}

export function DeviceCalls({ device, reported, offered }: { device: KnownDevice; reported: Reported; offered: Offered }) {
  const call = call_of(reported);
  const missed = missed_of(reported);
  return (
    <div>
      {call && (
        <div className="button-list">
          <strong>{caller(call)}</strong>
          <span>{call.state === "ringing" ? words.ringing : words.talking}</span>
          {call.state === "ringing" && offered.has("silence_ringer") && (
            <button type="button" className="accent solid" onClick={() => void succeeds(() => run_on(device, "silence_ringer"), words.silenced)}>
              {words.silence}
            </button>
          )}
        </div>
      )}
      {missed.length > 0 && <h4 className="table-heading">{words.missed}</h4>}
      {missed.length > 0 && <DataTable caption={words.missed} columns={missed_columns} rows={missed} row_key={(row) => row.id} row_label={caller} remember={false} />}
    </div>
  );
}

// ── Messages ─────────────────────────────────────────────────────────────────

interface Conversation extends ConversationStatus {
  id: string;
  name: string;
  // Oldest first, as they are read.
  messages: (MessageStatus & { id: string })[];
}

function conversations_of(reported: Reported, name_of: NameOf): Conversation[] {
  const values = reported.get("sms");
  const messages = named_values<MessageStatus>(values, message_key).map(([id, message]) => ({ ...message, id }));
  const newest = (conversation: Conversation): number => conversation.messages.at(-1)?.at ?? 0;
  return named_values<ConversationStatus>(values, conversation_key)
    .map(([id, status]) => ({ ...status, id, name: status.numbers.map(name_of).join(", ") || words.unknown, messages: messages.filter((message) => message.conversation === id).sort((first, second) => first.at - second.at) }))
    .sort((first, second) => newest(second) - newest(first));
}

export function has_messages(reported: Reported, offered: Offered): boolean {
  return offered.has("send_message") || named_values(reported.get("sms"), conversation_key).length > 0;
}

function last_line(conversation: Conversation): string {
  const last = conversation.messages.at(-1);
  return last ? `${last.is_sent ? words.you : ""}${last.body}` : "";
}

const conversation_columns: TableColumn<Conversation>[] = [
  { label: "Who", cell: (row) => <span className="inline-row">{row.name} {row.unread > 0 && <Badge>{`${row.unread} new`}</Badge>}</span>, sort: (row) => row.name },
  { label: "Last message", cell: last_line, sort: last_line },
  { label: "When", cell: (row) => moment(row.messages.at(-1)?.at ?? 0), sort: (row) => row.messages.at(-1)?.at ?? 0 },
];

type Send = (number: string, text: string) => Promise<boolean>;

function ConversationDialog({ conversation, send, on_close }: { conversation: Conversation; send: Send | null; on_close: () => void }) {
  const [number, ...more] = conversation.numbers;
  const can_answer = send !== null && number !== undefined && more.length === 0;
  return (
    <Dialog title={conversation.name} subtitle={conversation.numbers.join(", ")} on_close={on_close}>
      <ol className="messages">
        {conversation.messages.map((message) => (
          <li key={message.id} className={message.is_sent ? "sent" : undefined}>
            <p className="notice-text">{message.body}</p>
            <span className="muted small">{moment(message.at)}</span>
          </li>
        ))}
      </ol>
      {can_answer && <AddNameForm label={words.message} button={words.send} class_name="send-field" on_add={(text) => send(number, text)} />}
      {send !== null && more.length > 0 && <p className="muted small">{words.only_text}</p>}
    </Dialog>
  );
}

// First who it goes to, by a contact's name or a number, then the words.
function NewMessageDialog({ contacts, name_of, send, on_close }: { contacts: ContactStatus[]; name_of: NameOf; send: Send; on_close: () => void }) {
  const [number, set_number] = useState<string | null>(null);
  const choose = (typed: string): Promise<boolean> =>
    succeeds(async () => {
      const found = number_for(contacts, typed);
      if (found === null) throw new Error(`${typed} is neither a number nor the full name of one of its contacts.`);
      set_number(found);
    });
  return (
    <Dialog title={words.new_message} subtitle={number === null ? words.new_hint : `${words.to} ${name_of(number)}`} on_close={on_close}>
      {number === null ? (
        <AddNameForm key="to" label={words.to} button={words.next} class_name="send-field" on_add={choose} />
      ) : (
        <AddNameForm key="message" label={words.message} button={words.send} class_name="send-field" on_add={async (text) => { const sent = await send(number, text); if (sent) on_close(); return sent; }} />
      )}
    </Dialog>
  );
}

export function DeviceMessages({ device, reported, offered }: { device: KnownDevice; reported: Reported; offered: Offered }) {
  const contacts = useMemo(() => contacts_of(reported), [reported]);
  const name_of = useMemo(() => names_of(contacts), [contacts]);
  const conversations = conversations_of(reported, name_of);
  const [open_id, set_open_id] = useState<string | null>(null);
  const [is_writing, set_is_writing] = useState(false);
  const open = conversations.find((conversation) => conversation.id === open_id);
  const send: Send | null = offered.has("send_message") ? (number, text) => succeeds(() => run_on(device, "send_message", { number, text }), words.sent) : null;
  const write_button = send && (
    <button type="button" onClick={() => set_is_writing(true)}>
      {words.new_message}
    </button>
  );
  return (
    <div>
      {open && <ConversationDialog conversation={open} send={send} on_close={() => set_open_id(null)} />}
      {is_writing && send && <NewMessageDialog contacts={contacts} name_of={name_of} send={send} on_close={() => set_is_writing(false)} />}
      {conversations.length === 0 ? write_button : (
        <DataTable
          caption={words.conversations}
          columns={conversation_columns}
          rows={conversations}
          row_key={(row) => row.id}
          row_label={(row) => row.name}
          on_row_click={(row) => set_open_id(row.id)}
          remember={false}
          tools={write_button ?? undefined}
        />
      )}
      <p className="muted small">{words.bound}</p>
    </div>
  );
}
