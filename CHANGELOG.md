# Änderungsverlauf

## 2.1.3 – 2026-12-20

### Behoben

- Behebt die leere GPON-Seite: Die GPON-Telemetrie wird jetzt in einem eigenen, sichtbaren Seitencontainer dargestellt.
- Ergänzt einen Regressionstest für das Öffnen und Rendern der eigenständigen GPON-Seite.

## 2.1.2 – 2026-12-20

### Behoben

- Korrigiert die Navigation der GPON-Dashboard-Kachel, sodass `#/gpon` die eigenständige GPON-Seite öffnet.
- Ergänzt einen direkten GPON-Navigationseintrag und zeigt zusätzliche OMCI-Zähler auf der Glasfaser-Seite.


## 2.1.1 – 2026-12-20

### Hinzugefügt

- Ergänzt die GPON-/Glasfaser-Kachel in der Dashboard-Übersicht mit optischer Empfangsleistung, Sendeleistung und ausgehandelten Download-/Upload-Raten. Die Kachel verlinkt auf die Detailseite und erscheint nur bei aktivierter GPON-Telemetrie und verfügbaren Werten.


## 2.1.0 – 2026-12-20

### Hinzugefügt

- Ergänzt optionale GPON-/SFP-Sensoren, optische Pegel und Glasfaser-Auslastung für FRITZ!Box-Fiber-Modelle. Die Werte erscheinen im neuen GPON-Bereich des Dashboards.

Alle nennenswerten Änderungen an dieser Integration werden hier festgehalten.

## 1.25.2 – 2026-12-14

### Behoben

- Geräte mit Wi-Fi 7 Multi-Link (MLO) zeigten teils „Access Point: nicht zugeordnet“, ohne Signal und Datenverbrauch, weil das Mesh sie unter der Adresse einer einzelnen Verbindung führt. Sie werden jetzt unter ihrer eigentlichen Adresse zugeordnet; bei mehreren Verbindungen zählt die mit der höchsten möglichen Datenrate ([#8](https://github.com/bertel2020/HA-fritzbox_network/issues/8)).
- Geräte und Repeater hinter einem Switch standen unter „Nicht zugeordnet“ oder ohne Uplink da. Sie gehören jetzt zu der Box oder dem Repeater, an dem der Switch hängt. Switches selbst werden weiterhin nicht dargestellt.
- Repeater mit zwei Funkverbindungen zeigten je nach Reihenfolge der Daten mal die eine, mal die andere. Jetzt zählt die schnellere.
- Uplink der Repeater: Download und Upload waren vertauscht, das Signal stammte vom falschen Ende der Verbindung, und das Band konnte fehlen (seit 1.25.0).
- Sensor „Uplink“: Wo das Mesh keine Verbindung nennt, sagt das Attribut „connection“ nach der Geräteliste der Box, ob Kabel oder WLAN. Der Zustand bleibt unbekannt.
- Panel und Karte: Eingeschaltete Kabelgeräte ohne zugeordneten Access Point zeigen das Kabelsymbol statt „?“.

## 1.25.1 – 2026-12-12

### Behoben

- Panel: Die Mesh-Repeater stehen unter „Netzwerk → Adressen“ mit ihrer IP-Adresse und gelten nicht mehr als frei; ein ausgeschalteter Repeater steht als offline da ([#12](https://github.com/bertel2020/HA-fritzbox_network/issues/12)).
- Panel: Ein ausgeschalteter Repeater steht auch in der Geräteauswahl für Mitschnitt und Filter als offline da. Wie bei den Geräten gilt dabei die Frist „Als anwesend werten für“ ([#12](https://github.com/bertel2020/HA-fritzbox_network/issues/12)).
- Panel: Geräte, die gerade online sind und die die Filter der Optionen ausblenden (versteckt, private MAC-Adressen, durch die Geräteauswahl ausgeschlossen), stehen unter „Netzwerk → Adressen“ mit ihrer IP-Adresse und gelten nicht mehr als frei. Auch absichtlich versteckte Geräte erscheinen dort und in den Exporten des Adressplans, mit Namen und Adresse ([#12](https://github.com/bertel2020/HA-fritzbox_network/issues/12)).
- Panel: Die Mesh-Repeater stehen bei den neuen Routen unter den Vorschlägen für das Gateway ([#12](https://github.com/bertel2020/HA-fritzbox_network/issues/12)).

## 1.25.0 – 2026-12-10

### Neu

- Sensor „Access Point“: Attribute mit MAC-Adresse des Access Points, Verbindungsart, Band und Netzwerkname ([#1](https://github.com/bertel2020/HA-fritzbox_network/issues/1)).
- Diagnosedaten: für die Box und die Repeater, wie sie angebunden sind, und alle ihre Verbindungen, ohne MAC-Adressen. Hilft, wenn ein Repeater „keine Anbindung bekannt“ zeigt.

### Geändert

- Panel: „zuletzt online“ nennt bei heute und gestern die Uhrzeit, sonst das Datum; im Filter „Neu“ steht zusätzlich, seit wann das Gerät bekannt ist. Auf der Geräteseite heißt es „Offline seit …“ ([#1](https://github.com/bertel2020/HA-fritzbox_network/issues/1)).
- Übersicht: Geräte mit schwachem Signal stehen in einer Meldung mit ihren Namen, und sie öffnet die Geräteliste mit dem Filter „Schwach“ ([#1](https://github.com/bertel2020/HA-fritzbox_network/issues/1)).
- Die Sensoren „Access Point“ und „Uplink“ nennen Box und Repeater mit dem Namen, den auch das Panel zeigt (dem Namen aus der Geräteliste der Box), statt mit dem Modellnamen. Zwei Repeater desselben Modells lassen sich so unterscheiden.

### Behoben

- Panel: „heute“ und „gestern“ zählen Kalendertage. Ein Gerät, das gestern um 22 Uhr zuletzt online war, stand morgens als „heute“ da.
- Repeater am Kabel zeigten „keine Anbindung bekannt“, wenn die Box die Verbindung unter einer anderen MAC-Adresse des Repeaters führt oder der Repeater an einem anderen Repeater hängt. Die Anbindung wird jetzt über den Weg von der Box gesucht, und wo das Mesh nichts nennt, sagt die Geräteliste der Box, ob Kabel oder WLAN ([#1](https://github.com/bertel2020/HA-fritzbox_network/issues/1)).
- Paketmitschnitt: Läuft auf dem gewählten Gerät der Ringpuffer, steht unter dem gesperrten Formular, warum und was zu tun ist. Unter der Schnittstelle steht, dass ein Mitschnitt genau eine aufnimmt ([#1](https://github.com/bertel2020/HA-fritzbox_network/issues/1)).
- Einrichtung brach mit „Verbindung zur FRITZ!Box fehlgeschlagen“ ab, wenn die Box für die Mesh-Liste länger als 10 Sekunden brauchte (z. B. FRITZ!Box 7590 mit zweiter Box im Mesh). Die Listen der Box (Mesh, Geräte, Ereignisse) dürfen jetzt bis zu 60 Sekunden brauchen; der Verbindungsaufbau bleibt bei 10 Sekunden ([#10](https://github.com/bertel2020/HA-fritzbox_network/issues/10)).

## 1.24.0 – 2026-12-09

### Geändert

- Panel: Die Untertabs (zum Beispiel Verbindung, Datenvolumen, Portfreigaben, VPN) sind eine flache Leiste mit Unterstrich statt eines Kastens und brauchen weniger Höhe. Auf den Seiten Adressen und Routen stehen sie in einer Zeile mit den Knöpfen der Seite.

### Neu

- Diagnosedaten: für die Geräte aus den Mesh-Daten Schnittstellen und Verbindungen, ohne MAC-Adressen und Namen, aber mit Hersteller. Hilft, wenn ein Gerät keinem Access Point zugeordnet wird ([#8](https://github.com/bertel2020/HA-fritzbox_network/issues/8)).

### Behoben

- Panel: Der zweite Passwort-Feld-Rahmen ist so breit wie der erste (das erste trägt den Auge-Knopf).
- Panel: Box › Status: Der Hinweis zu den Diagrammen nennt auch das Antippen, nicht nur die Maus.
- Panel: Verbindungstest: Der Grund eines fehlgeschlagenen Schritts wird ganz angezeigt statt abgeschnitten, und das Ergebnis wird Screenreadern vorgelesen. Links, die ein ganzer Satz sind (zum Beispiel unter der Anschluss-Karte), werden umbrochen.
- Aufräumen: Nach dem Entfernen von Geräten landet der Fokus in der Liste statt zu verschwinden, und „N entfernt“ und „M nicht entfernt“ stehen in einer Meldung statt dass die zweite die erste überdeckt. Nach dem Anwenden der Einbinden-Einstellungen bleibt der Fokus auf der Auswahl.
- Panel: Schlägt das Lesen der Aufräum-Liste oder der Einbinden-Einstellungen fehl, steht die Meldung mit „Erneut versuchen“ auf der Seite selbst; vorher ersetzte die Fehlerseite das ganze Panel samt Navigation.
- Panel: Links in Fließtexten (zum Beispiel das Gateway einer Route) haben die Link-Farbe des Designs statt des Browser-Blaus, das im dunklen Design kaum lesbar war.
- Panel: Lange Gerätenamen und Herstellerangaben in der Geräteliste, der Auswahl beim Einbinden und im Aufräumen werden umbrochen statt abgeschnitten; die Seitenwahl der Geräteliste ist auf dem Telefon aufgeräumt.
- Panel: Der gesperrte primäre Button (zum Beispiel „Neu starten“) ist im dunklen Design lesbar: gedämpfte Fläche statt halbtransparenter Akzentfarbe.
- Panel: Kurzmeldungen bleiben je nach Länge bis zu 12 Sekunden stehen statt fest 4,5 Sekunden.
- Panel: Während ein neues Passwort gesetzt wird, bleibt der Fokus im Dialog, die Felder sind gesperrt und „Wird gesetzt …“ wird vorgelesen.
- Umsteigen von FRITZ!Box Tools: Die Entitäten, die sich nicht übernehmen oder zurücksetzen ließen, bleiben nach einem Neuladen der Seite stehen; nach einem teilweise gescheiterten Zurücksetzen steht die Liste der Entitäten mit dem Hinweis „… ließen sich nicht zurücksetzen“ da (vorher nur eine Zahl in der Kurzmeldung).
- Telefon-Statistik: Die Heatmap-Tabelle passt auf schmalen Bildschirmen ohne seitliches Scrollen, die Tagesspalte bleibt beim Scrollen stehen.
- Seite Adressen: In Netzen größer als /24 (zum Beispiel /21) lässt sich der Block wählen, den Karte und Liste zeigen. Bisher war nur das /24 um die Box zu sehen. Der DHCP-Bereich zählt für das ganze Netz, auch beim Ändern. Die Suche findet auch Geräte und Einträge anderer Blöcke, und eine doppelt benutzte Adresse in einem anderen Block steht unter „Auffälligkeiten“ ([#9](https://github.com/bertel2020/HA-fritzbox_network/issues/9)).
- Panel: Nach einem Seitenwechsel, dem Box-Neustart und „Später“ im Migrationshinweis landet der Fokus wieder auf dem Titel der geöffneten Seite statt auf einem versteckten Titel einer früheren Seite.
- Adressen: In einem schmalen Panel (Handy) öffnet die Seite mit der Liste statt der Karte mit 256 Zellen; wer die Karte wählt, behält sie.
- Panel: Auf dem Handy sind die Untertabs und die Sortierköpfe der Adressliste 44 px hoch und damit leichter zu treffen.
- Panel: Beim Blättern von Gerät zu Gerät bleibt der Fokus auf dem Titel der Seite, statt beim Neuzeichnen verloren zu gehen.
- Panel: Auf dem Handy sind in den Dialogen der Adressen und im Routenformular Eingabefelder, Schließen-Kreuz und Farbwahl leichter zu treffen (44 px Trefferfläche).
- Panel: Auf dem Handy sind auf der Geräteseite „Zurück“, die Einträge des Menüs „Weitere Aktionen“ und das Eingabefeld der Dialoge (Umbenennen, feste Adresse, neue Gruppe) 44 px hoch.
- WLAN: Im Dialog mit dem QR-Code des Gastzugangs zeigten „Passwort anzeigen“ und „Passwort kopieren“ keine Wirkung beziehungsweise liefen doppelt, weil jeder Klick zweimal verarbeitet wurde. Auf dem Handy haben außerdem die Passwortfelder 44 px Höhe.
- Panel: Im Dialog „Box neu starten?“ war der letzte Punkt der Liste auf dem Handy abgeschnitten und nur durch Scrollen in der Liste sichtbar. Listen in Dialogen zeigen jetzt bis zu 280 px, bevor sie scrollen.
- Panel: Der Platzhalter im Suchfeld der Befehlspalette endet auf schmalen Bildschirmen mit „…“ statt mitten im Wort abgeschnitten zu sein.
- Panel: Lange Namen von Automationen in der Umstiegsliste werden auf dem Handy umbrochen statt abgeschnitten, und ein langer Bestätigungsdialog öffnet am Anfang mit der Frage statt bei den Knöpfen.
- Umsteigen: Nach „Einstellungen übernehmen“ und nach „Rückgängig“ bleibt der Fokus auf dem Knopf, der an die Stelle des gedrückten tritt, statt verloren zu gehen.
- Umsteigen: Wenn beim Übernehmen einige Entitäten fehlschlagen, steht die Meldung „n davon ließen sich nicht übernehmen“ zusammen mit der Zahl der übernommenen in einer Meldung (die zweite verdrängte die erste). Nach einem Fehler bleibt der Fokus auf „Einstellungen übernehmen“.
- Umsteigen: Was sich beim Übernehmen nicht übernehmen ließ, steht unter dem Hinweis „Übernommen“ mit der Entität und dem Grund (seit dem Lesen geändert, von Home Assistant abgelehnt). Beim Rückgängigmachen nennt die Meldung, wie viele sich nicht zurücksetzen ließen.
- Umsteigen: Der Fehler „Entitäten ließen sich nicht lesen“ wird Screenreadern angesagt, und nach „Neu prüfen“ bleibt der Fokus auf dem Knopf.
- Umsteigen: Der Reiter „Umsteigen“ bleibt, solange die Seite offen ist, auch während „Neu prüfen“ liest und wenn das Lesen fehlschlägt oder FRITZ!Box Tools fehlt (er verschwand unter dem Nutzer).
- Panel: Auf Touchgeräten (grober Zeiger) sind auch die Filter-Chips, Umschalter, Menüeinträge und Seitenknöpfe mindestens 44 px hoch, nicht mehr nur bis 600 px Breite (Tablets).
- Dialoge: Ist ein Dialog höher als der Bildschirm (etwa der Umsteigen-Dialog auf einem Handy im Querformat), bleiben seine Knöpfe am unteren Rand sichtbar, statt unter dem sichtbaren Bereich zu liegen.
- Dialoge: Auch in den Dialogen „Adressgruppen“ und „Eintrag“ bleiben die Knöpfe auf einem flachen Bildschirm am unteren Rand sichtbar.
- WLAN: Auf einem flachen Bildschirm (Handy quer) ist der QR-Code des Gast-Zugangs kleiner, damit das Passwort darunter ohne Scrollen im Blick ist.
- Dialoge: Bei sehr wenig Platz (Handy quer mit Bildschirmtastatur) liegt ein Eingabefeld nicht mehr unter den festen Knöpfen, sondern wird darüber gescrollt.
- WLAN-Passwort: Schlägt das Setzen fehl, steht der Fokus wieder im ersten Feld, statt verloren zu gehen (der gedrückte Knopf war während des Setzens gesperrt).
- WLAN-Passwort: Die Eingabetaste in einem der Felder setzt das Passwort, sobald die Regeln erfüllt sind (vorher tat sie nichts).
- Panel: „Erneut versuchen“ auf den Fehlerkarten und „Verbindung prüfen“ behalten den Fokus: Verschwindet der Knopf, während geladen oder geprüft wird, geht der Fokus beim Wiedererscheinen zurück auf ihn.
- Box und Internet: Die Adressen „vorher“ und „jetzt“ nach „Verbindung erneuern“ stehen auf einem Handy untereinander in zwei Spalten, statt nebeneinander umzubrechen (die Liste war kein Raster). Nach „Jetzt neu starten“ geht der Fokus auf „Neu starten“ zurück, sobald die Box wieder da ist.
- Box: „Erneut prüfen“ nach einem Neustart, der zu lange dauert, behält den Fokus, statt ihn auf die Seitenüberschrift zu schicken. Ist die Box wieder da, geht er auf „Ausblenden“.
- Telefon: Die Karte „Telefon braucht FRITZ!Box Telefon“ war auf einem Handy breiter als der Bildschirm und hatte keinen Innenabstand; der Titel und die Namen der Funktionen brechen jetzt um, statt abgeschnitten zu werden.
- Panel: Ein Knopf ohne eigenen Schlüssel (Seitenwechsel der Tabellen, Auswahl und Löschen bei Routen, „Alle wählen“) behält den Fokus, wenn die Seite neu gezeichnet wird.
- Telefon: Eine geöffnete Anrufzeile zeigt den ganzen Namen und die Zeile darunter (Zeit, Art, Gerät) in mehreren Zeilen, statt sie mit „…“ abzuschneiden; die Details wiederholen sie nicht.
- Telefon: Der Name und das Datum einer Nachricht auf dem Anrufbeantworter brechen um, statt mit „…“ abgeschnitten zu werden; die Abspielen-Taste ist auf Touchgeräten 44 px groß.
- Telefon: Die Zeile unter einer Kennzahl der Statistik („Ø 6 Min. je Gespräch“) bricht auch im Querformat um, statt mit „…“ abgeschnitten zu werden.
- Telefon › Statistik: In den Ranglisten werden lange Namen umgebrochen, statt hart abgeschnitten zu werden, und ein Anrufer ohne Name und Nummer heißt „Unbekannt“ statt leer zu bleiben.
- Telefon › Statistik: Ein Anrufer mit Namen, der als Spam erkannt wurde, trägt in den Ranglisten jetzt auch den roten Hinweis „Spamverdacht“ hinter der Nummer; bisher stand er nur bei Nummern ohne Namen.
- Telefon › Statistik: Im Datenschutzmodus behält eine Zeile der Rangliste den Fokus, wenn man sie antippt und der Name sichtbar wird (bisher ging der Fokus verloren).
- Telefon › Statistik: Im Datenschutzmodus zeigt „Je eigener Rufnummer“ die eigenen Nummern gekürzt, nicht im Klartext. Die Fußnote darunter nennt keine Feldnamen (`called_number`) mehr, sondern erklärt in einem Satz, wie gezählt wird.

## 1.23.0 – 2026-12-05

### Neu

- Laufende Mitschnitte sind von überall zu sehen: ein roter Punkt am Tab „Box“ (läuft nur ein Ringpuffer, ein blauer Ring), in der Übersicht ein Hinweis mit Restzeit und danach der Eintrag „gespeichert“ oder „fehlgeschlagen“ in „Letzte 24 Stunden“.
- Seite Mitschnitt: Die Geräte in „Nur Verkehr von“ und „Gerät hinzufügen“ lassen sich suchen, nach Teil des Namens, IP-Adresse oder MAC. Online-Geräte stehen oben, was schon im Filter steht, ist markiert.
- Ringpuffer: Nach dem Auslöser lässt sich länger aufzeichnen, bis 10 s weniger als der Zeitraum (höchstens 1790 s statt 300), auch in der Aktion `ring_save` und im Blueprint (dafür neu importieren).
- Mitschnitt: Heruntergeladene Dateien beginnen mit Datum und Uhrzeit und nennen das aufnehmende Gerät (`Box` oder den Namen des Repeaters).
- Paketfilter: „Gerät hinzufügen“ bietet auch die Box und die Repeater an.
- Ringpuffer-Karte: **Verwerfen** beendet einen laufenden Puffer nach einer Rückfrage, ohne eine Datei zu sichern.
- Übersicht: Ein Ringpuffer, der Aufmerksamkeit braucht, steht unter „Auffälligkeiten“ und markiert den Tab „Box“. „Letzte 24 Stunden“ nennt Sicherungen und Fehler, die Kachel „Box“, dass Ringpuffer laufen.
- Geräteseite: Die feste IPv4-Adresse eines Geräts lässt sich in der FRITZ!Box festlegen, ändern und aufheben. Vorher wird geprüft, ob die Adresse ins Heimnetz passt und frei ist, danach wird aus der Box zurückgelesen. Braucht das Recht, Einstellungen zu ändern; nicht für Box, Repeater und Gäste. Mitgeschnitten an einer FRITZ!Box 7590 AX mit FRITZ!OS 8.25; ein Feldtest an einer 7590 mit FRITZ!OS 8.51 hat das Schreiben bestätigt.

### Geändert

- Auswertung eines Mitschnitts: Kennzahlen als Kacheln, die Protokolle als Balken, die Verbindungen als Tabelle mit dem Gerät links, Dienstnamen und Anteilen, die DNS-Namen mehrspaltig; sie lässt sich schließen. Eigene Geräte werden auch bei IPv6 benannt (über die MAC-Adresse), Gegenstellen nach den DNS-Antworten und TLS-Verbindungen in der Datei. Nach außen wird nichts gefragt.
- Übersicht: Der Knopf „Aktualisieren“ über den Kacheln entfällt, die Kacheln rücken nach oben. Sofort neu liest die Schnellaktion „Geräte neu einlesen“, die dieselben Daten mitholt.
- Seite Mitschnitt, Anordnung: Mitschnitt und Ringpuffer sind im gleichen Raster aufgebaut. Dauer, Zeitraum und Höchstgröße sind kurze Felder mit der Einheit darin, „Aufzeichnung starten“ steht unter allen Feldern, „WLAN-Bänder erkennen“ als Textknopf bei der Schnittstelle (die Erklärung auch unter „Wie funktioniert das?“). Der Auslöser steht in einer Zeile, die Knöpfe der Dateiliste in einer festen Spalte.
- Ringpuffer-Karte: Bei mehreren Geräten nennt die Überschrift, wessen Aufzeichnung man einstellt; unter den laufenden Puffern steht die Box immer oben. Ist die Wartezeit des Auslösers zu lang, nennt die Meldung den Puffer, der sie begrenzt.
- Seite Mitschnitt, Ringpuffer übersichtlicher: Oben steht jedes aufnehmende Gerät mit seinem Zustand (läuft, aus, Anmeldung abgelehnt), die Box zuerst, mit den Knöpfen des laufenden Puffers und dem Grund, warum einer endete. Darunter folgen die „Einstellungen je Gerät“ mit der Gerätewahl, dann der aufklappbare Abschnitt „Automatisch sichern“, der für alle Ringpuffer gilt und zugeklappt den gespeicherten Auslöser als Satz zeigt. Die Knöpfe sind eindeutiger: „Einstellungen speichern“, „Einstellungen speichern und neu starten“, „Beenden und sichern“. Laufende Mitschnitte stehen mit Repeatern ebenfalls mit der Box zuerst.

### Behoben

- Telefon, Anrufliste: Der Pfeil rechts in der Zeile klappt die Einzelheiten auf und zu.
- Ringpuffer: Jeder Puffer wartet nach dem Auslöser höchstens so lange, wie er hält; ein verworfener oder beendeter Puffer nimmt seine wartende Sicherung mit.
- Seite Mitschnitt: Die Gerätesuche verträgt Tastaturen mit Zeichenkomposition, behält beim Aktualisieren die Position in der Liste und schließt, wenn der Fokus sie verlässt. Bei einem Repeater-Mitschnitt nennt die Übersicht wieder das WLAN-Band.
- „1 Geräte mit schwacher Verbindung“ heißt jetzt „1 Gerät“.
- Ringpuffer, „Automatisch sichern“: Die drei Felder des Auslösers stehen wieder auf gleicher Höhe.
- Wurde der Paketfilter eines Ringpuffers abgelehnt oder endete er aus einem anderen Grund, stand das nur in der Dateiliste. Die Ringpuffer-Karte sagt es jetzt selbst, ebenso eine fehlgeschlagene Sicherung.
- Seite Mitschnitt: Rote Fehlermeldungen sind im dunklen Design besser lesbar.

## 1.22.0 – 2026-12-04

### Neu

- **Eigenes Kennwort je Repeater:** Nimmt ein neu ausgewählter Repeater die Anmeldung der Box nicht an, fragen die Optionen gleich nach seinem Kennwort (und, falls dort eingeschaltet, seinem Benutzer); ändern und entfernen lässt es sich dort mit „Anmeldung eines Repeaters ändern“. Wird die Anmeldung später abgelehnt, erscheint eine Reparatur mit denselben Feldern. Das Panel und der Sensor „Ringpuffer-Problem“ nennen die abgelehnte Anmeldung.

### Geändert

- Seite Mitschnitt: Der Ringpuffer steht direkt unter dem Mitschnitt, die vorhandenen Dateien folgen als eigene Karte am Ende. Die Auswahl der Schnittstelle ist breiter. Beispiele zum Paketfilter sind eingeklappt, gleiche Felder heißen jetzt gleich („Nur Verkehr von“, „Höchstgröße“), und die Meldung zur abgelehnten Anmeldung eines Repeaters führt zu den Reparaturen.
- Seite Mitschnitt, Bedienung: Die gefundenen Entitäten des Auslösers lassen sich mit den Pfeiltasten wählen; „Auswerten“ und „Herunterladen“ nennen Screenreadern die Datei, die Karten haben Überschriften.
- Am Handy ist die gewählte Unterseite in der Reiterzeile sichtbar.

### Behoben

- Seite Mitschnitt: Ein langer Paketfilter oder Auslösername in der Dateiliste machte die Seite am Handy zu breit; bei laufendem Mitschnitt stand „Beenden“ als breiter Balken unter dem Fortschritt.
- Ein Repeater mit anderem Kennwort wurde alle 5 Minuten mit der Anmeldung der Box abgefragt und füllte so sein Protokoll. Nach zwei Ablehnungen geschieht das nur noch alle 6 Stunden.
- Reparatur „Lange offline Geräte“: Ihr Formular ließ sich in Home Assistant nicht öffnen.

## 1.21.0 – 2026-12-04

### Neu

- **Paketfilter** für Mitschnitt und Ringpuffer (Syntax wie bei tcpdump, z. B. `host 192.168.178.21 and tcp port 443`): im Panel mit „Gerät hinzufügen“, am Gerät als Entität, in der Aktion `capture` als Feld `filter`. Die Box wendet ihn selbst an, nur auf Heimnetz- und WLAN-Schnittstellen (`1-…`); auf der Internetverbindung ignoriert sie ihn, dort ist er gesperrt. Erprobt mit einer Box und einem Repeater.
- **Ringpuffer am Gerät einstellen:** Schnittstelle, Dauer, Größenlimit und Paketfilter (höchstens 255 Zeichen) gibt es als Entitäten an der Box und an jedem gesteuerten Repeater. Die Schnittstelle zeigt Namen mit Kennung in der Sprache von Home Assistant (die Kennung allein im Attribut `interface`).
- Neue Sensoren „Ringpuffer läuft“ (mit Details als Attribute), „Ringpuffer-Problem“ und „Letzte Ringpuffer-Sicherung“. Der Diagnose-Download nennt den Zustand der Ringpuffer.
- Aktion `fritzbox_network.ring_save`: sichert den Ringpuffer der Box, eines Repeaters oder alle, auf Wunsch nach einer Wartezeit. Dazu ein Blueprint „Ringpuffer bei einem Ereignis sichern“.
- „Beim Neuladen und Stopp sichern“ (vorbelegt an) für alle Ringpuffer, als Schalter am Gerät der Box und als Häkchen im Panel. Ausgeschaltet wird ihr Inhalt beim Neuladen der Integration und beim Stopp oder Neustart von Home Assistant verworfen. Auslöser, Knöpfe und das Beenden sichern weiterhin.
- Panel: Beim Entfernen eines einzelnen Offline-Geräts lässt es sich mit „Auch in der FRITZ!Box löschen“ zusätzlich aus der Geräteliste der Box löschen. Das lässt sich nicht rückgängig machen.

### Geändert

- **Bitte vor dem Update beachten:** Die Ringpuffer-Optionen der Integration gibt es nicht mehr. Ihre Werte werden beim ersten Start einmal übernommen, ein Autostart wird zu „eingeschaltet“. Gehst du danach auf eine frühere Version zurück, sind die Ringpuffer-Einstellungen dort weg und müssen neu eingetragen werden; notiere sie dir bei Bedarf.
- Der Ringpuffer wird im Panel (Box → Mitschnitt) oder am Gerät eingerichtet; beide zeigen dieselben Werte. Änderungen gelten ab dem nächsten Start, ohne die Integration neu zu laden. Ein eingeschalteter Ringpuffer kommt nach dem Neuladen und einem Neustart wieder, bis du ihn beendest.
- Die Ringpuffer-Karte ist neu aufgebaut, mit den Abschnitten „Aufzeichnung“ und „Automatisch sichern“. Bei laufendem Puffer gibt es „Speichern und neu starten“.
- Der Auslöser steht in dieser Karte und wirkt sofort: Entität nach Name oder ID suchen, ihren aktuellen Zustand sehen, den auslösenden Zustand aus einer passenden Liste wählen, Feld mit × leeren, Auslöser mit einem Knopf entfernen. „Danach noch aufzeichnen“ zeigt, wie viel die Datei davor und danach enthält, und muss kürzer als der Zeitraum sein.
- Schalter und Knopf des Ringpuffers sind an der Box aktiv (auch die von früheren Versionen deaktiviert angelegten) und gibt es für jeden gesteuerten Repeater, dort samt den Einstellungen anfangs deaktiviert. Der Knopf ist immer verfügbar und meldet einen Fehler, wenn nichts läuft.

### Behoben

- Gesteuerte Repeater: Lehnt ein Repeater das Lesen eines WLANs mit dem UPnP-Fehler 401 oder 504 ab, bleiben Firmware, Betriebszeit und die übrigen WLANs verfügbar. Ein nicht lesbares Gast-WLAN gilt als unbekannt, nicht als aus.
- Ringpuffer-Auslöser: Dass die Entität kurz nicht verfügbar oder unbekannt ist, sichert nichts mehr; ein Wechsel, der darüber hinweg geschieht (etwa an, nicht verfügbar, aus), zählt weiterhin.
- Ringpuffer: Aus und sofort wieder an scheitert nicht mehr; „Sichern und beenden“ meldet nur dann „gesichert“, wenn eine Datei entstand; ein Ringpuffer, der nichts bekommt, steht als Warnung im Log; Ablehnungen am Schalter nennen den Grund verständlich.
- Optionen: Die Abschnitte der Ringpuffer erschienen beim erneuten Öffnen leer, und ein weiteres Speichern entfernte den Auslöser, den Zustand und den gewählten Repeater. Ist dir das passiert, richte sie im Panel neu ein.
- Seite Mitschnitt: Das regelmäßige Neulesen schließt keine offene Auswahlliste mehr und verschluckt keine Klicks.
- Schalten von WireGuard-Verbindungen: Die Anmeldung an der Weboberfläche wird nicht mehr durch die TR-064-Anmeldung ersetzt.
- Verbindungstest: Die Ansicht über 3 Tage rechnete mit 9 Tagen. Jeder Balken stand für 2 ¼ Stunden statt für 45 Minuten, und der Verlauf drängte sich im rechten Drittel.

## 1.20.0 – 2026-12-03

### Neu

- Panel, Mitschnitt: Auch ein gesteuerter Repeater kann einen Ringpuffer führen, gleichzeitig mit dem der Box. Der Auslöser sichert alle Ringpuffer, die laufen; beim Beenden, Neuladen und beim Stopp von Home Assistant werden sie ebenso gesichert.
- Optionen: Abschnitt „Ringpuffer auf einem Repeater“ (Repeater, Autostart, Schnittstelle, Größenlimit). Der gewählte Repeater bekommt Schalter und Knopf seines Ringpuffers an seinem Gerät, standardmäßig ausgeschaltet.

### Geändert

- Die Größenlimits aller laufenden Ringpuffer zusammen sind auf 500 MB Arbeitsspeicher begrenzt.
- Es bleiben die letzten 30 Mitschnitte erhalten (bisher 20).

### Behoben

- Panel, Mitschnitt: Der Fortschrittsbalken des laufenden Ringpuffers ist wieder zu sehen.

## 1.19.0 – 2026-12-03

### Geändert

- Optionen: Die Einstellungen des Ringpuffers stehen in einem eigenen, aufklappbaren Abschnitt mit kurzen Namen und Hilfetexten. Dauer und DSL-Störabstand sind Eingabefelder mit Einheit statt Regler ohne Wertanzeige.
- Panel, Mitschnitt: Bei jeder Sicherung des Ringpuffers steht dabei, was sie ausgelöst hat: die Entität, ein Knopf, das Beenden des Ringpuffers, das Neuladen der Integration (auch beim Speichern der Optionen) oder der Stopp von Home Assistant. Ältere Sicherungen heißen weiter nur „Ringpuffer“.
- Aktionen bei mehreren Boxen: `capture`, `set_route` und `set_guest_wifi_password` haben ein Feld „Box“ (`config_entry_id`). Kommt mehr als eine Box in Frage, melden sie jetzt einen Fehler, statt die erste zu nehmen. Wer mehrere Boxen hat, ergänzt das Feld in seinen Automationen.
- Das Gerät der FRITZ!Box als Ziel: `capture` zeichnet den ganzen Verkehr dieser Box auf; `set_name` und `wake_on_lan` lehnen es ab, statt den Eintrag der Box in ihrer Geräteliste zu treffen.
- Feste IP-Adressen: Welche Geräte immer dieselbe Adresse bekommen, liest die Integration jetzt für alle Geräte mit einer einzigen Abfrage, statt Gerät für Gerät. Die Adressseite des Panels und der Sensor „Adresszuweisung“ sind dadurch viel schneller vollständig. Wo die Box darauf nicht oder nicht eindeutig antwortet, wird wie bisher einzeln gelesen.

### Behoben

- Panel, Mitschnitt: Ein Repeater, dessen Name beim Start noch nicht bekannt war, erscheint nicht mehr dauerhaft nur mit seiner MAC-Adresse.
- Dashboard-Karten abonnieren nach einem Neuladen der Integration neu, statt leer zu bleiben. Ein fehlgeschlagenes Abo wird mit wachsendem Abstand wiederholt, bei fehlenden Rechten gar nicht.
- Links aus den Karten öffnen das Panel mit der Box der Karte.
- Panel: Beim Wechsel der Box bleiben weder das Gerät eines Mitschnitts noch gesperrte Knöpfe zurück, und Antworten der alten Box werden verworfen.
- Panel: „Geräte neu einlesen“ meldet einen Fehler, wenn die Box nicht antwortet.
- Schlägt das Lesen des Mesh fehl, werden Box und Repeater nicht mehr zu gewöhnlichen Geräten mit Sperr-Schaltern.
- Der Ringpuffer wird beim Stoppen von Home Assistant gespeichert und beendet.
- Die Schnittstellen eines Repeaters werden auch nach Ablauf seiner Web-Sitzung gelesen.
- Die Sitzungs-ID der Box steht nicht mehr in Fehlermeldungen beim Abruf von Listen und nicht im Debug-Log von `fritzconnection`.
- README: Der Verbindungstest verbindet sich ins Internet; das steht jetzt dort.

## 1.18.0 – 2026-12-03

### Neu

- Panel, Mitschnitt: Statt auf der FRITZ!Box lässt sich auf einem zum Steuern ausgewählten Repeater aufnehmen (WLAN-Zugangspunkte und Netzwerk), auch während die Box aufnimmt oder ihr Ringpuffer läuft. Die Dateiliste zeigt, woher ein Mitschnitt stammt. Erprobt mit dem FRITZ!Repeater 1200 AX. Ringpuffer und Aktion bleiben bei der Box.
- Telefonseite: Der Hinweis, dass der Eintrag von FRITZ!Box Telefon vielleicht zu einer anderen Box gehört, lässt sich ausblenden (gemerkt im Browser).

### Geändert

- Optionen: Die Schnittstelle des Ringpuffers wählst du aus einer Liste der Box (mit erkanntem WLAN-Band). Eine Kennung lässt sich weiterhin selbst eingeben.
- Telefonseite: Gehört der Eintrag von FRITZ!Box Telefon zu einer anderen Box desselben Mesh (etwa der mit der DECT-Basis), erscheint statt der Warnung nur der Vermerk „im Mesh“.

### Behoben

- Home Assistant meldet im Protokoll nicht mehr, dass die Integration Gerätedaten auf veraltete Weise setzt (ab Home Assistant 2027.12 hätte das nicht mehr funktioniert).

## 1.17.3 – 2026-12-01

### Behoben

- Der Optionen-Dialog lässt sich in der Oberfläche wieder öffnen (seit 1.16.0 lieferte „Konfigurieren“ einen Fehler, weil die Schnittstelle des Ringpuffers nicht darstellbar war). Die Schnittstelle ist jetzt ein Textfeld und wird beim Speichern geprüft.
- Der Verlauf der Geräte, das Datenvolumen, die VPN-Sitzungen und die Internet-Ereignisse werden wieder regelmäßig gespeichert. Bisher schob jede Änderung den Schreibzeitpunkt weiter hinaus, sodass die Datei im laufenden Betrieb fast nie geschrieben wurde und bei einem Absturz oder Stromausfall die Daten seit dem Start fehlten.
- Ist die Box nicht erreichbar (neu startet, Zeitüberschreitung), melden Schalter, Tasten, Auswahlfelder, die Firmware-Installation, die Dienste und das Panel jetzt die übersetzte Fehlermeldung, statt den Verbindungsfehler roh anzuzeigen und einen Traceback ins Protokoll zu schreiben.
- Antwortet die Box auf eine der Abfragen der Internetverbindung mit einem Fehler (etwa 501 oder 820), wird nur diese Abfrage ausgelassen. Vorher fiel der ganze Internet-Zweig aus, und es entstanden keine Internet-Sensoren.
- Ein laufender Ringpuffer oder Mitschnitt wird beim Beenden von Home Assistant beendet, und der Inhalt des Ringpuffers wird gespeichert. Vorher lief der Lesevorgang weiter, und Home Assistant meldete beim Herunterfahren einen hängenden Thread.
- Das Protokoll enthält bei aktivierter Debug-Protokollierung nicht mehr das Passwort des WLANs: Die Antworten der Box werden von fritzconnection geschwärzt (`redact_debug_log`), die Anfragen schwärzt ein Filter auf dem Logger. Die Sitzungskennung der Weboberfläche wird aus Fehlermeldungen entfernt.
- Die installierte Firmware-Version (Update-Entität, Gerät, Panel) folgt einem Update der Box ohne Neustart von Home Assistant. Sie wird aus dem Mesh gelesen.
- „Rückgängig“ bei der Übernahme von Einstellungen setzt nur zurück, was die Übernahme gesetzt hat und was noch unverändert ist. Ein später geänderter Name, Bereich oder Label bleibt.
- Das Panel schaltet das Zugriffsprofil eines Geräts ohne IPv4-Adresse nicht mehr, sondern meldet es wie bei Internetzugang und Priorität.
- Beim Entfernen der Integration wird auch der Eintrag der Übernahme aus der Kernintegration gelöscht.
- Ein Datenstrom, dessen Paketgrößen nicht stimmen, wird im Ringpuffer abgewiesen, statt den Puffer unbegrenzt wachsen zu lassen. Das Speichern des Ringpuffers braucht kein zweites Mal den Speicher des Puffers.
- Der Zustand des Mitschnitts liest die Optionen im Event-Loop statt im Worker-Thread.
- fritzconnection legt keinen Zwischenspeicher mehr im Home-Verzeichnis des Benutzers an.
- Der QR-Code des Gast-WLANs wird nach einem Lesefehler beim nächsten Abruf erneut gelesen, nicht erst nach einer Stunde.
- Der Dienst zum Mitschnitt meldet eine ungültige Schnittstelle oder ein ungültiges Gerät als solche, nicht als „läuft schon“.
- Anmeldung erneuern und Neu konfigurieren schreiben unerwartete Fehler ins Protokoll.

## 1.17.2 – 2026-11-30

### Geändert

- Die Integration sucht Geräte in der Geräteregistry nur noch innerhalb ihres eigenen Konfigurationseintrags (`async_get_device_by_identifier` und `async_get_device_by_connection`). Die bisherige Suche `async_get_device` ist in Home Assistant veraltet, weil Kennungen und Verbindungen nicht mehr über Konfigurationseinträge hinweg eindeutig sind.

## 1.17.1 – 2026-11-29

### Geändert

- Panel, Seite Datenvolumen: Auch die Kacheln dort nennen **Download** und **Upload** mit Worten (Prozent in Klammern) statt nur ↓ und ↑.
- Panel, Geräteseite: Die Liste der Entitäten ist ruhiger: Auf breiten Bildschirmen steht jede Entität in einer Zeile (Name mit Typ, ID mit Kopieren-Symbol, Status als Punkt mit Wort, Schalter am Ende), auf schmalen steht die ID unter dem Namen. Heißt eine Entität wie ihre ID, steht statt des Namens der Typ (etwa „Gerätetracker“).
- Panel, Geräteseite: Die Kacheln des Datenvolumens sind leichter zu lesen: Zeitraum und Gesamtmenge stehen in einer Zeile, die Mengen heißen **Download** und **Upload** (mit Prozent in Klammern), und eine kurze Legende erklärt die Farben.
- Panel, Übersicht: Der Link **Alle Geräte und Verlauf** der Karte Datenverbrauch führt zur Seite **Datenvolumen** statt zu **Verbindung**.
- Panel: Tragen zwei Geräte denselben Namen, steht dahinter **LAN** oder **WLAN** (ohne MAC-Adresse), jetzt auch in der Liste „Am meisten genutzt“ der Seite Internet und bei der Geräte-Auswahl für Mitschnitt und Ringpuffer. Ist die Verbindung nicht aus dem Mesh bekannt, gilt sie als LAN, wenn die Box einen Port nennt, und als WLAN, wenn sie ein Band nennt.
- Panel, Mitschnitt: Die zuletzt gewählten Einstellungen (Schnittstelle, Gerät, Dauer bzw. Minuten, Größenlimit) für Mitschnitt und Ringpuffer merkt sich das Panel in diesem Browser. Sie stehen beim nächsten Öffnen vor den Vorgaben aus den Optionen; was die Box nicht mehr anbietet, fällt auf die Vorgabe zurück.
- Mitschnitt: Der Ringpuffer liegt jetzt im Arbeitsspeicher und schreibt erst beim Sichern auf den Datenträger. Das schont Flash-Speicher (SD-Karte, eMMC) bei Dauerbetrieb. Das Größenlimit ist damit auch das Limit für den Arbeitsspeicher; nach einem Neustart von Home Assistant ist der Puffer leer.
- Mitschnitt: Der Ringpuffer verwirft nichts mehr. Beenden (Knopf, Schalter aus oder Entladen der Integration) sichert zuerst, was er hält, als Mitschnitt. Der Knopf heißt jetzt **Sichern und beenden**.

## 1.17.0 – 2026-11-28

### Neu

- Mitschnitt: Die Liste **Vorhandene Mitschnitte** nennt je Datei die Zahl der Pakete, die Dauer vom ersten bis zum letzten Paket, warum die Aufzeichnung endete (Zeit abgelaufen, Größenlimit, beendet, von der Box beendet, abgebrochen), die Schnittstelle mit der Kennung der Box (auch bei Routing-Schnittstellen wie `3-0`), das Gerät mit dem Namen, den es beim Mitschnitt hatte, und beim Ringpuffer die Entität, die das Sichern ausgelöst hat. Die Angaben stehen in einer kleinen Datei neben dem Mitschnitt; ältere Mitschnitte werden dafür einmal gezählt. Ein Mitschnitt, der gerade aufgezeichnet wird, steht als „läuft“ in der Liste.
- Mitschnitt: Ein Mitschnitt, der fehlschlug oder nichts behielt (etwa „nur dieses Gerät“, das in der Zeit nichts gesendet hat, oder ein automatisches Sichern des Ringpuffers), verschwindet nicht mehr spurlos: Er steht mit dem Grund als „fehlgeschlagen“ in der Liste, bis du ihn ausblendest, auch nach einem Neustart.

### Behoben

- Mitschnitt: Brach die Verbindung zur Box mitten in einer Aufzeichnung ab, wurde die ganze Datei gelöscht. Jetzt bleibt, was bis dahin ankam, und die Liste nennt die Aufzeichnung „abgebrochen“.
- Mitschnitt: Hatte die Box die Anmeldung der Weboberfläche verworfen, schlug der nächste Mitschnitt fehl (und mit einer Antwort 403 auch jeder weitere). Die Integration meldet sich jetzt einmal neu an und versucht es noch einmal.
- Mitschnitt: Schlug das automatische Sichern des Ringpuffers durch die Auslöser-Entität fehl, stand das nur im Debug-Log; jetzt ist es eine Warnung und steht in der Liste. Zwei Sicherungen in derselben Sekunde überschreiben sich nicht mehr.
- Mitschnitt: Die Seite liest die Liste auch ohne laufende Aufzeichnung alle 15 Sekunden neu, so erscheinen Mitschnitte aus einer Aktion, einer Automatisierung oder vom Knopf **Ringpuffer sichern**, ohne die Seite neu zu öffnen.
- Mitschnitt: Endete der Datenstrom der Box vor der gewählten Zeit, hieß es „Zeit abgelaufen“; jetzt „von der Box beendet“.

## 1.16.0 – 2026-11-27

### Neu

- Panel, Telefon: Der Hinweis „schaltet sich in … aus“ unter einem Schalter mit Zeitschaltung kommt jetzt vom Schalter selbst (Attribut `turn_off_at`, „FRITZ!Box Telefon“ ab 2.7.0) und erscheint in jedem Browser und auch für Timer aus Automatisierungen. Mit älteren Versionen merkt sich das Panel die Zeit wie bisher nur im eigenen Browser.
- Panel, Übersicht: Die Karte **Datenverbrauch** hat zusätzlich den Zeitraum **Monat** (die letzten 30 Tage) und einen Link **Alle Geräte und Verlauf** zur Seite Internet. Tragen zwei Geräte denselben Namen (z. B. ein Notebook im WLAN und am LAN), nennt die Zeile WLAN/LAN und das Ende der MAC-Adresse.
- Reparaturen: Der Störabstand, ab dem der Hinweis auf eine schwache Leitung erscheint, ist jetzt eine Option (Standard 10 dB); 0 schaltet den Hinweis ab.
- Mitschnitt: Ein **Ringpuffer** zeichnet dauernd auf und hält nur die letzten Minuten (1 bis 30, mit Größenlimit). Sichere ihn, wenn etwas schiefging: im Panel (Seite Mitschnitt), mit dem Knopf **Ringpuffer sichern** oder automatisch, wenn sich eine gewählte Entität ändert (auf Wunsch auf einen bestimmten Zustand, nach einer Wartezeit). Die gesicherte Datei ist ein normaler Mitschnitt, der sich auswerten und herunterladen lässt. Standardmäßig aus; einzurichten in den Optionen der Integration. Auch der Schalter **Ringpuffer** und der Knopf sind standardmäßig aus. Die Box zeichnet nur eins zur Zeit auf, solange läuft also kein anderer Mitschnitt.

## 1.15.0 – 2026-11-24

### Neu

Das Telefon im Panel nutzt jetzt, was „FRITZ!Box Telefon“ ab 2.4 liefert. Wo die Entitäten dazu fehlen (ältere Version, einzelne Nummer), ändert sich nichts.

- Panel, Übersicht: Nimmt der Anbieter eine **Rufnummer nicht an** (Sensor „Leitung …“), wird die Kachel **Telefon** rot und nennt sie, die Auffälligkeiten führen sie mit dem Status der Box, und die **letzten 24 Stunden** zeigen, wann sie abgemeldet oder wieder angemeldet wurde (der letzte Wechsel je Nummer). Im Datenschutzmodus sind die Nummern gekürzt.
- Panel, Telefon: Eine Karte **Rufnummern** in der rechten Spalte zeigt je Nummer, ob der Anbieter sie angemeldet hat, ob gerade darauf telefoniert wird (Attribut `in_use` des Sensors „Leitung …“, ab „FRITZ!Box Telefon“ 2.5.1) oder seit wann sie nicht angemeldet ist.
- Panel, Telefon: Im Dialog **Anrufen** wählst du das **Telefon**, das klingeln soll (aus dem Sensor „Telefone“: DECT und IP-Telefone), und nach wie vielen Sekunden das Wählen abbricht, wenn niemand abhebt. Die Wahl lässt sich für die nächsten Anrufe merken. Ohne den Sensor bleibt der Dialog wie bisher.
- Panel, Telefon: Die Karte eines **Anrufbeantworters** nennt Betriebsart, nach wie vielen Sekunden er rangeht, für welche Rufnummern er annimmt und wo er speichert, und warnt, wenn er eingeschaltet ist, aber keine Rufnummer hat. Nur zur Ansicht.
- Panel, Telefon: Neue Karte **Rufumleitungen** mit einem Schalter je Regel. Neben den Schaltern der Rufumleitungen und Anrufbeantworter steht eine Uhr: **Für eine Weile einschalten** (30 Minuten bis 8 Stunden, bis morgen früh oder eine eigene Dauer bis 24 Stunden, Aktion `turn_on_for`). Der Schalter nennt sein Ende nicht; das Panel merkt sich, was es selbst gestartet hat (im Browser), und zeigt darunter, wann es wieder ausgeht.
- Panel, Telefon: Hat die Anrufliste Anrufe an mehreren eigenen Rufnummern, schränken Chips **je Rufnummer** die Liste ein, und die Zeilen nennen die Nummer. Das Panel liest sie aus der Anrufliste selbst, der Sensor „Anrufliste …“ je Nummer ist dafür nicht nötig.
- Panel, Telefon: Bei einem laufenden Anruf steht, **an welchem Telefon** er läuft (oder von welchem gewählt wird), in der Zeile, im Band und in der Karte. Das braucht „FRITZ!Box Telefon“ ab 2.5.1; beim Klingeln kennt die Box das Telefon noch nicht.
- Panel, Telefon: Neue Karte **Telefone** mit allen Telefonen der Box (DECT, IP-Telefone, Anschlüsse), bei DECT-Mobilteilen mit **Funkverbindung**, solange eine besteht (ein ruhendes Mobilteil meldet keine). Das **Telefon der Wählhilfe** (das zuerst klingelt) stellst du dort sofort um, und ein Knopf lässt ein Telefon **klingeln** (die Aktion „Telefon anrufen“: zuerst ruft die Wählhilfe an, nach dem Abheben klingelt das gewählte Telefon). Die Karte fehlt, wenn der Sensor „Telefone“ keine Telefone meldet.
- Panel, Telefon: Fehlt die Telefonauswahl im Dialog **Anrufen**, sagt ein Hinweis warum (der Sensor „Telefone“ fehlt oder meldet keine Telefone).

## 1.14.0 – 2026-11-22

### Neu

- Panel, Übersicht: Die Kacheln **Internet**, **Geräte**, **WLAN** und **Box** zeigen den Verlauf ihres Werts als Sparkline (Download, Geräte online und WLAN-Geräte über 24 Stunden, CPU-Last der Box); fährt man darüber, nennt ein Tooltip Zeit und Wert. Die Kachel **Telefon** zählt die Anrufe von heute und zeigt eingehende, ausgehende und verpasste in einem Balken. Die Kacheln Geräte und WLAN stehen jetzt zusammen vor der Box.
- Panel, Übersicht: Unter den Auffälligkeiten zeigt eine Zeitleiste, was in den **letzten 24 Stunden** passiert ist: Ereignisse der Internetverbindung, neue Geräte und ein Neustart der Box, jeweils mit Link zur Seite.
- Panel, Übersicht: Die Karte **Datenverbrauch** listet die fünf Geräte mit dem größten Datenvolumen, für einen Tag oder eine Woche.
- Panel, Übersicht: Neue Schnellaktionen **Geräte neu einlesen** (fragt die Box sofort ab, statt auf die nächste Abfrage zu warten) und **Box neu starten** (mit Rückfrage, nur mit Schreibrecht). Dafür gibt es den Befehl `fritzbox_network/refresh` für Administratoren.

### Behoben

- Panel, Übersicht: Die Pfeile der Schnellaktionen zeigten nach unten und sahen nach Aufklappen aus; sie zeigen jetzt nach rechts wie auf den Kacheln.

## 1.13.0 – 2026-11-20

### Neu

- Panel, Handy: Auf der Geräteseite stehen in der Karte „In Home Assistant“ Name und Schalter in einer Zeile, die Entity-ID mit Kopier-Knopf darunter (die Karte ist etwa halb so hoch). Das Kopier-Symbol und die Aufklapp-Zeile sind größer zu treffen. Werte der Kacheln (Box-Seite) und der Name der Box brechen um, statt mit „…“ zu enden.
- Panel, Desktop: Das Panel nutzt die ganze Breite des Fensters (bisher höchstens 1200 px, mittig).
- Panel, Handy und Tablet: Die Geräteliste passt auf den Bildschirm (Gerät und Rate; die Spalten fallen von rechts weg, statt über den Rand zu laufen; die Kopfzeile der Spalten stimmte bei schmaler Breite nicht mit den Zeilen überein). Der Hinweis zum Umsteigen ist auf dem Handy einzeilig. Die Seitenreiter zeigen mit einem Schatten, dass es weitergeht; Zusammenklapp-Zeilen, die Bereichswahl im Box-Verlauf und der Button „Anrufen“ sind besser zu treffen.
- Panel, Handy: Der Kopf ist schlank (eine Zeile unter dem Titel, der Link zur Integrationsseite bleibt). **Verwalten** (Zahnrad) liegt als letzter Eintrag in der unteren Leiste. Das **Farbschema** (Farbe, Hell oder Dunkel, Schriftgröße) ist keine Palette im Kopf mehr, sondern die Seite **Darstellung** unter Verwalten; die Suche (`Strg`+`K`) findet sie weiter.
- Panel, Geräteseite: Die neue Karte **In Home Assistant** ersetzt den schmalen Hinweis „Für Automationen stehen N Entitäten bereit“. Sie listet die Entitäten des Geräts mit Entity-ID zum Kopieren, Zustand und Schalter zum Ein- und Ausschalten, hat **Alle aktivieren**, zeigt Bereich und Labels und, **wo die Entitäten benutzt werden** (Automationen, Skripte, Szenen, Gruppen, Personen). Ausschalten fragt vorher nach. Bei einem Gerät mit lokal vergebener MAC und ausgeschaltetem Tracker steht ein Hinweis dabei.
- Option **Gerätetracker anlegen** (Standard an): ausgeschaltet gibt es keinen Gerätetracker je Gerät, vorhandene werden entfernt. Gegenstück zum „Gerätetracking“ der Core-Integration.
- Panel, Geräteliste: Im Menü „Mehr“ gibt es den Filter **Lokal vergebene MAC** (zweites Zeichen der MAC 2, 6, A oder E; bei Handys meist eine zufällige, private Adresse). **Gast** steht jetzt immer im Menü, auch ohne Geräte; ist „Gäste ignorieren“ (oder „Private MACs ignorieren“) an, steht im Menü, dass solche Geräte ignoriert werden.
- Panel, Umsteigen: **Einstellungen übernehmen** kopiert Name, Symbol, Bereich, Labels und Aliasse der Entitäten von „FRITZ!Box Tools“ (und Bereich, Name und Labels ihrer Geräte) auf die Gegenstücke hier, wo dort noch nichts gesetzt ist. Nichts wird gelöscht, verschoben oder ausgeschaltet; die IDs hier bleiben, und jede Zeile zeigt, in welchen Automationen die alte ID benutzt wird. **Rückgängig** nimmt das Kopierte wieder weg. Das Panel schickt die bestätigte Liste mit, der Server prüft sie noch einmal. Bisher gab es nur die Vorschau.
- Sensoren **Leitungsrate (laut Box)** für Download und Upload (standardmäßig aus): der Höchstwert der Leitung, den die Box meldet (Layer 1), auch bei DSL. Er entspricht dem Core-Sensor „Max. Verbindungsdurchsatz“ und ist das Ziel der Übernahme. Bei DSL schwankt er zwischen Sync- und möglicher Rate, auch ohne neue Synchronisation (gemessen an einer FRITZ!Box 7590 AX).
- Sensor **Internet verbunden seit** (standardmäßig aus): der Zeitpunkt, an dem die Verbindung aufgebaut wurde, wie die Verbindungszeit der Core-Integration. Er bleibt zwischen den Abfragen gleich. Damit lässt sich die Core-Entität übernehmen; die Vorschau führt sie nicht mehr als unverträglich.
- Button **Lange offline Geräte aufräumen** (standardmäßig aus): blendet alle Geräte aus, die länger als in den Optionen eingestellt offline sind, wie „Alle“ in der Reparatur. Gedacht für Automationen und als Gegenstück zum Cleanup-Button der Core-Integration; ausgeblendete Geräte holst du im Panel zurück.

### Geändert

- Repeater: Die **WLAN-Schalter** (je Band und Gast-WLAN) sind standardmäßig **aus**. Ein Repeater im Mesh bekommt sein WLAN von der Box, und was am Repeater allein geschaltet wird, kann bei der nächsten Synchronisation zurückgesetzt werden. Bereits angelegte Schalter bleiben, wie sie sind; wer sie nicht braucht, schaltet sie unter Einstellungen › Geräte & Dienste › Entitäten aus.
- „Als anwesend werten für“ steht jetzt standardmäßig auf **30 Sekunden** (vorher 180). Ein Gerät gilt nach dem Offline-Gehen also nach einer halben Minute als abwesend. Gespeicherte Werte bleiben; nur wer den Wert nie geändert hat, merkt es. Bei Geräten, die sich im WLAN kurz abmelden, kann der Tracker so öfter flackern: dann den Wert in den Optionen erhöhen.

### Behoben

- Panel, Geräteliste: Das Menü „Mehr“ hängt jetzt direkt unter seinem Knopf. Es stand vorher am linken Ende der Filterzeile, also versetzt unter „Alle“. Wo es rechts überstehen würde, schließt es mit dem rechten Rand des Knopfs ab; auf dem Handy bleibt es ein Blatt von unten.
- Panel, Gerät: Das Menü „⋯“ (In Home Assistant, Logbuch, Verlauf, Entfernen) zeigte nur schmale Symbole ohne Text, weil seine Breite auf die des 40-Pixel-Knopfs begrenzt war. Es ist jetzt 240 Pixel breit.
- Gerätetracker neuer Geräte sind wieder **an**. Home Assistant 2026.11 schaltet Tracker von Routern standardmäßig aus, dadurch bekam jedes neu erkannte Gerät (oft Handys mit zufälliger MAC-Adresse) einen ausgeschalteten Tracker. Bereits ausgeschaltete bleiben aus; schalte sie unter Einstellungen › Geräte & Dienste › Entitäten ein.

## 1.12.0 – 2026-11-17

### Neu

- Panel, Telefonbuch: Kontakte lassen sich jetzt **anlegen, bearbeiten und löschen**. Das Formular hat Name, VIP-Markierung, beliebig viele Nummern mit Art (privat, mobil, geschäftlich, Fax, sonstige) und E-Mail-Adressen; bei mehreren Telefonbüchern wählt man das Telefonbuch. Jede Zeile hat einen Stift zum Bearbeiten, im Formular steht „Kontakt löschen“ (mit Rückfrage). Die E-Mail-Adressen eines Kontakts stehen in der Liste. Braucht eine Version von FRITZ!Box Telefon mit den Aktionen `update_contact` und `delete_contact`.

## 1.11.0 – 2026-11-14

### Neu

- Panel: Die **Adressen**-Liste ist ruhiger: eine feste Zeilenhöhe, die Spalten Adresse, Gerät, Hersteller, Art (mit DHCP als zweitem Chip) und Status (online, sonst offline mit „zuletzt …“), Überschriften zum Sortieren (die Statusspalte sortiert online zuerst, dann nach Aktualität), Trennzeilen für Fester Bereich und DHCP-Bereich und leicht getönte Zeilen nur bei Hinweisen; die Texte der Hinweise stehen einmal oben, in der Zeile bleibt eine Markierung. Die Gruppenspalte erscheint nur mit Adressgruppen. Das Detail einer Adresse öffnet als Popup (Esc, ✕ oder Klick daneben schließt, ↑/↓ gehen zur Adresse davor und danach; auf dem Handy als Blatt von unten) und nimmt keine Spalte mehr neben Liste und Karte.
- Panel: Links auf Seiten des Panels und der Tab-Wechsel funktionieren ohne Neuladen (Home Assistant setzte die Adresse, ohne dass das Panel es merkte).
- Panel: Die Schnellaktionen der Übersicht sind eine Liste mit Icons, das Gast-WLAN lässt sich dort direkt ein- und ausschalten; die Links auf WLAN und Mitschnitt entfallen.
- Panel: Die **Übersicht** ist der erste Tab und die Startseite (`#/`, `#/overview`): Kacheln für Internet, Geräte, Box, WLAN und (mit FRITZ!Box Telefon) Telefon, die zu ihren Seiten führen; „Auffälligkeiten“ sammelt die Hinweise aller Seiten in einer Liste mit Link zur Seite, auf der sie behoben werden, sonst „Alles in Ordnung“; Schnellaktionen Verbindung prüfen, Neu verbinden, Gast-WLAN und Mitschnitt. Die Geräteliste hat jetzt die Adresse `#/net`; auf schmalen Bildschirmen steht die Übersicht als erster Eintrag in der Leiste unten.
- Panel: Suche und Befehle mit `Strg`/`⌘`+`K` oder der Lupe im Kopf: Geräte (Name, IP, MAC), Seiten (auch Unterseiten und Verwalten, deutsch und englisch) und Aktionen (Verbindung prüfen, Neu verbinden, Box neu starten, Mitschnitt, Darstellung). Pfeiltasten wählen, Enter öffnet, Tab wechselt die Gruppe, Esc schließt; auf dem Handy als Vollbild.
- Panel: Links mit Vorauswahl: `#/capture?mac=…` öffnet den Mitschnitt mit dem Gerät, `#/net?filter=…` und `#/net?q=…` die Geräteliste mit Filter oder Suche, `#/device/<MAC>` nimmt die MAC auch mit Doppelpunkten. Die alten Adressen gelten weiter.

### Geändert

- Panel: „Verwalten“ (Einbinden, Aufräumen, Umsteigen) ist kein Tab mehr, sondern ein Zahnrad oben rechts im Kopf neben dem Link zur Integration; der Zähler der lange offline Geräte steht am Zahnrad. Die Adressen `#/filter`, `#/cleanup` und `#/migrate` bleiben.
- Panel: Der Tab Telefon steht in der Leiste unten auf schmalen Bildschirmen nur, wenn FRITZ!Box Telefon gefunden wird; oben bleibt er wie bisher blasser stehen.
- Panel: Die Taste „/“ springt von jeder Seite aus in die Suche der Geräteliste.
- Panel: „Adressraum“ heißt jetzt „Adressen“. Die Anleitung nennt das Zahnrad „Verwalten“ und beim Aufräumen „entfernen“ und „Entfernte Geräte“, wie das Panel.
- Panel: Die Seiten mit sichtbarem Titel nutzen denselben Seitenkopf; die Geräteliste hat eine Überschrift für Screenreader. Tabs melden nur „ausgewählt“, Auswahlgruppen nur „gewählt“ an Screenreader.
- Panel, Internet: Der Tab hat jetzt die Seiten Verbindung, Datenvolumen, Portfreigaben und VPN (`#/internet`, `#/volume`, `#/ports`, `#/vpn`). Die Verbindung zeigt Durchsatz, Leitungsqualität, Ereignisse und Adressverlauf; das Datenvolumen hat seine eigene Seite mit dem Diagramm pro Tag über die ganze Breite. „Neu verbinden“ steht nur noch hier, mit der Adresse vorher und jetzt.
- Panel, Box: Die Diagnose ist kein eigener Tab mehr. Ihre Werkzeuge sind Seiten der Box: Status, Verbindungstest, Protokoll und Mitschnitt (`#/check`, `#/log`, `#/capture`); die alte Adresse `#/diagnose` öffnet den Verbindungstest, „Mitschneiden“ auf der Geräteseite den Mitschnitt. Die Karte „Anschluss“ nennt nur Synchronisation und Zähler und verlinkt für alles Weitere auf Internet › Verbindung.
- Panel, WLAN: Der Funk-Check steht jetzt hier; der Verbindungstest und die Hinweise zum Netz zeigen nur das Urteil mit „Details unter WLAN“.
- Panel, Gerät: Umbenennen, In der Netzkarte und Mitschneiden stehen neben dem Namen, Seltenes (In Home Assistant, Logbuch in HA, Verlauf in HA, Entfernen) hinter „⋯“. Die zwei Hinweise der Stammdaten sind einer.
- Panel, Geräteliste: Suche, Sortieren, Gruppieren und Ansicht stehen in einer Zeile, die auf schmalen Bildschirmen umbricht; die Zeile „N Geräte · M online“ entfällt (die Zahlen stehen an den Filtern, bei einer Suche „3 von 15 angezeigt“). Die Hinweise zum Netz sind auf eine Zeile eingeklappt.
- Panel: Alle Seiten zeigen beim Laden dieselbe Platzhalter-Karte und bei einem Fehler dieselbe Karte mit „Erneut versuchen“, auch die Meldung des Panels selbst.
- Panel: Einheitlicher Look: Kennzahlen stehen frei auf den Karten (ohne Kachelboxen), mit Verlauf je Bereich (Netzwerk, Internet, WLAN, Telefon); eine Zahlengröße (26/300, groß 30/300), ein Kartenkopf, 12 px Abstand und eine Chip-Größe überall; Seiten ohne sichtbaren Titel und Einleitung (der Titel bleibt für Screenreader). Portfreigaben als Karte je Gerät mit Status als Punkt und Wort, Datenvolumen als drei Karten (Zusammenfassung, Tage, Top-Geräte), Telefon-Statistik als getrennte Karten, Übersicht mit Icons, Balken und Hover.

### Behoben

- Panel, Mitschnitt: Ein Gerät, das vor dem ersten Öffnen der Seite gewählt wurde (über „Mitschneiden“), bleibt gewählt.
- Panel, Einbinden: Ändert sich nichts, zeigt die Vorschau nur „Mit diesem Filter ändert sich nichts.“, ohne „werden entfernt“, Warnung und roten Knopf.
- Panel: Die Zeile unter dem Titel nennt das Modell nur einmal, wenn die Box so heißt wie ihr Modell („FRITZ!Box 7590“ statt „FRITZ!Box 7590 · FRITZ!Box 7590“).

## 1.10.0 – 2026-11-13

### Neu

- Sensoren für die CPU-Auslastung und die RAM-Auslastung der Box (standardmäßig aus, nur Diagnose). Sie lesen die Seite „Energiemonitor“ der Box und fragen nur, solange einer der beiden an ist.
- Panel, Box: Die Kacheln sind jetzt 3 × 2 (Läuft seit, Letzter Neustart, FRITZ!OS; darunter CPU-Auslastung, CPU-Temperatur, RAM-Auslastung). Darunter stehen drei Verlaufskarten mit Min, Ø und Max und Mouseover; der Schalter wählt Tag, Woche oder Monat. Der Tag kommt von der Box selbst. Woche und Monat schreibt Home Assistant mit, wenn du die Aufzeichnung einschaltest (alle 5 Minuten, einen Monat lang); sie ist standardmäßig aus.

### Geändert

- Panel: Die Seiten Internet, Box, Telefon und Diagnose haben keinen sichtbaren Titel und keinen Einleitungstext mehr; für Screenreader bleibt die Überschrift. Beim Telefon stehen Eintrag, Anrufmonitor und der Link zur Integration rechts in der Zeile des Umschalters.
- Panel: Logo und Titel der Kopfzeile stehen bündig mit dem Inhalt darunter, bei jeder Breite.

### Behoben

- Discovery: Eine bereits eingerichtete Box bekommt durch die Bestätigung keine neue Adresse mehr.
- Entfernen der Integration löscht ihre Dateien (Verläufe, Adressnotizen, Mitschnitte). Die Diagnose enthält die Repeater-MACs nicht mehr.
- Web-Login: Die MD5-Antwort gibt es nur noch für Firmware vor FRITZ!OS 7.24.
- Routen: Die Zähler für verschwundene Routen laufen nur noch im Event-Loop (kein `KeyError` mehr bei gleichzeitigen Änderungen).
- Panel: Adress- und WLAN-Befehle antworten mit einem Fehler, wenn die Box nicht erreichbar ist.
- Mitschnitt: Die Band-Erkennung belegt die Box, bevor sie startet (kein zweiter Mitschnitt dazwischen); die Datei eines laufenden Mitschnitts lässt sich nicht herunterladen.
- Panel, Geräteliste: Stift und Papierkorb sind eigene Buttons neben der Zeile statt in ihr (Tastatur und Screenreader).

## 1.9.0 – 2026-11-13

### Neu

- Panel, Geräteliste: Ein Gerät lässt sich mit dem Stift direkt in der Liste umbenennen. Ein Gerät, das offline ist, lässt sich mit dem Papierkorb (auch auf seiner Detailseite) nach einer Rückfrage entfernen; das Ausblenden ist dasselbe wie auf der Aufräumen-Seite.
- Panel, Internet: Der QR-Code des Gast-WLANs öffnet sich in einem Dialog mit dem Passwort (anzeigen, kopieren). Beim Schließen oder Verlassen der Seite werden beide vergessen.

### Geändert

- Panel, Internet: Die Adresshistorie läuft in voller Breite unter den Spalten. „Neu verbinden“ sitzt unten rechts in der ersten Karte (die eigene Karte entfällt) und fragt weiterhin nach. Die letzten Ereignisse zeigen die Uhrzeit („heute, 14:32“); die relative Angabe steht im Tooltip.
- Panel, Diagnose: Der Verlauf der Verbindung lässt sich einklappen; er startet offen und bleibt, wie er verlassen wurde.
- Das „/“-Kürzel des Suchfelds verschwindet, solange das Feld den Fokus oder Text hat, und verdeckt so nicht mehr den Löschen-Knopf.

### Behoben

- Ein Gerät, das der Filter ausgeschlossen hatte (zum Beispiel beim Wechsel ins Gast-WLAN), bekam beim Zurückkommen keine Entitäten mehr bis zum Neuladen.
- Statische Routen: Ein laufender Abruf überschrieb eine gerade geänderte oder gelöschte Route mit dem alten Stand, bis zu etwa 5 Minuten lang.
- Neu konfigurieren: Ein geleertes Portfeld entfernt den gespeicherten Port jetzt.
- Mitschnitt: Die MAC-Adresse wird geprüft, bevor sie in den Dateinamen übernommen wird.

## 1.8.0 – 2026-11-13

### Geändert

- Die Integration heißt jetzt „FRITZ!Box Cockpit“ (vorher „FRITZ!Box Netzwerk“), weil sie längst mehr als das Netzwerk zeigt: Internet, WLAN, VPN, Diagnose und Telefon. Der technische Name `fritzbox_network`, die Entitäten und der Name des Repositorys bleiben.
- Panel und Karte: „Schwach“ richtet sich jetzt nach dem Signal (−75 dBm oder schwächer, nur WLAN) statt nach der Rate. Das passt zu den Signalbalken in der Zeile. Die Option `weak_threshold` der Netzkarte ist jetzt ein dBm-Wert (Standard −75); ein alter Prozentwert wird verworfen und durch den Standard ersetzt.
- Panel, Telefon: Der Tab ist immer da (blasser, solange „FRITZ!Box Telefon“ fehlt). Seine Seite sagt, ob die Integration nicht installiert oder nur nicht eingerichtet ist, zeigt, was sie bringt, und verlinkt auf HACS (Repository hinzufügen) und auf das Einrichten. „Tab ausblenden“ merkt sich der Browser.
- Panel, Internet: Die Verbindungskachel ist ein schlanker Statusstreifen (Zustand, Live-Rate mit Auslastung, Adressen in einer Zeile, DNS-Server eingeklappt). Das Datenvolumen hat die volle Breite: vier Kacheln (Heute, 7 Tage, 30 Tage, Monat) mit Download und Upload gleichwertig, daneben Tagesbalken und die Geräte mit dem meisten Verbrauch. Die Auslastung zeigt nur noch den Verlauf.
- Panel, Tabelle: Die Spalte Volumen zeigt Download und Upload gleich groß untereinander statt klein nebeneinander.
- Panel, Datenvolumen eines Geräts: Download und Upload stehen gleichwertig nebeneinander, mit Gesamtsumme und einem geteilten Balken.
- Panel, Diagnose: „Verbindung prüfen“ steht neben der Überschrift der Karte. Der Verlauf ist ein eigener Abschnitt mit einem Schalter, der den Zustand zeigt („Aufzeichnung an · alle 5 Min.“). Ausgeschaltet zeigt er eine blasse Vorschau und den Datenschutz-Hinweis statt eines leeren Satzes; eingeschaltet lässt sich zwischen 24 Std. und den drei gespeicherten Tagen wählen.

### Behoben

- Panel, Ereignisprotokoll der Box: Die Filterreihe (Alle, Netzwerk, WLAN …) ist nur so breit wie ihre Knöpfe; rechts blieb ein leerer Streifen im Rahmen.

## 1.7.0 – 2026-11-10

### Neu

- Panel: Telefon ist ein eigener Tab zwischen Box und Diagnose (nur mit FRITZ!Box Telefon). Der Punkt für „es klingelt“ und die Zahl neuer Nachrichten sitzen am Tab, der Tab Box hat keine Unterseiten mehr. Die Adresse ist `#/phone`; `#/box/phone` führt weiter dorthin.

### Geändert

- Panel, Anrufbeantworter: Die Aktionen einer Nachricht haben ihre eigene Breite, „Löschen“ ist ein Knopf mit Papierkorb am Zeilenende, und auf dem Handy stehen die Knöpfe zu zweit. Kürzere Beschriftungen („Lautsprecher …“, „Gelesen“, „Ungelesen“).

### Behoben

- Panel, Telefonstatistik: Die Zellen der Heatmap sprangen beim Darüberfahren mit der Maus weg und überdeckten ihre Nachbarn, weil sie wie die Zellen des Adressraums gestaltet wurden.

## 1.6.0 – 2026-11-09

### Geändert

- Übernahme von FRITZ!Box Tools: Portfreigaben werden jetzt den neuen Schaltern zugeordnet (über die Beschreibung der Freigabe, solange sie genau eine Freigabe trifft). Die Entitäten eines Repeaters (Neustart, Betriebszeit, CPU-Temperatur, WLAN-Schalter, Gast-WLAN, QR-Code, Firmware-Update) gehen auf die Entitäten des Repeaters, den du unter „Repeater steuern“ gewählt hast. Ein Repeater, der hier nicht gesteuert wird, bleibt „übersprungen“, und der Hinweis nennt jetzt diese Möglichkeit.

## 1.5.0 – 2026-11-08

### Neu

- Panel: Die Diagramme (Auslastung, Spektrum, Datenmenge je Tag, Verläufe der Geräteseite) lassen sich mit der Tastatur lesen. Ein Diagramm nimmt den Fokus; Pfeiltasten, Pos1, Ende und Bild auf/ab wandern von Punkt zu Punkt, Esc blendet den Wert aus. Der Wert steht im Hinweis und wird von Screenreadern vorgelesen.
- VPN-Seite: Ein- und Ausschalten einer Verbindung ist ein Schalter wie bei WLAN-Netzen und Routen (statt eines Textknopfes „Ein-/Ausschalten“).
- Neue Option **Zertifikat der Box prüfen** (bei der Einrichtung und unter „Verbindung ändern“, standardmäßig aus, nur mit TLS). Ist sie an, prüfen die Verbindungen zur Box, zum Webinterface und zum Mitschnitt das Zertifikat. Das Zertifikat einer FRITZ!Box ist selbstsigniert, solange du ihr kein vertrauenswürdiges gegeben hast, und gilt nur für ihren Namen; schalte die Option daher nur ein, wenn die Box unter diesem Namen erreichbar ist.
- VPN-Seite: Ein Tunnel, der sehr oft verbindet, verliert seinen ältesten Verlauf nicht mehr. Ab 500 Sitzungen werden die zwei mit dem kleinsten Abstand zusammengefasst, sodass der Verlauf weiter ein Jahr zurückreicht und nur die kürzesten Unterbrechungen als verbunden gezeichnet werden.
- Panel: Lange graue Hinweise unter den Karten sind hinter einer kleinen Zeile „Hinweis“ eingeklappt (kurze bleiben stehen). Ein geöffneter Hinweis bleibt beim Neuzeichnen der Seite offen.
- Panel: Knöpfe haben dieselbe Ecke wie Eingabefelder und Zeitraum-Umschalter (abgerundetes Rechteck, 10 px) statt einer Pille; runde Chips, Tags und Icon-Knöpfe behalten ihre runde Form.
- Panel: Jede Karte hat denselben Kopf. Links steht die Beschriftung, rechts das, was zur ganzen Karte gehört (Zeitraum-Umschalter, Status, Knopf), und der Kopf ist überall gleich hoch, sodass nebeneinanderstehende Karten auf einer Linie beginnen. Auf der Internet- und der Box-Seite wanderte der Status in diesen Kopf, darunter folgen Icon, Name und Angaben.
- Die Geräteliste kommt wieder mit 35 Tagen Verkehr; das Jahr wird erst gelesen, wenn du unter Datenmenge **Jahr** wählst (neuer Befehl `history/traffic`).
- Panel: leichter und einheitlicher. Die Sitzungen für den VPN-Verlauf werden nicht mehr mit jedem Update geschickt, sondern beim Öffnen der VPN-Seite gelesen (neuer Befehl `vpn/history`). Alle Kennzahlen-Kacheln haben denselben Stil (gleiche Breite, gleicher Abstand, Beschriftung über dem Wert). Hinweise an Verläufen bleiben beim Neuzeichnen der Seite offen, Verläufe behalten ihre ausgelesenen Daten, und auf Touch-Bildschirmen sind kleine Knöpfe 44 px hoch.
- Routenseite: Die Zähler sind Kacheln wie auf den anderen Seiten (Beschriftung über der Zahl, grünes Häkchen, wenn kein Gateway offline ist). Jede Route nennt zuerst das Zielnetz und dann den Weg („über Gateway“) mit einem Punkt, ob das Gateway erreichbar ist; die Metrik erscheint nur, wenn sie nicht 0 ist. Der Zustands-Chip entfällt (der Schalter sagt es), und Löschen ist ein Papierkorb-Symbol. Die Zähler der VPN-Seite sind Kacheln im selben Stil.
- Die Zeitraum-Umschalter heißen überall gleich: **Tag, Woche, Monat, Jahr**. Geräteseite (Tag und Woche, mehr wird nicht aufgezeichnet), Datenmenge auf der Internetseite (jetzt auch Jahr; der Tagesverkehr bleibt ein Jahr statt 35 Tage erhalten) und die Telefonstatistik (Tag, Woche, Monat, Quartal, Jahr, Alles).
- VPN-Seite: Die **Statistik** ist jetzt ein durchgehender Balken je WireGuard-Verbindung statt einer Tabelle. Ein Umschalter (Tag, Woche, Monat, Jahr) bestimmt, wie weit er zurückreicht. Blau ist die Zeit, in der die Verbindung stand, hellgrau aktiviert aber nicht verbunden, gestreift ausgeschaltet. Beim Darüberfahren nennt der Balken den Zustand und bei einer Verbindung Beginn, Ende und Dauer. Ob eine Verbindung eingeschaltet war, wird ab jetzt festgehalten; die Sitzungen bleiben ein Jahr erhalten.
- Internetseite: Die Karte **Leitungsqualität** ist eine Tabelle mit Leitungsrate (und möglicher Rate), Störabstand und Dämpfung in Spalten für Download und Upload, nichts wird mehr abgeschnitten. Der Störabstand hat einen Punkt (gut ab 10 dB, in Ordnung ab 6 dB), das Profil ist ein Chip, und FEC- und CRC-Fehler sind zwei Kacheln mit kurzer Erklärung.
- Telefonseite: Die Knöpfe unter einem Anruf sind gleich breit in einem Raster, „Erneut anrufen“ ist als Hauptaktion getönt, „Sperren“ hat einen roten Rahmen, und „Ins Telefonbuch“ und „Sperren“ haben keine Auslassungspunkte mehr.
- Internetseite: Die Karte **Verbindung** ist aufgeräumt. Download und Upload stehen in zwei Kacheln, die drei Angaben (externe IPv4, IPv6-Präfix, letzter Fehler) sind gleich breit mit Kopierknopf für die Adressen, der Status hat einen Punkt, und die DNS-Server stehen in je einer Spalte für IPv4 und IPv6, mit Kopierknopf je Server.
- Schaltflächen sitzen jetzt **rechtsbündig** in ihrer Karte (Reihen von Knöpfen und die Knöpfe des DHCP-Bereich-Formulars), wie in den Dialogen.
- WLAN-Seite: Die Karte **Gastzugang** ist noch ruhiger. Der Schalter sitzt wie bei den Funknetzen der Box rechts außen, die Zeile unter dem Namen nennt Verschlüsselung und Zahl der Geräte, die Geräte-Knöpfe erscheinen nur, wenn es Geräte gibt, „QR-Code“ wird in derselben Reihe wie „Passwort ändern“ zu „QR-Code ausblenden“, und der Hinweis ist eine kurze Zeile.
- Geräteseite: Der **Signalverlauf** ist nach Stärke eingefärbt (grün ab -60 dBm, gelb ab -70, orange ab -80, darunter rot) auf einer festen Skala von -90 bis -50 dBm, damit die Farbe zu jeder Zeit dasselbe bedeutet.
- Telefonseite: Das **Telefonbuch** ist standardmäßig eingeklappt (ein Tipp auf die Überschrift öffnet es). Geöffnet hat es Filter (Alle, VIP, Mit Anrufen), Buchstaben-Überschriften, je Kontakt die Zahl der Anrufe und den letzten Anruf sowie den Knopf **Neuer Kontakt**, der auch nach der Nummer fragt.
- Telefonseite: „Ins Telefonbuch“ an einem Anruf kann die Nummer jetzt auch **zu einem vorhandenen Kontakt hinzufügen** (mit Art privat, mobil, geschäftlich, sonstige), statt immer einen neuen anzulegen. Das braucht die neue Aktion `add_number_to_contact` von `fritzbox_phone`; ohne sie und im Datenschutzmodus gibt es nur „neuer Kontakt“.
- WLAN-Seite: Die Karte „Gastzugang“ ist aufgeräumt. Sie zeigt die Verschlüsselung (zum Beispiel WPA2 + WPA3) und die Geräte, die gerade im Gastnetz sind, als Schaltflächen, die ihre Seite öffnen. Der QR-Code erscheint erst auf Wunsch neben den Angaben, statt als leere gestreifte Fläche; der lange Hinweis steht klein am Ende.
- Repeater, die du zum Steuern gewählt hast, haben jetzt auch einen Schalter **Gast-WLAN** und das Bild **Gast-WLAN-QR-Code** (standardmäßig aus), sofern der Repeater ein Gastnetz meldet.
- Optionen: Unter **Schalter anlegen für** wählst du die Bereiche, die Schalter bekommen: Geräte (Internetzugang, Priorität, Wake on LAN), WLAN-Netze (Box, Repeater, Gast-WLAN und QR-Code), Portfreigaben, WireGuard-Verbindungen, statische Routen. Standard sind alle. Ein ausgeschalteter Bereich entfernt seine Schalter.

### Behoben

- Panel auf dem Handy: Der Kopf ist eine Zeile hoch, die Unterseiten (Geräte, WLAN, Adressraum, Routen) sind ein Streifen statt vier Zeilen und passen auch bei 320 px. Der Statuspunkt verdeckt die Zeile unter dem Titel nicht mehr. Filter-Chips, Zeitraum-Umschalter, Links, Schalter und Tabellenköpfe haben eine Tippfläche von etwa 44 px. Die Leiste der Seiten Aufräumen und Filter liegt über der unteren Leiste (vorher war der Knopf „Entfernen“ halb verdeckt) und ist kleiner. Das Adressraster hat Zellen von 30 px und lässt sich seitlich wischen. Auf der Telefonseite stehen die Kennzahlen zu zweit, und in der Anrufliste rutscht das Badge (Spam, AB) unter den Namen, statt die Nummer abzuschneiden.
- Mehrere FRITZ!Boxen: Die eindeutigen IDs der Geräte-Entitäten (Tracker, Schalter, Sensoren) tragen jetzt die Seriennummer der Box. Vorher war es nur die MAC, sodass ein Gerät, das zwei Boxen kennen, nur für eine Box eingerichtet werden konnte, und die Aktionen (Name, Wake on LAN) beide Boxen trafen. Bestehende Einträge werden beim Start umbenannt; Entitäts-IDs, Verläufe und Automationen bleiben. Die Aktionen sprechen nur die Box an, zu der die gewählte Entität gehört.
- Die Erkennung (SSDP) übernimmt die Adresse einer bekannten Box nicht mehr, denn jedes Gerät im Netz kann die UDN (die öffentliche MAC) vortäuschen, und der nächste Login ginge an dieses Gerät. Eine neue Adresse trägst du unter „Verbindung ändern“ ein. Außerdem lehnt der Login am Webinterface eine Challenge mit ungewöhnlich vielen oder wenigen Runden ab.
- Sicherheit: Die vier Verlaufsbefehle des Panels (`history/summary`, `history/device`, `history/traffic`, `vpn/history`) verlangen jetzt wie alle anderen einen Administrator.
- Sicherheit: Die Aktionen (Name setzen, Wake on LAN, Route, Gast-WLAN-Passwort, Mitschnitt, VPN-Aufräumen) prüfen die Rolle des aufrufenden Benutzers; nur Administratoren dürfen sie ausführen. Aufrufe ohne Benutzer, etwa aus Automationen, bleiben erlaubt.
- Beim Wechsel der FRITZ!Box im Panel bleibt nichts von der alten Box stehen, und verspätete Antworten der alten Box werden verworfen. Adressnotizen werden erst gesendet, wenn sie für die gewählte Box geladen sind.
- CSV-Export: Zellen, die wie eine Formel beginnen, bekommen ein vorangestelltes `'`, damit ein Gerätename oder eine Notiz in der Tabellenkalkulation nie als Formel läuft.
- Die Tab-Leisten lassen sich mit Pfeiltasten, Pos1 und Ende bedienen; nur der geöffnete Tab liegt in der Tab-Reihenfolge.
- Die Leiste am unteren Rand folgt der Breite des Panels (kompakt bis 600 px) statt der Fensterbreite.
- Das Panel erfährt, wenn der Eintrag aus jedem Grund neu geladen wird (von Hand, Neuanmeldung, Neukonfiguration), nicht nur nach geänderten Optionen. Vorher blieb die Topologie danach stehen.
- Internetzugang und Priorität eines Geräts ohne IPv4-Adresse werden im Panel abgelehnt statt einen Erfolg zu melden; ein Fehler der Box kommt als Antwort an.
- Die Reparatur „lange offline“ blendet nur Geräte aus, die beim Absenden noch lange offline sind.
- Die Aktion `set_guest_wifi_password` verlangt wie das Panel druckbares ASCII. Bei mehreren Boxen wird eine Box ohne Recht zum Ändern übersprungen, wenn eine andere geändert werden kann (`set_route`, `set_guest_wifi_password`).
- Portfreigaben: Hat die Box keine UPnP-Statusinformationen, zeigt die Seite trotzdem die von Hand angelegten Weiterleitungen.

## 1.4.0 – 2026-11-06

### Neu

- Dashboard: Zwei neue Karten. Die **VPN-Karte** (`custom:fritzbox-network-vpn-card`) zeigt die WireGuard-Verbindungen nach Geräten und Standortverbindungen mit Zustand, Dauer und einem Schalter je Verbindung, dazu die Geräte, die von außen im Heimnetz sind (Optionen `show_remote`, `only_active`). Die **Routen-Karte** (`custom:fritzbox-network-routes-card`) zeigt die statischen Routen als „Ziel → Gateway“ mit Zustand, Metrik und Schalter und warnt, wenn das Gateway einer eingeschalteten Route offline ist. Anlegen und Löschen bleiben im Seitenpanel, ein Link führt dorthin. Schalten braucht das Recht „FRITZ!Box Einstellungen“.

## 1.3.0 – 2026-11-06

### Neu

- Seitenpanel, Adressraum: Neue Seite **Routen** (Adresse `#/routes`, Umschalter oben auf der Adressseite) mit den statischen IPv4-Routen der Box: Ziel-Netz, Gateway mit dem Gerät aus der Liste, Metrik und Zustand (aktiv, aus, Gateway offline) samt Hinweis, wenn das Gateway einer eingeschalteten Route offline ist. Jede Route lässt sich im Panel ein- und ausschalten (die Box wird danach gefragt, ob es geklappt hat), dazu gibt es die Aktion `fritzbox_network.set_route` (Ziel-Netz, an/aus) für Automationen. Neue Routen lassen sich im Panel anlegen (Ziel-Netz, Gateway aus der Geräteliste, Metrik) und löschen (mit Rückfrage). Die Eingaben werden beim Tippen geprüft und auf dem Server noch einmal: abgelehnt werden `0.0.0.0/0`, ein Ziel, das das Heimnetz überschneidet oder die Box enthält, ein Gateway außerhalb des Heimnetzes, die Box als Gateway, ein Gateway im Ziel-Netz und ein Netz, zu dem es schon eine Route gibt; bei einem Gateway, das offline ist, warnt das Formular nur. Nach dem Anlegen und Löschen liest die Integration die Routen zurück und meldet einen Fehler, wenn die Box die Änderung nicht übernommen hat. Eine Route ändern heißt löschen und neu anlegen. Die Box nennt nur die von Hand eingetragenen Routen, nicht die, die sie selbst anlegt. Gelesen wird beim Öffnen der Seite; an einer FRITZ!Box 7590 AX (FRITZ!OS 8.25) geprüft.
- Seitenpanel, Routen: Rechts neben der Liste steht jetzt eine Karte **Weg des Verkehrs** für die gewählte Route: Heimnetz, Box, Gateway und Ziel-Netz als Skizze (rot, wenn das Gateway offline ist; grau und gestrichelt bei einer ausgeschalteten Route) mit Zustand, Gateway, Schnittstelle und Metrik. Sie sagt auch, ob das Gateway eine feste Adresse hat und warnt, wenn nicht (ändert sich die Adresse, stimmt die Route nicht mehr). Die Routen schalten mit einem Umschalter; Löschen steht in jeder Zeile der Liste.
- Routen als Entitäten: Jede statische Route der Box ist ein Schalter „Route <Netz>“ (Attribute: Netz, Gateway, Gerät und Zustand des Gateways, Schnittstelle, Metrik) für Dashboards, Szenen und Automationen. Die Routen werden alle 10 Abrufe gelesen (etwa alle 5 Minuten) und sofort nach jeder Änderung durch die Integration; neue Routen bekommen ihren Schalter beim nächsten Lesen, Schalter gelöschter Routen verschwinden nach zwei Lesungen oder sofort, wenn die Route im Panel gelöscht wird. Nur mit dem Recht „FRITZ!Box Einstellungen“.

### Geändert

- Seitenpanel, Internet: Die Karte **Portfreigaben** ist neu gestaltet: oben Kacheln (offen aus dem Internet, zu, Geräte) und Filter (Alle, Offen, Zu, IPv6, UPnP) mit Anzahl, darunter die Freigaben nach Gerät gruppiert (Name als Link, Adresse, online oder offline). Jede Freigabe ist eine Zeile mit Status (offen, zu, teils offen), Name, Chips für IPv4, IPv6 und UPnP, Protokoll und Port; dieselbe Freigabe für IPv4 und IPv6 ist eine Zeile. Offene stehen zuerst, geschlossene sind blass.

### Behoben

- Seitenpanel, Internet: Die Karte **Portfreigaben** zeigte nur die per UPnP geöffneten Freigaben. Die von Hand in der Box gesetzten kennt TR-064 nicht, deshalb stand bei einer Box mit eingerichteten Freigaben „Es sind keine Ports zum Internet offen“. Sie werden jetzt aus der Seite „Portfreigaben“ der Weboberfläche gelesen, auch die für IPv6 und Portbereiche; ein Eintrag nennt, ob er für IPv6 oder per UPnP geöffnet ist. Kann die Box die Seite nicht liefern, sagt die Karte das, statt „keine Ports offen“ zu behaupten.

## 1.2.0 – 2026-11-05

### Neu

- WireGuard (VPN): Jede Verbindung der Box ist ein Binärsensor „VPN <Name>“ (an, solange der Tunnel steht; Attribute: Art, aktiviert, verbunden seit, Gegennetz), und das Seitenpanel hat den neuen Reiter **VPN** (`#/vpn`) mit den Geräten und den Kopplungen zwischen Standorten, ihrem Zustand und den Geräten, die per VPN kommen. Aus der Oberfläche der Box gelesen; die Schlüssel der Box auf dieser Seite werden nie gelesen. Die neue Aktion `fritzbox_network.remove_unavailable_vpn` entfernt die Entitäten von Verbindungen, die es auf der Box nicht mehr gibt. Jede Verbindung hat außerdem einen Sensor **verbunden seit** und, standardmäßig aus, einen Diagnose-Sensor **Kennung** (die Stelle in der Liste der Box). Jede Verbindung hat einen Schalter „VPN <Name> aktiviert“ und eine Schaltfläche im VPN-Reiter, für Konten mit dem Recht, Einstellungen zu ändern; die Verbindung wird zurückgelesen, und eine von der Box nicht übernommene Änderung ist ein Fehler. Die Box nummeriert ihre Verbindungen nach der Stelle in der Liste, deshalb kennen die Entitäten eine Verbindung an ihrem Namen (die Kennung kommt nur dazu, wo zwei Verbindungen gleich heißen), und ein Löschen auf der Box schiebt sie nicht auf eine andere Verbindung; eine umbenannte Verbindung ist eine neue Entität. Eine leere Antwort der Box gilt erst nach drei Abrufen.
- Mesh: Jeder Repeater hat einen Binärsensor **Mesh-Verbindung** (an, solange die Box ihn in ihrem Mesh führt; Attribute: Rolle, Modell, Firmware, Mesh-Version), der ausgeht, wenn die Box ihn nicht mehr listet, und einen Diagnose-Sensor **Uplink** (woran der Repeater hängt; Attribute: Verbindung, Band, Signal, Link-Raten). Die Box hat einen Sensor **Mesh-Knoten** (Anzahl der Access Points; Attribute: Repeater, verlorene Repeater). Ein Repeater, den die Box zehn Minuten nicht führt, ist eine Reparatur-Meldung; sie verschwindet von selbst, oder du löschst das Gerät. Der Kanal-Sensor eines Funkmoduls nennt Netzwerkname, Kanalbreite, Verschlüsselung und ob es das Gastnetz trägt. Das Seitenpanel nennt einen verlorenen Repeater in den Hinweisen und im Funk-Check und zeigt Firmware, Kanalbreite und Gastnetz der Funkmodule. Ein Repeater bleibt Gerät dieser Integration, auch wenn ihn die Box nicht listet und ein Filter ihn sonst ausblenden würde.
- Geräte: Diagnose-Sensor **Hersteller** (aus der OUI-Liste von Home Assistant; nicht für zufällige MAC-Adressen), Diagnose-Sensor **Adresszuweisung** („Immer dieselbe“ oder „Dynamisch vergeben“; aus der Weboberfläche der Box, höchstens drei Geräte je Abruf und jedes höchstens einmal je Stunde, nur wo die Box antwortet). Der IP-Sensor nennt als Attribute, ob die Adresse im DHCP-Bereich liegt, Gast, VPN, Schnittstelle, Port und Hostname.
- Box: Diagnose-Sensor **DHCP-Bereich belegt** (in Prozent der Adressen im Bereich, die ein aktives Gerät hat; Attribute: erste und letzte Adresse, Größe des Bereichs, belegt, offline, frei, erste freie Adresse, bekannte feste Adressen, Netzmaske, Gateway, reservierte Adressen) und, standardmäßig aus, **Externe IPv6-Adresse**.

- Neue Option **Wake on LAN auch für WLAN-Geräte** (standardmäßig aus): Sonst gibt es den Wake-on-LAN-Knopf und den Schalter „Automatisch Wake on LAN“ nur für Geräte, die nicht bekanntermaßen am WLAN hängen. Ausschalten entfernt Angelegtes nicht.
- Seitenpanel, Funk-Check: Jeder Access Point zeigt neben der Firmware die Mesh-Version.
- Seitenpanel, Funk-Check: Jedes Funkmodul nennt den Netzwerknamen (SSID) und die Verschlüsselung (WPA2, WPA3, WPA2/WPA3).
- Seitenpanel, Geräteseite: Der **Hostname** des Geräts steht unter den Angaben, wo er etwas anderes sagt als der Name.
- Seitenpanel, Adressraum: Die Kachel des DHCP-Bereichs nennt die **erste freie Adresse** im Bereich.

### Geändert

- Seitenpanel, Geräteseite: Die Karte **Steuerung** (Internetzugang als Statusbalken, Zugangsprofil, Priorisierung, Wake on LAN) schaltet direkt an der Box und braucht keine aktivierten Entitäten in Home Assistant mehr; die Werkzeuge (Umbenennen, Netzkarte, Mitschneiden) stehen in der eigenen Karte **Gerät**. Der Hinweis auf ausgeschaltete Entitäten ist eine Randnotiz dort. Neuer Befehl `fritzbox_network/device/action` im Panel-Backend.
- Seitenpanel, Geräteseite: Das **Datenvolumen** (Heute, 7 und 30 Tage) steht in Kacheln mit Balken für den Download und farbigen Pfeilen statt in drei weit verteilten Spalten.
- Seitenpanel: Ändern sich die Optionen an anderer Stelle (etwa in den Einstellungen der Integration) und lädt die Box neu, nimmt das Panel seine Verbindung wieder auf, statt mit alten Zahlen stehen zu bleiben. Die offene Seite **Einbinden** übernimmt die neuen Filter; hast du dort schon Änderungen im Entwurf, bleiben sie, mit dem Hinweis, dass Speichern die fremde Änderung überschreibt.
- Seitenpanel: Der Tab **Geräte** (Einbinden und Aufräumen) heißt jetzt **Verwalten**, weil die Geräteliste der Tab „Netzwerk“ ist. Die Adressen `#/filter` und `#/cleanup` bleiben gleich.
- Die Box und ihre Repeater haben keine Schalter für Internetzugang, Priorität und automatisches Wake on LAN, keinen Wake-on-LAN-Knopf, keine Auswahl „Zugangsprofil“ und keine Sensoren „Access Point“ und „Zuletzt online“: Sie sind keine Clients, eine Sperre träfe alles dahinter. Entitäten früherer Versionen werden beim Start entfernt.
- Die WireGuard-Entitäten liegen auf einem eigenen Gerät **WireGuard VPN** hinter der Box statt auf dem Gerät der Box; ihre Namen tragen kein „VPN“ mehr davor (aus „VPN Anna iPhone“ wird „WireGuard VPN Anna iPhone“, die Entity-IDs bleiben). Das Gerät lässt sich nicht löschen, solange die Box Verbindungen nennt; die Aktion `remove_unavailable_vpn` nimmt es mit, wenn keine Verbindung mehr da ist.
- Die Reparatur „Die Internetverbindung bricht immer wieder ab“ kommt erst ab 5 neuen Verbindungen in 24 Stunden (vorher 3), ebenso der Hinweis in der Internetseite des Panels.

## 1.1.0 – 2026-11-04

### Neu

- Seitenpanel, Diagnose: Der **Funk-Check** nennt jede Auffälligkeit einzeln und zeigt jeden Access Point mit seinen Funkmodulen (Kanal, Auslastung, Rauschen), den Geräten darauf, denen mit schwacher Verbindung und der Anbindung der Repeater. Das **Ereignisprotokoll** hebt Radar-Ereignisse, DSL-Meldungen, fehlgeschlagene Anmeldungen, IPv6-Präfixwechsel und Meldungen zur Internetverbindung hervor, zählt die der letzten 24 Stunden und lässt sich darauf eingrenzen (die Erkennung geht nach dem Text der Meldung, deutsch und englisch). Im Paketmitschnitt haben die Schnittstellen verständliche Namen (Gesamtes Heimnetz, LAN-Anschluss 1, Gastnetz 5 GHz, WireGuard-Verbindung …), die Mitschnitte stehen als Karten in der Liste, und **WLAN-Bänder erkennen** benennt die Zugangspunkte `vap0` und `vap1` nach ihrem Band (bis dahin gelten die üblichen 2,4 und 5 GHz als „angenommen“) (aus den Geräten, an die Pakete gehen). Der **Verlauf der Verbindung** führt den Verbindungs-Check alle 5 Minuten aus und zeigt den Tag als ein Band je Schritt (schnell, langsam, fehlgeschlagen); er ist aus, bis du ihn einschaltest, und die Zeiten bleiben drei Tage.
- Seitenpanel: **Einbinden** und **Aufräumen** sind ein Tab **Geräte** mit einer Umschaltung zwischen beiden Seiten; der Zähler der alten Geräte steht am Tab. Die Adressen `#/filter` und `#/cleanup` bleiben gültig. Damit passen sechs Seiten in die Kopfzeile, die Tabs bekommen unter 1180 px eine eigene Zeile.
- Seitenpanel: Neue Seite **Diagnose** (Adresse `#/diagnose`). Der **Paketmitschnitt** zeichnet den Verkehr der Box als pcap auf (die Schnittstellen liest das Panel von der Box: Internetverbindungen, LAN, WLAN-Zugangspunkte, WireGuard, Routing; Dauer bis 10 Minuten, Größenlimit), hält die letzten 20 Dateien zum Herunterladen vor und wertet eine Datei im Panel aus (Protokolle, größte Verbindungen, angefragte DNS-Namen). Auf der Seite eines Geräts bleibt mit „Verkehr mitschneiden“ nur dessen Verkehr (nach MAC und IP). Der **Verbindungs-Check** prüft von Home Assistant aus Box, Internet, DNS, Webseite und IPv6 und nennt den ersten Schritt, der scheitert. Das **Ereignisprotokoll** der Box ist nach Gruppen lesbar. Neue Aktion `fritzbox_network.capture` für Automationen. Schnittstellenliste und Datenformat sind an einer FRITZ!Box 7590 AX (FRITZ!OS 8.25) geprüft.

## 1.0.0 – 2026-11-02

### Neu

- Seitenpanel: Neue **Darstellung** (Palette in der Kopfzeile). Drei Farbthemen, **Ozean** (wie bisher), **Wald** und **Graphit**, jeweils hell und dunkel; hell oder dunkel folgt auf Wunsch Home Assistant (Standard), ist aber auch fest wählbar. Dazu drei Schriftgrößen: Klein (12,6 px), Normal (14 px, wie bisher) und Groß (16 px); alle Schriften des Panels wachsen mit, die kleinsten bleiben bei mindestens 10,5 px. Die Wahl gilt pro Browser. Die Statusfarben (ok, Warnung, Fehler) sind in allen Themen gleich.
- Internetseite, Leitungsqualität: Das **Spektrum** zeigt den Störabstand jetzt mit Achsen (dB links, MHz unten), dem Durchschnitt als gestrichelter Linie und orange markierten Einbrüchen. Beim Überfahren (oder Antippen) nennt ein Tooltip Frequenz, Störabstand und Band (DS1, US1 …). Ein Satz unter den Diagrammen nennt die Frequenzen der Einbrüche. Download und Upload haben eine gemeinsame dB-Skala, die Auflösung steigt von 64 auf 256 Werte. Die Einheit der Messwerte der Box (Zehntel dB) und die Frequenzzuordnung nach Profil sind angenommen.
- Adressraum: Das **Druckblatt** ist jetzt eine Dokumentation ohne den aktuellen Status (kein online/offline, kein „zuletzt online“, keine Anbindung). Seite 1 zeigt Netz, Gateway, DHCP-Bereich, Aufteilung, Karte nach Rollen, eigene Blöcke und Platz für Notizen; danach folgt die **komplette Liste von .0 bis .255** mit Name, Rolle, Hersteller, MAC, Block und Notiz, auch mit den freien Adressen. Neue Option, die Geräte im DHCP-Bereich namentlich zu zeigen oder nur als „DHCP“ zu führen.
- Adressraum: **Belegt**, **Feste Adressen** und **Frei** sind eine breitere Kachel „Belegung“ mit einem Balken aus festen, dynamischen, offline und freien Adressen. Die DHCP-Kachel zeigt jetzt auch, wie viele Adressen im Bereich frei sind.
- Internetseite: Neue Karte **Adressen** mit allen DNS-Servern der Box (IPv4 und IPv6) und den **früheren externen Adressen** (IPv4, IPv6, IPv6-Präfix) mit „von … bis …“. Die Ereignisse der Verbindung (getrennt, neu aufgebaut, neue Adresse) und die Adressen bleiben jetzt über Neustarts von Home Assistant erhalten (bis zu 200 Ereignisse, 20 Adressen je Art).
- Seitenpanel: Neue Seite **Adressraum** (Knopf in der Kopfzeile der Hauptseite, Adresse `#/addresses`). Sie zeigt das /24 um die Box als Karte mit 256 Kacheln (dynamisch, fest, offline, frei, reserviert, geplant) oder als Liste, mit Filtern und Suche, Kacheln für Netz, Gateway, DHCP-Bereich, Belegung, feste Adressen und freie Adressen, der Aufteilung in feste Zonen und DHCP-Bereich und Auffälligkeiten (doppelte Adressen, feste Adresse im DHCP-Bereich, Reservierung ohne Gerät, offline Geräte mit fester Adresse, fast voller Pool, DHCP aus). Ein Klick auf eine Adresse zeigt Gerät, Art, Bereich und Anbindung.
- Eigene Angaben im Adressraum: Notiz pro Adresse, Anzeigename pro Gerät, „geplant“ für freie Adressen, eigene Blöcke mit Name und Farbe (mit Belegung) und ausblendbare Hinweise. Sie liegen im `.storage` von Home Assistant und ändern nichts in der Box. Neue Websocket-Befehle `address/overview`, `address/fixed` und `address/save`, alle nur für Administratoren.
- Adressraum: **Exportieren und drucken**. CSV (Semikolon, UTF-8 mit Markierung für Excel), JSON (Netz, Zahlen, alle Adressen und die eigenen Angaben, auch als Sicherung) und ein **Druckblatt für A4 hochkant**, das sich in einem eigenen Fenster öffnet und dort gedruckt oder mit „Als PDF speichern“ als Datei abgelegt wird: Kopf mit Stand, Kennzahlen, Karte der Adressen (mit Mustern, auch schwarzweiß lesbar), Auffälligkeiten, Aufteilung, eigene Blöcke und die Liste der belegten Adressen mit Kopfzeile auf jeder Seite und Seitenzahl. Optionen: auch freie Adressen (CSV, JSON), MAC-Adressen, Karte auf dem Blatt. Alles entsteht im Browser.
- Adressraum: Der **DHCP-Bereich** lässt sich ändern (Karte unten auf der Seite, nur mit Schreibrechten am Box-Konto). Die Vorschau zeigt vorher, wie viele Adressen der Bereich hat, welche dynamischen Geräte außerhalb liegen (sie behalten ihre Adresse, bis sie sie erneuern) und welche festen Geräte darin liegen. Vor dem Schreiben fragt ein Dialog nach. Neuer Websocket-Befehl `address/pool` (`SetAddressRange`), der den Bereich prüft: im Netz, Reihenfolge, weder Netz-/Broadcast-Adresse noch die Box.
- Ob eine Adresse fest ist, liest die Integration aus der Weboberfläche der Box, mit wenigen Geräten pro Anfrage und zehn Minuten zwischengespeichert. Meldet die Box es nicht, erscheinen die Adressen als dynamisch, mit einem Hinweis.

- Seitenpanel: Die Liste ist standardmäßig **flach** und eine sortierbare Tabelle (Klick auf die Spaltenköpfe) mit Verbindung, Rate, Signal, Sparkline der letzten 24 Stunden und „Zuletzt online“, mit Seiten (50 Zeilen, wählbar 25/50/100/alle, das Panel merkt sich die Wahl). Die Gruppierung nach Access Point, Band und Gruppe bleibt wählbar.
- Die Integration speichert pro Gerät Online-Zeiten, Signal und Rate (einen Tag im Fünf-Minuten-Takt, eine Woche stündlich) im `.storage` von Home Assistant, damit die Sparklines einen Neustart überstehen. Neue Websocket-Befehle `history/summary` und `history/device`.
- Seitenpanel, Geräteseite: Verlauf von Signal und Rate über 24 Stunden oder 7 Tage mit niedrigstem, mittlerem und höchstem Wert.
- Seitenpanel: Netzkarte als zweite Ansicht neben der Liste (Umschalter **Liste | Netzkarte**, das Panel merkt sich die Wahl). Die FRITZ!Box und jeder Repeater sind eigene Flächen, die Geräte hängen als Knöpfe mit Initialen an Leitungen für LAN und die WLAN-Bänder. Die Linie zum Repeater zeigt, ob er per LAN oder WLAN angebunden ist. Gefilterte Geräte fehlen in der Karte, mit dem Hinweis „N durch den Filter ausgeblendet“.
- Die Topologie liefert pro Repeater additiv `uplink` mit Art, Band und Signal der Anbindung aus der Mesh-Topologie.
- Eine Aktion, deren Entität in Home Assistant ausgeschaltet ist, zeigt den bekannten Wert (Zugangsprofil, Priorisierung) und den Knopf **Einschalten**, bei zwei oder mehr auch **Alle einschalten**. Danach lädt Home Assistant die Integration kurz neu.
- Seitenpanel, Geräteseite: **Datenvolumen** pro Gerät (heute, 7 und 30 Tage, Download und Upload). Die Integration liest die Internet-Zähler pro Gerät aus der Mesh-Topologie der Box, summiert die Differenz pro Tag (ein zurückgesetzter Zähler beginnt neu) und behält 35 Tage im `.storage`. Der Verlauf beginnt mit dem ersten Abruf nach dem Update. `history/device` und `history/summary` liefern zusätzlich `traffic`.
- Seitenpanel: Die Tabelle hat die sortierbare Spalte **Volumen (7 T)**, die Internetseite die Rangliste **Datenvolumen pro Gerät** (heute, 7 oder 30 Tage, die zehn größten Geräte mit Balken und der Summe aller Geräte).
- Seitenpanel: Die Verläufe zeigen beim Darüberfahren (oder Antippen) Uhrzeit und Wert. Das LAN-Symbol ist jetzt ein Netzwerk statt eines Steckers. Auf der Hauptseite führt ein Knopf **Internet** in der Kopfzeile zur Internetseite.

- Seitenpanel, Internetseite: Neu gestaltet. Verbindung oben mit Verlaufsfläche, darunter nebeneinander die Auslastung (große Live-Werte für Download und Upload, Verlauf mit Tooltip pro Messpunkt) und das **Datenvolumen** (Heute, 7 und 30 Tage, Balken pro Tag mit Tooltip, die zehn am meisten genutzten Geräte als Rangliste mit Download- und Upload-Anteil).
- Seitenpanel, Geräteseite: Neben der IP-Adresse steht **fest** oder **automatisch**, je nachdem ob die Box dem Gerät immer dieselbe Adresse gibt (Reservierung). Das liest die Integration beim Öffnen der Seite aus der Weboberfläche der Box (`data.lua`, mit dem Konto der Integration), weil TR-064 es nicht anbietet. Neuer Websocket-Befehl `device/ip`, nur für Administratoren. Wo die Box nichts meldet, bleibt die Anzeige weg.

### Geändert

- Seitenpanel: Die Kopfzeile ist nach dem Vorbild der anderen Integrationen aufgebaut: das **Logo** der Integration und der Titel links, die Seiten als Pillen (die aktive hinterlegt) und rechts der Status mit dem Knopf **Integration**, der die Einstellungen der Integration in Home Assistant öffnet. Auf dem Handy bleiben Logo, Status und Knopf in einer Zeile, die Seiten scrollen darunter. Das Logo liefert die Integration selbst aus (`brand/icon.png`).

- Seitenpanel: Neue Kopfzeile. **Internet** und **Adressraum** sind jetzt Tabs neben Netzwerk, Aufräumen und Einbinden, statt Knöpfe oben rechts. Am Tab „Internet“ zeigt ein Punkt, ob die Leitung verbunden ist. Die Statuspille ist ein kleiner Text mit Punkt („vor 19 s“), die Zurück-Pfeile auf den beiden Seiten entfallen.

- Seitenpanel: Der Hersteller eines Geräts (aus der MAC-Adresse) wird immer angezeigt, auch wenn die Option „Hersteller eines Geräts anzeigen“ aus ist. Die Option steuert nur noch den Hersteller des Geräts in Home Assistant und im Ereignis für neue Geräte. Bei einer privaten MAC-Adresse steht „keiner (private MAC-Adresse)“ statt „unbekannt“.

- Seitenpanel: **Aufräumen** und **Filter** sind neu aufgebaut. Der Tab „Filter“ heißt **Einbinden**, weil er festlegt, für welche Geräte Home Assistant Geräte und Entitäten anlegt, und nicht, was das Panel zeigt. Einbinden: die drei Modi als erklärte Karten, die zwei Zusatzregeln, die Geräteliste mit Zähler sowie „Angezeigte wählen“ und „Keine wählen“, und unten eine feste Leiste mit „bleiben / kommen dazu / werden entfernt“ und dem Knopf **Änderungen anwenden**. Aufräumen: die am längsten offline zuerst mit Dauer, Suche, „Alle wählen“ und „Keine wählen“ und einer festen Aktionsleiste. „Ausblenden“ heißt jetzt **Entfernen** (es entfernt die Geräte samt Entitäten aus Home Assistant), die entfernten Geräte stehen in einem aufklappbaren Bereich und lassen sich **wieder einbinden**.

- Seitenpanel: Die Seiten stehen als unterstrichene Tabs links unter dem Titel. Die Linien im Verbindungsweg liegen auf einer Höhe, die Beschriftung hängt darunter. „Aufräumen“ nimmt feste Stufen (3, 7, 14, 30, 90 Tage, 1 Jahr) als Knöpfe statt des Schiebers. Die Gruppe „Ohne Access Point“ heißt „Nicht zugeordnet“.
- Seitenpanel: Das Gerät öffnet sich als eigene Seite statt in einer Spalte rechts. Zurück führt in die Liste oder Karte mit Filter, Scrollposition und Fokus; mit ‹ › oder `j`/`k` blätterst du durch die angezeigten Geräte. Neu oben auf der Seite ist der Verbindungsweg (Internet, FRITZ!Box, Repeater, Gerät), ab 900 px stehen Aktionen und Stammdaten nebeneinander.
- Seitenpanel: Statt einer langen Reihe von Filtern gibt es drei feste (Alle, Online, Offline) und das Menü „Mehr“ mit den übrigen Filtern und den Gruppen, auf dem Handy als Blatt von unten. Die Reihe und die Funkbänder brechen um statt waagerecht zu scrollen.
- Zugangsprofil: Die eingebauten Profile der Box kommen ohne Namen; sie heißen jetzt „Standard“, „Guest“ und „Unrestricted“ nach ihrem Typ statt „filtprof1“, „filtprof2“ und „filtprof3“.

## 0.1.0 – 2026-10-25

Erste Version.

### Neu

- Die Netzwerkgeräte der FRITZ!Box als Home-Assistant-Geräte, geführt über die MAC-Adresse. Die Entity-IDs ändern sich nie, der Gerätename folgt dem Namen in der Box, eigene Namen bleiben erhalten.
  - Anwesenheit, IP-Adresse, Verbindungsart (LAN/WLAN), Access Point, „Online seit“ und „Zuletzt online“.
  - Internetzugang pro Gerät sperren und freigeben, Wake on LAN.
  - Optional, standardmäßig aus: Signalstärke, Link-Rate, WLAN-Band, Netzwerkname und ein Gastnetz-Hinweis.
  - Die FRITZ!Box und ihre Repeater als eigene Geräte mit Modell, Firmware und der Anzahl verbundener Geräte.
- Geräte aufräumen: Offline-Geräte von Hand löschen (sie bleiben ausgeblendet), Filter für Gastnetz, private MAC-Adressen und einzelne Geräte, und eine Option, für Offline-Geräte keine Geräte anzulegen. Repeater werden nie gefiltert.
- Seitenpanel für Administratoren: das ganze Netz in der Seitenleiste mit Statusfiltern und Zähler, Suche, Gruppierung, Funkdaten je Access Point und einer Detailseite pro Gerät (Internet sperren, Priorisierung, Zugangsprofil, Wake on LAN, Umbenennen). Dazu Gruppen über Home-Assistant-Labels (Filter, Gruppierung, Sammel-Sperren, Option `label` an der Geräte-Karte, Eingabe „Gruppe“ im Zeitplan-Blueprint), Links ins Logbuch und in den Verlauf auf der Geräteseite, eine Internet-Seite (Verbindung, Adressen, Auslastung mit Verlauf, bei DSL Leitungsqualität mit Signal über die Frequenz, Hinweise bei Auffälligkeiten, letzte Ereignisse), dazu Sensoren für Verbindung, Durchsatz und DSL-Leitung die Portfreigaben der Box (nur Ansicht), eine Update-Entität für die Firmware der Box, ein Schalter für das Gast-WLAN, Reparaturen bei dauerhaft schwacher Leitung oder abbrechender Verbindung, Hinweise zum Netz im Panel (volles Funkmodul, schwach angebundener Repeater), Aktionen „Neu verbinden“ und „Box neu starten“ im Panel und Ereignisse (auch im Logbuch) für verlorene und neue Verbindung und neue externe IPv4, das Aufräumen langer Offline-Geräte in einem Zug und der Gerätefilter mit Vorschau, die zeigt, was samt Entitäten entfernt würde.
- Dashboard-Karten: eine Funk-Karte (Kanal, Auslastung, Rauschen und Gerätezahl pro Funkmodul jedes Access Points) und eine Geräte-Karte (ausgewählte Geräte mit Internet sperren oder freigeben, Wake on LAN und einem Knopf für alle). Topologie-Karte für das Dashboard: die Geräte nach Access Point auf einen Blick, mit Online-Punkt, Verbindung, Signal und Warnung bei schwacher Verbindung. Ein Tipp auf ein Gerät öffnet dessen Seite im Seitenpanel, ein Tipp auf die Überschrift die Übersicht; Suche, Filter, Details und Aktionen gibt es dort. Sie hat einen visuellen Editor (Titel, zugeklappte Access Points, maximale Höhe, Schwelle für schwache Verbindungen), lädt sich selbst und braucht ein Administratorkonto.
- Weitere Schalter und Auswahl, standardmäßig aus: Zugangsprofil, Priorisierung und automatisches Wake on LAN pro Gerät. Optional der Hersteller aus der MAC-Adresse, ohne Netzwerkzugriff.
- Aktionen `set_name` und `wake_on_lan`, Ereignis beim Wechsel des Access Points, Logbuch-Einträge für alle Ereignisse und optional eine Reparatur, die lange offline Geräte zum Ausblenden anbietet.
- Einrichtung: neue Adresse und neues Kennwort ohne Neueinrichtung, ein Mesh-Repeater wird abgewiesen, Diagnosedaten mit Abfragedauer.
