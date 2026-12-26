// Starts X-Control's daemon on an Android phone, which X-App's daemon service runs on the X-Tech Node runtime: the
// phone's plugins through Android's services, and none of a computer's KDE Connect, System Bridge or MQTT code.

import { run_daemon } from "@x-tech-laboratories/x-app/app/daemon";

import { app } from "../app.ts";
import { phone_services } from "../server/phone.ts";

await run_daemon(app, process.env, { services: phone_services });
