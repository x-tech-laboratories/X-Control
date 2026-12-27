import { describe, expect, test } from "vitest";

import { is_reported } from "../src/server/plugins/notification.ts";
import { notice_line_reader, read_notify_call } from "../src/server/system/linux_notices.ts";

describe("desktop notifications", () => {
  test("reads busctl's line for a Notify call", () => {
    const line = '{"type":"method_call","member":"Notify","payload":{"type":"sissssa{sv}i","data":["firefox",0,"firefox","Test title","Test body",[],{"urgency":{"type":"y","data":2}},5000]}}';
    expect(read_notify_call(line)).toEqual({ app: "firefox", title: "Test title", body: "Test body", urgency: "critical" });
    expect(read_notify_call('{"member":"CloseNotification","payload":{"data":[3]}}')).toBeNull();
    expect(read_notify_call("not json")).toBeNull();
  });

  test("follows a notification from its call, through the id the server answers with, to its close", () => {
    const shown: unknown[] = [];
    const closed: number[] = [];
    const read = notice_line_reader({ shown: (notice) => shown.push(notice), closed: (id) => closed.push(id) });
    read('{"type":"method_call","cookie":7,"member":"Notify","payload":{"type":"sissssa{sv}i","data":["Mail",0,"","Lunch?","At noon",["default","Open","reply","Reply"],{},5000]}}');
    read('{"type":"method_return","reply_cookie":9,"payload":{"type":"u","data":[41]}}');
    expect(shown).toEqual([]);
    read('{"type":"method_return","reply_cookie":7,"payload":{"type":"u","data":[42]}}');
    expect(shown).toEqual([{ app: "Mail", title: "Lunch?", body: "At noon", urgency: "normal", id: 42, actions: ["Open", "Reply"] }]);
    read('{"type":"signal","member":"NotificationClosed","payload":{"type":"uu","data":[42,2]}}');
    read("not json");
    expect(closed).toEqual([42]);
  });

  test("reports what other programs show, but not X-Control's own, an empty one or one of an app left out", () => {
    const notice = { app: "Thunderbird", title: "New mail", body: "Hello", urgency: "low" as const };
    expect(is_reported(notice)).toBe(true);
    expect(is_reported(notice, ["thunderbird"])).toBe(false);
    expect(is_reported({ ...notice, app: "X-Control" })).toBe(false);
    expect(is_reported({ ...notice, title: "", body: "" })).toBe(false);
  });
});
