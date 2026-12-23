# Baustellen-Protokoll (Web-App für iPhone)

Eine Protokoll-App für Begehungen und Mängellisten: Protokolle anlegen, Punkte mit Fotos erfassen, abhaken, als A4-PDF-Bericht teilen und drucken.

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
| `style.css` | Gestaltung, Daumen-Bedienung, Berichtsansicht |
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

* **+ Neuer Projektordner** (Startseite, unten): Name eingeben und bei Bedarf vorhandene Protokolle ankreuzen, die hineingehören. Über den Stift im geöffneten Ordner lassen sich Name und Zuordnung ändern; „Ordner auflösen“ löscht keine Protokolle. Protokolle ohne Ordner stehen weiter auf der Startseite.
* **+ Neues Protokoll** (im geöffneten Ordner, unten): Titel, Datum, Ort/Projekt. Ort und Nummerierung werden vom letzten Protokoll des Ordners vorgeschlagen.
* Der **Stift** neben dem Titel (Übersicht und geöffnetes Protokoll) benennt ein Protokoll direkt um.
* In der Übersicht löscht der **Papierkorb** rechts neben einem Protokoll dieses mit allen Einträgen und Fotos (mit Sicherheitsabfrage, nicht rückgängig zu machen).
* Im Protokoll **+ Eintrag**: Nummer wird automatisch hochgezählt, Datum/Uhrzeit automatisch gesetzt. Der **Ort** wird aus dem zuletzt angelegten Eintrag übernommen – nur ändern, wenn er sich ändert.
  * **📷 Foto aufnehmen** öffnet direkt die Kamera, **Aus Mediathek** wählt vorhandene Bilder. Bis zu 3 Fotos; sie werden beim Hinzufügen auf max. 1600 px verkleinert.
  * ◀ auf einem Foto schiebt es nach vorne (das erste Foto erscheint im Bericht groß).
  * Bei **Ort** werden bereits verwendete Orte vorgeschlagen.
* **Priorität** (sicherheitsrelevant / technisch notwendig / kosmetisch) per Knopf wählen, **zuständigen Handwerker** aus der Liste wählen (Elektriker, Sanitär/Heizung, Maler/Gipser, Natursteinleger, Parkettleger, Glaser, Türen, Flaschner, Abdichtung/Dachdecker, Sonstige) und die **Maßnahme** ankreuzen (Rückbau, Reparatur oder Fertigstellen – immer nur eins). Nochmal antippen hebt die Auswahl auf.
* **Mangel, ergänzt am**: optionales Datum im Eintrag, z. B. für später nachgetragene Mängel. Erscheint auch in Bericht, PDF und Excel.
* **Neu ergänzte Mängel** (im Projektordner unter den Protokollen): eigene Liste der neu aufgenommenen Punkte (z. B. N.1) und aller Punkte mit diesem Datum aus den Protokollen des Ordners, als PDF oder Excel. Die Excel-Liste ist ein Auszug und lässt sich nicht wieder einlesen. Im einzelnen Protokoll gibt es dafür auch den Filter „nur neu ergänzte Mängel“.
* In der Liste: auf **offen/erledigt** tippen schaltet den Status um. Auf den Eintrag tippen zum Bearbeiten oder Löschen.
* **Sortierung:** manuell (mit ▲ ▼), nach Nummer, offene zuerst, neueste zuerst, nach Ort, nach Priorität, nach Handwerker. Daneben ein **Filter** (alle / nur offene / nur erledigte / nur sicherheitsrelevante) und ein **Handwerker-Filter** – z. B. für ein PDF nur mit den Punkten des Elektrikers.
* **Nummern-Vorsatz** (Protokoll bearbeiten, optional): Mit „2.“ erscheinen die Punkte überall als 2.1, 2.2, 2.3 … – passend zu einem fremden Protokoll, z. B. vom Sachverständigen. Vergebene Nummern sind dann geschützt und lassen sich nicht neu vergeben. Haben mehrere Protokolle denselben Vorsatz und liegen im selben Projektordner oder am selben Ort (z. B. eine Abnahme, nach Häusern aufgeteilt), bekommen neue Punkte die nächste freie Nummer über alle diese Protokolle.
* **Vorsatz für neue Punkte**: Neu aufgenommene Punkte können eine eigene Reihe bekommen, z. B. N.1, N.2 … Die App fragt beim Öffnen eines Protokolls mit Nummern-Vorsatz einmal danach (später änderbar unter „Protokoll bearbeiten“). Schon angelegte neue Punkte werden nur nach Rückfrage umgestellt, Originalnummern nie.
* **Weitere Funktionen** (unter der Liste): Protokoll bearbeiten oder löschen, Nummern neu vergeben (in der angezeigten Reihenfolge), nur dieses Protokoll exportieren.

### Keine Daten verlieren

* Ein Eintrag wird **während der Eingabe laufend gesichert** – jedes Foto sofort nach der Aufnahme.
* Wer das Formular verlässt (Zurück-Knopf, Wischgeste, anderer Link), ohne zu speichern: der Eintrag wird **automatisch gespeichert** (ohne Titel als „(ohne Titel)“).
* Wird die App unterwegs beendet (z. B. schließt iOS sie beim Fotografieren wegen Speichermangels), öffnet sie beim nächsten Start **genau diesen Eintrag** wieder mit Text und Fotos.
* Nur über **„Eintrag verwerfen“ / „Änderungen verwerfen“** (mit Nachfrage) wird bewusst etwas weggeworfen.

### Lange Protokolle

* Ab **100 Einträgen oder 200 Fotos** erscheint im Protokoll der Hinweis **NEUES PROTOKOLL ERSTELLEN EMPFOHLEN**.
* Ab **150 Einträgen oder 300 Fotos** ist das Protokoll **voll**: Neue Einträge sind gesperrt, alle vorhandenen bleiben vollständig erhalten. So bleiben Liste, PDF und Excel auch auf dem iPhone zuverlässig (getestet: 150 Einträge mit 300 Fotos → PDF ca. 20 MB, Excel ca. 40 MB).
* Mit **„Neues Protokoll mit den offenen Punkten“** entsteht ein Folgeprotokoll, das die offenen Punkte samt Fotos übernimmt und neu nummeriert (mit Nummern-Vorsatz bleiben die Nummern erhalten). Das alte Protokoll bleibt unverändert.
* Für Liste und Berichtsansicht nutzt die App kleine Vorschaubilder; PDF und Excel verwenden verkleinerte Fotos (PDF 1000 px, Excel 1200 px). Die Originalfotos (1600 px) bleiben in der App und in der JSON-Komplett-Sicherung.

### Bericht / PDF

Im Protokoll unten **Bericht** (Vorschau). Der Bericht verwendet die aktuelle Sortierung und den Filter (z. B. „nur offene“ für eine Mängelliste).

* **PDF erstellen** erzeugt direkt eine fertige PDF-Datei (A4, Foto links neben der Beschreibung, Seitenzahlen). Danach **Teilen / Drucken** → im Teilen-Menü **Drucken**, AirDrop, Mail oder „In Dateien sichern“ – oder **Herunterladen** (am Mac die PDF öffnen und drucken).
* Auch erreichbar über „Weitere Funktionen“ → „Als PDF teilen“.

### Excel (.xlsx) – Export und Import

* **Exportieren:** Startseite → ganz unten **„Export / Import“** → **Alle Protokolle als Excel**. Oder im Protokoll unter „Weitere Funktionen“ → **Als Excel-Datei exportieren** (nur dieses Protokoll).
  Jedes Protokoll wird ein Tabellenblatt: Kopfdaten oben, darunter eine Zeile pro Punkt mit Nr., Titel, Ort, Beschreibung, Status, Priorität, Handwerker, Maßnahme, Datum, „Mangel, ergänzt am“ und bis zu 3 Fotos. Status, Priorität, Handwerker und Maßnahme sind in Excel als Auswahllisten hinterlegt.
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

1. In `sw.js` die Zeile `const VERSION = 'v15';` hochzählen (`'v16'`, `'v17'` …) und in `app.js` die Zeile `const APP_VERSION` auf denselben Wert setzen.
2. Die geänderten Dateien wie in Teil 1, Schritt 4–6 hochladen (gleichnamige Dateien werden ersetzt).
3. Auf dem iPhone die App mit Internet öffnen, schließen und erneut öffnen – dann ist die neue Fassung aktiv (Versionsnummer unten auf der Startseite). Ihre Daten bleiben erhalten.

## Lokal am Mac ausprobieren (optional)

Service Worker funktionieren nicht über `file://`. Im Terminal im App-Ordner:

```
python3 -m http.server 8000
```

Dann <http://localhost:8000> in Safari öffnen.

## Technik

Reines HTML/CSS/JavaScript. Pico.css (Gestaltung), Alpine.js (Oberfläche), Dexie.js (IndexedDB), jsPDF (PDF), ExcelJS (Excel). jsPDF und ExcelJS werden erst beim ersten Export geladen. Fotos werden als JPEG-Blobs in IndexedDB gespeichert. Die Sicherungsdatei ist JSON (`"app": "baustellen-protokoll"`, Version 1) mit den Fotos als Base64-Daten-URLs. Keine Server-, Cloud- oder KI-Funktionen.
