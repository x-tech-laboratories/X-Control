// Starts the desktop app's daemon on the database and socket the window names, with the devices it reaches over KDE
// Connect, this computer's readings and its System Bridge server beside the calls.

// The certificate library needs the metadata polyfill before X-App's daemon loads it through selfsigned.
import "reflect-metadata";

import { run_daemon } from "@x-tech-laboratories/x-app/app/daemon";

import { app } from "../app.ts";
import { control_services } from "../server/services.ts";

await run_daemon(app, process.env, { services: control_services });
