// X-Control's notice as X-App's host shows it, its route a link of X-Control's own; the same on a computer and a phone.

import { app_link } from "../shared/links.ts";
import type { Notice } from "../shared/notices.ts";

export function app_notice(notice: Notice) {
  return { kind: notice.kind, title: notice.title, body: notice.body, key: notice.key, url: notice.route ? app_link(notice.route) : "", ...(notice.urgency ? { urgency: notice.urgency } : {}) };
}
