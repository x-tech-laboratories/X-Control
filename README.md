# X-Control

[![Latest release](https://img.shields.io/github/v/release/x-tech-laboratories/X-Control?style=for-the-badge&logo=github&label=Release)](https://github.com/x-tech-laboratories/X-Control/releases/latest)
[![Download AppImage](https://img.shields.io/badge/Linux-AppImage-blue?style=for-the-badge&logo=appimage&logoColor=white)](https://github.com/x-tech-laboratories/X-Control/releases/latest/download/x-control-x86_64.AppImage)
[![Download Flatpak](https://img.shields.io/badge/Linux-Flatpak-4A90D9?style=for-the-badge&logo=flatpak&logoColor=white)](https://github.com/x-tech-laboratories/X-Control/releases/latest/download/x-control-x86_64.flatpak)
[![Download Android APK](https://img.shields.io/badge/Android-APK-3DDC84?style=for-the-badge&logo=android&logoColor=white)](https://github.com/x-tech-laboratories/X-Control/releases/latest/download/x-control.apk)
[![Nix Flake](https://img.shields.io/badge/Nix-Flake-5277C3?style=for-the-badge&logo=nixos&logoColor=white)](nix/flake.nix)

<a href="https://apps.obtainium.imranr.dev/redirect?r=obtainium://add/https://github.com/x-tech-laboratories/X-Control"><img alt="Get it on Obtainium" src="https://x-tech-laboratories.github.io/obtainium.png" height="48"></a>

Remote access and control for your own devices. Every computer and phone runs its own X-Control, and they are linked
through X-App's sync. From any of them you see what the others say about themselves (battery, network, players,
speakers, notifications, load, disks and temperatures, and a phone's calls and messages) and control them: ring or ping
one, send it text or a link, type on it, play and pause, set the volume, answer a text message, lock, suspend or shut it
down, start its services and run its saved commands.
What each device lets another see and do is chosen on that device.

![A device's page with sample data: its battery, connection and session, then its media players, speakers and power controls](docs/public/assets/screenshots/device.png)

It follows the [X-Tech Application Standard](https://x-tech-laboratories.github.io/standards/application/) and runs
on [X-App](https://github.com/x-tech-laboratories/X-App)'s base app (`src/app.ts`): one daemon holds all the work,
and the web page, the desktop app and the Android app are UIs onto it. `src/server/services.ts` starts the plugins
beside the calls on a computer. The Android app runs X-Control's
own daemon on the phone (`src/daemon/phone.ts`, started by `src/server/phone.ts`), with a smaller set of plugins
served through Android's own services; see `docs/architecture.md`.

## What it does

Every feature is a bundled plugin on the X-App plugin host, and each can be turned off under **Settings → Plugins**, which groups them by kind (Status, Control, Communication, Sharing) and adds more from a zip or a web address.

| Plugin | What your other devices see | What they can do |
| --- | --- | --- |
| Ping | — | show a notification here |
| Battery | charge and charging, with a warning here at the level you choose for each | — |
| Connection | online, on which Wi-Fi network, and a phone's carrier and signal | — |
| Clipboard | what you copy on this computer, only on the devices you choose | put text on the clipboard |
| Share | — | open a link, and send text; on a phone both wait in a notification |
| Find my device | — | ring it |
| Notifications | those shown now | dismiss them, and on a phone press their buttons and, granted messages, reply |
| Calls (phone) | who rings or is on a call, and missed calls | silence the ringtone |
| Messages (phone) | the newest text messages | send one |
| Contacts (phone) | names and numbers | — |
| Media players | each player and what plays | play, pause, skip, seek, volume |
| System volume | each speaker | volume, mute, pick the one in use |
| Processor and memory | processor, memory, swap and graphics load, when it started, a restart waiting | — |
| Disks | how full each is, read and write speed | — |
| Network | address, download and upload per card, Wi-Fi signal | — |
| Temperatures | every sensor | — |
| Lock | locked or not | lock it |
| Power | power profile, brightness, kept awake | set them, suspend, hibernate, restart, shut down |
| Session | who is signed in, idle time, camera, microphone and speakers in use | — |
| Run commands | the names of the commands under Commands | run one |
| Services | the systemd services you name, and whether they run | start and stop them |
| Remote typing | — | type text |

Readings are read once a minute. The last six are sensitive: a linked device gets them only once you grant them, as with
notifications, calls, messages and contacts. A phone runs Ping, Battery, Connection, Clipboard, Share, Find my device,
System volume and Lock beside the three marked for it, Notifications and Media players; Android's own permission for each
that needs one is asked for on the phone's page. While a phone rings or is on a call, a computer can pause its media and
lower its speakers, where you choose so on the phone's page there. X-Control is also in Android's share sheet, to send a
link or text to another device.

Using a device as touchpad or slide remote, and browsing and sending files are not there yet; see the
[roadmap](docs/roadmap.md).

A sleeping NVIDIA card in a laptop is left asleep rather than woken by `nvidia-smi`.

## Running it

`nix-shell nix/shell.nix` (or `nix develop ./nix`) gives Node 24 and an Electron that runs on NixOS; then `npm install`.

- `npm run dev:server` runs the daemon against [config.example.json](config.example.json), on a pretend computer,
  so it never touches your desktop.
- `npm run dev:web` serves the page with hot reloading on the dev server's API.
- `npm run dev` runs the desktop app on a profile of its own under `dev-data/`.

Sign in to a server with an account from `npm run hash-password -- <name>`, which writes the file
`X_CONTROL_PASSWORD_HASH_FILE` names.

## The server

`npm start` with `X_CONTROL_CONFIG` naming a JSON config:

| Key | Meaning | Default |
| --- | --- | --- |
| `database` | the SQLite file | required |
| `backups_folder`, `plugins_folder` | where those live | beside the database |
| `system` | `linux` drives the desktop, `sample` a pretend one | `linux` |
| `notify_channels` | ntfy, webhook, mail or Apprise entries, which X-App's server sends every notice through | none |

NixOS hosts use `services.x-control` from `nix/flake.nix`'s `nixosModules.default`: X-App's module, with `adminsFile`
(the older `passwordHashFile` still works), `syncAddress` and `notifyChannels`.

## Desktop app

The desktop app starts its own daemon on a Unix socket, which keeps answering your other devices with the window closed and
shows their notifications on the desktop, each kind with its switch under Settings → Desktop app. "Let other devices
connect" there lets the phone app and other computers work on it. Releases carry an AppImage and a Flatpak, which runs
the computer's own programs through `flatpak-spawn --host`. It drives the desktop through the programs every desktop ships:
`wl-clipboard` or `xclip`, `playerctl`, `pactl`, `loginctl`, `xdg-open`, `canberra-gtk-play`, `ydotool` (with its
daemon) on Wayland or `xdotool` on X11 for typing. This computer's readings
come from `/proc` and `/sys`, with `nmcli`, `nvidia-smi`, `powerprofilesctl`, `brightnessctl`, `systemd-inhibit` and
`systemctl` where present. A feature whose
program is missing reports that in plain words and the rest keep working.

## Deviations from the standard

- **The Android app's daemon runs a few plugins only**: battery, connection, ping, ring, clipboard, share, media
  volume, notifications, media players, calls, messages, contacts and lock.
- **Sensitive data syncs only where granted.** The run commands and the settings, with their history, go only to
  devices granted their scope.
- **Notifications on the phone app**: the phone shows its own daemon's notices, such as a ping or a ring, through
  Android; notices of a daemon or server on another computer show there, not on the phone.

## Plugins and trust

Plugins in the plugins folder (`plugins/` beside the database, or in the desktop profile) run with X-Control's full
rights and are not sandboxed; install only plugins you trust. Each subfolder holds a `package.json` with
`"x-plugin": { "server": "dist/server.js", "web": "dist/web.js" }`. A server-side plugin runs in the
daemon with X-Control's services (`src/server/plugins/api.ts`).

A device granted run commands can run the commands listed under Commands as the daemon's user, start and stop the
services you name and type on the computer; one granted power can suspend and shut it down, and one granted lock can
lock it. One granted messages can read a phone's text messages, one-time codes among them, and send them as you. A
token or an AI client is held to the same scopes.

## Licence

GPL-3.0-or-later. See [LICENSE](LICENSE).
