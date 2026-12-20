# Changelog

## 2.1.0 – 2026-12-20

### Added

- Adds optional GPON/SFP sensors, optical levels and fiber utilization for FRITZ!Box fiber models, displayed in a new GPON dashboard page.

All notable changes to this integration are recorded here.

## 1.25.2 – 2026-12-14

### Fixed

- Devices with Wi-Fi 7 multi-link (MLO) could show "Access Point: not assigned", without signal and data usage, because the mesh lists them under the address of a single link. They are now matched by their own address; with several links, the one with the highest possible data rate counts ([#8](https://github.com/bertel2020/HA-fritzbox_network/issues/8)).
- Devices and repeaters behind a switch showed as "Not assigned" or without an uplink. They now belong to the box or repeater the switch hangs on. Switches themselves are still not shown.
- Repeaters with two Wi-Fi links showed one or the other, depending on the order of the data. The faster one now counts.
- Uplink of repeaters: download and upload were swapped, the signal came from the wrong end of the link, and the band could be missing (since 1.25.0).
- Sensor "Uplink": where the mesh names no link, the "connection" attribute says cable or Wi-Fi, from the device list of the box. The state stays unknown.
- Panel and card: wired devices that are on and have no access point assigned show the cable icon instead of "?".

## 1.25.1 – 2026-12-12

### Fixed

- Panel: the mesh repeaters show up under "Network → Addresses" with their IP address and no longer count as free; a repeater that is switched off shows as offline ([#12](https://github.com/bertel2020/HA-fritzbox_network/issues/12)).
- Panel: a repeater that is switched off also shows as offline in the device picker of the capture and the filter. As for devices, the consider-home period applies ([#12](https://github.com/bertel2020/HA-fritzbox_network/issues/12)).
- Panel: devices that are on now and that the filters of the options leave out (hidden, private MAC addresses, excluded by the device selection) show up under "Network → Addresses" with their IP address and no longer count as free. Devices hidden on purpose appear there too, and in the exports of the address plan, with name and address ([#12](https://github.com/bertel2020/HA-fritzbox_network/issues/12)).
- Panel: the mesh repeaters are among the suggestions for the gateway of a new route ([#12](https://github.com/bertel2020/HA-fritzbox_network/issues/12)).

## 1.25.0 – 2026-12-10

### New

- "Access point" sensor: attributes with the MAC address of the access point, connection type, band and network name ([#1](https://github.com/bertel2020/HA-fritzbox_network/issues/1)).
- Diagnostics: for the box and the repeaters, how they are linked and all their links, without MAC addresses. Helps when a repeater shows "no link known".

### Changed

- Panel: "last online" gives the time for today and yesterday, else the date; the filter "New" also says since when the device is known. The device page says "Offline since …" ([#1](https://github.com/bertel2020/HA-fritzbox_network/issues/1)).
- Overview: devices on a weak signal stand in one note with their names, and it opens the device list with the filter "Weak link" ([#1](https://github.com/bertel2020/HA-fritzbox_network/issues/1)).
- The "Access point" and "Uplink" sensors name the box and the repeaters as the panel does (the name in the device list of the box) instead of the model name, so two repeaters of the same model can be told apart.

### Fixed

- Panel: "today" and "yesterday" count calendar days. A device last online yesterday at 10 pm showed as "today" in the morning.
- Wired repeaters showed "no link known" when the box lists the link under another MAC address of the repeater or the repeater hangs on another repeater. The link is now found along the way from the box, and where the mesh names none, the device list of the box tells cable or Wi-Fi ([#1](https://github.com/bertel2020/HA-fritzbox_network/issues/1)).
- Packet capture: while the ring buffer runs on the chosen device, the locked form says why and what to do. Below the interface it says that a capture records exactly one ([#1](https://github.com/bertel2020/HA-fritzbox_network/issues/1)).
- Setup failed with "Connection to the FRITZ!Box failed" when the box took longer than 10 seconds for the mesh list (e.g. a FRITZ!Box 7590 with a second box in the mesh). The lists of the box (mesh, devices, events) may now take up to 60 seconds; connecting still times out after 10 seconds ([#10](https://github.com/bertel2020/HA-fritzbox_network/issues/10)).

## 1.24.0 – 2026-12-09

### Changed

- Panel: the sub-tabs (for example Connection, Data volume, Port forwarding, VPN) are a flat row with an underline instead of a box and take less height. On the Addresses and Routes pages they share a row with the buttons of the page.

### New

- Diagnostics: interfaces and connections of the devices in the mesh data, without MAC addresses and names but with the vendor. Helps when a device is not assigned to an access point ([#8](https://github.com/bertel2020/HA-fritzbox_network/issues/8)).

### Fixed

- Panel: the repeat field of the password dialog is as wide as the first (which carries the eye button).
- Panel: Box › Status: the note on the charts also mentions tapping, not only the mouse.
- Panel: Connection test: the reason of a failed step is shown in full instead of cut off, and the result is announced to screen readers. Links that are a whole sentence (for example under the connection card) wrap.
- Clean-up: after removing devices the focus lands in the list instead of vanishing, and “N removed” and “M not removed” are one message instead of the second covering the first. After applying the filter settings the focus stays on the chosen mode.
- Panel: If reading the clean-up list or the settings of the filter page fails, the message with “Try again” appears on that page; before, the error screen replaced the whole panel including its navigation.
- Panel: Links inside sentences (for example the gateway of a route) use the theme's link colour instead of the browser's blue, which was barely readable in the dark theme.
- Panel: Long device names and vendor details in the device list, the picker of the filter page and the clean-up are wrapped instead of cut off; the paging of the device list is tidier on a phone.
- Panel: The disabled primary button (for example “Restart”) is legible in the dark theme: a muted surface instead of a half-transparent accent colour.
- Panel: Toasts stay up to 12 seconds depending on their length instead of a fixed 4.5 seconds.
- Panel: While a new password is being set, the focus stays in the dialog, the fields are locked and “Setting …” is announced.
- Moving over from FRITZ!Box Tools: the entities that could not be carried over or put back stay listed after a page reload; after a partly failed undo the entities are listed under “… could not be put back” (before, only a number in the toast).
- Phone statistics: the heat map table fits narrow screens without sideways scrolling, and the day column stays put when it does scroll.
- Addresses page: in networks larger than a /24 (for example /21) you can choose the block that map and list show. Until now only the /24 around the box was visible. The DHCP range counts for the whole network, also when changing it. The search also finds devices and entries of other blocks, and an address used twice in another block is listed under “Things to look at” ([#9](https://github.com/bertel2020/HA-fritzbox_network/issues/9)).
- Panel: after paging to a page, after the box restart and after "Later" in the migration banner, the focus lands on the title of the open page again instead of a hidden title of an earlier page.
- Addresses: in a narrow panel (phone) the page opens the list instead of the map of 256 cells; whoever picks the map keeps it.
- Panel: on a phone the sub-tabs and the sort headers of the address list are 44 px high and easier to hit.
- Panel: when paging from device to device the focus stays on the title of the page instead of being lost when the page is drawn again.
- Panel: on a phone the input fields, the close cross and the colour choice in the address dialogs and the route form are easier to hit (44 px area).
- Panel: on a phone, on the device page "Back", the entries of the "More actions" menu and the input field of the dialogs (rename, fixed address, new group) are 44 px high.
- Wi-Fi: in the dialog with the QR code of the guest network, "Show password" and "Copy password" had no effect or ran twice, because every click was handled twice. On a phone the password fields are also 44 px high.
- Panel: in the dialog "Restart the box?" the last point of the list was cut off on a phone and only visible by scrolling inside the list. Lists in dialogs now show up to 280 px before they scroll.
- Panel: the placeholder in the search field of the command palette ends in "…" on narrow screens instead of being cut off in the middle of a word.
- Panel: long automation names in the switch-over list wrap on a phone instead of being cut off, and a long confirmation dialog opens at its beginning with the question instead of at the buttons.
- Switch-over: after "Carry over settings" and after "Undo" the focus stays on the button that takes the place of the one pressed instead of being lost.
- Switch-over: when some entities fail while carrying over, "n of them could not be carried over" is shown together with the number that were carried over in one message (the second one replaced the first). After an error the focus stays on "Carry over settings".
- Switch-over: what could not be carried over is listed under the "Carried over" note with the entity and the reason (changed since it was read, refused by Home Assistant). When undoing, the message says how many could not be put back.
- Switch-over: the error "entities could not be read" is announced to screen readers, and after "Check again" the focus stays on the button.
- Switch-over: the "Switch over" tab stays while its page is open, also while "Check again" reads and when reading fails or FRITZ!Box Tools is missing (it vanished under the user).
- Panel: on touch devices (coarse pointer) the filter chips, toggles, menu entries and page buttons are at least 44 px high too, no longer only up to 600 px wide (tablets).
- Dialogs: when a dialog is taller than the screen (the switch-over dialog on a phone in landscape, say), its buttons stay visible at the lower edge instead of lying below the visible area.
- Dialogs: the buttons of the "Address groups" and "Entry" dialogs stay visible at the lower edge on a short screen too.
- Wi-Fi: on a short screen (a phone in landscape) the QR code of the guest access is smaller, so that the password under it is in view without scrolling.
- Dialogs: with very little room (a phone in landscape with the on-screen keyboard) an input field no longer lies under the fixed buttons but is scrolled above them.
- Wi-Fi password: when setting it fails, the focus is back in the first field instead of being lost (the button pressed was disabled while it ran).
- Wi-Fi password: the Enter key in one of the fields sets the password once the rules are met (it did nothing before).
- Panel: "Try again" on the error cards and "Check connection" keep the focus: when the button is gone while it loads or checks, the focus goes back to it when it returns.
- Box and Internet: the addresses "before" and "now" after "Reconnect" are shown one below the other in two columns on a phone, instead of breaking side by side (the list was not a grid). After "Restart now" the focus goes back to "Restart" once the box is back.
- Box: "Check again" after a restart that takes too long keeps the focus instead of sending it to the page heading. Once the box is back it goes to "Hide".
- Phone: the card "Phone needs FRITZ!Box Phone" was wider than the screen on a phone and had no padding; the title and the names of the features now wrap instead of being cut off.
- Panel: a button without a key of its own (paging of the tables, choosing and deleting routes, "Select all") keeps the focus when the page is drawn anew.
- Phone: an open call row shows the whole name and the line below it (time, kind, device) over several lines instead of cutting it with "…"; the details do not repeat them.
- Phone: the name and date of a message on the answering machine wrap instead of being cut with "…"; the play button is 44 px on touch devices.
- Phone: the line under a figure of the statistics ("Ø 6 min per call") wraps in landscape too instead of being cut with "…".
- Phone › Statistics: long names in the rankings wrap instead of being cut off, and a caller with neither name nor number is shown as "Unknown" instead of an empty line.
- Phone › Statistics: a named caller that was recognised as spam now carries the red note "suspected spam" behind the number in the rankings too; before it only showed for numbers without a name.
- Phone › Statistics: in privacy mode a row of the ranking keeps the focus when it is tapped and the name is shown (before, the focus was lost).
- Phone › Statistics: in privacy mode "Per own number" shows the own numbers shortened, not in clear. The note below no longer names fields (`called_number`) but explains in one sentence how the count works.

## 1.23.0 – 2026-12-05

### New

- Running captures show from everywhere: a red dot at the “Box” tab (a blue ring while only a ring buffer runs), a note with the time left in the overview, and afterwards “saved” or “failed” in “Last 24 hours”.
- Capture page: the devices in “Only traffic of” and “Add a device” can be searched by part of the name, IP address or MAC. Devices online come first, what is in the filter already is marked.
- Ring buffer: it can record on longer after the trigger, up to 10 s less than the time span (at most 1790 s instead of 300), also in the action `ring_save` and the blueprint (import it again for that).
- Capture: downloaded files begin with date and time and name what recorded them (`Box` or the name of the repeater).
- Packet filter: “Add a device” offers the box and the repeaters too.
- Ring buffer card: **Discard** ends a running buffer after asking, without saving a file.
- Overview: a ring buffer that needs a look is listed under “What stands out” and marks the “Box” tab. “Last 24 hours” names saves and failures, the “Box” tile that ring buffers run.
- Device page: the fixed IPv4 address of a device can be set, changed and removed in the FRITZ!Box. Before, it is checked that the address fits the home network and is free; afterwards it is read back from the box. Needs the right to change settings; not for the box, repeaters and guests. The request was recorded on a FRITZ!Box 7590 AX with FRITZ!OS 8.25; a field test on a 7590 with FRITZ!OS 8.51 confirmed the write.

### Changed

- Analysis of a capture: totals as tiles, the protocols as a bar, the conversations as a table with the device on the left, names of services and shares, the DNS names in columns; it can be closed. Own devices are named with IPv6 too (by their MAC address), other ends after the DNS answers and TLS connections in the file. Nothing is asked outside.
- Overview: the button “Refresh” above the tiles is gone, the tiles move up. The quick action “Read the devices again” reads at once and fetches the same data.
- Capture page, layout: capture and ring buffer share one grid. Duration, time span and maximum size are short fields with their unit inside, “Start recording” stands below all fields, “Detect Wi-Fi bands” is a text button at the interface (explained under “How does it work?” too). The trigger is one row, the buttons of the list of files a column of their own.
- Ring buffer card: with several devices the heading names whose recording is being set; among the running buffers the box is always on top. Where the wait of the trigger is too long, the message names the buffer that limits it.
- Capture page, a clearer ring buffer card: at the top each recording device is listed with its state (running, off, login refused), the box first, with the buttons of a running buffer and why one ended. Below come the “Settings per device” with the choice of the device, then the folding section “Save automatically”, which applies to all ring buffers and, folded, shows the saved trigger as a sentence. The buttons are clearer: “Save settings”, “Save settings and restart”, “Stop and save”. With repeaters, running captures also list the box first.

### Fixed

- Phone, call list: the arrow at the right of a row opens and closes the details.
- Ring buffer: each buffer waits after the trigger no longer than it holds; a discarded or ended one takes its waiting save along.
- Capture page: the device search copes with keyboards that compose characters, keeps its place in the list across updates and closes when the focus leaves it. For a repeater capture the overview names the Wi-Fi band again.
- “1 devices on a weak connection” now reads “1 device”.
- Ring buffer, “Save automatically”: the three fields of the trigger are level again.
- Where the packet filter of a ring buffer was refused, or the buffer ended for another reason, only the list of files said so. The ring buffer card says it itself now, as it does for a save that failed.
- Capture page: red error messages are easier to read in the dark theme.

## 1.22.0 – 2026-12-04

### New

- **A password per repeater:** where a newly chosen repeater does not accept the login of the box, the options ask for its password right away (and its user, if switched on there); it is changed and removed there with “Change the login of a repeater”. Where the login is refused later, a repair with the same fields appears. The panel and the sensor “Ring buffer problem” name the refused login.

### Changed

- Capture page: the ring buffer comes right below the capture, the kept files follow as a card of their own at the end. The choice of the interface is wider. The examples of the packet filter are folded, the same fields have the same name now (“Only traffic of”, “Maximum size”), and the notice of a repeater that refuses the login leads to the repairs.
- Capture page, operation: the entities found for the trigger can be walked with the arrow keys; “Analyse” and “Download” tell screen readers the file, and the cards have headings.
- On a phone the chosen page is in view in the row of tabs.

### Fixed

- Capture page: a long packet filter or trigger name in the list of files made the page too wide on a phone; while a capture ran, “Stop” sat as a wide bar below the progress.
- A repeater with another password was asked with the login of the box every 5 minutes and filled its log with that. After two refusals this happens only every 6 hours.
- Repair for devices offline for long: its form could not be opened in Home Assistant.

## 1.21.0 – 2026-12-04

### New

- **Packet filter** for captures and ring buffers (syntax of tcpdump, e.g. `host 192.168.178.21 and tcp port 443`): in the panel with “Add a device”, on the device as an entity, in the action `capture` as the field `filter`. The box applies it itself, on home network and Wi-Fi interfaces (`1-…`) only; on the internet connection it ignores it, so it is locked there. Tried with one box and one repeater.
- **Set up the ring buffer on the device:** interface, duration, size limit and packet filter (at most 255 characters) are entities on the box and on every controlled repeater. The interface shows names with the id in the language of Home Assistant (the id alone in the attribute `interface`).
- New sensors “Ring buffer running” (with details as attributes), “Ring buffer problem” and “Last ring buffer save”. The diagnostics download tells the state of the ring buffers.
- Action `fritzbox_network.ring_save`: saves the ring buffer of the box, of a repeater or all of them, after a wait if wished. With it a blueprint “Save the ring buffer on an event”.
- “Save on reload and stop” (on by default) for all ring buffers, a switch on the device of the box and a checkbox in the panel. Switched off, what they hold is dropped when the integration is reloaded or Home Assistant stops or restarts. The trigger, the buttons and ending a ring buffer still save.
- Panel: when removing a single offline device, “Also delete in the FRITZ!Box” deletes it from the device list of the box as well. This cannot be undone.

### Changed

- **Please note before updating:** the ring buffer options of the integration are gone. Their values are taken over once at the first start, an autostart becomes “on”. If you go back to an earlier version afterwards, the ring buffer settings are gone there and have to be entered again; note them if you need them.
- The ring buffer is set up in the panel (Box › Capture) or on the device; both show the same values. Changes count from the next start, without reloading the integration. A ring buffer that is on comes back after a reload and a restart until you end it.
- The ring buffer card is rebuilt, with the sections “Recording” and “Save automatically”. While a buffer runs there is “Save and restart”.
- The trigger is in that card and counts at once: search the entity by name or id, see its current state, choose the triggering state from a list that fits it, empty the field with ×, remove the trigger with a button. “Keep recording” shows how much the file holds before and after, and has to be shorter than the time span.
- Switch and button of the ring buffer are enabled on the box (also those earlier versions created disabled) and exist for every controlled repeater, disabled at first there together with the settings. The button is always available and reports an error when nothing runs.

### Fixed

- Controlled repeaters: when a repeater refuses to read a Wi-Fi network with the UPnP error 401 or 504, firmware, uptime and the other networks stay available. A guest network that cannot be read counts as unknown, not as off.
- Ring buffer trigger: the entity being unavailable or unknown for a while saves nothing any more; a change that happens across it (such as on, unavailable, off) still counts.
- Ring buffer: off and on again at once no longer fails; “Save and stop” says “saved” only when a file was written; a ring buffer that gets nothing is a warning in the log; refusals at the switch tell the reason plainly.
- Options: the ring buffer sections appeared empty when reopened, and saving once more removed the trigger, its state and the chosen repeater. If that happened to you, set them up anew in the panel.
- Capture page: the regular reading no longer closes an open choice or swallows clicks.
- Switching WireGuard connections: the login to the web interface is no longer replaced by the TR-064 login.
- Connection test: the 3 day view reckoned with 9 days. Each bar stood for 2 ¼ hours instead of 45 minutes, and the course was crowded into the right third.

## 1.20.0 – 2026-12-03

### New

- Panel, packet capture: a controlled repeater can run a ring buffer too, at the same time as the one of the box. The trigger saves every ring buffer that runs; ending, reloading and stopping Home Assistant save them as well.
- Options: section “Ring buffer on a repeater” (repeater, autostart, interface, size limit). The chosen repeater gets the switch and the button of its ring buffer on its device, disabled by default.

### Changed

- The size limits of all running ring buffers together are limited to 500 MB of memory.
- The last 30 captures are kept (20 before).

### Fixed

- Panel, packet capture: the progress bar of the running ring buffer shows again.

## 1.19.0 – 2026-12-03

### Changed

- Options: the ring buffer settings have a collapsible section of their own, with short names and help texts. Duration and DSL noise margin are number fields with a unit instead of sliders that showed no value.
- Panel, packet capture: every save of the ring buffer says what caused it: the entity, a button, ending the ring buffer, a reload of the integration (also on saving the options) or the stop of Home Assistant. Older saves are still listed as “ring buffer” only.
- Actions with several boxes: `capture`, `set_route` and `set_guest_wifi_password` have a field "Box" (`config_entry_id`). Where more than one box fits, they now report an error instead of taking the first. With several boxes, add the field to your automations.
- The FRITZ!Box device as a target: `capture` records all traffic of that box; `set_name` and `wake_on_lan` refuse it instead of acting on the box's entry in its own list of devices.
- Fixed IP addresses: which devices always get the same address is now read for all devices with a single request instead of device by device. The address page of the panel and the "Address assignment" sensor are complete much sooner. Where the box does not answer it, or not clearly, devices are read one by one as before.

### Fixed

- Panel, packet capture: a repeater whose name was not known at the start no longer stays listed by its MAC address only.
- Dashboard cards subscribe again after the integration reloads instead of staying empty. A failed subscription is retried at growing intervals, and not at all without the rights for it.
- Links from the cards open the panel with the box of the card.
- Panel: switching the box leaves neither the device of a capture nor blocked buttons behind, and late answers of the old box are dropped.
- Panel: "Read the devices again" reports an error when the box does not answer.
- A failed read of the mesh no longer turns the box and the repeaters into ordinary devices with blocking switches.
- The ring buffer is saved and ended when Home Assistant stops.
- The interfaces of a repeater are read even after its web session has expired.
- The session ID of the box no longer shows in errors from reading its lists, nor in the debug log of `fritzconnection`.
- README: the connection test connects to the internet; this is now said there.

## 1.18.0 – 2026-12-03

### New

- Panel, packet capture: record on a repeater chosen for control instead of the FRITZ!Box (its Wi-Fi access points and network), also while the box records or its ring buffer runs. The list of files shows where a capture came from. Tried with the FRITZ!Repeater 1200 AX. Ring buffer and action stay with the box.
- Phone page: the note that the entry of FRITZ!Box Telefon may belong to another box can be dismissed (remembered in the browser).

### Changed

- Options: choose the interface of the ring buffer from a list of the box (with the detected Wi-Fi band). You can still enter an id yourself.
- Phone page: when the entry of FRITZ!Box Telefon belongs to another box of the same mesh (say the one with the DECT base), only the mark "in the mesh" shows instead of the warning.

### Fixed

- Home Assistant no longer logs that the integration sets device data in a deprecated way (it would have stopped working with Home Assistant 2027.12).

## 1.17.3 – 2026-12-01

### Fixed

- The options dialog opens in the UI again (since 1.16.0 "Configure" failed because the ring buffer interface could not be rendered). The interface is now a text field and is validated on save.
- The device history, data volume, VPN sessions and internet events are saved regularly again. Until now each change pushed the write time further out, so the file was hardly ever written while running, and a crash or power failure lost the data since startup.
- When the box cannot be reached (it restarts, a timeout), switches, buttons, selects, the firmware install, the services and the panel now report the translated error instead of showing the raw connection error and writing a traceback to the log.
- If the box answers one of the internet connection queries with an error (such as 501 or 820), only that query is left out. Before, the whole internet branch failed and no internet sensors were created.
- A running ring buffer or capture is ended when Home Assistant stops, and the ring buffer content is saved. Before, the read kept running and Home Assistant reported a thread still running at shutdown.
- With debug logging on, the log no longer holds the Wi-Fi password: fritzconnection redacts the answers of the box (`redact_debug_log`), and a filter on the logger redacts the requests. The session ID of the web interface is removed from error messages.
- The installed firmware version (update entity, device, panel) follows an update of the box without restarting Home Assistant. It is read from the mesh.
- "Undo" of the settings takeover puts back only what the takeover set and what is still unchanged. A name, area or label changed later stays.
- The panel no longer sets the access profile of a device without an IPv4 address, and reports it as it does for internet access and priority.
- Removing the integration also deletes the record of the takeover from the core integration.
- A stream whose record sizes are wrong is refused by the ring buffer instead of letting the buffer grow without end. Saving the ring buffer no longer needs the memory of the buffer a second time.
- The capture state reads the options in the event loop, not in the worker thread.
- fritzconnection no longer keeps a cache in the user's home folder.
- The guest Wi-Fi QR code is read again at the next request after a read error, not only after an hour.
- The capture service reports an invalid interface or device as such, not as "already running".
- Reauthentication and reconfiguration log unexpected errors.

## 1.17.2 – 2026-11-30

### Changed

- The integration now looks devices up in the device registry only within its own config entry (`async_get_device_by_identifier` and `async_get_device_by_connection`). The former `async_get_device` lookup is deprecated in Home Assistant because identifiers and connections are no longer unique across config entries.

## 1.17.1 – 2026-11-29

### Changed

- Panel, Data volume page: The tiles there also name **Download** and **Upload** in words (percentage in brackets) instead of only ↓ and ↑.
- Panel, device page: The list of entities is calmer: on wide screens each entity is one line (name with type, ID with the copy icon, status as a dot with a word, switch at the end), on narrow ones the ID stands under the name. Where an entity is named like its ID, the type (such as "Device tracker") stands instead of the name.
- Panel, device page: The tiles of the data volume are easier to read: the range and the total share a line, the amounts are named **Download** and **Upload** (with the percentage in brackets), and a short legend explains the colours.
- Panel, overview: The link **All devices and history** of the data volume card leads to the page **Data volume** instead of **Connection**.
- Panel: When two devices carry the same name, **LAN** or **WLAN** follows it (no MAC address), now also in the list "Most used" of the Internet page and in the device choice for a capture and the ring buffer. Where the mesh does not name the link, it is LAN if the box names a port and WLAN if it names a band.
- Panel, capture: The panel keeps the settings chosen last (interface, device, time or minutes, size limit) for a capture and for the ring buffer in this browser. They come before the defaults of the options the next time; what the box no longer offers falls back to the default.
- Capture: The ring buffer is now held in memory and writes to the disk only when it is saved. This spares flash storage (SD card, eMMC) in continuous use. The size limit is now also the memory limit; after a restart of Home Assistant the buffer is empty.
- Capture: The ring buffer no longer drops anything. Ending it (the button, the switch off or unloading the integration) first saves what it holds as a capture. The button is now **Save and stop**.

## 1.17.0 – 2026-11-28

### New

- Capture: The list **Existing recordings** tells for each file the number of packets, the time from the first to the last packet, why the recording ended (time is up, size limit, stopped, ended by the box, broke off), the interface with the id of the box (also for routing interfaces like `3-0`), the device with the name it had at the time and, for the ring buffer, the entity that triggered the save. The details are kept in a small file next to the capture; older captures are counted once for it. A capture being recorded shows as “recording” in the list.
- Capture: A capture that failed or kept nothing (say “only this device” when it sent nothing in that time, or an automatic save of the ring buffer) no longer vanishes without a trace: it stays in the list as “failed” with the reason until you dismiss it, also over a restart.

### Fixed

- Capture: When the connection to the box broke off in the middle of a recording, the whole file was deleted. What came until then is now kept, and the list says the recording broke off.
- Capture: When the box had dropped the session of its web interface, the next capture failed (and with an answer 403 every one after it). The integration now logs in again once and tries again.
- Capture: When the trigger entity's automatic save of the ring buffer failed, that was only in the debug log; it is now a warning and in the list. Two saves in the same second no longer overwrite each other.
- Capture: The page reads the list every 15 seconds also when nothing records, so captures from an action, an automation or the **Save ring buffer** button show up without opening the page again.
- Capture: When the box ended its stream before the chosen time, the recording said “time is up”; it now says “ended by the box”.

## 1.16.0 – 2026-11-27

### New

- Panel, Phone: The note “switches off in …” under a switch with a timer now comes from the switch itself (attribute `turn_off_at`, “FRITZ!Box Telefon” from 2.7.0), shows in every browser and also for timers started by automations. With older versions the panel remembers the time in its own browser only, as before.
- Panel, overview: The **Data usage** card has the range **Month** (the last 30 days) as well as a link **All devices and the course** to the Internet page. When two devices have the same name (say a notebook on WLAN and on a LAN), the row names WLAN/LAN and the end of the MAC address.
- Repairs: The noise margin below which the weak-line repair appears is now an option (default 10 dB); 0 turns the repair off.
- Capture: A **ring buffer** records all the time and holds only the last minutes (1 to 30, with a size limit). Save it when something went wrong, from the panel (page Capture), with the button **Save ring buffer**, or automatically when a chosen entity changes (optionally to a given state, after a wait). The saved file is a normal capture that can be analysed and downloaded. Off by default; set up in the options of the integration. The switch **Ring buffer** and the button are off by default too. The box records one thing at a time, so no other capture runs meanwhile.

## 1.15.0 – 2026-11-24

### New

The phone in the panel now uses what “FRITZ!Box Telefon” offers from 2.4. Where its entities are missing (an older version, a single number), nothing changes.

- Panel, overview: When the provider **does not accept a telephone number** (the “Line …” sensor), the **Phone** tile turns red and names it, the notes list it with the status the box gives, and the **last 24 hours** show when it was unregistered or registered again (the last change of each number). In privacy mode the numbers are shortened.
- Panel, Phone: A card **Telephone numbers** in the right column shows for each number whether the provider has registered it, whether a call is running on it (attribute `in_use` of the “Line …” sensor, from “FRITZ!Box Telefon” 2.5.1) or since when it is not registered.
- Panel, Phone: The **Call** dialog lets you choose the **phone** that rings (from the Phones sensor: DECT and IP phones) and after how many seconds dialling stops if nobody picks up. The choice can be kept for the next calls. Without the sensor the dialog stays as it was.
- Panel, Phone: The card of an **answering machine** names its mode, after how many seconds it picks up, for which numbers it takes calls and where it stores, and warns when it is switched on but has no number. View only.
- Panel, Phone: A new card **Call forwarding** with a switch per rule. Next to the switches of the forwardings and answering machines is a clock: **Switch on for a while** (30 minutes to 8 hours, until tomorrow morning, or your own time up to 24 hours, action `turn_on_for`). The switch does not tell when its timer ends; the panel remembers what it started itself (in the browser) and shows below when it goes off again.
- Panel, Phone: When the call list holds calls on several own numbers, chips **per number** narrow the list, and the rows name the number. The panel reads them from the call list itself; the per-number “Call list …” sensor is not needed.
- Panel, Phone: A running call shows **on which phone** it runs (or from which one it is dialled), in the row, the band and the card. This needs “FRITZ!Box Telefon” 2.5.1 or newer; while it rings, the box does not know the phone yet.
- Panel, Phone: New card **Phones** with every phone of the box (DECT, IP phones, connections), DECT handsets with **radio link** while one exists (a resting handset reports none). You switch the **phone of the dial helper** (the one that rings first) there at once, and a button lets a phone **ring** (the action “Call phone”: the dial helper calls first, and after you pick up the chosen phone rings). The card is missing when the Phones sensor reports no phones.
- Panel, Phone: When the phone choice is missing in the **Call** dialog, a note says why (the Phones sensor is missing or reports no phones).

## 1.14.0 – 2026-11-22

### New

- Panel, overview: the tiles **Internet**, **Devices**, **Wi-Fi** and **Box** show the course of their value as a sparkline (download, devices online and Wi-Fi devices over 24 hours, CPU load of the box); hovering shows the time and value in a tip. The **Phone** tile counts the calls of today and shows incoming, outgoing and missed ones in one bar. The tiles Devices and Wi-Fi now stand together before the box.
- Panel, overview: below the notes a timeline shows what happened in the **last 24 hours**: events of the internet connection, new devices and a restart of the box, each leading to its page.
- Panel, overview: the card **Data volume** lists the five devices that moved the most data, for a day or a week.
- Panel, overview: new quick actions **Read the devices again** (asks the box now instead of waiting for the next poll) and **Restart the box** (asks first, only with the right to write). The command `fritzbox_network/refresh` for administrators serves the first.

### Fixed

- Panel, overview: the arrows of the quick actions pointed down and looked like an expander; they point to the right now, like on the tiles.

## 1.13.0 – 2026-11-20

### New

- Panel, phone: the header is slim (one line under the title, the link to the integration page stays) and **Manage** (the gear) is the last entry of the bottom bar. The **colour scheme** (colour, light or dark, type size) is no palette in the header any more but the page **Appearance** under Manage; the search (`Ctrl`+`K`) still finds it.
- Panel, phone and tablet: the device list fits the screen (device and rate; the columns drop from the right instead of running over the edge; the column headings did not match the rows at narrow widths). The Switch over note is one line on a phone. Rows of pages show a shade at the edge where they go on; fold-out rows, the range choice of the box history and the "Call" button are easier to hit. Tiles wrap their line instead of ending in dots.
- Panel, device page: on a phone, name and switch of an entity are on one line with the ID and copy button under it (the card is about half as high). Controls and master data share a row on a desktop, the entities come last. Values of the tiles on the Box page and the name of the box wrap.
- Panel, desktop: the panel uses the whole width of the window (it was at most 1200 px, centred).
- Panel, device page: the new card **In Home Assistant** replaces the narrow note "For automations, N entities are ready". It lists the entities of the device with the entity ID to copy, the state and a switch to turn it on or off, has **Enable all**, shows area and labels and **where the entities are used** (automations, scripts, scenes, groups, persons). Turning one off asks first. A device with a locally assigned MAC and its tracker off gets a note.
- Option **Create device trackers** (on by default): when off there is no device tracker per device, and the existing ones are removed. The counterpart of "device tracking" of the core integration.
- Panel, device list: the "More" menu has the filter **Locally assigned MAC** (second character of the MAC 2, 6, A or E; on phones mostly a random, private address). **Guest** is always in the menu now, also with no devices; when "Ignore guests" (or "Ignore private MACs") is on, the menu says that such devices are left out.
- Panel, Switch over: **Carry over settings** copies name, icon, area, labels and aliases of the entities of "FRITZ!Box Tools" (and the area, name and labels of their devices) to their counterparts here, where nothing is set yet. Nothing is deleted, moved or switched off; the IDs here stay, and each row shows the automations that use the old ID. **Undo** takes what was copied away again. The panel sends the list you confirmed and the server checks it again. Until now there was only the preview.
- Sensors **Link rate (as reported by the box)** for download and upload (off by default): the maximum of the link the box reports (layer 1), on DSL too. It is the counterpart of the core sensor "Max connection throughput" and the target of the takeover. On DSL it moves between the sync rate and the attainable rate, even without a new sync (measured on a FRITZ!Box 7590 AX).
- Sensor **Internet connected since** (off by default): the time the connection was set up, like the connection uptime of the core integration. It stays the same between polls. The core entity can be taken over now; the preview no longer lists it as incompatible.
- Button **Clean up offline devices** (off by default): hides every device that has been offline longer than the limit in the options, like "All" in the repair. Meant for automations and as the counterpart of the core integration's cleanup button; bring hidden devices back in the panel.

### Changed

- Repeater: the **Wi-Fi switches** (per band and guest Wi-Fi) are **off** by default. A repeater in the mesh gets its Wi-Fi from the box, and what is switched at the repeater alone may be set back at the next synchronisation. Switches already made stay as they are; whoever does not need them turns them off under Settings › Devices & services › Entities.
- "Consider home for" now defaults to **30 seconds** (it was 180). A device counts as away half a minute after it goes offline. Saved values stay; only those who never changed it notice. A device that briefly drops off the Wi-Fi can make the tracker flicker more often: raise the value in the options then.

### Fixed

- Panel, device list: the "More" menu hangs right under its button now. It stood at the left end of the row of filters before, so it was offset under "All". Where it would stick out on the right, its right edge lines up with the button; on a phone it stays a sheet from the bottom.
- Panel, device: the "⋯" menu (In Home Assistant, logbook, history, remove) showed narrow icons without text, because its width was capped to the 40 px button. It is 240 px wide now.
- Device trackers of new devices are **on** again. Home Assistant 2026.11 turns the trackers of routers off by default, so every newly found device (often phones with a random MAC address) got a tracker that was off. Those already off stay off; turn them on under Settings › Devices & services › Entities.

## 1.12.0 – 2026-11-17

### New

- Panel, phone book: contacts can now be **created, edited and deleted**. The form has name, VIP mark, any number of numbers with a type (home, mobile, work, fax, other) and e-mail addresses; with several phone books you choose the book. Every row has a pencil to edit it, the form has "Delete contact" (with a confirmation). The e-mail addresses of a contact show in the list. Needs a version of FRITZ!Box Telefon with the actions `update_contact` and `delete_contact`.

## 1.11.0 – 2026-11-14

### New

- Panel: the **Addresses** list is calmer: a fixed row height, the columns Address, Device, Vendor, Type (with DHCP as a second chip) and Status (online, else offline with "last …"), headings to sort by (the status column puts online first, then the most recent), divider rows for the fixed zone and the DHCP range, and lightly tinted rows only where there is a note; the text of the notes stands once above, a mark stays in the row. The group column only appears with address groups. The detail of an address opens as a popup (Esc, ✕ or a click outside closes it, ↑/↓ go to the address before and after; a sheet from below on a phone) and no longer takes a column beside the list and the map.
- Panel: links to pages of the panel and the switch of tabs work without a reload (Home Assistant set the address without the panel noticing).
- Panel: the quick actions of the overview are a list with icons, and the guest Wi-Fi can be switched on and off right there; the links to Wi-Fi and Capture are gone.
- Panel: the **Overview** is the first tab and the start page (`#/`, `#/overview`): tiles for Internet, Devices, Box, Wi-Fi and (with FRITZ!Box Telefon) Phone that lead to their pages; "What stands out" gathers the notes of all pages in one list with a link to the page where each is dealt with, else "All is well"; quick actions Check the connection, Reconnect, Guest Wi-Fi and Capture. The device list now has the address `#/net`; on narrow screens the overview is the first entry of the bar at the bottom.
- Panel: search and commands with `Ctrl`/`⌘`+`K` or the magnifier in the header: devices (name, IP, MAC), pages (sub-pages and Manage too, German and English) and actions (check the connection, reconnect, restart the box, capture, appearance). The arrow keys select, Enter opens, Tab switches the group, Esc closes; full screen on a phone.
- Panel: links with a choice: `#/capture?mac=…` opens the capture with the device chosen, `#/net?filter=…` and `#/net?q=…` the device list with a filter or a search, `#/device/<MAC>` takes the MAC with colons too. The old addresses keep working.

### Changed

- Panel: "Manage" (Include, Clean up, Switch over) is no tab any more but a gear at the top right of the header next to the link to the integration; the count of the devices offline for long is on the gear. The addresses `#/filter`, `#/cleanup` and `#/migrate` stay.
- Panel: the phone tab is in the bar at the bottom of narrow screens only when FRITZ!Box Telefon is found; at the top it stays, paler, as before.
- Panel: the "/" key jumps into the search of the device list from every page.
- Panel: "Address space" is now called "Addresses". The guide calls the gear "Manage" and, for cleaning up, "remove" and "Removed devices", like the panel.
- Panel: the pages with a visible title share one page head; the device list has a heading for screen readers. Tabs only report "selected", choice groups only "checked" to screen readers.
- Panel, Internet: the tab now has the pages Connection, Data volume, Port forwarding and VPN (`#/internet`, `#/volume`, `#/ports`, `#/vpn`). The connection shows throughput, line quality, events and the address history; the data volume has a page of its own with the per-day chart over the whole width. "Reconnect" is only here now, with the address before and now.
- Panel, Box: Diagnosis is no tab of its own any more. Its tools are pages of the box: Status, Connection test, Event log and Capture (`#/check`, `#/log`, `#/capture`); the old address `#/diagnose` opens the connection test, "Record" on the device page the capture. The "Line" card only tells sync and counters and links to Internet › Connection for the rest.
- Panel, Wi-Fi: the Wi-Fi check is here now; the connection test and the notes on the network only show its verdict with "Details under Wi-Fi".
- Panel, device: Rename, In the network map and Record stand next to the name, the rare ones (In Home Assistant, Logbook in HA, History in HA, Remove) behind "⋯". The two notes of the master data are one.
- Panel, device list: search, sort, group and view are one row that wraps on narrow screens; the line "N devices · M online" is gone (the numbers are on the filters, during a search "3 of 15 shown"). The notes on the network are folded to one line.
- Panel: every page shows the same placeholder card while loading and the same card with "Try again" on an error, the panel's own message too.
- Panel: one look throughout: key figures sit free on the cards (no tile boxes), with a gradient per area (network, internet, Wi-Fi, phone); one figure size (26/300, large 30/300), one card head, 12 px gaps and one chip size everywhere; pages without a visible title and lead (the title stays for screen readers). Port forwarding as one card per device with the state as dot and word, data volume as three cards (summary, days, top devices), phone statistics as separate cards, an overview with icons, bars and hover.

### Fixed

- Panel, capture: a device chosen before the page was first opened (with "Record") stays chosen.
- Panel, include: when nothing changes, the preview only says "Nothing changes with this setting.", without "are removed", the warning and the red button.
- Panel: the line under the title names the model only once when the box is called like its model ("FRITZ!Box 7590" instead of "FRITZ!Box 7590 · FRITZ!Box 7590").

## 1.10.0 – 2026-11-13

### New

- Sensors for the CPU load and the RAM use of the box (off by default, diagnostic). They read the "energy monitor" page of the box and ask only while one of the two is on.
- Panel, box: the tiles are now 3 × 2 (running for, last restart, FRITZ!OS; below them CPU load, CPU temperature, RAM use). Below are three charts with min, average and max and a mouse-over; the switch picks day, week or month. The day comes from the box itself. Week and month are written down by Home Assistant when you switch the recording on (every 5 minutes, kept for a month); it is off by default.

### Changed

- Panel: the pages Internet, Box, Phone and Diagnosis have no visible title and no lead text any more; the heading stays for screen readers. On the phone page the entry, the call monitor and the link to the integration stand at the right end of the row of the switch.
- Panel: the logo and title of the header line up with the content below, at every width.

### Fixed

- Discovery: confirming a box that is already set up no longer gives its entry a new address.
- Removing the integration deletes its files (histories, address notes, captures). The diagnostics no longer hold the MAC addresses of the repeaters.
- Web login: the MD5 answer is only given for firmware before FRITZ!OS 7.24.
- Routes: the counters for vanished routes run in the event loop only (no more `KeyError` with simultaneous changes).
- Panel: the address and Wi-Fi commands answer with an error when the box cannot be reached.
- Capture: the band detection claims the box before it starts (no second capture in between); the file of a running capture cannot be downloaded.
- Panel, device list: the pencil and trash are buttons of their own beside the row instead of inside it (keyboard and screen reader).

## 1.9.0 – 2026-11-13

### New

- Panel, device list: a device can be renamed right in the list with the pencil. An offline device can be removed with the trash button (also on its detail page) after a confirmation; hiding works the same as on the tidy-up page.
- Panel, internet: the QR code of the guest Wi-Fi opens in a dialog with the password (reveal, copy). Closing the dialog or leaving the page forgets both.

### Changed

- Panel, internet: the address history runs over the full width below the columns. "Reconnect" sits in the bottom right corner of the first card (the separate card is gone) and still asks first. The latest events show the clock time ("today, 14:32"); the relative wording is the tooltip.
- Panel, diagnosis: the course of the connection folds away; it starts open and stays as left.
- The "/" hint of the search field hides while the field has focus or text, so it no longer covers the clear button.

### Fixed

- A device the filter had excluded (for example after a move to the guest Wi-Fi) got no entities again when it returned, until a reload.
- Static routes: a running poll overwrote a route that had just been changed or deleted with the old state, for up to about 5 minutes.
- Reconfigure: an emptied port field now removes the saved port.
- Capture: the MAC address is checked before it goes into the file name.

## 1.8.0 – 2026-11-13

### Changed

- The integration is now called "FRITZ!Box Cockpit" (before "FRITZ!Box Network"), because it shows far more than the network: internet, Wi-Fi, VPN, diagnosis and phone. The technical name `fritzbox_network`, the entities and the name of the repository stay.
- Panel and card: "weak" now follows the signal (−75 dBm or weaker, Wi-Fi only) instead of the rate, matching the signal bars in the row. The `weak_threshold` option of the network card is now a dBm value (default −75); an old percentage is dropped and replaced by the default.
- Panel, phone: the tab is always there (paler while "FRITZ!Box Telefon" is missing). Its page says whether the integration is not installed or only not set up, shows what it brings, and links to HACS (add the repository) and to the setup. "Hide tab" is remembered by the browser.
- Panel, internet: the connection card is a slim status strip (state, live rate with load, addresses in one row, DNS servers folded away). The data volume takes the full width: four tiles (today, 7 days, 30 days, month) with download and upload as equals, next to them the bars per day and the devices that used the most. The load card shows only the history now.
- Panel, table: the volume column shows download and upload in the same size, one under the other, instead of small side by side.
- Panel, data volume of a device: download and upload stand side by side as equals, with the total and a split bar.
- Panel, diagnosis: "Check connection" sits next to the heading of the card. The course is a section of its own with a switch that shows its state ("Recording on · every 5 min"). Off, it shows a faint preview and the privacy note instead of an empty sentence; on, you can choose between 24 h and the three days that are kept.

### Fixed

- Panel, event log of the box: the filter row (All, Network, Wi-Fi …) is only as wide as its buttons; an empty strip was left at the right inside the frame.

## 1.7.0 – 2026-11-10

### New

- Panel: Phone is a tab of its own between Box and Diagnosis (only with FRITZ!Box Telefon). The dot for a ringing phone and the number of new messages sit on the tab, and the Box tab has no sub-pages any more. The address is `#/phone`; `#/box/phone` leads there.

### Changed

- Panel, answering machine: the actions of a message keep their own width, "Delete" is a button with a bin at the end of the row, and on a phone the buttons go two by two. Shorter labels ("Speaker …", "Mark read", "Mark unread").

### Fixed

- Panel, phone statistics: the cells of the heat map jumped away on a mouse over and covered their neighbours, because they were styled like the cells of the address space.

## 1.6.0 – 2026-11-09

### Changed

- Taking over FRITZ!Box Tools: port forwardings are now matched to the new switches (by the description of the forwarding, as long as it fits exactly one). The entities of a repeater (restart, uptime, CPU temperature, Wi-Fi switches, guest Wi-Fi, QR code, firmware update) go to the entities of the repeater you chose under "Control repeaters". A repeater that is not controlled here stays "skipped", and the note now names that option.

## 1.5.0 – 2026-11-08

### New

- Panel: the charts (load, spectrum, data per day, the history charts of the device page) can be read with the keyboard. A chart takes the focus; the arrows, Home, End and Page Up/Down move from point to point, Esc hides the value. The value is in the tip and read out by screen readers.
- VPN page: switching a connection on or off is a switch like for Wi-Fi networks and routes (instead of a "Switch on/off" text button).
- New option **Check the certificate of the box** (at setup and under "Change the connection", off by default, with TLS only). When on, the connections to the box, to its web interface and to the capture check the certificate. The certificate of a FRITZ!Box is self-signed until you give it a trusted one, and valid only for its name; turn the option on only if the box is reachable under that name.
- VPN page: a tunnel that connects very often no longer loses its oldest history. Past 500 sessions the two with the smallest gap are joined, so the chart still reaches back a year and only the briefest breaks are drawn as connected.
- Panel: long grey hints under the cards are folded behind a small "Note" line (short ones stay). An opened note stays open when the page is redrawn.
- Panel: buttons have the same corner as input fields and range switches (rounded rectangle, 10 px) instead of a pill; round chips, tags and icon buttons keep their round shape.
- Panel: every card has the same head. The label is on the left, what belongs to the whole card (range switch, status, button) on the right, and the head has the same height everywhere, so cards side by side start on one line. On the Internet and Box pages the status moved into that head and the icon, name and details follow below it.
- The list of devices comes with 35 days of traffic again; the year is read only when you pick **Year** under data volume (new command `history/traffic`).
- Panel: lighter and more even. The sessions for the VPN chart are no longer sent with every update but read when the VPN page opens (new command `vpn/history`). All figure tiles share one look (same width, spacing, label above the value). Tips on charts stay open when the page is redrawn, charts keep their parsed data, and on touch screens small buttons are 44 px tall.
- Routes page: the counters are tiles like on the other pages (label above the number, a green tick when no gateway is offline). Each route names its target network first and the way it takes ("via gateway") with a dot for whether the gateway is reachable; the metric shows only when it is not 0. The state chip is gone (the switch says it), and delete is a trash icon. The VPN page counters are tiles in the same style.
- The time range switches are named the same everywhere: **Day, Week, Month, Year**. Device page (day and week, more is not recorded), data volume on the Internet page (now also Year; the daily traffic is kept for a year instead of 35 days), and the phone statistics (Day, Week, Month, Quarter, Year, All).
- VPN page: the **statistics** are now one continuous bar per WireGuard connection instead of a table. A range switch (day, week, month, year) sets how far it reaches. Blue is when the connection stood, light grey when it was on but not dialled in, striped when it was switched off. Hovering a bar names the state there and, for a connection, its start, end and duration. Whether a connection was switched on is noted from now on; the sessions are kept for a year.
- Internet page: the **Line quality** card is a table with line rate (and the possible rate), noise margin and attenuation in columns for download and upload, nothing is cut off any more. The noise margin has a dot (good from 10 dB, fine from 6 dB), the profile is a chip, and FEC and CRC errors are two tiles with a short explanation.
- Telephony page: the buttons under a call are equally wide in a grid, "Call again" is tinted as the main action, "Block" has a red outline, and "Add to phone book" and "Block" lose their dots.
- Internet page: the **Connection** card is tidier. Download and upload sit in two tiles, the three details (external IPv4, IPv6 prefix, last error) are equally wide with a copy button for the addresses, the status has a dot, and the DNS servers are listed in a column each for IPv4 and IPv6, with a copy button per server.
- Buttons now sit at the **right** of their card (rows of buttons and the buttons of the DHCP range form), as in the dialogs.
- Wi-Fi page: the **Guest access** card is calmer again. The switch sits at the right edge like in the box networks card, the line under the name says security and the number of devices, the device buttons appear only when there are devices, "QR code" turns into "Hide QR code" in the same row as "Change password", and the hint is one short line.
- Device page: the **signal chart** is coloured by strength (green from -60 dBm, yellow from -70, orange from -80, red below) on a fixed scale of -90 to -50 dBm, so the colour means the same at any time.
- Telephony page: the **phone book** is closed by default (a tap on the heading opens it). Open, it has filters (All, VIP, With calls), letter headings, the number of calls and the last call per contact, and a **New contact** button that also asks for the number.
- Telephony page: "Add to phone book" on a call can now **add the number to an existing contact** (as home, mobile, work or other) instead of always creating a new one. It needs the new action `add_number_to_contact` of `fritzbox_phone`; without it, and in privacy mode, only "new contact" is offered.
- Wi-Fi page: the "Guest access" card is tidier. It shows the security (for example WPA2 + WPA3) and the devices that are in the guest network right now as buttons that open their page. The QR code appears next to the details only on request, instead of an empty striped area; the long hint is small at the bottom.
- Repeaters you chose to control now also have a **Guest Wi-Fi** switch and the image **Guest Wi-Fi QR code** (off by default), as long as the repeater reports a guest network.
- Options: under **Create switches for** you choose the areas that get switches: devices (internet access, priority, Wake on LAN), Wi-Fi networks (box, repeaters, guest network and QR code), port forwardings, WireGuard connections, static routes. All are on by default. An area turned off removes its switches.

### Fixed

- Panel on a phone: the head is one row high, the sub pages (Devices, Wi-Fi, Address space, Routes) are one strip instead of four rows and fit at 320 px too. The status dot no longer covers the line under the title. Filter chips, range switches, links, switches and table heads have an area to touch of about 44 px. The bar of the Clean-up and Filter pages sits above the bar at the bottom (the "Remove" button was half hidden) and is smaller. The address grid has cells of 30 px and can be wiped sideways. On the phone page the figures sit two by two, and in the call list the badge (spam, answering machine) goes under the name instead of cutting the number.
- Several FRITZ!Boxes: the unique ids of the device entities (tracker, switches, sensors) now carry the serial number of the box. Before, they were the MAC only, so a device that two boxes know could be set up for one box only, and the actions (name, Wake on LAN) reached both boxes. Existing entries are renamed at start; entity ids, histories and automations stay. The actions reach only the box the chosen entity belongs to.
- Discovery (SSDP) no longer takes over the address of a known box, because any device of the network can fake the UDN (the public MAC) and the next login would go to it. Enter a new address under "Change the connection". The web login also refuses a challenge with an unusual number of rounds.
- Security: the four history commands of the panel (`history/summary`, `history/device`, `history/traffic`, `vpn/history`) now require an administrator like all the others.
- Security: the actions (set name, Wake on LAN, route, guest Wi-Fi password, capture, VPN clean-up) check the role of the calling user; only administrators may run them. Calls without a user, such as from automations, are still allowed.
- Switching the FRITZ!Box in the panel leaves nothing of the old box behind, and late answers of the old box are dropped. Address notes are sent only once they are loaded for the chosen box.
- CSV export: cells that start like a formula get a leading `'`, so a device name or note never runs as a formula in a spreadsheet.
- The tab lists take the arrow keys, Home and End; only the open tab is in the tab order.
- The bar at the bottom follows the width of the panel (compact up to 600 px) instead of the window width.
- The panel is told when the entry reloads for any reason (by hand, reauth, reconfigure), not only after changed options. Before, the topology stood still after that.
- Internet access and priority of a device without an IPv4 address are refused in the panel instead of reporting a success; a failure of the box comes back as an answer.
- The "offline for long" repair hides only the devices that are still offline for long when it is sent.
- The action `set_guest_wifi_password` requires printable ASCII like the panel. With several boxes, one without the right to change settings is skipped when another can be changed (`set_route`, `set_guest_wifi_password`).
- Port forwardings: if the box has no UPnP status information, the page still shows the forwardings set by hand.

## 1.4.0 – 2026-11-06

### New

- Dashboard: Two new cards. The **VPN card** (`custom:fritzbox-network-vpn-card`) shows the WireGuard connections as devices and links between sites with state, duration and a switch for each connection, plus the devices that are in the home network from outside (options `show_remote`, `only_active`). The **routes card** (`custom:fritzbox-network-routes-card`) shows the static routes as "target → gateway" with state, metric and a switch, and warns when the gateway of an enabled route is offline. Adding and deleting stay in the side panel, a link leads there. Switching needs the "FRITZ!Box settings" permission.

## 1.3.0 – 2026-11-06

### New

- Side panel, address space: New **Routes** page (address `#/routes`, switch at the top of the address page) with the static IPv4 routes of the box: destination network, gateway with the device from the list, metric and state (on, off, gateway offline), with a hint where the gateway of a switched-on route is offline. Each route can be switched on and off in the panel (the box is asked afterwards whether it took), and the action `fritzbox_network.set_route` (destination network, on/off) does it from automations. New routes can be added in the panel (destination network, gateway from the device list, metric) and deleted (with a confirmation). The input is checked while typing and again on the server: `0.0.0.0/0`, a destination that overlaps the home network or contains the box, a gateway outside the home network, the box as gateway, a gateway inside the destination and a network that already has a route are refused; for a gateway that is offline the form only warns. After adding and deleting, the integration reads the routes back and reports an error if the box did not take the change. Changing a route means deleting and adding it again. The box lists only the routes entered by hand, not those it sets up itself. Read when the page opens; checked on a FRITZ!Box 7590 AX (FRITZ!OS 8.25).
- Side panel, routes: Next to the list there is now a **Way of the traffic** card for the selected route: home network, box, gateway and destination network as a sketch (red where the gateway is offline; grey and dashed for a switched-off route) with state, gateway, interface and metric. It also says whether the gateway has a fixed address and warns if not (if the address changes, the route no longer fits). Routes are switched with a toggle; deleting is in each row of the list.
- Routes as entities: Each static route of the box is a switch "Route <network>" (attributes: network, gateway, device and state of the gateway, interface, metric) for dashboards, scenes and automations. The routes are read every 10 polls (about every 5 minutes) and at once after each change by the integration; new routes get their switch at the next read, switches of deleted routes go after two reads, or at once where the route is deleted in the panel. Only with the right "FRITZ!Box settings".

### Changed

- Side panel, Internet: The **Port forwardings** card is redesigned: tiles at the top (open to the internet, closed, devices) and filters (All, Open, Closed, IPv6, UPnP) with counts, below them the forwardings grouped by device (name as a link, address, online or offline). Each forwarding is one row with state (open, closed, partly open), name, chips for IPv4, IPv6 and UPnP, protocol and port; the same forwarding for IPv4 and IPv6 is one row. Open ones come first, closed ones are pale.

### Fixed

- Side panel, Internet: The **Port forwardings** card listed only the forwardings opened by UPnP. TR-064 does not know the ones set by hand in the box, so a box with forwardings set up showed "No ports are open to the internet". They are now read from the page "Port forwardings" of the web interface, also those for IPv6 and port ranges; an entry says whether it is for IPv6 or opened by UPnP. Where the box cannot deliver the page, the card says so instead of claiming that no ports are open.

## 1.2.0 – 2026-11-05

### New

- WireGuard (VPN): every connection of the box is a binary sensor "VPN <name>" (on while the tunnel stands; attributes: kind, enabled, connected since, remote network), and the side panel has a new **VPN** tab (`#/vpn`) with the devices and the links between sites, their state and the devices that come in by VPN. Read from the web interface of the box; the keys of the box on that page are never read. The new action `fritzbox_network.remove_unavailable_vpn` removes the entities of connections that are gone from the box. Each connection also has a **connected since** sensor and, off by default, a diagnostic **identifier** sensor (the place in the list of the box). Each connection has a switch "VPN <name> enabled" and a button on the VPN tab, for accounts that may change settings; the connection is read back and a change the box did not take is an error. The box numbers its connections by place, so the entities know a connection by its name (with the identifier added only where two share a name) and a deletion on the box does not move them to another connection; a renamed connection is a new entity. An empty answer of the box is believed only after three polls.
- Mesh: Each repeater has a **Mesh connection** binary sensor (on while the box lists it in its mesh; attributes: role, model, firmware, mesh version) that turns off when the box stops listing it, and a diagnostic **Uplink** sensor (what the repeater hangs on; attributes: connection, band, signal, link rates). The box has a **Mesh nodes** sensor (number of access points; attributes: repeaters, lost repeaters). A repeater the box has not listed for ten minutes is a repair; it goes away on its own, or you delete the device. The channel sensor of a radio tells network name, channel width, security and whether it carries the guest network. The side panel names a lost repeater in the hints and in the Wi-Fi check and shows firmware, channel width and guest network of the radios. A repeater stays a device of this integration while the box does not list it, even if a filter would otherwise hide it.
- Devices: **Vendor** diagnostic sensor (from the OUI list of Home Assistant; not for randomized MAC addresses), **Address assignment** diagnostic sensor ("Always the same" or "Handed out"; read from the web interface of the box, at most three devices per poll and each at most once an hour, only where the box answers). The IP address sensor tells as attributes whether the address is in the DHCP range, guest, VPN, interface, port and hostname.
- Box: **DHCP range in use** diagnostic sensor (percent of the addresses in the range that an active device has; attributes: first and last address, size of the range, in use, offline, free, first free address, known fixed addresses, subnet mask, gateway, reserved addresses) and, off by default, **External IPv6 address**.

- New option **Wake on LAN also for Wi-Fi devices** (off by default): otherwise the Wake on LAN button and the "Automatic Wake on LAN" switch exist only for devices not known to sit on Wi-Fi. Turning it off does not remove what was created.
- Side panel, Wi-Fi check: each access point shows the mesh version next to the firmware.
- Side panel, Wi-Fi check: each radio names the network (SSID) and the encryption (WPA2, WPA3, WPA2/WPA3).
- Side panel, device page: the **hostname** of the device is listed where it says something other than the name.
- Side panel, address space: the DHCP range tile names the **first free address** in the range.

### Changed

- Side panel, device page: The **Controls** card (internet access as a status bar, access profile, priority, Wake on LAN) switches at the box itself and no longer needs entities enabled in Home Assistant; the tools (rename, network map, capture) have their own **Device** card. The note about entities that are off is a side note there. New command `fritzbox_network/device/action` in the panel backend.
- Side panel, device page: The **data volume** (today, 7 and 30 days) is shown in tiles with a bar for the download and coloured arrows instead of three widely spread columns.
- Side panel: when the options change elsewhere (for example in the settings of the integration) and the box reloads, the panel takes its connection up again instead of standing still with old numbers. The open **Include** page takes the new filters; if you already have changes in the draft they stay, with a note that saving overwrites the other change.
- Side panel: the **Devices** tab (Include and Clean up) is now **Manage**, because the list of devices is the "Network" tab. The addresses `#/filter` and `#/cleanup` stay the same.
- The box and its repeaters have no switches for internet access, priority and automatic Wake on LAN, no Wake on LAN button, no "Access profile" selection and no "Access point" and "Last online" sensors: they are no clients, a block would hit everything behind them. Entities of earlier versions are removed at start.
- The WireGuard entities sit on a device of their own, **WireGuard VPN**, behind the box instead of on the device of the box; their names no longer start with "VPN" ("VPN Anna iPhone" becomes "WireGuard VPN Anna iPhone", the entity ids stay). The device cannot be deleted while the box lists connections; the action `remove_unavailable_vpn` takes it away when no connection is left.
- The repair "The internet connection keeps dropping" comes from 5 new connections in 24 hours (3 before), and so does the hint on the internet page of the panel.

## 1.1.0 – 2026-11-04

### New

- Side panel, Diagnosis: the **Wi-Fi check** lists each finding and shows every access point with its radios (channel, load, noise), the devices on them, those on a weak link and how a repeater is linked. The **event log** highlights radar events, DSL messages, failed logins, IPv6 prefix changes and internet connection messages, counts those of the last 24 hours and can be narrowed to them (found by the text of the message, German and English). In the packet capture the interfaces have plain names (whole home network, LAN port 1, guest network 5 GHz, WireGuard connection …), the recordings are cards in the list, and **Detect Wi-Fi bands** names the access points `vap0` and `vap1` after their band (from the devices packets are sent to; until then the usual 2.4 and 5 GHz are shown as "assumed"). The **course of the connection** runs the connection check every 5 minutes and shows the day as one strip per step (fast, slow, failed); it is off until you switch it on, and the times are kept for three days.
- Side panel: **Include** and **Clean up** are one tab, **Devices**, with a switch between the two pages; the count of old devices sits on the tab. The addresses `#/filter` and `#/cleanup` stay valid. Six pages now fit the header, and below 1180 px the tabs get a row of their own.
- Side panel: New **Diagnosis** page (address `#/diagnose`). The **packet capture** records the traffic of the box as a pcap (the panel reads the interfaces from the box: internet connections, LAN, Wi-Fi access points, WireGuard, routing; up to 10 minutes, size limit), keeps the last 20 files for download and analyses a file in the panel (protocols, biggest conversations, DNS names asked for). On the page of a device, "Record traffic" keeps only its traffic (by MAC and IP). The **connection check** tries the box, the internet, DNS, a website and IPv6 from Home Assistant and names the first step that fails. The **event log** of the box can be read by group. New action `fritzbox_network.capture` for automations. The interface list and the data format are checked on a FRITZ!Box 7590 AX (FRITZ!OS 8.25).

## 1.0.0 – 2026-11-02

### New

- Side panel: New **appearance** (the palette in the header). Three colour themes, **Ocean** (as before), **Forest** and **Graphite**, each light and dark; light or dark follows Home Assistant if wanted (the default) but can also be fixed. Plus three sizes of the type: Small (12.6 px), Normal (14 px, as before) and Large (16 px); all type in the panel scales with it, the smallest stays at 10.5 px or more. The choice is kept per browser. The status colours (ok, warning, error) are the same in every theme.
- Address space: **Used**, **Fixed addresses** and **Free** are one wider tile "Usage" with a bar of fixed, dynamic, offline and free addresses. The DHCP tile now also shows how many addresses in the range are free.
- Internet page: new card **Addresses** with every DNS server of the box (IPv4 and IPv6) and the **earlier external addresses** (IPv4, IPv6, IPv6 prefix) with "from … to …". The events of the connection (lost, set up again, new address) and the addresses are now kept over restarts of Home Assistant (up to 200 events, 20 addresses per kind).
- Side panel: new page **Address space** (button in the header of the main page, address `#/addresses`). It shows the /24 around the box as a map of 256 tiles (dynamic, fixed, offline, free, reserved, planned) or as a list, with filters and search, tiles for network, gateway, DHCP range, usage, fixed and free addresses, the split into fixed zones and DHCP range, and things that stand out (duplicate addresses, a fixed address inside the DHCP range, a reservation without a device, offline devices with a fixed address, an almost full pool, DHCP off). A click on an address shows device, type, area and connection.
- Own entries in the address space: a note per address, a display name per device, "planned" for free addresses, own blocks with name and colour (with usage) and hints that can be hidden. They are kept in the `.storage` of Home Assistant and change nothing in the box. New websocket commands `address/overview`, `address/fixed` and `address/save`, all for administrators only.
- Address space: **export and print**. CSV (semicolon, UTF-8 with a mark for Excel), JSON (network, numbers, every address and the own entries, also usable as a backup) and a **print sheet for A4 portrait** that opens in a window of its own and is printed there or saved as a file with "Save as PDF": a head with the date, key figures, a map of the addresses (with patterns, readable in black and white), things that stand out, the division, own blocks and the list of addresses in use with a header on every page and page numbers. Options: free addresses too (CSV, JSON), MAC addresses, the map on the sheet. Everything is made in the browser.
- Address space: the **DHCP range** can be changed (card at the bottom of the page, only with write rights of the box account). The preview first shows how many addresses the range has, which dynamic devices lie outside it (they keep their address until they renew it) and which fixed devices lie inside. A dialog asks before anything is written. New websocket command `address/pool` (`SetAddressRange`), which checks the range: inside the network, in order, neither the network or broadcast address nor the box.
- Whether an address is fixed is read from the web interface of the box, a few devices per request and cached for ten minutes. Where the box does not say, the addresses show as dynamic, with a hint.

- Side panel, device page: **data volume** per device (today, 7 and 30 days, download and upload). The integration reads the per-device internet counters from the mesh topology of the box, adds up the difference per day (a counter that was reset starts anew) and keeps 35 days in `.storage`. The history starts with the first poll after the update. `history/device` and `history/summary` also return `traffic`.
- Side panel: the table has the sortable column **Volume (7 d)**, the internet page the ranking **Data volume per device** (today, 7 or 30 days, the ten largest devices with bars and the sum of all devices).
- Side panel: the charts show time and value on hover (or tap). The LAN icon is a network now instead of a plug. An **Internet** button in the header of the main page opens the internet page.
- Side panel: the list is **flat** by default and a sortable table (click the column heads) with connection, rate, signal, a sparkline of the last 24 hours and "Last online", with pages (50 rows, choose 25/50/100/all, the panel remembers the choice). Grouping by access point, band and group stays available.
- The integration keeps online times, signal and rate per device (a day in steps of five minutes, a week in hours) in the `.storage` of Home Assistant, so the sparklines survive a restart. New websocket commands `history/summary` and `history/device`.
- Side panel, device page: history of signal and rate over 24 hours or 7 days with the lowest, mean and highest value.
- Side panel: a network map as a second view next to the list (switch **List | Network map**, the panel remembers the choice). The FRITZ!Box and every repeater are areas of their own, the devices hang as buttons with initials on lines for LAN and the Wi-Fi bands. The line to a repeater shows whether it is linked by cable or Wi-Fi. Filtered devices are left out of the map, with the note "N hidden by the filter".
- The topology adds `uplink` per repeater: type, band and signal of its link, from the mesh topology.
- An action whose entity is switched off in Home Assistant shows the known value (access profile, priority) and an **Enable** button, with two or more also **Enable all**. Home Assistant then reloads the integration briefly.

- Side panel, internet page: redesigned. The connection on top with a tinted header, below it side by side the load (large live values for download and upload, the course with a tooltip per point) and the **data volume** (today, 7 and 30 days, bars per day with a tooltip, the ten most used devices as a ranking with their download and upload share).
- Side panel, device page: next to the IP address it says **fixed** or **automatic**, depending on whether the box always gives the device the same address (reservation). The integration reads it from the web interface of the box (`data.lua`, with the account of the integration) when the page opens, because TR-064 does not offer it. New websocket command `device/ip`, for administrators only. Where the box says nothing, the label stays away.

### Changed

- Side panel: the header follows the look of the other integrations: the **logo** of the integration and the title on the left, the pages as pills (the active one filled) and on the right the status with the **Integration** button, which opens the settings of the integration in Home Assistant. On a phone logo, status and button stay in one row and the pages scroll below. The integration serves the logo itself (`brand/icon.png`).

- Side panel: new header. **Internet** and **Address space** are tabs now, next to Network, Clean up and Include, instead of buttons at the top right. A dot on the "Internet" tab shows whether the line is connected. The status pill is a small text with a dot ("19 s ago"), and the back arrows on both pages are gone.

- Side panel: the vendor of a device (from its MAC address) is always shown, even when the option "Show the vendor of a device" is off. The option only controls the manufacturer of the device in Home Assistant and in the new device event. A private MAC address says "none (private MAC address)" instead of "unknown".

- Side panel: **Clean up** and **Filter** are rebuilt. The "Filter" tab is now called **Include**, because it decides for which devices Home Assistant creates devices and entities, not what the panel shows. Include: the three modes as explained cards, the two extra rules, the device list with a counter and "Select shown" and "Select none", and a bar at the bottom with "stay / come back / are removed" and the button **Apply changes**. Clean up: the longest offline first with the duration, search, "Select all" and "Select none" and an action bar that stays in view. "Hide" is now **Remove** (it removes the devices with their entities from Home Assistant), the removed devices sit in a fold-out section and can be **added again**.

- Side panel: the pages are underlined tabs at the left under the title. The lines of the connection path sit at the same height, with the label below. "Clean up" takes fixed steps (3, 7, 14, 30, 90 days, 1 year) as buttons instead of the slider. The group "No access point" is now "Not assigned".
- Side panel: a device opens as a page of its own instead of a column on the right. Back leads to the list or the map with filter, scroll position and focus; ‹ › or `j`/`k` page through the devices shown. New at the top of the page is the connection path (internet, FRITZ!Box, repeater, device); from 900 px the actions and the master data stand side by side.
- Side panel: instead of a long row of filters there are three fixed ones (All, Online, Offline) and the "More" menu with the other filters and the groups, on a phone as a sheet from the bottom. The row and the radio boxes wrap instead of scrolling sideways.
- Access profile: the built-in profiles of the box come without a name; they are now called "Standard", "Guest" and "Unrestricted" after their type instead of "filtprof1", "filtprof2" and "filtprof3".

## 0.1.0 – 2026-10-25

First version.

### New

- The network devices of the FRITZ!Box as Home Assistant devices, tracked by MAC address. Entity ids never change, the device name follows the name in the box, names you set yourself are kept.
  - Presence, IP address, connection type (LAN/WLAN), access point, "online since" and "last online".
  - Block and allow the internet access per device, Wake on LAN.
  - Optional, off by default: signal strength, link rate, Wi-Fi band, network name and a guest network flag.
  - The FRITZ!Box and its repeaters as devices of their own with model, firmware and the number of connected devices.
- Tidying up: delete offline devices by hand (they stay hidden), filters for the guest network, private MAC addresses and single devices, and an option not to create devices for offline hosts. Repeaters are never filtered.
- Side panel for administrators: the whole network in the sidebar with status filters and counts, search, grouping, radio data per access point and a detail page per device (block internet, priority, access profile, Wake on LAN, rename). Plus groups through Home Assistant labels (filter, grouping, block all, option `label` on the devices card, input "Group" in the schedule blueprint), links to the logbook and the history on the device page, an internet page (connection, addresses, load with a course, DSL line quality with the signal over the frequency, notes on anything unusual, recent events), plus sensors for the connection, the throughput and the DSL line, the port forwardings of the box (view only), an update entity for the firmware of the box, a switch for the guest Wi-Fi, repairs for a line that stays weak or a connection that keeps dropping, notes on the network in the panel (a busy radio, a weakly linked repeater), actions "Reconnect" and "Restart the box" in the panel and events (also in the logbook) for a lost and a new connection and a new external IPv4, bulk clean-up of long-offline devices and the device filter with a preview that shows what would be removed with its entities.
- Dashboard cards: a Wi-Fi card (channel, load, noise and device count per radio of every access point) and a devices card (chosen devices with block or allow internet, Wake on LAN and one button for all). Topology card for the dashboard: the devices by access point at a glance, with online dot, link, signal and a warning for a weak link. A tap on a device opens its page in the side panel, a tap on the heading the overview; search, filters, details and actions are there. It has a visual editor (title, collapsed access points, maximum height, threshold for weak links), loads itself and needs an administrator account.
- More switches and a select, off by default: access profile, priority and automatic Wake on LAN per device. Optional: the vendor from the MAC address, without any network access.
- Actions `set_name` and `wake_on_lan`, an event when a device changes its access point, logbook entries for all events and, optionally, a repair that offers to hide devices that have been offline for long.
- Setup: a new address and a new password without setting up again, a mesh repeater is refused, diagnostics with the poll duration.
