# Smart Streamer

Deutschsprachige Multiroom-Steuerung für AirPlay mit einer installierbaren iPhone-PWA. Music Assistant 2.11.1 übernimmt im Heimnetz die Audioausgabe, den Zugriff auf Musikkonten und die Synchronisierung. Die Web-App steuert den Server. Das iPhone muss während des Hörens nicht geöffnet bleiben.

## Unraid und Docker-Image

[Unraid-Template](unraid/smart-streamer.xml) · [Container-Registry](https://github.com/gottschalkfelix4-source/smart-streamer/pkgs/container/smart-streamer) · [Builds](https://github.com/gottschalkfelix4-source/smart-streamer/actions)

Das Image `ghcr.io/gottschalkfelix4-source/smart-streamer:latest` wird nach bestandenen Tests für Linux auf AMD64 und ARM64 gebaut. Für einen bestimmten Stand gibt es den Tag `sha-<vollständige Git-Commit-ID>`.

1. Das XML als `/boot/config/plugins/dockerMan/templates-user/my-smart-streamer.xml` speichern. Unter Docker → Add Container die Vorlage **smart-streamer** wählen. Der Standardport ist 3210. Die Daten liegen unter `/mnt/user/appdata/smart-streamer` und müssen für UID 99 und GID 100 schreibbar sein.
2. Im Template die URL von Music Assistant und einen langlebigen Zugriffstoken hinterlegen. Als Alternative zum Umgebungswert kann ein nur lesbar eingebundener Token über `MA_TOKEN_FILE` verwendet werden. Für einen Server auf demselben Host gibt es das [zusätzliche Musikserver-Template](unraid/music-assistant.xml). Beim ersten Start von Music Assistant sofort das lokale Administratorkonto über Port 8095 anlegen.
3. Einstellungen übernehmen und aus dem Heimnetz die WebUI öffnen. Der Healthcheck prüft Webserver und Schreibzugriff, die Verbindung zu Music Assistant zeigt die App separat an.

Die lokale Unraid-Vorlage kann trotz Maskierung den Token im Klartext enthalten. Sie gehört ebenso wie die Datenverzeichnisse und die Datei `.env` nicht in ein öffentliches Repository.

## Lokal starten

Node.js 24 und npm verwenden. Im Projektordner ausführen

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd start
```

[Smart Streamer öffnen](http://127.0.0.1:3210). Ohne Zugangsdaten erscheint die Verbindungsanleitung. Die Anwendung nutzt ausschließlich echte Geräte von Music Assistant. Daten aus früheren Demoversionen werden ignoriert. Räume, Gruppen, Verlauf und Favoriten liegen in `data/home.json`.

## Heimnetz einrichten

1. Einen durchgehend laufenden Linux-Rechner im selben lokalen Netz wie die Lautsprecher verwenden. Vorhandene Music-Assistant-Installationen können direkt genutzt werden. Für eine neue Installation das optionale Compose-Profil starten

   ```sh
   docker compose --profile audio up -d music-assistant
   ```

   Der Audiocontainer nutzt das Hostnetz für die Geräteerkennung. Die Weboberfläche von Music Assistant ist üblicherweise unter `http://SERVER-IP:8095` erreichbar. Bei geteilten WLANs, Gastnetz oder VLANs die Erreichbarkeit und mDNS prüfen. [Installationshinweise](https://www.music-assistant.io/installation/)

2. In Music Assistant AirPlay aktivieren, die Geräte dort prüfen und erforderliche PIN-Kopplungen abschließen. Falls ein Lautsprecher mehrere Protokolle unterstützt, AirPlay als bevorzugte Ausgabe setzen. Der [AirPlay-Treiber](https://www.music-assistant.io/player-support/airplay/) unterstützt gemischte Gruppen aus AirPlay 1 und 2. Bei hörbarem Versatz die Synchronisationskorrektur pro Gerät anpassen. Im ersten Test bei niedriger Lautstärke jeden Lautsprecher einzeln prüfen.

3. Musikdienste wie unten beschrieben einrichten und für den Smart-Streamer-Nutzer freigeben. Unter Einstellungen → Profil → Sicherheit einen langlebigen Zugriffstoken erzeugen. Für einen eigenen App-Benutzer reicht eine eigene Rolle mit den Basisrechten für Musik, Geräte und Warteschlangen sowie `config.players.write` für die PIN-Kopplung. Den Token vor Ablauf in Music Assistant erneuern.

4. `.env.example` einmal als `.env` kopieren. Den Token ausschließlich dort eintragen. Für den App-Container mit Music Assistant auf demselben Docker-Host etwa

   ```dotenv
   MA_URL=http://host.docker.internal:8095
   MA_TOKEN=hier_den_lokalen_token_einsetzen
   BIND_ADDRESS=127.0.0.1
   PORT=3210
   ```

   Bei einer externen Installation die LAN-Adresse von Music Assistant einsetzen. Bei direktem Node-Start auf demselben Rechner `MA_URL=http://127.0.0.1:8095` verwenden. Die Basisadresse ohne `/api` angeben. Auf einen nicht erreichbaren Server reagiert die App mit einem Fehler. Sie wechselt dann nicht automatisch in die Demo.

5. Die Steuerung starten

   ```sh
   docker compose up -d --build streamer
   ```

   Für die lokale Node-Variante `npm start` verwenden. Im Docker-Betrieb befinden sich App-Daten im Volume `streamer-data` und Music-Assistant-Daten in `music-data`. Beide sichern. Die App ist für eine Serverinstanz pro Datenverzeichnis ausgelegt.

## Musikquellen

| Quelle | Einrichtung | Funktion in der App |
| --- | --- | --- |
| [Spotify](https://www.music-assistant.io/music-providers/spotify/) | Premium, Spotify in Music Assistant verbinden und Soloist nach Anleitung einrichten | Titel, Alben und Playlists suchen und starten |
| [YouTube Music](https://www.music-assistant.io/music-providers/youtube-music/) | YouTube Music Premium, PO-Token-Dienst und Konto in Music Assistant konfigurieren. Login-Cookie kann ablaufen | Titel, Alben und Playlists suchen und starten |
| [TuneIn](https://www.music-assistant.io/music-providers/tunein/) | TuneIn als Quelle in Music Assistant einrichten und Benutzernamen hinterlegen | Radiosender suchen und starten |
| [radio.de](https://www.radio.de/) | Integrierte Sendersuche über `prod.radio-api.net`, kein separates Konto | Verfügbare Streams direkt an Music Assistant übergeben. Bevorzugt HTTPS und MP3 |

Die Serverkonfiguration richtet die Musikkonten und den PO-Token-Dienst nicht automatisch ein. Die externe radio.de-Schnittstelle und einzelne Streamadressen können sich ändern. Bei einem veralteten Radio-Favoriten den Sender erneut suchen und starten. Anbieterseitige Einschränkungen gelten auch bei mehreren Ausgaben. Spotify Soloist erlaubt pro Konto nur eine unabhängige Wiedergabe zur gleichen Zeit.

## Einrichtungsassistent

Beim ersten Aufruf öffnet sich die Geräteauswahl automatisch. Music Assistant erkennt AirPlay über mDNS. Die App liest die Liste alle fünf Sekunden und beim manuellen Aktualisieren erneut ein. Ein noch fehlendes Gerät einschalten und prüfen, ob Multicast im lokalen Netz funktioniert.

1. Lautsprecher auswählen. Bei Geräten mit PIN-Kopplung **Koppeln** und den vierstelligen Code vom Bildschirm eingeben. Passwörter und zusätzliche Bestätigungsschritte direkt in Music Assistant erledigen.
2. Pro Gerät einen Raumnamen eingeben. Gleiche Namen ordnen mehrere Geräte demselben Raum zu.
3. Für mehrere Räume optional einen gemeinsamen Gruppennamen eingeben.
4. Bei Bedarf Musikdienste in Music Assistant aktivieren und **Einrichtung abschließen** wählen. Erst dann werden die neuen Zuordnungen gespeichert. Die Einrichtung löst keine Wiedergabe aus.

Über **Einstellungen → Einrichtung öffnen** lassen sich später weitere Geräte hinzufügen. Bestehende Räume werden unter **Räume** bearbeitet. Die Option **Später** öffnet die Steuerung ohne Zuordnung. MA_WEB_URL legt die vom Browser erreichbare Adresse von Music Assistant fest, standardmäßig derselbe Host auf Port 8095.

## Bedienung

- Unter **Räume** einen Namen vergeben und Lautsprecher zuordnen. Jeder Lautsprecher gehört höchstens einem Raum an. Zum Verschieben zuerst die bisherige Zuordnung lösen. Geräte ohne Raum sind direkt auswählbar.
- **Gruppe anlegen** fasst mindestens zwei Räume als Vorlage zusammen. Für mehrere Lautsprecher im selben Raum reicht der Raum. Eine Vorlage darf mehrere bereits in anderen Vorlagen enthaltene Räume nutzen.
- Oben im Player die Ausgabe wählen, danach eine Quelle öffnen und einen Treffer antippen. Erst beim Start passt der Server die Gruppierung an und ersetzt die Warteschlange dieser Ausgabe. Bei Überschneidungen können beteiligte Geräte eine vorherige Gruppe verlassen. Unabhängige Räume können unterschiedliche Quellen spielen.
- Der erste Lautsprecher gibt die Wiedergabe vor. Eine neue Gruppe wird nach der Änderung abgefragt. Ohne Bestätigung startet die App den neuen Titel nicht. Bei Fehlern kann die Gruppe bereits teilweise geändert sein. In diesem Fall den Status in Music Assistant prüfen.
- Der gemeinsame Regler setzt die Lautsprecher auf denselben Prozentwert. Für Einzelpegel rechts auf den Prozentwert mit dem Pfeil tippen. Bei Radiosendern entfallen Titelsprung und Positionswahl.
- Ein Herz speichert den Treffer für alle Geräte dieser Smart-Streamer-Installation. Verlauf und Favoriten sind unabhängig von den Listen beim Musikdienst. Die gewählte Ausgabe ist im jeweiligen Browser gespeichert.

## Auf dem iPhone installieren

Die App hat keine eigene Anmeldung. Alle Personen mit Zugriff auf den Webserver können dieselben Lautsprecher und Konten steuern. Die Voreinstellung bindet den Port nur an den lokalen Rechner. Keine öffentliche Portfreigabe einrichten. Bei Zugriff außerhalb eines vertrauenswürdigen Netzes VPN oder authentifizierten Reverse-Proxy vorschalten.

1. Für das Heimnetz eine HTTPS-Adresse mit einem vom iPhone akzeptierten Zertifikat auf dem Reverse-Proxy verwenden. Als Ziel auf demselben Host `http://127.0.0.1:3210` setzen. Bei separatem Proxy muss dieser den Dienst erreichen können. Dazu bei Docker `BIND_ADDRESS` oder bei Node `HOST` auf die passende LAN-Adresse setzen und Zugriff entsprechend begrenzen.
2. `PUBLIC_ORIGIN` auf die exakte Browser-Adresse inklusive Schema, ggf. Port und ohne abschließenden Schrägstrich setzen, etwa `https://musik.example.org`. App neu starten bzw. `docker compose up -d streamer` erneut ausführen. Die App benötigt den Wurzelpfad einer eigenen Domain.
3. Adresse in Safari öffnen, **Teilen → Zu Home-Bildschirm hinzufügen → Als Web-App öffnen → Hinzufügen**. [Apple-Anleitung](https://support.apple.com/de-ch/guide/iphone/iphea86e5236/27/ios/27)

Der Service Worker benötigt einen [sicheren Kontext](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts). Er speichert die Oberfläche für den Offline-Start. Audiodaten und API-Antworten werden nicht offline zwischengespeichert. Für die Steuerung braucht das iPhone Verbindung zum Server.

## Entwicklung und Prüfungen

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run check:ui
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $PWD '.check\browsers'
.\node_modules\.bin\playwright-core.cmd install webkit
$env:BROWSER_CHANNEL = 'webkit'
npm.cmd run check:ui
node test/wizard.js
```

Der erste Browserlauf verwendet einen installierten Chrome. Die Tests starten einen eigenen Server mit Testdaten und schreiben Screenshots nach `.check`. Der API-Test simuliert Music Assistant. Für eine Abnahme im Heimnetz zusätzlich pro Dienst einen Titel bzw. Sender abspielen, eine gemischte AirPlay-Gruppe testen, getrennte Wiedergabe in zwei Räumen prüfen und das iPhone sperren. Den physischen Gleichlauf und die Kontofreigaben kann der Simulator nicht messen.
