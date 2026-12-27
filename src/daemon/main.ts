// Starts the desktop app's daemon on the database and socket the window names, with the plugins
// that report this computer to its owner's other devices and answer them beside the calls.

import { run_daemon } from "@x-tech-laboratories/x-app/app/daemon";

import { app } from "../app.ts";
import { control_services } from "../server/services.ts";

await run_daemon(app, process.env, { services: control_services });
