# Architecture

## Layout

| Folder | Holds |
| --- | --- |
| `src/shared` | the store (settings, run commands, history), what devices say about themselves and ask of each other, plugin manifests |
| `src/server/plugins` | the bundled plugins, one file each, on the X-App plugin host |
| `src/server/system` | what plugins ask of the computer: the Linux desktop and its readings, an Android phone (`android.ts`), or a pretend one for tests and the dev server |
| `src/server` | the control core (`control.ts`), the same on a computer and a phone, and the web server |
| `src/daemon` | the desktop app's daemon, on a Unix socket, and the phone's (`phone.ts`) |
| `src/java` | the Android handlers the phone's daemon calls through X-App's bridge |
| `src/main`, `src/preload` | Electron's window, tray and login entry |
| `src/web` | the React page every target draws |

## Plugins

A daemon plugin provides a `device_feature`: values about this device and commands it answers, below. On or off and
each plugin's settings are kept in the `plugins` setting, which the daemon and the page both read and which syncs.

Every manifest names its kind, by what the plugin does: Status, Control, Communication or Sharing (`plugin_kinds` in
`src/shared/plugins/manifests.ts`). X-App's Plugins page lists them grouped by kind, with each one's on or off and
settings in its dialog, and adds plugins from a zip or a web address. An added plugin is synced to the owner's other
devices and unpacked into the plugins folder; its page side loads at once, and so does its daemon side on a computer.

X-Control speaks no other program's protocol. One, such as an export to Home Assistant, belongs in an added plugin.

## X-Control's own devices

Every computer runs X-Control with its own daemon, and the devices are the ones linked through X-App's sync (Settings,
under Sync). There is no second pairing: X-App links the devices, syncs their data, seals the commands between two of
them and checks each one against the device's own list (X-App's `docs/permissions.md`).

A plugin takes part by providing a `device_feature` (`src/server/plugins/api.ts`):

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

![A device's page with sample data: its battery, connection and session, then its media players, speakers and power controls](public/assets/screenshots/device.png)

The Devices page is one list of X-Control devices, this one and each one linked, each a card with its name, kind,
battery and whether it is online; names, kinds and reach come from X-App's sync status, the rest from these rows. A card
opens that device's page (`src/web/devices/DeviceView.tsx`), which the same code draws for this device, another computer
and a phone: its readings, its players and speakers with their controls, its power, notifications and saved commands, a
button for each other command it offers, and a field for a command that takes text. X-App carries commands to other
devices only, so this device's page runs its own through the host table `this_device` (`run_own_command`), which reaches
the same plugins. A command marked `from_others_only`, such as a ring, is left out there.

`run_own_command` runs at once for the owner's page: the window on the device, or a browser signed in. Any other caller
is checked as a linked device is: a token needs a grant for the command's Commands scope, over HTTP and MCP, and an AI
client on this computer, which nobody signed in, is held to the Standard template, so it never runs a sensitive command.

| Feature | Plugin | Kind | Scope |
| --- | --- | --- | --- |
| Battery | `battery` | state `charge`, `is_charging` | `status` |
| Connection | `connectivity_report` | state `online`, `wifi_network`, and on a phone `network` | `status` |
| Ping | `ping` | command `send_ping`, a notification naming the asker as this device's list of devices names it | `find` |
| Ring | `findmyphone` | command `ring` | `find` |
| Clipboard | `clipboard` | command `set_clipboard` (`text`) | `clipboard` |
| Share | `share` | commands `share_text` (`text`), `share_link` (`url`, http or https only) | `share` |
| Saved commands | `runcommand` | state `saved` (each saved command's `id` and `name`); command `run_saved_command` (`id`) | `run` |
| Media players | `mpris` | state `player:<name>`, and on a phone `access`; commands `media_play`, `media_pause`, `media_play_pause`, `media_next`, `media_previous` (`player`), `media_set_position` (`player`, `position` in ms), `media_set_volume` (`player`, `volume` 0 to 100) | `media` |
| Speakers | `systemvolume` | state `sink:<name>`; commands `speaker_set_volume` (`sink`, `volume` 0 to its `max_volume`), `speaker_set_muted` (`sink`, `muted`), `speaker_make_default` (`sink`) | `media` |
| Session | `lock` | state `locked`; command `lock_session` | `power` |
| Notifications | `notification` | state `notice:<id>` (`app`, `title`, `body`, `at`, `actions`, `can_reply`), and on a phone `access`; commands `notification_dismiss` (`id`), `notification_dismiss_all`, and on a phone `notification_act` (`id`, `action`, a button's label as the row has it), `notification_reply` (`id`, `text`) | `notifications`, the reply `messages` |
| Power | `power` | state `profile` (`active`, `available`), `brightness`, `kept_awake`; commands `power_suspend`, `power_hibernate`, `power_restart`, `power_shutdown`, `power_set_profile` (`profile`), `power_set_brightness` (`brightness` 1 to 100), `power_keep_awake` (`on`) | `power` |
| Processor and memory | `processor` | state `processor` (`model`, `cores`, `busy`, `load`), `memory` (`used`, `total_gib`, `swap_used`), `gpu:<id>` (`name`, `busy`, `memory_used`), `started`, `restart_needed` | `status` |
| Disks | `disks` | state `disk:<mount>` (`used`, `total_gib`, `free_gib`), `traffic` (`read_kb`, `written_kb` a second) | `status` |
| Network | `network` | state `address`, `wifi` (`network`, `signal_dbm`), `card:<name>` (`download_kb`, `upload_kb` a second) | `status` |
| Temperatures | `temperatures` | state `sensor:<id>` (`label`, `celsius`) | `status` |
| Session use | `session` | state `user`, `idle_since`, `camera`, `microphone`, `speakers` | `power` |
| Services | `system_services` | state `service:<id>` (`unit`, `user`, `state`, `running`); command `service_set_running` (`service`, `running`), only for the units the plugin's settings name | `run` |
| Remote typing | `desktop_controls` | command `type_text` (`text`) | `run` |

X-Control declares these scopes, each in Data and in Commands; a sensitive one needs a grant naming it, so Standard never
reaches it. `notifications` is sensitive in Data only, as X-App's `docs/permissions.md` marks it: Standard is sent no
notification, yet may dismiss them. A request waits two minutes, `power` and `run` ten.

| Scope | What | Sensitive |
| --- | --- | --- |
| `status` | battery, network, load, disks and temperatures | no |
| `find` | ping, ring | no |
| `clipboard` | the clipboard | no |
| `media` | media players | no |
| `power` | suspend and shut down, the session's lock and use | yes |
| `notifications` | notifications | in Data |
| `share` | text and links | no |
| `run` | run commands, services and typing | yes |
| `messages` | messages, and replying to a notification | yes |

Readings that move all the time, such as the load and traffic, are written only by the minute's read, rounded so a small
change is none: whole percentages, kB and degrees. When the computer started and since when it is idle are kept as
moments, not as lengths that grow. A player's position is kept as `{ at, ms, rate }`, where it was at a time and 0 while
paused, or while playing 1 or the speed a phone's player gives; the page works out where it is now, and the row is
written again only when a reading strays more than two seconds from that, as after a seek or a pause.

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
`CloseNotification`. A computer does not offer acting on another program's notification or replying to it: the
freedesktop interface lets only the server invoke an action. A phone offers both, below, and a device's page draws the
buttons and the reply field only where the device offers the commands and the row says it takes a reply. The apps to
leave out are the plugin's setting, names split at commas.

Each device's page lists its notifications in a table with dismiss and dismiss all, a row opening the notification with
its whole text, its buttons and the reply field, and on the desktop app a switch, off at first, shows that device's new
notifications on this computer's desktop as well (the local setting `notification_mirrors`, read by
`src/server/notice_mirror.ts`). A mirrored notification goes when its row goes, that is when it closes on the other
device. Ones the device showed before the switch was turned on are not shown, and one from X-Control itself is never
mirrored. Closing a mirrored notification here does not yet close it there: X-App gives the daemon no way to ask another
device, only the page.

Shared text and links are told in a notification naming the sender as this device's list of devices names it; then text
goes onto the clipboard and a link opens in the browser, as the plugin's settings say. Only http and https links are
taken, so another device cannot open a local file or a program's own link handler. Files are not shared between X-Control devices yet: a synced file travels with the rows that name it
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
`phone_services` (`src/server/phone.ts`) instead of `control_services`, and its imports never reach the Linux services
or the plugins only a computer runs (`tests/phone.test.ts` checks the import graph). The core is the same as on a
computer. The phone links with the other X-Control devices through X-App's sync, over TCP and relays.

The phone runs eight plugins, for their device features: `ping`, `battery`, `clipboard`, `findmyphone`,
`connectivity_report`, `systemvolume`, `notification` and `mpris`. Added plugins from the plugins folder are not loaded
on the phone.

Plugins reach Android through `android_services` (`src/server/system/android.ts`), a `SystemServices` over X-App's
`phone_bridge()`, which calls the Java handlers in `src/java/com/xtechlaboratories/xcontrol/`:

| Service | Handlers | Notes |
| --- | --- | --- |
| Battery | `battery.read`, `battery.watch` → event `battery.changed` | the row is written at once on a change |
| Network | `connectivity.read`, `connectivity.watch` → event `connectivity.changed` | state `online`, `network` (`wifi`, `cellular`, `ethernet`, `vpn`, `other`), `wifi_network` only where Android gives the name without the location permission, which X-Control does not ask for |
| Ring | `ring.start`, `ring.stop` | the alarm sound on the alarm stream, looping, until its own notification's Stop, swiping it away or `ring.stop`, which also takes back the plugin's notice; a silenced alarm stream is raised for the ring and set back |
| Clipboard | `clipboard.write` | Android lets only the app in front read the clipboard, so the phone never sends its own |
| Media volume | `volume.media`, `volume.set_media`, `volume.set_media_muted` | the media stream as the one speaker `media`, its volume in the phone's own steps, through the speakers' feature as it is |
| Notifications | `notices.list`, `notices.dismiss`, `notices.act`, `notices.reply`, `notices.access`, `notices.open_access`, `notices.open_app_info` → events `notice.shown`, `notice.closed`, `notices.access_changed` | other apps' notifications, once the user allows notification access |
| Media players | `media.list`, `media.act`, `media.set_position`, `media.set_volume`, `media.watch` → event `media.changed` | each app's newest media session as a player by the app's name, with the same access |

`SystemServices` has three parts only a phone fills: `connectivity()`, `notice_access` for the access above, and
`watch(change, listener)` for a change the device tells of. Everything else on the phone answers as a computer without
it: no readings, no battery where `battery.read` is missing, no speaker where `volume.media` is, and a refusal for the
rest, so a plugin whose handler is missing offers nothing rather than failing the start.

Notices, such as a ping naming the sender, go through X-App's host as on a computer (`HostContext.notify`), which on
the phone shows them as Android notifications through X-App's own `notice.show` and follows each kind's switch.

### Notification access

Android shows an app other apps' notifications, and their media sessions, only once the user allows it notification
access. `NoticeListener`, a `NotificationListenerService` declared under `components` in `capacitor.config.json`, runs
in the daemon's own process, so it hands each notification to the daemon over the bridge without a second hop. The
`notification` and `mpris` plugins each report whether the access is allowed under the key `access`; while it is not,
the phone's own page says why it is needed, with buttons that open Android's switch and its App info screen
(`open_access_setting`, for that page alone), and another device's page of the phone says where to allow it. Android
greys the switch out for an app installed from outside a store until the user chooses Allow restricted settings under
App info, which the page says too. Allowing it or taking it away reaches the rows at once.

- A notification's number is made from Android's key for it, so it stays the same when the daemon starts again.
- Left out are X-Control's own notifications, those that keep running (a call, a download, a player), those an app keeps
  on the phone alone, a group's summary and those showing progress. One shown again with the same words writes nothing.
- Replying is in the sensitive Commands scope `messages`, since a reply speaks as the owner; dismissing and pressing a
  button are in `notifications`.
- A button is pressed by its label and a reply goes through the notification's own reply field. One the app asks to have
  the phone unlocked for is refused while it is locked. A button that opens a screen on the phone may do nothing:
  Android lets no app in the background open one.
- Android 15 hides one-time codes in notifications from every such listener, so they show as hidden here too.
- A media session tells of every change, and Java passes one on only when more than its position moved as expected.

Not on the phone yet, each for a later change:

- Telephony, messages and contacts.
- Locking the phone, which needs device admin.
- Receiving shared text, links and files.
- Saved commands.
- The Wi-Fi network's name, which needs the location permission.

The network service needs `ACCESS_NETWORK_STATE`, declared under `permissions` beside the handlers in
`capacitor.config.json`, which `x-app-android` adds to the manifest. The other handlers need no permission beyond the
daemon's own (posting notifications), only the access above; the ring's Stop is a broadcast to a receiver the handler
registers itself, so the notification listener is the only component the app declares.

## What an older version left

The tables `paired_devices` and `device_states`, from when X-Control spoke KDE Connect, stay in the database and nothing
reads them; their migrations are released, so they stay too. Settings kept then for Home Assistant and System Bridge
stay on their device: they never sync or export, and the broker's password stays hidden.

## Next

- A daemon on every computer reporting to a central one, so the page shows every machine.
