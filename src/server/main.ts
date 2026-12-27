// Starts the X-Control web server on the database the config names, with this computer's plugins beside the calls.

import { run_server } from "@x-tech-laboratories/x-app/app/server";

import { app } from "../app.ts";
import { control_services } from "./services.ts";

await run_server(app, { web_folder: new URL("../../out/web", import.meta.url), services: control_services, env: { X_CONTROL_DECLARED_FILE: "", ...process.env } });
