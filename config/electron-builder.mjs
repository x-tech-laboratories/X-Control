// The desktop app's AppImage and Flatpak bundle, from X-App's preset, with what X-Control reaches on the computer:
// BlueZ and logind on the system bus, media players and the screen saver on the session bus, the sound server, and
// the Downloads folder files from devices land in, and the computer's own programs, run through flatpak-spawn.

import { electron_builder_config } from "@x-tech-laboratories/x-app/config/electron_builder";

export default electron_builder_config({
  id: "x-control",
  name: "X-Control",
  app_id: "com.xtechlaboratories.xcontrol",
  comment: "Reach and control your phones and computers",
  categories: ["Utility"],
  link_scheme: "x-control",
  flatpak_permissions: [
    "--system-talk-name=org.bluez",
    "--system-talk-name=org.freedesktop.login1",
    "--talk-name=org.mpris.MediaPlayer2.*",
    "--talk-name=org.freedesktop.ScreenSaver",
    "--socket=pulseaudio",
    "--filesystem=xdg-download",
    // The computer's own programs, such as pactl and loginctl, which run outside the sandbox.
    "--talk-name=org.freedesktop.Flatpak",
  ],
});
