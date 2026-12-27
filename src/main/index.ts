// The desktop app's window: Electron's main process, which shows X-Control with its linked devices in the tray and
// leaves the work to this computer's daemon or to the X-Control daemon or server chosen under Settings → Connections.

import * as electron from "electron";
import { run_desktop } from "@x-tech-laboratories/x-app/app/desktop";
import { fit_window_size } from "@x-tech-laboratories/x-app/app/window_size";

import { app } from "../app.ts";
import { tray_rows } from "./tray_menu.ts";

run_desktop(app, electron, {
  main_dir: import.meta.dirname,
  default_size: fit_window_size,
  min_size: { width: 360, height: 480 },
  tray: tray_rows,
});
