<p align="center">
  <img src="https://raw.githubusercontent.com/mksp1996/FRITZ-Box-Settings/main/custom_components/fritz_box_settings/brand/logo.png" alt="FRITZ-Box-Settings" width="160">
</p>

<h1 align="center">FRITZ-Box-Settings</h1>

<p align="center">
  Your FRITZ!Box in Home Assistant at a glance: devices tracked by MAC address (stable entity ids), plus internet, Wi-Fi, VPN, diagnosis and, with "FRITZ!Box Telefon", the phone, in a side panel and dashboard cards.
</p>

<p align="center">
  <a href="https://github.com/hacs/integration"><img src="https://img.shields.io/badge/HACS-Custom-41BDF5.svg" alt="HACS Custom"></a>
  <a href="https://www.home-assistant.io/"><img src="https://img.shields.io/badge/Home%20Assistant-Custom%20Integration-18BCF2.svg?logo=home-assistant&logoColor=white" alt="Home Assistant"></a>
  <a href="https://github.com/mksp1996/FRITZ-Box-Settings/releases"><img src="https://img.shields.io/github/v/release/mksp1996/FRITZ-Box-Settings?sort=semver&include_prereleases" alt="Release"></a>
  <a href="https://github.com/mksp1996/FRITZ-Box-Settings/actions/workflows/tests.yml"><img src="https://github.com/mksp1996/FRITZ-Box-Settings/actions/workflows/tests.yml/badge.svg" alt="Tests"></a>
  <a href="https://github.com/mksp1996/FRITZ-Box-Settings/actions/workflows/hassfest.yml"><img src="https://github.com/mksp1996/FRITZ-Box-Settings/actions/workflows/hassfest.yml/badge.svg" alt="Hassfest"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/mksp1996/FRITZ-Box-Settings" alt="License"></a>
</p>

<p align="center">
  <a href="https://buymeacoffee.com/bertel2020"><img src="https://img.shields.io/badge/Buy%20Me%20a%20Coffee-support-FFDD00?logo=buy-me-a-coffee&logoColor=black" alt="Buy Me a Coffee"></a>
  <a href="https://ko-fi.com/bertel2020"><img src="https://img.shields.io/badge/Ko--fi-support-FF5E5B?logo=ko-fi&logoColor=white" alt="Ko-fi"></a>
  <a href="https://paypal.me/RobertoMartins"><img src="https://img.shields.io/badge/PayPal-donate-00457C?logo=paypal&logoColor=white" alt="PayPal"></a>
</p>

<p align="center"><em><a href="README.md">Deutsche Version</a></em></p>

**FRITZ-Box-Settings** is the overview and control of your FRITZ!Box in Home Assistant. At its core it shows the devices of your home network the way they are listed in the FRITZ!Box, and tracks every device by its **MAC address**. That is why entity ids never change, even when you rename a device in the box; the device name, on the other hand, follows the box. On top of that you get presence, connection data and actions such as blocking a device's internet access. The side panel goes beyond devices: it shows the state of the internet connection with its data volume, the Wi-Fi radios, VPN, port forwardings and a diagnosis; with the integration "FRITZ!Box Telefon" the phone joins in, with call list, answering machine and phone book.

> This version uses the new Home Assistant domain `fritz_box_settings`. It is not intended as a direct update of the former `fritzbox_network` integration.

## Important migration note

Changing the domain is a breaking change. Home Assistant treats `fritz_box_settings` as a separate integration. Remove the old `fritzbox_network` entry before installing and configuring FRITZ-Box-Settings. Review automations, scripts and dashboards that use the old service names or entity IDs and adjust them where needed. Back up your Home Assistant configuration first.

The integration works locally with the FRITZ!Box (TR-064). It connects to the internet only for the connection test (see [privacy](#privacy-in-short)). It is an alternative to the device tracking of the core integration "AVM FRITZ!Box Tools", built from the ground up around MAC addresses.

## Screenshots

All pictures show sample data.

### Side panel

<p align="center"><b>Overview</b></p>
<p align="center">
  <img src="screenshots-en/overview-light.png" alt="Overview" width="100%">
</p>

<table>
  <tr>
    <td width="50%" valign="top">
      <p align="center"><b>Device list</b></p>
      <img src="screenshots-en/net-light.png" alt="Device list" width="100%">
    </td>
    <td width="50%" valign="top">
      <p align="center"><b>Network map</b></p>
      <img src="screenshots-en/map-light.png" alt="Network map" width="100%">
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p align="center"><b>Device page</b></p>
      <img src="screenshots-en/device-light.png" alt="Device page" width="100%">
    </td>
    <td width="50%" valign="top">
      <p align="center"><b>Internet</b></p>
      <img src="screenshots-en/internet-light.png" alt="Internet" width="100%">
    </td>
  </tr>
</table>

<p align="center"><b>Box: uptime, CPU, temperature and RAM with their course</b></p>
<p align="center">
  <img src="screenshots-en/box-light.png" alt="Box: uptime, CPU, temperature and RAM with their course" width="100%">
</p>

<table>
  <tr>
    <td width="50%" valign="top">
      <p align="center"><b>VPN</b></p>
      <img src="screenshots-en/vpn-light.png" alt="VPN" width="100%">
    </td>
    <td width="50%" valign="top">
      <p align="center"><b>Static routes</b></p>
      <img src="screenshots-en/routes-light.png" alt="Static routes" width="100%">
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p align="center"><b>Device filter</b></p>
      <img src="screenshots-en/filter-light.png" alt="Device filter" width="100%">
    </td>
    <td width="50%" valign="top">
      <p align="center"><b>Cleanup</b></p>
      <img src="screenshots-en/cleanup-light.png" alt="Cleanup" width="100%">
    </td>
  </tr>
</table>

### Dashboard cards

<table>
  <tr>
    <td width="50%" valign="top">
      <p align="center"><b>Topology</b></p>
      <img src="screenshots-en/topology-light.png" alt="Topology" width="100%">
    </td>
    <td width="50%" valign="top">
      <p align="center"><b>Wi-Fi</b></p>
      <img src="screenshots-en/radio-light.png" alt="Wi-Fi" width="100%">
      <p align="center"><b>Devices</b></p>
      <img src="screenshots-en/devices-light.png" alt="Devices" width="100%">
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p align="center"><b>VPN</b></p>
      <img src="screenshots-en/vpncard-light.png" alt="VPN" width="100%">
    </td>
    <td width="50%" valign="top">
      <p align="center"><b>Routes</b></p>
      <img src="screenshots-en/routescard-light.png" alt="Routes" width="100%">
    </td>
  </tr>
</table>

<details>
<summary><b>Ring buffer</b></summary>
<br>

<p align="center">
  <img src="docs/images/ringpuffer/en-panel-laeuft.png" alt="Ring buffer in the panel: running, with recording, packet filter and trigger" width="70%">
</p>

More on the page about the [ring buffer](docs/RINGBUFFER.md).

</details>

<details>
<summary><b>Dark theme</b></summary>
<br>

<p align="center"><b>Overview</b></p>
<p align="center">
  <img src="screenshots-en/overview-dark.png" alt="Overview" width="100%">
</p>

<table>
  <tr>
    <td width="50%" valign="top">
      <p align="center"><b>Device list</b></p>
      <img src="screenshots-en/net-dark.png" alt="Device list" width="100%">
    </td>
    <td width="50%" valign="top">
      <p align="center"><b>Network map</b></p>
      <img src="screenshots-en/map-dark.png" alt="Network map" width="100%">
    </td>
  </tr>
</table>

</details>

## Highlights

- **Devices by MAC address**: One Home Assistant device per network device, with entity ids like `device_tracker.fritz_3c2af4a1b2c3`. They stay the same when a device is renamed.
- **Names follow the box**: When the name changes in the FRITZ!Box, the device name in Home Assistant changes with it. Names you set yourself are never overwritten.
- **Presence**: Device tracker with an adjustable wait before a device counts as away.
- **Connection data per device**: IP address, LAN or Wi-Fi, access point, "online since" and "last online". Optional (off by default): signal strength, link rate (download/upload), Wi-Fi band and network name; guest devices get a guest network flag.
- **Actions**: Block and allow the internet access per device, Wake on LAN. On the device page of the panel you also set, change or remove the **fixed IPv4 address** of a device in the box.
- **Capture and ring buffer**: Record the traffic of the box or a controlled repeater and analyse it in the panel. The [ring buffer](docs/RINGBUFFER.md) keeps only the last minutes, like a dashcam, and saves them on a click or a trigger; a packet filter (syntax of tcpdump) lets only what matches through. You search the devices there by name, IP or MAC; the analysis names the other ends as far as the file tells. Menu and overview show what is recording.
- **Automations**: Actions such as `fritz_box_settings.capture` (start a capture) and `fritz_box_settings.ring_save` (save the ring buffer), and three blueprints (new device, internet schedule, save the ring buffer on an event).
- **The box itself**: Restart and reconnect, uptime, CPU temperature, CPU and RAM load (with a course for day, week and month in the panel), install firmware, switch Wi-Fi networks and the guest Wi-Fi (with QR code and setting the password), switch port forwardings, discovery on the network. The buttons, CPU and RAM values, the QR code and the port forwarding switches are off by default. Repeaters can be chosen for control in the options (with guest Wi-Fi and QR code too); which areas get switches is set there as well. It replaces the core integration "FRITZ!Box Tools" except for telephony; the guide has the details.
- **Side panel** (administrators only): An overview of what stands out and a search over devices, pages and actions; the whole network as a list or a network map, with status filters, search, grouping by access point, radio data, a detail page per device with its connection path and all actions, groups through labels, an internet page (connection, load, DSL line quality, port forwardings), a VPN page (switch WireGuard connections on and off), the static routes of the box (view, switch, add, delete), pages for Wi-Fi, addresses (with DHCP range and export) and the box (course, connection test, event log, capture), with "FRITZ!Box Telefon" the phone, bulk clean-up of long-offline devices and the device filter with a preview.
- **Dashboard cards**: The topology card (devices by access point at a glance, a tap opens the side panel), a Wi-Fi card (channel, load and noise per radio), a devices card (chosen devices with block/allow internet), a VPN card (WireGuard connections with a switch) and a routes card (static routes with gateway and a switch).
- **Mesh**: The FRITZ!Box and its repeaters are devices of their own with model, firmware and the number of connected devices.
- **Tidy**: Offline devices can be deleted by hand and stay hidden; in the panel a single one can be deleted in the FRITZ!Box as well, if you wish. Plus filters for the guest network, private MAC addresses and single devices, and an option not to create devices for offline hosts.
- **Gentle**: The devices come from two requests per poll (host list and mesh), not from one per device; much else is read less often or only when needed.
- **Easy setup**: A new address or a new password without setting up again, diagnostics to share.

## How it differs from "AVM FRITZ!Box Tools"

The core integration and FRITZ-Box-Settings both talk TR-064 to the box. The differences:

| | Core "FRITZ!Box Tools" | FRITZ-Box-Settings |
| --- | --- | --- |
| Devices | Entity IDs follow the device name | Devices by MAC address, entity IDs stay when you rename |
| Interface | Entities and the standard dashboard | Side panel (overview, network map, internet, VPN, routes, addresses, diagnosis) and dashboard cards |
| History | Only through the Home Assistant recorder | Own course for signal, rate and data volume of the devices; CPU, RAM, temperature and connection test over longer times when you switch the recording on |
| VPN, routes, mesh | Not included | Switch WireGuard, static routes, mesh topology |
| Telephony | Call forwarding, `dial` | Not included; use "FRITZ!Box Telefon" |
| Switching over | – | The panel shows what has a counterpart here and where the core entities are used, and copies names, areas and labels |

Both can run side by side, but then every device exists twice; to switch, let them run side by side first, change the references and then turn the core integration off. The full comparison and the switch are in the [guide](docs/USER-GUIDE.md#next-to-the-core-integration).

## Quick start

1. **Prepare the FRITZ!Box**: Enable TR-064 (*Home Network → Network → Network Settings → "Allow access for applications"*) and create a dedicated user with the right "FRITZ!Box settings" (*System → FRITZ!Box Users*).
2. **Install**: Open the integration in HACS with the button, download it and restart Home Assistant.

   [![Open the HACS repository in My Home Assistant](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=mksp1996&repository=FRITZ-Box-Settings&category=integration)

3. **Add the integration**: *Settings → Devices & services → Add integration → FRITZ-Box-Settings* or with the button.

   [![Add FRITZ-Box-Settings to My Home Assistant](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=fritz_box_settings)

**Home Assistant 2026.8 or newer** is required. Everything else (manual installation, options, entities, troubleshooting) is covered in the [user guide](docs/USER-GUIDE.md).

## Privacy in short

- Communication with the FRITZ!Box stays on your local network. Only the connection test (Box › Connection test) reaches the internet: at the press of its button it connects to `1.1.1.1`, the IPv6 address of the same service and `example.org`, and every 5 minutes if you switch on its history.
- MAC and IP addresses and device names appear as entity attributes in Home Assistant; whoever has access there can see them.
- Packet captures can contain passwords and other private data; they are in the configuration folder and so in backups.
- The diagnostics remove MAC and IP addresses, names, credentials and the address of the box.

## Roadmap

- **Later, only if it is needed**: a course of roaming of its own on the device page.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Changelog

See [CHANGELOG.en.md](CHANGELOG.en.md).

## Disclaimer

FRITZ-Box-Settings is a privately developed, free open-source project provided without warranty. Use is at your own risk. The integration can change settings in the FRITZ!Box (for example block a device's internet access). It is an unofficial project and not affiliated with AVM; FRITZ! and FRITZ!Box are trademarks of their owners (see [trademark notice](docs/USER-GUIDE.md#trademark-notice)).

## License

This project is released under the [MIT License](LICENSE).
Copyright 2026 bertel2020.


### GPON / Fiber

The GPON dashboard page shows optical receive/transmit power, SFP/fiber module details, and available GPON identifiers and counters. Availability depends on the FRITZ!Box model and FRITZ!OS version.
