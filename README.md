<p align="center">
  <img src="https://raw.githubusercontent.com/mksp1996/FRITZ-Box-Settings/main/custom_components/fritz_box_settings/brand/logo.png" alt="FRITZ-Box-Settings" width="160">
</p>

<h1 align="center">FRITZ-Box-Settings</h1>

<p align="center">
  Deine FRITZ!Box in Home Assistant auf einen Blick: Geräte geführt über die MAC-Adresse (stabile Entity-IDs), dazu Internet, WLAN, VPN, Diagnose und, mit „FRITZ!Box Telefon“, das Telefon, in einem Seitenpanel und in Dashboard-Karten.
</p>

<p align="center">
  <a href="https://github.com/hacs/integration"><img src="https://img.shields.io/badge/HACS-Custom-41BDF5.svg" alt="HACS Custom"></a>
  <a href="https://www.home-assistant.io/"><img src="https://img.shields.io/badge/Home%20Assistant-Custom%20Integration-18BCF2.svg?logo=home-assistant&logoColor=white" alt="Home Assistant"></a>
  <a href="https://github.com/mksp1996/FRITZ-Box-Settings/releases"><img src="https://img.shields.io/github/v/release/mksp1996/FRITZ-Box-Settings?sort=semver&include_prereleases" alt="Release"></a>
  <a href="https://github.com/mksp1996/FRITZ-Box-Settings/actions/workflows/tests.yml"><img src="https://github.com/mksp1996/FRITZ-Box-Settings/actions/workflows/tests.yml/badge.svg" alt="Tests"></a>
  <a href="https://github.com/mksp1996/FRITZ-Box-Settings/actions/workflows/hassfest.yml"><img src="https://github.com/mksp1996/FRITZ-Box-Settings/actions/workflows/hassfest.yml/badge.svg" alt="Hassfest"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/mksp1996/FRITZ-Box-Settings" alt="Lizenz"></a>
</p>

<p align="center">
  <a href="https://buymeacoffee.com/bertel2020"><img src="https://img.shields.io/badge/Buy%20Me%20a%20Coffee-support-FFDD00?logo=buy-me-a-coffee&logoColor=black" alt="Buy Me a Coffee"></a>
  <a href="https://ko-fi.com/bertel2020"><img src="https://img.shields.io/badge/Ko--fi-support-FF5E5B?logo=ko-fi&logoColor=white" alt="Ko-fi"></a>
  <a href="https://paypal.me/RobertoMartins"><img src="https://img.shields.io/badge/PayPal-donate-00457C?logo=paypal&logoColor=white" alt="PayPal"></a>
</p>

<p align="center"><em><a href="README.en.md">English version</a></em></p>

**FRITZ-Box-Settings** ist die Übersicht und Steuerung deiner FRITZ!Box in Home Assistant. Im Kern zeigt es die Geräte deines Heimnetzes so, wie sie in der FRITZ!Box stehen, und führt jedes Gerät über seine **MAC-Adresse**. Dadurch ändern sich die Entity-IDs nie, auch wenn du ein Gerät in der Box umbenennst; der Gerätename folgt dagegen der Box. Dazu kommen Anwesenheit, Verbindungsdaten und Aktionen wie das Sperren des Internetzugangs. Das Seitenpanel zeigt darüber hinaus den Zustand der Internetverbindung mit Datenvolumen, die Funkmodule, VPN, Portfreigaben und eine Diagnose; mit der Integration „FRITZ!Box Telefon“ kommt das Telefon mit Anrufliste, Anrufbeantworter und Telefonbuch dazu.

> Diese Version verwendet die neue Home-Assistant-Domain `fritz_box_settings`. Sie ist nicht als direktes Update der bisherigen Integration `fritzbox_network` gedacht.

## Wichtiger Hinweis zum Wechsel

Die Änderung der Domain ist ein Breaking Change. Home Assistant behandelt `fritz_box_settings` als eigene Integration. Entferne vor der Installation den bisherigen Eintrag `fritzbox_network` und richte FRITZ-Box-Settings anschließend neu ein. Bestehende Automationen, Skripte und Dashboards, die alte Service-Namen oder Entity-IDs verwenden, müssen geprüft und gegebenenfalls angepasst werden. Sichere vorher deine Home-Assistant-Konfiguration.

Die Integration arbeitet lokal mit der FRITZ!Box (TR-064). Ins Internet verbindet sie sich nur für den Verbindungstest (siehe [Datenschutz](#datenschutz-in-kürze)). Sie ist eine Alternative zum Gerätetracking der Core-Integration „AVM FRITZ!Box Tools“ und wird dafür von Grund auf nach MAC-Adressen geführt.

## Screenshots

Alle Bilder zeigen Beispieldaten.

### Seitenpanel

<p align="center"><b>Übersicht</b></p>
<p align="center">
  <img src="screenshots/overview-light.png" alt="Übersicht" width="100%">
</p>

<table>
  <tr>
    <td width="50%" valign="top">
      <p align="center"><b>Geräteliste</b></p>
      <img src="screenshots/net-light.png" alt="Geräteliste" width="100%">
    </td>
    <td width="50%" valign="top">
      <p align="center"><b>Netzkarte</b></p>
      <img src="screenshots/map-light.png" alt="Netzkarte" width="100%">
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p align="center"><b>Gerätedetail</b></p>
      <img src="screenshots/device-light.png" alt="Gerätedetail" width="100%">
    </td>
    <td width="50%" valign="top">
      <p align="center"><b>Internet</b></p>
      <img src="screenshots/internet-light.png" alt="Internet" width="100%">
    </td>
  </tr>
</table>

<p align="center"><b>Box: Laufzeit, CPU, Temperatur und RAM mit Verlauf</b></p>
<p align="center">
  <img src="screenshots/box-light.png" alt="Box: Laufzeit, CPU, Temperatur und RAM mit Verlauf" width="100%">
</p>

<table>
  <tr>
    <td width="50%" valign="top">
      <p align="center"><b>VPN</b></p>
      <img src="screenshots/vpn-light.png" alt="VPN" width="100%">
    </td>
    <td width="50%" valign="top">
      <p align="center"><b>Statische Routen</b></p>
      <img src="screenshots/routes-light.png" alt="Statische Routen" width="100%">
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p align="center"><b>Gerätefilter</b></p>
      <img src="screenshots/filter-light.png" alt="Gerätefilter" width="100%">
    </td>
    <td width="50%" valign="top">
      <p align="center"><b>Aufräumen</b></p>
      <img src="screenshots/cleanup-light.png" alt="Aufräumen" width="100%">
    </td>
  </tr>
</table>

### Dashboard-Karten

<table>
  <tr>
    <td width="50%" valign="top">
      <p align="center"><b>Topologie</b></p>
      <img src="screenshots/topology-light.png" alt="Topologie" width="100%">
    </td>
    <td width="50%" valign="top">
      <p align="center"><b>Funk</b></p>
      <img src="screenshots/radio-light.png" alt="Funk" width="100%">
      <p align="center"><b>Geräte</b></p>
      <img src="screenshots/devices-light.png" alt="Geräte" width="100%">
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <p align="center"><b>VPN</b></p>
      <img src="screenshots/vpncard-light.png" alt="VPN" width="100%">
    </td>
    <td width="50%" valign="top">
      <p align="center"><b>Routen</b></p>
      <img src="screenshots/routescard-light.png" alt="Routen" width="100%">
    </td>
  </tr>
</table>

<details>
<summary><b>Ringpuffer</b></summary>
<br>

<p align="center">
  <img src="docs/images/ringpuffer/de-panel-laeuft.png" alt="Ringpuffer im Panel: läuft, mit Aufzeichnung, Paketfilter und Auslöser" width="70%">
</p>

Mehr dazu auf der Seite zum [Ringpuffer](docs/RINGPUFFER.de.md).

</details>

<details>
<summary><b>Dunkles Design</b></summary>
<br>

<p align="center"><b>Übersicht</b></p>
<p align="center">
  <img src="screenshots/overview-dark.png" alt="Übersicht" width="100%">
</p>

<table>
  <tr>
    <td width="50%" valign="top">
      <p align="center"><b>Geräteliste</b></p>
      <img src="screenshots/net-dark.png" alt="Geräteliste" width="100%">
    </td>
    <td width="50%" valign="top">
      <p align="center"><b>Netzkarte</b></p>
      <img src="screenshots/map-dark.png" alt="Netzkarte" width="100%">
    </td>
  </tr>
</table>

</details>

## Highlights

- **Geräte nach MAC-Adresse**: Ein Home-Assistant-Gerät pro Netzwerkgerät, mit Entity-IDs wie `device_tracker.fritz_3c2af4a1b2c3`. Sie bleiben beim Umbenennen gleich.
- **Namen folgen der Box**: Ändert sich der Name in der FRITZ!Box, ändert sich der Gerätename in Home Assistant mit. Namen, die du selbst vergibst, werden nie überschrieben.
- **Anwesenheit**: Device Tracker mit einstellbarer Wartezeit, bevor ein Gerät als abwesend gilt.
- **Verbindungsdaten pro Gerät**: IP-Adresse, LAN oder WLAN, Access Point, „Online seit“ und „Zuletzt online“. Optional (standardmäßig aus): Signalstärke, Link-Rate (Download/Upload), WLAN-Band und Netzwerkname; Gastgeräte bekommen einen Gastnetz-Hinweis.
- **Aktionen**: Internetzugang pro Gerät sperren und freigeben, Wake on LAN. Auf der Geräteseite im Panel legst du außerdem die **feste IPv4-Adresse** eines Geräts in der Box fest, änderst oder hebst sie auf.
- **Mitschnitt und Ringpuffer**: Den Verkehr der Box oder eines gesteuerten Repeaters aufzeichnen und im Panel auswerten. Der [Ringpuffer](docs/RINGPUFFER.de.md) behält wie eine Dashcam nur die letzten Minuten und sichert sie per Klick oder Auslöser; ein Paketfilter (Syntax wie bei tcpdump) lässt nur das Passende durch. Geräte suchst du dabei nach Name, IP oder MAC; die Auswertung nennt Gegenstellen beim Namen, soweit die Datei ihn verrät. Was gerade aufzeichnet, zeigen Menü und Übersicht.
- **Automationen**: Aktionen wie `fritz_box_settings.capture` (Mitschnitt starten) und `fritz_box_settings.ring_save` (Ringpuffer sichern) und drei Blueprints (neues Gerät, Zeitplan fürs Internet, Ringpuffer bei einem Ereignis sichern).
- **Die Box selbst**: Neustart und Neu verbinden, Betriebszeit, CPU-Temperatur, CPU- und RAM-Auslastung (mit Verlauf für Tag, Woche und Monat im Panel), Firmware installieren, WLAN-Netze und Gast-WLAN schalten (mit QR-Code und Passwort setzen), Portfreigaben schalten, Entdeckung im Netz. Die Buttons, CPU- und RAM-Werte, der QR-Code und die Portfreigabe-Schalter sind standardmäßig aus. Repeater lassen sich in den Optionen zum Steuern auswählen (auch mit Gast-WLAN und QR-Code); welche Bereiche Schalter bekommen, stellst du dort ein. Ersetzt die Core-Integration „FRITZ!Box Tools“ bis auf Telefonie; Einzelheiten stehen in der Anleitung.
- **Seitenpanel** (nur Administratoren): Eine Übersicht mit Auffälligkeiten und eine Suche über Geräte, Seiten und Aktionen; das ganze Netz als Liste oder Netzkarte, mit Statusfiltern, Suche, Gruppierung nach Access Point, Funkdaten, einer Detailseite pro Gerät mit Verbindungsweg und allen Aktionen, Gruppen über Labels, einer Internet-Seite (Verbindung, Auslastung, DSL-Leitungsqualität, Portfreigaben), einer VPN-Seite (WireGuard-Verbindungen ein- und ausschalten), den statischen Routen der Box (ansehen, schalten, anlegen, löschen), Seiten für WLAN, Adressen (mit DHCP-Bereich und Export) und die Box (Verlauf, Verbindungstest, Protokoll, Mitschnitt), mit „FRITZ!Box Telefon“ dem Telefon, dem Aufräumen langer Offline-Geräte in einem Zug und dem Gerätefilter mit Vorschau.
- **Dashboard-Karten**: Die Topologie-Karte (Geräte nach Access Point auf einen Blick, ein Tipp öffnet das Seitenpanel), eine Funk-Karte (Kanal, Auslastung und Rauschen pro Funkmodul), eine Geräte-Karte (ausgewählte Geräte mit Internet sperren und freigeben), eine VPN-Karte (WireGuard-Verbindungen mit Schalter) und eine Routen-Karte (statische Routen mit Gateway und Schalter).
- **Mesh**: Die FRITZ!Box und ihre Repeater sind eigene Geräte mit Modell, Firmware und der Anzahl der verbundenen Geräte.
- **Aufgeräumt**: Offline-Geräte lassen sich von Hand löschen und bleiben ausgeblendet; im Panel kannst du ein einzelnes auf Wunsch auch in der FRITZ!Box löschen. Dazu Filter für Gastnetz, private MAC-Adressen und einzelne Geräte, und eine Option, für Offline-Geräte keine Geräte anzulegen.
- **Schonend**: Die Geräte kommen aus zwei Anfragen je Abfrage (Geräteliste und Mesh), nicht aus einer pro Gerät; vieles Weitere wird seltener oder nur bei Bedarf gelesen.
- **Einfache Einrichtung**: Neue Adresse oder neues Kennwort ohne Neueinrichtung, Diagnosedaten zum Weitergeben.

## Unterschied zu „AVM FRITZ!Box Tools“

Die Core-Integration und FRITZ-Box-Settings sprechen beide TR-064 mit der Box. Die Unterschiede:

| | Core „FRITZ!Box Tools“ | FRITZ-Box-Settings |
| --- | --- | --- |
| Geräte | Entity-IDs hängen am Gerätenamen | Geräte nach MAC-Adresse, Entity-IDs bleiben beim Umbenennen gleich |
| Oberfläche | Entitäten und Standard-Dashboard | Seitenpanel (Übersicht, Netzkarte, Internet, VPN, Routen, Adressen, Diagnose) und Dashboard-Karten |
| Verläufe | Nur über den Recorder von Home Assistant | Eigener Verlauf für Signal, Rate und Datenvolumen der Geräte; CPU, RAM, Temperatur und Verbindungstest über längere Zeit, wenn du die Aufzeichnung einschaltest |
| VPN, Routen, Mesh | Nicht enthalten | WireGuard schalten, statische Routen, Mesh-Topologie |
| Telefonie | Rufumleitungen, `dial` | Nicht enthalten, dafür „FRITZ!Box Telefon“ |
| Umstieg | – | Das Panel zeigt, was hier ein Gegenstück hat und wo die Core-Entitäten benutzt werden, und kopiert Namen, Bereiche und Labels |

Beide können parallel laufen, doppeln dann aber jedes Gerät; zum Umstieg lässt du sie erst nebeneinander laufen, stellst die Verweise um und schaltest die Core-Integration dann aus. Die vollständige Gegenüberstellung und den Umstieg findest du in der [Anleitung](docs/USER-GUIDE.de.md#zusammen-mit-der-core-integration).

## Schnellstart

1. **FRITZ!Box vorbereiten**: TR-064 aktivieren (*Heimnetz → Netzwerk → Netzwerkeinstellungen → „Zugriff für Anwendungen zulassen“*) und einen eigenen Benutzer mit dem Recht „FRITZ!Box Einstellungen“ anlegen (*System → FRITZ!Box-Benutzer*).
2. **Installieren**: Die Integration über den Button in HACS öffnen, herunterladen und Home Assistant neu starten.

   [![HACS-Repository in My Home Assistant öffnen](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=mksp1996&repository=FRITZ-Box-Settings&category=integration)

3. **Integration hinzufügen**: *Einstellungen → Geräte & Dienste → Integration hinzufügen → FRITZ-Box-Settings* oder über den Button.

   [![FRITZ-Box-Settings zu My Home Assistant hinzufügen](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=fritz_box_settings)

Voraussetzung ist **Home Assistant 2026.8 oder neuer**. Alles Weitere (Installation von Hand, Optionen, Entitäten, Fehlerbehebung) steht in der **[Anleitung](docs/USER-GUIDE.de.md)**.

## Datenschutz in Kürze

- Die Kommunikation mit der FRITZ!Box bleibt im lokalen Netz. Ins Internet geht nur der Verbindungstest (Box › Verbindungstest): Er verbindet sich auf Knopfdruck mit `1.1.1.1`, der IPv6-Adresse desselben Dienstes und `example.org`, und wenn du seinen Verlauf einschaltest, alle 5 Minuten.
- MAC- und IP-Adressen sowie Gerätenamen stehen als Entitätsattribute in Home Assistant. Wer dort Zugriff hat, sieht sie.
- Paketmitschnitte können Passwörter und andere private Daten enthalten; sie liegen im Konfigurationsordner und damit in Backups.
- Die Diagnosedaten entfernen MAC- und IP-Adressen, Namen, Zugangsdaten und die Adresse der Box.

## Ausblick

- **Später, nur bei Bedarf**: ein eigener Verlauf für Roaming in der Detailseite.

## Mitwirken

Siehe [CONTRIBUTING.md](CONTRIBUTING.md).

## Änderungsverlauf

Siehe [CHANGELOG.md](CHANGELOG.md).

## Haftungsausschluss

FRITZ-Box-Settings ist ein privat entwickeltes, kostenloses Open-Source-Projekt und wird ohne Gewähr bereitgestellt. Die Nutzung erfolgt auf eigene Gefahr. Die Integration kann Einstellungen in der FRITZ!Box ändern (etwa den Internetzugang eines Geräts sperren). Sie ist ein inoffizielles Projekt und steht in keiner Verbindung zu AVM; FRITZ! und FRITZ!Box sind Marken ihrer Inhaber (siehe [Markenhinweis](docs/USER-GUIDE.de.md#markenhinweis)).

## Lizenz

Dieses Projekt steht unter der [MIT-Lizenz](LICENSE).
Copyright 2026 bertel2020.


### GPON / Glasfaser

Die GPON-Seite im Dashboard zeigt optische Empfangs- und Sendeleistung, SFP- und Glasfasermodul-Informationen sowie verfügbare GPON-Kennungen und Zähler. Die Werte hängen vom FRITZ!Box-Modell und der FRITZ!OS-Version ab.
