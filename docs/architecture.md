# Architecture

## Layout

| Folder | Holds |
| --- | --- |
| `src/shared` | the store (settings, paired devices, run commands, history), packet shapes, plugin manifests and states, the page's API types |
| `src/shared/kdeconnect` | the KDE Connect protocol that runs anywhere: packets, LAN discovery and handshake, links and payloads, over a `NetSockets` interface that Node answers on a computer and X-App' `phone_sockets` in the phone app's service |
| `src/server/kdeconnect` | the computer's side: identity and certificate files, Node's sockets (`node_sockets.ts`), Bluetooth, the device manager |
| `src/server/plugins` | the bundled plugins, one file each, on the X-App plugin host |
| `src/server/system` | what plugins ask of the computer: the Linux desktop and its readings, an Android phone (`android.ts`), or a pretend one for tests and the dev server |
| `src/server/computer` | this computer's readings and controls, gathered from every plugin's entities |
| `src/server/home_assistant` | the MQTT bridge that publishes them to Home Assistant |
| `src/server/system_bridge` | a System Bridge server: its keys, data modules, media folders, HTTP and WebSocket API |
| `src/server` | the control core (`control.ts`), the web server and its config |
| `src/daemon` | the desktop app's daemon, on a Unix socket, and the phone's (`phone.ts`) |
| `src/java` | the Android handlers the phone's daemon calls through X-App's bridge |
| `src/main`, `src/preload` | Electron's window, tray and login entry |
| `src/web` | the React page every target draws |

## KDE Connect, protocol version 8

- A device broadcasts its identity over UDP to port 1716. A device that hears it connects over TCP to the port in
  it and sends its own identity in plain text, naming the device it meant.
- TLS then starts with the roles reversed: the device that connected takes the server's part. Certificates are
  self-signed EC P-256, their common name the device id. A paired device must show the certificate it was paired
  with: TLS itself is held to that certificate's SHA-256 fingerprint, named by the id in the plain identity or the
  broadcast, so another certificate fails the handshake before anything is sent over it. An unpaired one, or one
  reached by address with no id, is let through with any certificate, trusted for now and may only ask to pair;
  `NetStream.start_tls` takes `peer_fingerprint` or `any_peer` and refuses a call with neither.
- Devices are also advertised and found over mDNS as `_kdeconnect._udp`, named by id with `id`, `name`, `type` and
  `protocol` in TXT; a device found that way is sent this one's identity over UDP, as after a broadcast.
- Over TLS both sides send their identity again; a device whose id or version changed, or whose certificate names
  another device, is refused.
- Pairing sends `kdeconnect.pair` with the request's time; both sides show the first eight hex digits of SHA-256 over
  both public keys, the larger first, and that time. An unanswered request lapses after 30 seconds.
- A packet with a payload offers it on a port of its own; the receiver connects and takes TLS's client part, held to the
  fingerprint of the certificate on the link.

## KDE Connect over Bluetooth

- X-Control registers a BlueZ `Profile1` at `/org/xtech/XControl/bluez` for service UUID
  `185f3df4-3268-4e3f-9fca-d4d5059915bd`, which BlueZ advertises over SDP. BlueZ hands over every RFCOMM connection
  through `NewConnection`, whichever side made it, as a file descriptor.
- `dbus-next` receives descriptors only through the native `usocket` module. Node opens the RFCOMM socket as a
  libuv pipe handle through `process.binding("pipe_wrap")`, since `net.Socket` refuses Bluetooth sockets.
- Every half minute, bonded devices offering the UUID that are not reached otherwise are asked to connect
  (`Device1.ConnectProfile`), since Android looks only once when it starts.
- Each connection carries KDE Connect's multiplexer, version 1, in 19-byte frames: a type, a big-endian length and a
  channel UUID.
  - The first frame is the version, then a 4096-byte grant on the default channel `a0d0aaf4-…`.
  - No side may write beyond what it was granted, nor more than 4096 bytes in a frame.
  - Grants are worked out on the next tick, since Node asks for more before it takes data out of the buffer.
- Identities go both ways at once on the default channel, without TLS.
  - The identity is ASCII-only, carries its certificate in PEM and has no `tcpPort`.
  - The certificate must name the device and, once paired, match the one it paired with.
  - The first packet after the identity waits a second, since Android drops what follows the identity in the same burst.
- Payloads go on a channel the sender opens before the packet names it in `payloadTransferInfo.uuid`. The channel
  closing ends the payload.
- A device keeps its better link: LAN (20) over Bluetooth (10).

## Plugins

A daemon plugin provides a `capability`: the packet types it takes and sends (announced in this device's identity),
what to do when a paired device connects or sends one, and named actions the page, the API and MCP run through
`run_device_action`. What it learns of a device it keeps as that device's state, which the API gives under
`plugins.<id>`. The page draws none of this: it shows only X-Control's own devices, below. On or off and each plugin's
settings are kept in the `plugins` setting, which both sides read and which syncs.

Every manifest names its kind, by what the plugin does: Status, Control, Communication or Files and sharing
(`plugin_kinds` in `src/shared/plugins/manifests.ts`). X-App's Plugins page lists the ones X-Control's own devices use,
grouped by kind, with each one's on or off and settings in its dialog, and adds plugins from a zip or a web address. An
added plugin is synced to the owner's other devices and unpacked into the plugins folder; its page side loads at once,
its daemon side when the daemon next starts.

A capability marked `keep_state` has what it knows of a paired device kept in the `device_states` table, such as a
phone's contacts and messages. The table never syncs. Its rows load back when the device is next asked for, and go
when it is unpaired.

A plugin can also provide `entities`: readings and controls of this computer, each with a kind Home Assistant knows
(sensor, binary_sensor, switch, button, number, select or text), listed again every minute and whenever plugins or
run commands change, since disks and network cards come and go. The readings registry reads each when it falls due,
its own `every` or the interval in Settings, shares one pass between callers, and fails a read after ten seconds.

## X-Control's own devices

Every computer runs X-Control with its own daemon, and the devices are the ones linked through X-App's sync (Settings,
under Sync). There is no second pairing: X-App links the devices, syncs their data, seals the commands between two of
them and checks each one against the device's own list (X-App's `docs/permissions.md`). This runs beside KDE Connect,
System Bridge and Home Assistant, which stay as they are.

A plugin takes part by providing a `device_feature` (`src/server/plugins/api.ts`), beside or in place of a capability:

- **State**: values about this computer by key, such as the battery's `charge` and `is_charging`. The daemon
  (`src/server/device_status.ts`) reads them once a minute, and at once after the first link, and writes only the ones
  that changed. The Data scope each plugin's rows are in is named in `state_scopes`
  (`src/shared/device_status/features.ts`).
- **Commands**: named actions another device may ask, each declared in `feature_commands` there with its Commands scope,
  and answered by the plugin's handler once X-App has checked the asker's grant. A command whose plugin is off fails
  with that reason.
- **Platform code**: what it reads or does on the computer goes through `SystemServices`, as for every plugin.

The rows are the synced table `device_status`: `device` (the X-App device id the row is about), `plugin`, `key`,
`scope`, `value` as JSON and `changed_at`, keyed by device, plugin and key. `device` is the table's device column, so a
row is in X-App's scope `own` for the device it is about, and the `scope` column puts it in a declared Data scope for
every other device: a device is sent another's rows only with View there. The table sets X-App's `device_writes_only`,
so a row is taken only from the device it names, whatever another device is granted, Full access included, and travels
only from that device, directly, never passed on. Each daemon writes rows about itself alone, from its host's
`device_id()`, and none before sync has given it an id. It also writes the commands it answers now, under plugin
`device` and key `commands`, in the ordinary part of Data.

The Devices page is one list of X-Control devices, this one and each one linked, each a card with its name, kind,
battery and whether it is online; names, kinds and reach come from X-App's sync status, the rest from these rows. A card
opens that device's page (`src/web/devices/DeviceView.tsx`), which the same code draws for this device, another computer
and a phone: its readings, its players and speakers with their controls, its power, notifications and saved commands, a
button for each other command it offers, and a field for a command that takes text. X-App carries commands to other
devices only, so this device's page runs its own through the host table `this_device` (`run_own_command`), which reaches
the same plugins. A command marked `from_others_only`, such as a ring, is left out there.

| Feature | Plugin | Kind | Scope |
| --- | --- | --- | --- |
| Battery | `battery` | state `charge`, `is_charging` | `status` |
| Network | `connectivity_report` | state `online`, `wifi_network`, and on a phone `network` | `status` |
| Ping | `ping` | command `send_ping`, a notification naming the asker as this device's list of devices names it | `find` |
| Ring | `findmyphone` | command `ring` | `find` |
| Clipboard | `clipboard` | command `set_clipboard` (`text`) | `clipboard` |
| Share | `share` | commands `share_text` (`text`), `share_link` (`url`, http or https only) | `share` |
| Saved commands | `runcommand` | state `saved` (each saved command's `id` and `name`); command `run_saved_command` (`id`) | `run` |
| Media players | `mpris` | state `player:<name>`; commands `media_play`, `media_pause`, `media_play_pause`, `media_next`, `media_previous` (`player`), `media_set_position` (`player`, `position` in ms), `media_set_volume` (`player`, `volume` 0 to 100) | `media` |
| Speakers | `systemvolume` | state `sink:<name>`; commands `speaker_set_volume` (`sink`, `volume` 0 to its `max_volume`), `speaker_set_muted` (`sink`, `muted`), `speaker_make_default` (`sink`) | `media` |
| Session | `lock` | state `locked`; command `lock_session` | `power` |
| Notifications | `notification` | state `notice:<id>` (`app`, `title`, `body`, `at`, `actions`); commands `notification_dismiss` (`id`), `notification_dismiss_all` | `notifications` |
| Power | `power` | state `profile` (`active`, `available`), `brightness`, `kept_awake`; commands `power_suspend`, `power_hibernate`, `power_restart`, `power_shutdown`, `power_set_profile` (`profile`), `power_set_brightness` (`brightness` 1 to 100), `power_keep_awake` (`on`) | `power` |

X-Control declares these scopes, each in Data and in Commands; a sensitive one needs a grant naming it, so Standard never
reaches it. `notifications` is sensitive in Data only, as X-App's `docs/permissions.md` marks it: Standard is sent no
notification, yet may dismiss them. A request waits two minutes, `power` and `run` ten.

| Scope | What | Sensitive |
| --- | --- | --- |
| `status` | battery, network | no |
| `find` | ping, ring | no |
| `clipboard` | the clipboard | no |
| `media` | media players | no |
| `power` | suspend and shut down | yes |
| `notifications` | notifications | in Data |
| `share` | text and links | no |
| `run` | run commands | yes |
| `messages` | messages | yes |

A value that changes all the time, such as a Wi-Fi signal, is left out of the state. A player's position is kept as
`{ at, ms, rate }`, where it was at a time and 1 while playing or 0 while paused; the page works out where it is now, and
the row is written again only when a reading strays more than two seconds from that, as after a seek or a pause.

When a row is written:

- After a command another device asked, before the answer goes back, so the asker sees what it changed with the answer.
- When a plugin is turned on or off, and at once after the first link.
- At once when a notification is shown or closes: `DesktopNotices.track` follows the notification server's calls, its
  answers with each id and its `NotificationClosed` signal, and the plugin writes its own rows then.
- Otherwise once a minute. `MediaServices`, `VolumeServices`, the session's lock and `PowerServices` tell nothing of
  changes made on the computer itself, such as pausing in the player or locking the screen, so those reach other devices
  at the next minute's read.

`power` is sensitive, so Standard is sent no session or power rows and may ask no power command. The page asks here
before sending suspend, hibernate, restart or shut down, and draws a command only when the other device offers it and
its published list lets this device ask in the command's scope; where this device cannot read that list, the command
shows and a refusal says why.

A notification row is one the computer shows now, gone when it closes. The newest 50 are kept, an app name and a title
cut at 200 characters, a text at 500 and at most five action labels of 40; no icon or picture is sent. X-Control's own
notifications are left out, so a mirrored one or a ping is never sent back. Dismissing is the notification server's
`CloseNotification`. Acting on another program's notification or replying to it is not offered: the freedesktop
interface lets only the server invoke an action.

Each device's page lists its notifications in a table with dismiss and dismiss all, and on the
desktop app a switch, off at first, shows that device's new notifications on this computer's desktop as well (the local
setting `notification_mirrors`, read by `src/server/notice_mirror.ts`). A mirrored notification goes when its row goes,
that is when it closes on the other device. Ones the device showed before the switch was turned on are not shown, and
one from X-Control itself is never mirrored. Closing a mirrored notification here does not yet close it there: X-App
gives the daemon no way to ask another device, only the page.

Shared text and links go where the share plugin puts those from a KDE Connect device: a notification naming the
sender as this device's list of devices names it, then text onto the clipboard and a link opened in the browser, as the
plugin's settings say. Only http and https links are taken, so another device cannot open a local file or a program's
own link handler. Files are not shared between X-Control devices yet: a synced file travels with the rows that name it
to every device allowed them, and X-App has no row addressed to one device alone.

A saved command is run only by its id, looked up in this computer's list of saved commands; the asker sends no command
line, path or argument, and the row other devices see names each command without its command line. `run` is sensitive
in Data and in Commands, so Standard sees no saved command and runs none. The saved commands table and its history are
in the Data scope `run` too: a device syncs them only with a device it grants `run`, sending at View and taking at Use,
so a device at Standard is sent no command line and cannot add, change or remove one. Rows a device already held from
before stay with it unless it lets the sender write `run`, as X-App withdraws a row only then.

## On a phone

The Android app runs X-Control's own daemon on the phone (X-App's `phone: "daemon"`), on the X-Tech Node runtime in a
foreground service, and the page is its interface. `capacitor.config.json` turns X-App's `XLibsPhoneDaemon` on with
its own entry, `src/daemon/phone.ts`, so the phone's bundle holds none of a computer's code: it starts
`phone_services` (`src/server/phone.ts`) instead of `control_services`, and its imports never reach KDE Connect, its
Bluetooth, mDNS or LAN backend, this computer's readings, Home Assistant's MQTT link or the System Bridge server
(`tests/phone.test.ts` checks the import graph). The phone links with the other X-Control devices through X-App's sync
alone, over TCP and relays; it still talks KDE Connect only through the KDE Connect app itself.

The phone runs six plugins, for their device features: `ping`, `battery`, `clipboard`, `findmyphone`,
`connectivity_report` and `systemvolume`. Added plugins from the plugins folder are not loaded on the phone. The host
tables a computer answers (`devices`, `computer`, `system_bridge`) answer as a computer with all of it off: no KDE
Connect devices, no readings, Home Assistant and System Bridge off, and a change refused as not running on the phone.

Plugins reach Android through `android_services` (`src/server/system/android.ts`), a `SystemServices` over X-App's
`phone_bridge()`, which calls the Java handlers in `src/java/com/xtechlaboratories/xcontrol/`:

| Service | Handlers | Notes |
| --- | --- | --- |
| Battery | `battery.read`, `battery.watch` → event `battery.changed` | the row is written at once on a change |
| Network | `connectivity.read`, `connectivity.watch` → event `connectivity.changed` | state `online`, `network` (`wifi`, `cellular`, `ethernet`, `vpn`, `other`), `wifi_network` only where Android gives the name without the location permission, which X-Control does not ask for |
| Ring | `ring.start`, `ring.stop` | the alarm sound on the alarm stream, looping, until its own notification's Stop, swiping it away or `ring.stop`, which also takes back the plugin's notice; a silenced alarm stream is raised for the ring and set back |
| Clipboard | `clipboard.write` | Android lets only the app in front read the clipboard, so the phone never sends its own |
| Media volume | `volume.media`, `volume.set_media`, `volume.set_media_muted` | the media stream as the one speaker `media`, its volume in the phone's own steps, through the speakers' feature as it is |

`SystemServices` has two parts only a phone fills: `connectivity()`, and `watch(change, listener)` for a change the
device tells of. Everything else on the phone answers as a computer without it: no players, no readings, no battery
where `battery.read` is missing, no speaker where `volume.media` is, and a refusal for the rest, so a plugin whose
handler is missing offers nothing rather than failing the start.

Notices, such as a ping naming the sender, go through X-App's host as on a computer (`HostContext.notify`), which on
the phone shows them as Android notifications through X-App's own `notice.show` and follows each kind's switch.

Not on the phone yet, each for a later change:

- Notifications from other apps, which need a notification listener and the user's consent.
- Media sessions of the phone's players.
- Telephony, messages and contacts.
- Locking the phone, which needs device admin.
- Receiving shared text, links and files.
- Saved commands.
- The Wi-Fi network's name, which needs the location permission.

The network service needs `ACCESS_NETWORK_STATE`, declared under `permissions` beside the handlers in
`capacitor.config.json`, which `x-app-android` adds to the manifest. The other handlers need no permission beyond the
daemon's own (posting notifications); the ring's Stop is a broadcast to a receiver the handler registers itself, so
the app declares no component.

## Home Assistant

The bridge keeps one MQTT connection, with a retained last will of `offline` on `<base_topic>/<device id>/status`.
Each entity's config goes to `<prefix>/<kind>/x_control_<device id>/<plugin>_<entity>/config`, retained. Its value
goes to `.../state`, its attributes to `.../attributes`, and commands arrive on `.../set`. Values are published as they
change. Everything is announced again when `<prefix>/status` says `online`. A retained config under this device's node
that no entity has now is cleared. The connection is tried again with backoff from one second to a minute.

## System Bridge

The server copies System Bridge 5.31's API as Home Assistant's integration (connector 5.29) reads it:

- `/api/health` without a key, reporting version 5.31.3, since Home Assistant needs 5.28.6 or newer.
- `/api/websocket`, signed in by one `{"type":"auth","key":...}` frame; a wrong key gets `BAD_KEY` and the socket closes.
- Every frame carries only `id`, `type`, `subtype`, `data`, `message` and `module`, since the connector refuses any other key.
- `GET_DATA` answers every module asked for, never with null.
- `REGISTER_DATA_LISTENER` sends a snapshot at once. After that, changed modules are pushed every 10 s for media,
  battery and audio, and every 30 s for the rest.
- Keys follow System Bridge's `system-bridge_client_<43><checksum>` format, and only their SHA-256 hashes are kept,
  in `system-bridge-keys.json` beside the identity. Pairing codes last ten minutes, in memory.
- The uuid clients know the computer by is its KDE Connect id written as a UUID. The same uuid is in the mDNS TXT
  record of `_system-bridge._tcp`, with `ip` and `port`.
- Media folders are the home folder's usual ones. A path is followed through links and refused outside its folder.
  Files are served by HMAC-signed links that last a day at most.

## Next

- A daemon on every computer reporting to a central one, so the page shows every machine.
