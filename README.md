# Baustellen-Protokoll (Web-App für iPhone)

Eine Protokoll-App für Begehungen und Mängellisten: Protokolle anlegen, Punkte mit Fotos erfassen, abhaken, als A4-Bericht drucken oder als PDF sichern.

* läuft komplett im Browser, **ohne Server und ohne Build-Schritt**
* alle Daten bleiben **auf dem Gerät** (IndexedDB), nichts wird hochgeladen
* funktioniert nach der Installation auf dem Home-Bildschirm **offline**

---

## Inhalt des Ordners

| Datei | Zweck |
|---|---|
| `index.html` | Oberfläche |
| `app.js` | Programmlogik (Protokolle, Einträge, Fotos, Export/Import) |
| `export.js` | PDF-Erstellung und Excel-Export/-Import |
| `style.css` | Gestaltung, Daumen-Bedienung, Druckansicht A4 |
| `sw.js` | Service Worker (Offline-Betrieb) |
| `manifest.webmanifest` | App-Name und Symbol für den Home-Bildschirm |
| `icons/` | App-Symbole |
| `vendor/` | Pico.css 2.1.1, Alpine.js 3.17.6, Dexie.js 4.4.7, jsPDF 4.2.1, ExcelJS 4.4.0 (lokal, keine Internetverbindung nötig) |

---

## Teil 1: Auf GitHub Pages veröffentlichen

Sie brauchen ein kostenloses Konto auf <https://github.com>.

1. **Anmelden** auf github.com.
2. Oben rechts auf **„+“ → „New repository“** tippen.
3. **Repository name:** z. B. `protokoll`.
   **Public** auswählen (GitHub Pages ist in kostenlosen Konten nur für öffentliche Repositories verfügbar – es wird nur der Programmcode öffentlich, **Ihre Protokolle und Fotos nicht**, die liegen ausschließlich auf Ihrem iPhone).
   Auf **„Create repository“** klicken.
4. Auf der leeren Repository-Seite den Link **„uploading an existing file“** anklicken.
5. Den **Inhalt** des entpackten Ordners `baustellen-protokoll` (also `index.html`, `app.js`, `style.css`, `sw.js`, `manifest.webmanifest`, `README.md` sowie die Ordner `icons` und `vendor`) in das Browserfenster ziehen.
   Wichtig: die Dateien selbst hineinziehen, nicht den übergeordneten Ordner – `index.html` muss ganz oben im Repository liegen.
   Am Mac funktioniert das Ziehen von Ordnern in Safari, Chrome und Firefox.
6. Unten auf **„Commit changes“** klicken.
7. Oben auf **„Settings“** → links **„Pages“**.
8. Unter **„Build and deployment“**: Source **„Deploy from a branch“**, Branch **`main`**, Ordner **`/ (root)`** → **„Save“**.
9. Nach 1–2 Minuten die Seite neu laden. Oben steht dann
   **„Your site is live at `https://IHR-NAME.github.io/protokoll/`“**.
   Diese Adresse ist Ihre App.

> Tipp: Öffnen Sie die Adresse zuerst am Mac, um zu prüfen, dass alles erscheint.

---

## Teil 2: Auf dem iPhone installieren

1. Die Adresse `https://IHR-NAME.github.io/protokoll/` in **Safari** öffnen (nicht in einer anderen App).
2. Unten auf das **Teilen-Symbol** (Quadrat mit Pfeil nach oben) tippen.
   (Ab iOS 26 ggf. zuerst auf **„•••“** tippen, dann auf „Teilen“.)
3. Nach unten scrollen → **„Zum Home-Bildschirm“**.
4. „Als Web-App öffnen“ eingeschaltet lassen → **„Hinzufügen“**.
5. Die App jetzt **einmal vom Home-Bildschirm aus öffnen**, solange Internet vorhanden ist. Danach läuft sie auch ohne Netz (Funkloch, Keller, Rohbau).

Beim ersten Foto fragt das iPhone nach der **Kamera-Erlaubnis** – bitte erlauben.

**Wichtig:** Die App vom Home-Bildschirm und die Seite in Safari haben **getrennte Datenspeicher**. Arbeiten Sie immer mit dem Symbol auf dem Home-Bildschirm.

---

## Bedienung

* **+ Neues Protokoll** (unten): Titel, Datum, Ort/Projekt.
* Im Protokoll **+ Eintrag**: Nummer wird automatisch hochgezählt, Datum/Uhrzeit automatisch gesetzt.
  * **📷 Foto aufnehmen** öffnet direkt die Kamera, **Aus Mediathek** wählt vorhandene Bilder. Bis zu 3 Fotos; sie werden beim Hinzufügen auf max. 1600 px verkleinert.
  * ◀ auf einem Foto schiebt es nach vorne (das erste Foto erscheint im Bericht groß).
  * Bei **Ort** werden bereits verwendete Orte vorgeschlagen.
* In der Liste: auf **offen/erledigt** tippen schaltet den Status um. Auf den Eintrag tippen zum Bearbeiten oder Löschen.
* **Sortierung:** manuell (mit ▲ ▼), nach Nummer, offene zuerst, neueste zuerst, nach Ort. Daneben ein **Filter** (alle / nur offene / nur erledigte).
* **Weitere Funktionen** (unter der Liste): Protokoll bearbeiten oder löschen, Nummern neu vergeben (in der angezeigten Reihenfolge), nur dieses Protokoll exportieren.

### Bericht / PDF

Im Protokoll unten **Bericht**. Der Bericht verwendet die aktuelle Sortierung und den Filter (z. B. „nur offene“ für eine Mängelliste).

* **PDF erstellen** erzeugt direkt eine fertige PDF-Datei (A4, Foto links neben der Beschreibung, Seitenzahlen). Danach **Teilen** → AirDrop, Mail, „In Dateien sichern“ – oder **Herunterladen**.
* **Drucken** öffnet den normalen Druckdialog (z. B. für einen Drucker im Büro).
* **In der iPhone-App vom Home-Bildschirm** sperrt iOS den direkten Druckdialog. Dort heißt der Knopf **PDF erstellen / drucken**: danach **Teilen / Drucken** antippen, im Teilen-Menü steht **Drucken**.
* Auch erreichbar über „Weitere Funktionen“ → „Als PDF teilen“.

### Excel (.xlsx) – Export und Import

* **Exportieren:** Startseite → ganz unten **„Export / Import“** → **Alle Protokolle als Excel**. Oder im Protokoll unter „Weitere Funktionen“ → **Als Excel-Datei exportieren** (nur dieses Protokoll).
  Jedes Protokoll wird ein Tabellenblatt: Kopfdaten oben, darunter eine Zeile pro Punkt mit Nr., Titel, Ort, Beschreibung, Status, Datum und bis zu 3 Fotos.
* **Importieren:** „Export / Import“ → **Datei auswählen** → die .xlsx-Datei. Fotos, Status und Datum werden übernommen. Ein Protokoll, das schon in der App ist, wird durch den Stand aus der Datei ersetzt (Erkennung über die Zeile „Kennung“ – bitte nicht löschen); alle anderen Protokolle bleiben unverändert.
* Sie können die Datei am Mac in Excel oder Numbers bearbeiten (z. B. Texte korrigieren, Punkte ergänzen, Status auf „erledigt“ setzen) und wieder einlesen. Neue Zeilen bekommen automatisch eine Kennung.
* **Eigene Listen:** Auch selbst angelegte Excel-Tabellen lassen sich einlesen: Kopfzeile mit „Nr.“ in Spalte A und „Titel“, optional „Ort“, „Beschreibung“, „Status“ (offen/erledigt). Jedes Tabellenblatt wird ein Protokoll.
* PDF-Dateien können nicht eingelesen werden – zum Zurückholen immer die Excel-Datei verwenden.

### Komplett-Sicherung (JSON)

Unter „Export / Import“ → „Komplett-Sicherung (JSON)“. Verlustfreie Sicherung aller Daten, z. B. für den Umzug auf ein neues iPhone. Wird über denselben Knopf „Datei auswählen“ wieder eingelesen.

> **Bitte regelmäßig sichern** (Excel oder JSON). Die Daten liegen nur auf dem iPhone. Wird die App vom Home-Bildschirm gelöscht oder das iPhone zurückgesetzt, sind sie weg. Pro Foto kommen etwa 0,2–0,5 MB zur Dateigröße hinzu.

---

## Updates der App

Wenn Sie Dateien ändern (z. B. Farben in `style.css`):

1. In `sw.js` die Zeile `const VERSION = 'v4';` hochzählen (`'v5'`, `'v6'` …).
2. Die geänderten Dateien wie in Teil 1, Schritt 4–6 hochladen (gleichnamige Dateien werden ersetzt).
3. Auf dem iPhone die App mit Internet öffnen, schließen und erneut öffnen – dann ist die neue Fassung aktiv. Ihre Daten bleiben erhalten.

## Lokal am Mac ausprobieren (optional)

Service Worker funktionieren nicht über `file://`. Im Terminal im App-Ordner:

```
python3 -m http.server 8000
```

Dann <http://localhost:8000> in Safari öffnen.

## Technik

Reines HTML/CSS/JavaScript. Pico.css (Gestaltung), Alpine.js (Oberfläche), Dexie.js (IndexedDB), jsPDF (PDF), ExcelJS (Excel). jsPDF und ExcelJS werden erst beim ersten Export geladen. Fotos werden als JPEG-Blobs in IndexedDB gespeichert. Die Sicherungsdatei ist JSON (`"app": "baustellen-protokoll"`, Version 1) mit den Fotos als Base64-Daten-URLs. Keine Server-, Cloud- oder KI-Funktionen.
