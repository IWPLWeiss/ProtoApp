/* Baustellen-Protokoll – reine Browser-App, Daten lokal in IndexedDB (Dexie) */
'use strict';

const APP_VERSION = 'v15';      // bei jeder Änderung zusammen mit VERSION in sw.js erhöhen
const APP_KENNUNG = 'baustellen-protokoll';
const EXPORT_VERSION = 1;
const MAX_FOTOS = 3;
const MAX_KANTE = 1600;      // px, längste Bildseite nach dem Verkleinern
const JPEG_QUALITAET = 0.82;

/* ---------- Datenbank ---------- */
const db = new Dexie('baustellen-protokoll');
db.version(1).stores({
  protokolle: '++id, &uid, datum',
  eintraege: '++id, protokollId, &uid'
});
// v2: Entwurfsspeicher – ein angefangener Eintrag überlebt Zurück, Kamera-Neustart und App-Schließen
db.version(2).stores({
  protokolle: '++id, &uid, datum',
  eintraege: '++id, protokollId, &uid',
  entwurf: 'schluessel'
});
// v3: Projektordner. Ein Protokoll nennt seinen Ordner im Feld „ordner“ (Name); die Tabelle hält auch leere Ordner fest
db.version(3).stores({
  protokolle: '++id, &uid, datum',
  eintraege: '++id, protokollId, &uid',
  entwurf: 'schluessel',
  ordner: 'name'
});

/* Grenzen für ein Protokoll: darüber werden Liste, PDF und Excel auf dem iPhone zu groß */
const GRENZE_HINWEIS_EINTRAEGE = 100;
const GRENZE_HINWEIS_FOTOS = 200;
const GRENZE_MAX_EINTRAEGE = 150;
const GRENZE_MAX_FOTOS = 300;

/* ---------- Hilfsfunktionen ---------- */
function neueUid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}
function heuteISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
function datumDE(iso) {
  if (!iso) return '';
  const d = iso.length === 10 ? new Date(iso + 'T12:00:00') : new Date(iso);
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
function datumZeitDE(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function dateinameSicher(s) {
  return (s || 'protokoll').toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'protokoll';
}

/* Neu ergänzt: mit Datum „Mangel, ergänzt am“ oder in der eigenen Reihe für neue Punkte (z. B. N.1) */
function istErgaenzt(e) { return !!(e.ergaenztAm || e.vorsatz); }
function gleicherName(a, b) { return (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase(); }
function ordnerLink(name) { return name ? '#/o/' + encodeURIComponent(name) : '#/'; }

/* Bild laden, auf max. 1600 px (längste Seite) verkleinern, als JPEG zurückgeben */
async function bildVerkleinern(datei) {
  const url = URL.createObjectURL(datei);
  try {
    const img = await new Promise((ok, fehler) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => fehler(new Error('Das Bild konnte nicht gelesen werden.'));
      i.src = url;
    });
    const faktor = Math.min(1, MAX_KANTE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * faktor));
    const h = Math.max(1, Math.round(img.naturalHeight * faktor));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise((ok, fehler) =>
      c.toBlob(b => b ? ok(b) : fehler(new Error('Das Bild konnte nicht umgewandelt werden.')), 'image/jpeg', JPEG_QUALITAET));
    c.width = c.height = 0; // Speicher freigeben (wichtig auf dem iPhone)
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function blobZuDataUrl(blob) {
  return new Promise((ok, fehler) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => fehler(r.error);
    r.readAsDataURL(blob);
  });
}
function dataUrlZuBlob(dataUrl) {
  const [kopf, daten] = dataUrl.split(',');
  const mime = (kopf.match(/data:([^;]+)/) || [])[1] || 'image/jpeg';
  const bin = atob(daten);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/* Kleines Vorschaubild (600 px) für Liste und Berichtsansicht – spart auf dem iPhone viel Speicher */
async function vorschauErstellen(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((ok, f) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => f(new Error('Foto nicht lesbar')); i.src = url; });
    const faktor = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * faktor)), h = Math.max(1, Math.round(img.naturalHeight * faktor));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.75));
    c.width = c.height = 0;
    return b || blob;
  } finally { URL.revokeObjectURL(url); }
}
async function vorschauenErstellen(fotos) {
  const r = [];
  for (const f of fotos) r.push(await vorschauErstellen(f));
  return r;
}

/* Nicht-reaktiver Speicher: Blobs dürfen nicht in Alpine-Proxys landen */
const blobSpeicher = new Map();   // objectURL -> Blob
let fertigeDatei = null;          // zuletzt erstellte Export-Datei (File)

/* ---------- Alpine-Komponente ---------- */
document.addEventListener('alpine:init', () => {
  Alpine.data('app', () => ({
    ansicht: 'liste',
    laedt: true,
    protokolle: [],
    ordnerListe: [],          // [{ name, anzahl, offen }]
    ordner: '',               // geöffneter Projektordner
    oform: { alt: '', name: '', wahl: {} }, // Ordnerformular; wahl: Protokoll-ID -> gehört in den Ordner
    aktuell: null,
    eintraege: [],
    fotoUrls: {},            // eintragId -> [objectURL]
    sortierung: localStorage.getItem('bp-sortierung') || 'manuell',
    filter: 'alle',
    filterGewerk: '',
    PRIORITAETEN, GEWERKE, MASSNAHMEN,
    pform: {},
    form: { fotos: [] },
    fotoLaedt: false,
    speichert: false,
    meldung: '',
    meldungTimer: null,
    datei: null,              // { name, groesse, info } der fertigen Export-Datei
    formAktiv: false,         // Eintragsformular offen und noch nicht gespeichert/verworfen
    formStart: '',            // Fingerabdruck beim Öffnen – zum Erkennen von Änderungen
    entwurfTimer: null,
    speicherWarnung: '',
    neueFassung: false,
    neueReihe: '',            // Eingabefeld: Vorsatz für neu aufgenommene Punkte
    umbenennen: null,         // { id, titel } während ein Titel über den Stift geändert wird
    APP_VERSION,
    ergaenzt: [],             // neu ergänzte Punkte des geöffneten Projektordners (ohne Fotos)
    ergaenztWahl: 'alle',     // 'alle', 'ort:…' oder 'p:<Protokoll-ID>'
    GRENZE_MAX_EINTRAEGE, GRENZE_MAX_FOTOS,
    arbeitet: '',             // Text während Export/Import läuft
    MAX_FOTOS,

    async init() {
      if (navigator.storage && navigator.storage.persist) {
        try { await navigator.storage.persist(); } catch (e) { /* egal */ }
      }
      window.addEventListener('hashchange', async () => { await this.route(); this.fassungUebernehmen(); });
      // Formular laufend als Entwurf sichern
      this.$watch('form', () => this.entwurfVormerken(), { deep: true });
      const sofortSichern = () => { if (this.formAktiv) { clearTimeout(this.entwurfTimer); this.entwurfSichern(); } };
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') sofortSichern(); });
      window.addEventListener('pagehide', sofortSichern);
      this.aktualisierungBeobachten();
      // Liegt ein ungesicherter Eintrag vor (z. B. App wurde beim Fotografieren von iOS beendet)? Dann dorthin zurück.
      try {
        const ent = await db.entwurf.get('aktuell');
        if (ent && await db.protokolle.get(ent.protokollId)) {
          const ziel = '#/p/' + ent.protokollId + (ent.eintragId ? '/e/' + ent.eintragId : '/neu');
          if (location.hash !== ziel) history.replaceState(null, '', ziel);
        } else if (ent) await db.entwurf.delete('aktuell');
      } catch (e) { console.warn(e); }
      await this.route();
      this.laedt = false;
      this.fassungUebernehmen();
      this.speicherPruefen();
    },
    /* Neue App-Fassung: beim Zurückkehren in die App danach suchen und sie übernehmen, sobald nichts offen ist */
    aktualisierungBeobachten() {
      if (!('serviceWorker' in navigator)) return;
      const sw = navigator.serviceWorker;
      let warAktiv = !!sw.controller; // beim allerersten Start ist nichts zu aktualisieren
      sw.addEventListener('controllerchange', () => {
        if (warAktiv) { this.neueFassung = true; this.fassungUebernehmen(); }
        warAktiv = true;
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        this.fassungUebernehmen();
        sw.getRegistration().then(r => r && r.update()).catch(() => { /* offline */ });
      });
    },
    fassungUebernehmen() {
      const ruhig = ['liste', 'ordner', 'protokoll', 'bericht', 'ergaenzt'].includes(this.ansicht) && !this.formAktiv && !this.speichert && !this.arbeitet && !this.datei && !this.laedt && !this.umbenennen;
      if (this.neueFassung && ruhig) { this.neueFassung = false; location.reload(); }
    },
    async speicherPruefen() {
      try {
        if (!navigator.storage || !navigator.storage.estimate) return;
        const { usage, quota } = await navigator.storage.estimate();
        if (quota && usage / quota > 0.7) {
          this.speicherWarnung = `Der Speicher der App ist zu ${Math.round(usage / quota * 100)} % belegt. Bitte alte Protokolle als Excel exportieren und danach löschen.`;
        } else this.speicherWarnung = '';
      } catch (e) { /* egal */ }
    },

    /* ---------- Navigation ---------- */
    gehe(hash) { location.hash = hash; },
    zurueck() {
      if (['eintrag', 'bericht', 'protokollForm'].includes(this.ansicht) && this.aktuell) this.gehe('#/p/' + this.aktuell.id);
      else if (this.ansicht === 'protokoll' && this.aktuell) this.gehe(ordnerLink(this.aktuell.ordner));
      else if (this.ansicht === 'protokollForm') this.gehe(ordnerLink(this.pform.ordner));
      else if (this.ansicht === 'ergaenzt') this.gehe(ordnerLink(this.ordner));
      else if (this.ansicht === 'ordnerForm') this.gehe(ordnerLink(this.oform.alt));
      else this.gehe('#/');
    },
    async route() {
      const teile = (location.hash.replace(/^#\/?/, '') || '').split('/').filter(Boolean);
      window.scrollTo(0, 0);
      try {
        // Formular wird verlassen (Zurück-Knopf, Wischgeste, anderer Link): nichts darf verloren gehen
        if (this.ansicht === 'eintrag' && this.formAktiv) await this.formVerlassen();
        if (this.umbenennen) await this.umbenennenSpeichern(true);
        if (teile.length === 0) { await this.ladeProtokolle(); this.ansicht = 'liste'; return; }
        if (teile[0] === 'neu') { await this.neuesProtokollForm(''); return; }
        if (teile[0] === 'ordner-neu') { await this.ordnerForm(''); return; }
        if (teile[0] === 'o') {
          await this.ladeProtokolle();
          const o = this.ordnerListe.find(x => gleicherName(x.name, decodeURIComponent(teile[1] || '')));
          if (!o) { this.toast('Projektordner nicht gefunden.'); this.gehe('#/'); return; }
          if (teile[2] === 'neu') { await this.neuesProtokollForm(o.name); return; }
          if (teile[2] === 'bearbeiten') { await this.ordnerForm(o.name); return; }
          if (this.ordner !== o.name) { this.ordner = o.name; this.ergaenztWahl = 'alle'; }
          await this.ladeErgaenzte();
          this.ansicht = teile[2] === 'ergaenzt' ? 'ergaenzt' : 'ordner'; return;
        }
        if (teile[0] === 'sicherung') { this.ansicht = 'sicherung'; return; }
        if (teile[0] === 'p') {
          const pid = Number(teile[1]);
          const p = await db.protokolle.get(pid);
          if (!p) { this.toast('Protokoll nicht gefunden.'); this.gehe('#/'); return; }
          this.aktuell = p;
          if (teile[2] === 'bearbeiten') { await this.ladeProtokolle(); this.pform = { ordner: '', ...p }; this.ansicht = 'protokollForm'; return; }
          await this.ladeEintraege();
          this.neueReihe = 'N.'; // Vorschlag für neu aufgenommene Punkte: N.1, N.2 …
          if (!teile[2]) { this.ansicht = 'protokoll'; return; }
          if (teile[2] === 'neu') { await this.neuerEintragForm(); return; }
          if (teile[2] === 'e') { await this.eintragBearbeitenForm(Number(teile[3])); return; }
          if (teile[2] === 'bericht') { this.ansicht = 'bericht'; return; }
        }
        this.gehe('#/');
      } catch (e) {
        console.error(e);
        this.toast('Fehler: ' + e.message);
      }
    },

    toast(text) {
      this.meldung = text;
      clearTimeout(this.meldungTimer);
      this.meldungTimer = setTimeout(() => { this.meldung = ''; }, 3500);
    },

    /* ---------- Protokolle ---------- */
    async ladeProtokolle() {
      const liste = await db.protokolle.toArray();
      const alle = await db.eintraege.toArray();
      for (const p of liste) {
        const e = alle.filter(x => x.protokollId === p.id);
        p.anzahl = e.length;
        p.offen = e.filter(x => x.status !== 'erledigt').length;
      }
      liste.sort((a, b) => (b.datum || '').localeCompare(a.datum || '') || b.id - a.id);
      this.protokolle = liste;
      // Auch Ordner anzeigen, die nur ein Protokoll nennt (z. B. nach einem Import): so ist nie ein Protokoll versteckt
      const ordner = new Map((await db.ordner.toArray()).map(o => [o.name, { name: o.name, anzahl: 0, offen: 0 }]));
      for (const p of liste) {
        if (!p.ordner) continue;
        if (!ordner.has(p.ordner)) ordner.set(p.ordner, { name: p.ordner, anzahl: 0, offen: 0 });
        const o = ordner.get(p.ordner);
        o.anzahl++; o.offen += p.offen;
      }
      this.ordnerListe = [...ordner.values()].sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
    },
    /* Startseite: Protokolle ohne Ordner; im Ordner: dessen Protokolle */
    get protokolleSichtbar() {
      const o = this.ansicht === 'ordner' ? this.ordner : '';
      return this.protokolle.filter(p => (p.ordner || '') === o);
    },

    /* ---------- Projektordner ---------- */
    async ordnerForm(name) {
      await this.ladeProtokolle();
      this.oform = { alt: name, name, wahl: Object.fromEntries(this.protokolle.map(p => [p.id, !!name && p.ordner === name])) };
      this.ansicht = 'ordnerForm';
    },
    get oformAlle() { return this.protokolle.length > 0 && this.protokolle.every(p => this.oform.wahl[p.id]); },
    oformAlleWaehlen() {
      const an = !this.oformAlle;
      for (const p of this.protokolle) this.oform.wahl[p.id] = an;
    },
    /* Ändert nur die Zuordnung: Einträge, Fotos und Nummern bleiben unberührt */
    async ordnerSpeichern() {
      const { alt, wahl } = this.oform;
      const name = (this.oform.name || '').trim();
      if (!name) { this.toast('Bitte einen Namen eingeben.'); return; }
      if (this.ordnerListe.some(o => o.name !== alt && gleicherName(o.name, name))) { this.toast('Diesen Projektordner gibt es schon.'); return; }
      const raus = this.protokolle.filter(p => alt && p.ordner === alt && !wahl[p.id]);
      const umgezogen = this.protokolle.filter(p => wahl[p.id] && p.ordner && p.ordner !== alt);
      try {
        for (const p of [...raus, ...umgezogen]) await this.nrMerken(p); // vergebene Nummern bleiben auch außerhalb des Ordners geschützt
        await db.transaction('rw', db.protokolle, db.ordner, async () => {
          if (alt && alt !== name) await db.ordner.delete(alt);
          await db.ordner.put({ name });
          for (const p of raus) await db.protokolle.update(p.id, { ordner: '' });
          for (const p of this.protokolle) if (wahl[p.id] && p.ordner !== name) await db.protokolle.update(p.id, { ordner: name });
        });
        this.toast(alt ? 'Gespeichert.' : 'Projektordner angelegt.');
        this.gehe(ordnerLink(name));
      } catch (e) {
        console.error(e);
        this.toast('Speichern fehlgeschlagen: ' + e.message);
      }
    },
    async ordnerAufloesen() {
      const name = this.oform.alt;
      const drin = this.protokolle.filter(p => p.ordner === name);
      if (!confirm(`Projektordner „${name}“ auflösen?\n\n` + (drin.length ? `Die ${drin.length} Protokolle darin bleiben vollständig erhalten und stehen danach auf der Startseite.` : 'Der Ordner ist leer.'))) return;
      for (const p of drin) await this.nrMerken(p);
      await db.transaction('rw', db.protokolle, db.ordner, async () => {
        for (const p of drin) await db.protokolle.update(p.id, { ordner: '' });
        await db.ordner.delete(name);
      });
      this.toast('Projektordner aufgelöst.');
      this.gehe('#/');
    },
    /* Neu ergänzte Mängel des geöffneten Projektordners, geordnet nach Ort/Projekt und Nummer.
       Steht ein Punkt auch in einem Folgeprotokoll, zählt nur der neueste Stand. */
    async ladeErgaenzte() {
      const nachId = new Map((await db.protokolle.toArray()).filter(p => p.ordner === this.ordner).map(p => [p.id, p]));
      const eintraege = await db.eintraege.where('protokollId').anyOf([...nachId.keys()]).toArray();
      const punkte = new Map();
      for (const e of eintraege) {
        const p = nachId.get(e.protokollId);
        if (!p) continue;
        const ort = (p.ort || '').trim();
        const schluessel = p.nrVorsatz ? JSON.stringify([ort.toLowerCase(), p.nrVorsatz, e.vorsatz || '', e.nr]) : (e.quelleUid || e.uid);
        const vorher = punkte.get(schluessel);
        if (vorher && vorher.p.id > p.id) continue;
        punkte.set(schluessel, { e, p, ort });
      }
      this.ergaenzt = [...punkte.values()].filter(x => istErgaenzt(x.e)).map(({ e, p, ort }) => ({
        id: e.id, protokollId: p.id, protokollTitel: p.titel, projekt: ort, nr: e.nr, vorsatz: e.vorsatz || '', nrAnzeige: p.nrVorsatz ? punktNr(e, p) : e.nr + '.',
        titel: e.titel, ort: e.ort || '', status: e.status, ergaenztAm: e.ergaenztAm || '', datum: e.datum
      })).sort((a, b) => a.projekt.localeCompare(b.projekt, 'de') || nrVergleich(a, b) || a.protokollId - b.protokollId);
      if (this.ergaenztWahl !== 'alle' && !this.ergaenztAuswahl.some(w => w.wert === this.ergaenztWahl)) this.ergaenztWahl = 'alle';
    },
    get ergaenztAuswahl() {
      const orte = [...new Set(this.ergaenzt.map(e => e.projekt).filter(Boolean))];
      const einzeln = new Map(this.ergaenzt.map(e => [e.protokollId, e.protokollTitel]));
      return [
        ...(orte.length > 1 ? orte : []).map(o => ({ wert: 'ort:' + o, text: 'Ort / Projekt: ' + o })),
        ...[...einzeln].map(([id, titel]) => ({ wert: 'p:' + id, text: 'Nur ' + titel }))
      ];
    },
    get ergaenztSichtbar() {
      const w = this.ergaenztWahl;
      return this.ergaenzt.filter(e => w === 'alle' || w === 'ort:' + e.projekt || w === 'p:' + e.protokollId);
    },
    async ergaenztExport(art) {
      if (this.arbeitet || !this.ergaenztSichtbar.length) return;
      this.dateiSchliessen();
      this.arbeitet = art === 'pdf' ? 'PDF wird erstellt …' : 'Excel-Datei wird erstellt …';
      try {
        const eintraege = [];
        for (const { id, nrAnzeige, protokollTitel } of this.ergaenztSichtbar) {
          const e = await db.eintraege.get(id);
          if (e) eintraege.push({ ...e, fotos: e.fotos || [], nrAnzeige, protokollTitel });
        }
        const w = this.ergaenztWahl;
        const p = {
          titel: 'Neu ergänzte Mängel – ' + (w.startsWith('p:') ? eintraege[0].protokollTitel : this.ordner),
          datum: heuteISO(), ort: [...new Set(this.ergaenztSichtbar.map(e => e.projekt).filter(Boolean))].join('; '), auszug: true
        };
        const blob = art === 'pdf' ? await protokollAlsPdf(p, eintraege, '') : await protokolleAlsExcel([{ p, eintraege }]);
        this.dateiBereitstellen(blob, `neu-ergaenzte-maengel-${dateinameSicher(this.ordner)}-${heuteISO()}.${art === 'pdf' ? 'pdf' : 'xlsx'}`, `${eintraege.length} Punkte, ${eintraege.reduce((s, e) => s + e.fotos.length, 0)} Fotos`);
      } catch (e) {
        console.error(e);
        this.toast('Export fehlgeschlagen: ' + e.message);
      } finally {
        this.arbeitet = '';
      }
    },
    /* Im Ordner werden Ort und Nummerierung vom zuletzt angelegten Protokoll vorgeschlagen, damit Nummern durchlaufen */
    async neuesProtokollForm(ordner) {
      await this.ladeProtokolle();
      this.aktuell = null;
      const v = ordner ? this.protokolle.filter(p => p.ordner === ordner).sort((a, b) => b.id - a.id)[0] : null;
      this.pform = { titel: '', datum: heuteISO(), ordner, ort: v?.ort || '', nrVorsatz: v?.nrVorsatz || '', nrVorsatzNeu: v?.nrVorsatz ? v.nrVorsatzNeu : '' };
      this.ansicht = 'protokollForm';
    },
    async protokollSpeichern() {
      const titel = (this.pform.titel || '').trim();
      if (!titel) { this.toast('Bitte einen Titel eingeben.'); return; }
      const daten = { titel, datum: this.pform.datum || heuteISO(), ort: (this.pform.ort || '').trim(), ordner: this.pform.ordner || '', nrVorsatz: vorsatzNormal(this.pform.nrVorsatz) };
      const neu = vorsatzNormal(this.pform.nrVorsatzNeu);
      if (this.pform.id) {
        await this.nrMerken(await db.protokolle.get(this.pform.id)); // falls Ort oder Ordner wechselt
        await db.protokolle.update(this.pform.id, { ...daten, geaendert: new Date().toISOString() });
        const p = await db.protokolle.get(this.pform.id);
        if (p.nrVorsatz && this.pform.nrVorsatzNeu !== undefined && neu !== p.nrVorsatzNeu) await this.neueReiheSetzen(p, neu);
        this.gehe('#/p/' + this.pform.id);
      } else {
        const reihe = daten.nrVorsatz && this.pform.nrVorsatzNeu === undefined ? {} : { nrVorsatzNeu: neu === daten.nrVorsatz ? '' : neu };
        const id = await db.protokolle.add({ ...daten, ...reihe, uid: neueUid(), erstellt: new Date().toISOString() });
        this.gehe('#/p/' + id);
      }
    },
    umbenennenStart(p) { this.umbenennen = { id: p.id, titel: p.titel }; },
    /* Ändert nur den Titel; Ort und Nummern-Vorsatz bleiben unberührt */
    async umbenennenSpeichern(beimVerlassen) {
      const u = this.umbenennen;
      if (!u) return;
      const titel = (u.titel || '').trim();
      if (!titel) {
        if (beimVerlassen) this.umbenennen = null; else this.toast('Bitte einen Titel eingeben.');
        return;
      }
      try {
        await db.protokolle.update(u.id, { titel, geaendert: new Date().toISOString() });
        for (const p of [this.aktuell, ...this.protokolle]) if (p && p.id === u.id) p.titel = titel;
        this.umbenennen = null;
      } catch (e) {
        console.error(e);
        this.toast('Umbenennen fehlgeschlagen: ' + e.message);
      }
    },
    async protokollLoeschen(protokoll) {
      const p = protokoll || this.aktuell;
      if (!p) return;
      const n = await db.eintraege.where('protokollId').equals(p.id).count();
      if (!confirm(`Protokoll „${p.titel}“ (${datumDE(p.datum)}) mit ${n} Einträgen und allen Fotos endgültig löschen?\n\nDas kann nicht rückgängig gemacht werden. Tipp: vorher als Excel exportieren.`)) return;
      await this.nrMerken(p);
      await db.transaction('rw', db.protokolle, db.eintraege, async () => {
        await db.eintraege.where('protokollId').equals(p.id).delete();
        await db.protokolle.delete(p.id);
      });
      this.toast('Protokoll gelöscht.');
      if (protokoll) { await this.ladeProtokolle(); if (this.ansicht === 'ordner') await this.ladeErgaenzte(); } else this.gehe(ordnerLink(p.ordner));
    },

    /* Protokolle mit gleichem Nummern-Vorsatz und gleichem Projektordner oder Ort gehören zusammen (z. B. eine Abnahme,
       nach Häusern aufgeteilt). Ihre Nummern sind gemeinsam eindeutig; nrMax und nrMaxNeu merken sich die höchste je vergebene Nummer
       der Originalreihe bzw. der Reihe für neue Punkte (nrVorsatzNeu, z. B. „3.“ oder „N.“). */
    async nrVerbund(p) {
      if (!p.nrVorsatz) return [p];
      const ort = x => (x.ort || '').trim().toLowerCase();
      const rest = (await db.protokolle.toArray()).filter(x => x.id !== p.id && x.nrVorsatz === p.nrVorsatz);
      const verbund = [p];
      for (const v of verbund) { // wächst mit: auch mittelbar verbundene Protokolle zählen dazu
        for (let i = rest.length - 1; i >= 0; i--) {
          if ((v.ordner && rest[i].ordner === v.ordner) || ort(rest[i]) === ort(v)) verbund.push(...rest.splice(i, 1));
        }
      }
      return verbund;
    },
    /* Vergebene und höchste Nummer einer Reihe: vorsatz '' = Originalreihe */
    async nrImVerbund(p, vorsatz = p.nrVorsatz ? p.nrVorsatzNeu || '' : '') {
      const verbund = await this.nrVerbund(p);
      const nrn = [];
      await db.eintraege.where('protokollId').anyOf(verbund.map(x => x.id)).each(e => { if ((e.vorsatz || '') === vorsatz) nrn.push(e.nr || 0); });
      const gemerkt = x => !p.nrVorsatz ? 0 : !vorsatz ? x.nrMax || 0 : x.nrVorsatzNeu === vorsatz ? x.nrMaxNeu || 0 : 0;
      return { nrn, vorsatz, max: Math.max(0, ...nrn, ...verbund.map(gemerkt)) };
    },
    async nrMerken(p) {
      if (!p || !p.nrVorsatz) return;
      const nrMax = (await this.nrImVerbund(p, '')).max;
      const nrMaxNeu = p.nrVorsatzNeu ? (await this.nrImVerbund(p, p.nrVorsatzNeu)).max : 0;
      for (const x of await this.nrVerbund(p)) await db.protokolle.update(x.id, { nrMax, nrMaxNeu });
    },
    /* Legt für alle zusammengehörigen Protokolle fest, wie neue Punkte nummeriert werden. Originalnummern bleiben unberührt.
       Neue Punkte, die schon unter einer anderen Nummer laufen, werden nur nach Rückfrage umgestellt. */
    async neueReiheSetzen(p, eingabe) {
      let neu = vorsatzNormal(eingabe);
      if (neu === p.nrVorsatz) neu = '';
      const verbund = await this.nrVerbund(p);
      if (neu) {
        const ersterTag = verbund.map(x => x.datum || '').sort()[0];
        const tag = iso => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
        const spaeter = [];
        await db.eintraege.where('protokollId').anyOf(verbund.map(x => x.id)).each(({ id, nr, vorsatz, datum }) => {
          if (vorsatz ? vorsatz !== neu : ersterTag && datum && tag(datum) > ersterTag) spaeter.push({ id, nr, vorsatz, datum });
        });
        spaeter.sort(nrVergleich);
        let { max } = await this.nrImVerbund(p, neu);
        const zuordnung = new Map(); // alte Nummer -> neue; Kopien in Folgeprotokollen behalten dieselbe
        for (const e of spaeter) { const alt = punktNr(e, p); if (!zuordnung.has(alt)) zuordnung.set(alt, ++max); }
        if (zuordnung.size) {
          const zeilen = [...zuordnung].map(([alt, nr]) => `${alt} wird ${neu}${nr}`);
          const text = zeilen.slice(0, 12).join('\n') + (zeilen.length > 12 ? `\n… und ${zeilen.length - 12} weitere` : '');
          if (confirm(`Es gibt schon neu aufgenommene Punkte. Sollen diese die neuen Nummern bekommen?\n\n${text}\n\nAbbrechen: Diese Punkte behalten ihre Nummern.`)) {
            await db.transaction('rw', db.eintraege, async () => {
              for (const e of spaeter) await db.eintraege.update(e.id, { nr: zuordnung.get(punktNr(e, p)), vorsatz: neu });
            });
          }
        }
      }
      for (const x of verbund) await db.protokolle.update(x.id, { nrVorsatzNeu: neu });
      if (this.aktuell && this.aktuell.id === p.id) {
        this.aktuell = await db.protokolle.get(p.id);
        await this.ladeEintraege();
      }
      this.toast(neu ? `Neue Punkte beginnen jetzt mit ${neu}` : 'Neue Punkte laufen in der bisherigen Reihe weiter.');
    },

    /* ---------- Einträge ---------- */
    async ladeEintraege() {
      Object.values(this.fotoUrls).flat().forEach(u => URL.revokeObjectURL(u));
      const liste = await db.eintraege.where('protokollId').equals(this.aktuell.id).toArray();
      const urls = {};
      const nachholen = [];
      for (const e of liste) {
        const fotos = e.fotos || [];
        const v = e.vorschauen && e.vorschauen.length === fotos.length ? e.vorschauen : null;
        if (!v && fotos.length) nachholen.push(e.id);
        urls[e.id] = (v || fotos).map(b => URL.createObjectURL(b));
        e.fotoAnzahl = fotos.length;
        delete e.fotos; delete e.vorschauen; // Blobs nicht in den reaktiven Zustand
      }
      this.fotoUrls = urls;
      this.eintraege = liste;
      if (nachholen.length) this.vorschauenNachholen(nachholen, this.aktuell.id);
    },
    /* Ältere oder importierte Einträge bekommen nachträglich kleine Vorschaubilder */
    async vorschauenNachholen(ids, pid) {
      for (const id of ids) {
        try {
          const e = await db.eintraege.get(id);
          if (!e || !e.fotos || !e.fotos.length) continue;
          const vorschauen = await vorschauenErstellen(e.fotos);
          await db.eintraege.update(id, { vorschauen });
          if (this.aktuell && this.aktuell.id === pid && this.fotoUrls[id]) {
            const alt = this.fotoUrls[id];
            this.fotoUrls[id] = vorschauen.map(b => URL.createObjectURL(b));
            alt.forEach(u => URL.revokeObjectURL(u));
          }
        } catch (err) { console.warn('Vorschau', err); }
      }
    },
    get fotoSumme() { return this.eintraege.reduce((s, e) => s + (e.fotoAnzahl || 0), 0); },
    get protokollVoll() { return this.eintraege.length >= GRENZE_MAX_EINTRAEGE || this.fotoSumme >= GRENZE_MAX_FOTOS; },
    get protokollGross() { return this.eintraege.length >= GRENZE_HINWEIS_EINTRAEGE || this.fotoSumme >= GRENZE_HINWEIS_FOTOS; },
    async folgeprotokoll(offeneUebernehmen) {
      const alt = this.aktuell;
      if (!alt) return;
      const offene = offeneUebernehmen ? this.sortiert(this.eintraege).filter(e => e.status !== 'erledigt') : [];
      const frage = offeneUebernehmen
        ? `Neues Protokoll „${alt.titel} – Fortsetzung“ anlegen und die ${offene.length} offenen Punkte (mit Fotos) übernehmen?\n\nDas bisherige Protokoll bleibt unverändert erhalten.`
        : `Neues, leeres Protokoll „${alt.titel} – Fortsetzung“ anlegen?\n\nDas bisherige Protokoll bleibt unverändert erhalten.`;
      if (!confirm(frage)) return;
      this.arbeitet = 'Neues Protokoll wird angelegt …';
      try {
        let neueId;
        const nrMax = alt.nrVorsatz ? (await this.nrImVerbund(alt, '')).max : 0;
        const nrMaxNeu = alt.nrVorsatz && alt.nrVorsatzNeu ? (await this.nrImVerbund(alt, alt.nrVorsatzNeu)).max : 0;
        await db.transaction('rw', db.protokolle, db.eintraege, async () => {
          neueId = await db.protokolle.add({ uid: neueUid(), titel: alt.titel + ' – Fortsetzung', datum: heuteISO(), ordner: alt.ordner || '', ort: alt.ort || '', nrVorsatz: alt.nrVorsatz || '', ...(alt.nrVorsatzNeu !== undefined ? { nrVorsatzNeu: alt.nrVorsatzNeu } : {}), nrMax, nrMaxNeu, erstellt: new Date().toISOString() });
          let k = 0;
          for (const o of offene) {
            const e = await db.eintraege.get(o.id);
            if (!e) continue;
            k++;
            const { id, uid, protokollId, ...rest } = e;
            await db.eintraege.add({ ...rest, uid: neueUid(), quelleUid: o.quelleUid || e.quelleUid || uid, protokollId: neueId, nr: alt.nrVorsatz ? o.nr : k, sort: k, ausProtokoll: alt.titel });
          }
        });
        this.toast('Neues Protokoll angelegt.');
        this.gehe('#/p/' + neueId);
      } catch (e) {
        console.error(e);
        this.toast('Anlegen fehlgeschlagen: ' + e.message);
      } finally {
        this.arbeitet = '';
      }
    },
    sortiert(liste) {
      const l = [...liste];
      const s = this.sortierung;
      if (s === 'manuell') l.sort((a, b) => a.sort - b.sort || nrVergleich(a, b));
      else if (s === 'nr') l.sort((a, b) => nrVergleich(a, b));
      else if (s === 'status') l.sort((a, b) => (a.status === 'erledigt') - (b.status === 'erledigt') || nrVergleich(a, b));
      else if (s === 'neueste') l.sort((a, b) => (b.datum || '').localeCompare(a.datum || '') || b.nr - a.nr);
      else if (s === 'ort') l.sort((a, b) => (a.ort || '').localeCompare(b.ort || '', 'de') || nrVergleich(a, b));
      else if (s === 'prioritaet') {
        const rang = e => { const i = PRIORITAETEN.indexOf(e.prioritaet); return i < 0 ? 9 : i; };
        l.sort((a, b) => rang(a) - rang(b) || nrVergleich(a, b));
      } else if (s === 'gewerk') {
        const rang = e => { const i = GEWERKE.indexOf(e.gewerk); return i < 0 ? 99 : i; };
        l.sort((a, b) => rang(a) - rang(b) || nrVergleich(a, b));
      }
      return l;
    },
    get sichtbareEintraege() {
      let l = this.eintraege;
      if (this.filter === 'offen') l = l.filter(e => e.status !== 'erledigt');
      if (this.filter === 'erledigt') l = l.filter(e => e.status === 'erledigt');
      if (this.filter === 'sicherheit') l = l.filter(e => e.prioritaet === 'sicherheitsrelevant');
      if (this.filter === 'ergaenzt') l = l.filter(istErgaenzt);
      if (this.filterGewerk) l = l.filter(e => (e.gewerk || '') === this.filterGewerk);
      return this.sortiert(l);
    },
    get anzahlOffen() { return this.eintraege.filter(e => e.status !== 'erledigt').length; },
    get bekannteOrte() { return [...new Set(this.eintraege.map(e => e.ort).filter(Boolean))].sort(); },
    sortierungMerken() { localStorage.setItem('bp-sortierung', this.sortierung); },

    leereFormFotos() {
      for (const f of this.form.fotos || []) { URL.revokeObjectURL(f.url); blobSpeicher.delete(f.url); }
    },
    formFingerabdruck(f) {
      f = f || this.form;
      return JSON.stringify([f.titel || '', f.ort || '', f.beschreibung || '', f.status, Number(f.nr) || 0, f.prioritaet || '', f.gewerk || '', f.massnahme || '', f.ergaenztAm || '', (f.fotos || []).map(x => x.url)]);
    },
    get formGeaendert() { return this.formAktiv && this.formFingerabdruck() !== this.formStart; },
    /* Entwurf zurückholen, falls für genau dieses Formular einer existiert */
    async entwurfLaden(eintragId) {
      const ent = await db.entwurf.get('aktuell');
      if (!ent || ent.protokollId !== this.aktuell.id || (ent.eintragId || null) !== (eintragId || null)) return false;
      this.leereFormFotos();
      const fotos = (ent.fotos || []).map(b => { const url = URL.createObjectURL(b); blobSpeicher.set(url, b); return { url }; });
      this.form = { ...ent.daten, id: eintragId || null, protokollId: this.aktuell.id, fotos };
      this.formStart = ent.start || '';
      this.formAktiv = true;
      this.ansicht = 'eintrag';
      this.toast('Nicht gespeicherter Eintrag wiederhergestellt.');
      return true;
    },
    entwurfVormerken() {
      if (!this.formAktiv) return;
      clearTimeout(this.entwurfTimer);
      this.entwurfTimer = setTimeout(() => this.entwurfSichern(), 300);
    },
    async entwurfSichern() {
      if (!this.formAktiv || this.ansicht !== 'eintrag') return;
      try {
        if (!this.formGeaendert) { await db.entwurf.delete('aktuell'); return; }
        const f = this.form;
        await db.entwurf.put({
          schluessel: 'aktuell',
          protokollId: f.protokollId,
          eintragId: f.id || null,
          daten: { nr: f.nr, vorsatz: f.vorsatz || '', titel: f.titel || '', ort: f.ort || '', beschreibung: f.beschreibung || '', status: f.status, prioritaet: f.prioritaet || '', gewerk: f.gewerk || '', massnahme: f.massnahme || '', ergaenztAm: f.ergaenztAm || '', datum: f.datum, erledigtAm: f.erledigtAm || null },
          fotos: f.fotos.map(x => blobSpeicher.get(x.url)).filter(Boolean),
          start: this.formStart,
          zeit: new Date().toISOString()
        });
      } catch (e) { console.warn('Entwurf', e); }
    },
    async entwurfLoeschen() { clearTimeout(this.entwurfTimer); try { await db.entwurf.delete('aktuell'); } catch (e) { /* egal */ } },
    async formVerlassen() {
      clearTimeout(this.entwurfTimer);
      const geaendert = this.formGeaendert;
      this.formAktiv = false;
      if (!geaendert) { await this.entwurfLoeschen(); this.leereFormFotos(); return; }
      try {
        await this.formSpeichernIntern(true);
        await this.entwurfLoeschen();
        this.leereFormFotos();
        this.toast('Eintrag automatisch gespeichert.');
      } catch (e) {
        console.error(e);
        this.toast('Automatisches Speichern fehlgeschlagen – der Entwurf bleibt erhalten.');
      }
    },
    async neuerEintragForm() {
      if (await this.entwurfLaden(null)) return;
      if (this.protokollVoll) {
        this.toast('Dieses Protokoll ist voll. Bitte ein neues Protokoll erstellen.');
        this.gehe('#/p/' + this.aktuell.id); return;
      }
      this.leereFormFotos();
      const reihe = await this.nrImVerbund(this.aktuell);
      const nr = reihe.max + 1;
      // Ort aus dem zuletzt angelegten Eintrag übernehmen
      const letzter = this.eintraege.reduce((m, e) => (!m || e.id > m.id ? e : m), null);
      this.form = { id: null, protokollId: this.aktuell.id, nr, vorsatz: reihe.vorsatz, titel: '', ort: letzter ? (letzter.ort || '') : '', beschreibung: '', status: 'offen', prioritaet: '', gewerk: '', massnahme: '', ergaenztAm: this.aktuell.nrVorsatz ? heuteISO() : '', datum: new Date().toISOString(), fotos: [] };
      this.formStart = this.formFingerabdruck();
      this.formAktiv = true;
      this.ansicht = 'eintrag';
    },
    async eintragBearbeitenForm(id) {
      if (await this.entwurfLaden(id)) return;
      const e = await db.eintraege.get(id);
      if (!e || e.protokollId !== this.aktuell.id) { this.toast('Eintrag nicht gefunden.'); this.gehe('#/p/' + this.aktuell.id); return; }
      this.leereFormFotos();
      const fotos = (e.fotos || []).map(b => { const url = URL.createObjectURL(b); blobSpeicher.set(url, b); return { url }; });
      const { vorschauen, ...rest } = e;
      this.form = { ...rest, fotos };
      this.formStart = this.formFingerabdruck();
      this.formAktiv = true;
      this.ansicht = 'eintrag';
    },
    async aenderungenVerwerfen() {
      if (!confirm(this.form.id ? 'Änderungen an diesem Eintrag verwerfen?' : 'Diesen neuen Eintrag verwerfen? Fotos und Text gehen verloren.')) return;
      this.formAktiv = false;
      await this.entwurfLoeschen();
      this.leereFormFotos();
      this.gehe('#/p/' + this.aktuell.id);
    },
    async fotosHinzufuegen(ev) {
      const dateien = [...(ev.target.files || [])];
      ev.target.value = '';
      if (!dateien.length) return;
      const frei = MAX_FOTOS - this.form.fotos.length;
      if (frei <= 0) { this.toast(`Maximal ${MAX_FOTOS} Fotos pro Eintrag.`); return; }
      if (dateien.length > frei) this.toast(`Nur ${frei} weitere(s) Foto(s) möglich – Rest ignoriert.`);
      const bisher = this.form.id ? (this.eintraege.find(e => e.id === this.form.id) || {}).fotoAnzahl || 0 : 0;
      if (this.fotoSumme - bisher + this.form.fotos.length + 1 > GRENZE_MAX_FOTOS) {
        this.toast('Das Protokoll hat die Höchstzahl an Fotos erreicht. Bitte ein neues Protokoll erstellen.'); return;
      }
      this.fotoLaedt = true;
      try {
        for (const d of dateien.slice(0, frei)) {
          const blob = await bildVerkleinern(d);
          const url = URL.createObjectURL(blob);
          blobSpeicher.set(url, blob);
          this.form.fotos.push({ url });
          clearTimeout(this.entwurfTimer);
          await this.entwurfSichern(); // jedes Foto sofort sichern
        }
      } catch (e) {
        this.toast(e.message);
      } finally {
        this.fotoLaedt = false;
      }
    },
    fotoEntfernen(i) {
      const [f] = this.form.fotos.splice(i, 1);
      if (f) { URL.revokeObjectURL(f.url); blobSpeicher.delete(f.url); }
    },
    fotoNachVorne(i) {
      if (i <= 0) return;
      const f = this.form.fotos;
      [f[i - 1], f[i]] = [f[i], f[i - 1]];
    },
    /* Schreibt das Formular in die Datenbank. automatisch=true: beim Verlassen, leerer Titel erlaubt */
    async formSpeichernIntern(automatisch) {
      const f = this.form;
      const titel = (f.titel || '').trim() || (automatisch ? '(ohne Titel)' : '');
      const fotos = f.fotos.map(x => blobSpeicher.get(x.url)).filter(Boolean);
      const vorschauen = await vorschauenErstellen(fotos);
      const daten = {
        titel,
        ort: (f.ort || '').trim(),
        beschreibung: (f.beschreibung || '').trim(),
        status: f.status === 'erledigt' ? 'erledigt' : 'offen',
        prioritaet: PRIORITAETEN.includes(f.prioritaet) ? f.prioritaet : '',
        gewerk: GEWERKE.includes(f.gewerk) ? f.gewerk : '',
        massnahme: MASSNAHMEN.includes(f.massnahme) ? f.massnahme : '',
        ergaenztAm: f.ergaenztAm || '',   // Tag JJJJ-MM-TT oder leer
        nr: Number(f.nr) || 1,
        vorsatz: f.vorsatz || '',
        fotos, vorschauen,
        geaendert: new Date().toISOString()
      };
      if (f.id) {
        const alt = await db.eintraege.get(f.id);
        if (alt) {
          if (daten.status === 'erledigt' && alt.status !== 'erledigt') daten.erledigtAm = new Date().toISOString();
          if (daten.status !== 'erledigt') daten.erledigtAm = null;
          await db.eintraege.update(f.id, daten);
          return f.id;
        }
      }
      const vorhandene = await db.eintraege.where('protokollId').equals(f.protokollId).toArray();
      const maxSort = vorhandene.reduce((m, e) => Math.max(m, e.sort || 0), 0);
      return db.eintraege.add({
        ...daten,
        uid: neueUid(),
        protokollId: f.protokollId,
        datum: f.datum || new Date().toISOString(),
        erledigtAm: daten.status === 'erledigt' ? new Date().toISOString() : null,
        sort: maxSort + 1
      });
    },
    async eintragSpeichern() {
      if (this.speichert || this.fotoLaedt) return;
      if (!(this.form.titel || '').trim()) { this.toast('Bitte einen Titel eingeben.'); return; }
      if (!this.form.id && this.aktuell.nrVorsatz) {
        const { nrn, max } = await this.nrImVerbund(this.aktuell, this.form.vorsatz || '');
        if (nrn.includes(Number(this.form.nr) || 1)) {
          this.toast(`Nr. ${punktNr(this.form, this.aktuell)} ist schon vergeben. Nächste freie Nummer: ${punktNr({ ...this.form, nr: max + 1 }, this.aktuell)}`); return;
        }
      }
      this.speichert = true;
      this.formAktiv = false; // verhindert doppeltes Speichern, falls währenddessen „Zurück“ getippt wird
      try {
        await this.formSpeichernIntern(false);
        await this.entwurfLoeschen();
        this.leereFormFotos();
        this.form = { fotos: [] };
        this.toast('Gespeichert.');
        this.gehe('#/p/' + this.aktuell.id);
      } catch (e) {
        console.error(e);
        this.formAktiv = true;
        this.toast('Speichern fehlgeschlagen: ' + e.message);
      } finally {
        this.speichert = false;
      }
    },
    async eintragLoeschen() {
      if (!this.form.id) return;
      if (!confirm(`Eintrag Nr. ${punktNr(this.form, this.aktuell)} „${this.form.titel}“ löschen?`)) return;
      this.formAktiv = false;
      await this.entwurfLoeschen();
      await this.nrMerken(this.aktuell);
      await db.eintraege.delete(this.form.id);
      this.leereFormFotos();
      this.form = { fotos: [] };
      this.toast('Eintrag gelöscht.');
      this.gehe('#/p/' + this.aktuell.id);
    },
    async statusUmschalten(e) {
      const neu = e.status === 'erledigt' ? 'offen' : 'erledigt';
      const erledigtAm = neu === 'erledigt' ? new Date().toISOString() : null;
      await db.eintraege.update(e.id, { status: neu, erledigtAm, geaendert: new Date().toISOString() });
      e.status = neu; e.erledigtAm = erledigtAm;
    },
    async verschieben(e, richtung) {
      const l = this.sichtbareEintraege;
      const i = l.findIndex(x => x.id === e.id);
      const j = i + richtung;
      if (j < 0 || j >= l.length) return;
      // Sortierwerte normalisieren, dann tauschen
      const alle = [...this.eintraege].sort((a, b) => a.sort - b.sort || nrVergleich(a, b));
      alle.forEach((x, k) => { x.sort = k + 1; });
      const a = l[i], b = l[j];
      [a.sort, b.sort] = [b.sort, a.sort];
      await db.transaction('rw', db.eintraege, async () => {
        for (const x of alle) await db.eintraege.update(x.id, { sort: x.sort });
      });
    },
    async neuNummerieren() {
      if (this.aktuell.nrVorsatz) return; // Nummern aus einem fremden Protokoll bleiben unverändert
      if (!confirm('Alle Einträge in der aktuell angezeigten Reihenfolge neu durchnummerieren (1, 2, 3 …)?\n\nGefilterte (ausgeblendete) Einträge werden hinten angehängt.')) return;
      const sichtbar = this.sichtbareEintraege;
      const rest = this.eintraege.filter(e => !sichtbar.includes(e)).sort((a, b) => nrVergleich(a, b));
      const reihenfolge = [...sichtbar, ...rest];
      await db.transaction('rw', db.eintraege, async () => {
        for (let k = 0; k < reihenfolge.length; k++) await db.eintraege.update(reihenfolge[k].id, { nr: k + 1, sort: k + 1 });
      });
      reihenfolge.forEach((e, k) => { e.nr = k + 1; e.sort = k + 1; });
      this.sortierung = 'manuell'; this.sortierungMerken();
      this.toast('Neu nummeriert.');
    },

    /* ---------- Bericht ---------- */
    get istIosApp() {
      const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const standalone = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
      return ios && standalone;
    },
    get filterText() {
      const t = [];
      if (this.filter === 'offen') t.push('nur offene Punkte');
      if (this.filter === 'erledigt') t.push('nur erledigte Punkte');
      if (this.filter === 'sicherheit') t.push('nur sicherheitsrelevante Punkte');
      if (this.filter === 'ergaenzt') t.push('nur neu ergänzte Mängel');
      if (this.filterGewerk) t.push('Handwerker: ' + this.filterGewerk);
      return t.join(', ');
    },

    /* ---------- Export: gemeinsame Bereitstellung ---------- */
    dateiBereitstellen(blob, name, info) {
      fertigeDatei = new File([blob], name, { type: blob.type });
      const mb = fertigeDatei.size / 1024 / 1024;
      this.datei = { name, info, groesse: mb < 0.1 ? Math.max(1, Math.round(fertigeDatei.size / 1024)) + ' KB' : mb.toFixed(1).replace('.', ',') + ' MB' };
    },
    dateiSchliessen() { this.datei = null; fertigeDatei = null; },
    async exportStarten(art, nurAktuelles) {
      if (this.arbeitet) return;
      this.dateiSchliessen();
      this.arbeitet = art === 'pdf' ? 'PDF wird erstellt …' : art === 'excel' ? 'Excel-Datei wird erstellt …' : 'Sicherung wird erstellt …';
      try {
        const zusatzName = nurAktuelles && this.aktuell ? dateinameSicher(this.aktuell.titel) + '-' : '';
        if (art === 'pdf') {
          const reihenfolge = this.sichtbareEintraege.map(e => e.id);
          const eintraege = await this.eintraegeMitFotos(this.aktuell.id, reihenfolge);
          const blob = await protokollAlsPdf(this.aktuell, eintraege, this.filterText);
          this.dateiBereitstellen(blob, `protokoll-${zusatzName}${heuteISO()}.pdf`, `${eintraege.length} Punkte, ${eintraege.reduce((s, e) => s + e.fotos.length, 0)} Fotos`);
        } else {
          let protokolle = await db.protokolle.toArray();
          if (nurAktuelles) protokolle = protokolle.filter(p => p.id === this.aktuell.id);
          else {
            let fotosGesamt = 0;
            await db.eintraege.each(e => { fotosGesamt += (e.fotos || []).length; });
            if (fotosGesamt > GRENZE_MAX_FOTOS && !confirm(`Alle Protokolle zusammen enthalten ${fotosGesamt} Fotos. Eine so große Datei kann das iPhone überlasten.\n\nEmpfehlung: Abbrechen und die Protokolle einzeln exportieren (im Protokoll unter „Weitere Funktionen“).\n\nTrotzdem alles in eine Datei exportieren?`)) return;
          }
          protokolle.sort((a, b) => (a.datum || '').localeCompare(b.datum || '') || a.id - b.id);
          const liste = [];
          for (const p of protokolle) {
            const reihenfolge = nurAktuelles ? this.sortiert(this.eintraege).map(e => e.id) : null;
            liste.push({ p, eintraege: await this.eintraegeMitFotos(p.id, reihenfolge) });
          }
          const fotoAnzahl = liste.reduce((s, x) => s + x.eintraege.reduce((t, e) => t + e.fotos.length, 0), 0);
          const info = `${liste.length} Protokoll(e), ${liste.reduce((s, x) => s + x.eintraege.length, 0)} Punkte, ${fotoAnzahl} Fotos`;
          if (art === 'excel') {
            const blob = await protokolleAlsExcel(liste);
            this.dateiBereitstellen(blob, (nurAktuelles ? `protokoll-${zusatzName}` : 'protokolle-') + heuteISO() + '.xlsx', info);
          } else {
            const blob = await this.alsJson(liste, nurAktuelles ? [] : (await db.ordner.toArray()).map(o => o.name));
            this.dateiBereitstellen(blob, (nurAktuelles ? `sicherung-${zusatzName}` : 'baustellen-protokoll-sicherung-') + heuteISO() + '.json', info);
          }
        }
      } catch (e) {
        console.error(e);
        this.toast('Export fehlgeschlagen: ' + e.message);
      } finally {
        this.arbeitet = '';
      }
    },
    /* Einträge inkl. Foto-Blobs, optional in vorgegebener Reihenfolge (nur diese IDs) */
    async eintraegeMitFotos(protokollId, reihenfolge) {
      const alle = await db.eintraege.where('protokollId').equals(protokollId).toArray();
      if (reihenfolge) {
        const nachId = new Map(alle.map(e => [e.id, e]));
        return reihenfolge.map(id => nachId.get(id)).filter(Boolean).map(e => ({ ...e, fotos: e.fotos || [] }));
      }
      return alle.sort((a, b) => (a.sort || 0) - (b.sort || 0) || nrVergleich(a, b)).map(e => ({ ...e, fotos: e.fotos || [] }));
    },
    async alsJson(liste, ordner = []) {
      const aus = [];
      for (const { p, eintraege } of liste) {
        const eaus = [];
        for (const e of eintraege) {
          const fotos = [];
          for (const b of e.fotos) fotos.push(await blobZuDataUrl(b));
          const { id, protokollId, vorschauen, ...rest } = e;
          eaus.push({ ...rest, fotos });
        }
        const { id, anzahl, offen, ...prest } = p;
        aus.push({ ...prest, eintraege: eaus });
      }
      const daten = { app: APP_KENNUNG, version: EXPORT_VERSION, exportiert: new Date().toISOString(), ordner, protokolle: aus };
      return new Blob([JSON.stringify(daten)], { type: 'application/json' });
    },
    get kannTeilen() {
      try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 't.pdf', { type: 'application/pdf' })] })); }
      catch (e) { return false; }
    },
    async dateiTeilen() {
      if (!fertigeDatei) return;
      try {
        await navigator.share({ files: [fertigeDatei], title: fertigeDatei.name });
      } catch (e) {
        if (e.name !== 'AbortError') { this.toast('Teilen nicht möglich – Datei wird heruntergeladen.'); this.dateiHerunterladen(); }
      }
    },
    dateiHerunterladen() {
      if (!fertigeDatei) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(fertigeDatei);
      a.download = fertigeDatei.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    },

    /* ---------- Import (Excel oder JSON-Sicherung) ---------- */
    async dateiImportieren(ev) {
      const datei = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (!datei) return;
      this.arbeitet = 'Datei wird gelesen …';
      try {
        const puffer = await datei.arrayBuffer();
        const kopf = new Uint8Array(puffer.slice(0, 4));
        const istZip = kopf[0] === 0x50 && kopf[1] === 0x4b; // "PK" = xlsx
        let protokolle, ordner = [];
        if (istZip) {
          protokolle = await excelLesen(puffer);
          if (!protokolle.length) throw new Error('In der Excel-Datei wurde keine Tabelle mit den Spalten „Nr.“ und „Titel“ gefunden.');
        } else if (/\.pdf$/i.test(datei.name) || (kopf[0] === 0x25 && kopf[1] === 0x50)) {
          throw new Error('PDF-Dateien können nicht eingelesen werden. Bitte die Excel-Datei (.xlsx) verwenden.');
        } else {
          let daten;
          try { daten = JSON.parse(new TextDecoder().decode(puffer)); }
          catch (e) { throw new Error('Die Datei ist weder eine Excel-Datei noch eine Sicherung dieser App.'); }
          if (!daten || daten.app !== APP_KENNUNG || !Array.isArray(daten.protokolle)) throw new Error('Die Datei ist keine Sicherung dieser App.');
          if (daten.version > EXPORT_VERSION) throw new Error('Die Sicherung stammt aus einer neueren App-Version.');
          if (Array.isArray(daten.ordner)) ordner = daten.ordner.filter(o => typeof o === 'string' && o.trim());
          protokolle = daten.protokolle.map(p => ({
            ...p,
            eintraege: (p.eintraege || []).map(e => ({ ...e, fotos: (e.fotos || []).slice(0, MAX_FOTOS).map(dataUrlZuBlob) }))
          }));
        }
        this.arbeitet = '';
        await this.protokolleUebernehmen(protokolle, ordner);
      } catch (e) {
        console.error(e);
        this.toast(e.message);
      } finally {
        this.arbeitet = '';
      }
    },
    async protokolleUebernehmen(protokolle, ordner = []) {
      let ersetzt = 0;
      for (const p of protokolle) {
        if (p.uid && await db.protokolle.where('uid').equals(p.uid).count()) ersetzt++;
      }
      const neu = protokolle.length - ersetzt;
      const punkte = protokolle.reduce((s, p) => s + p.eintraege.length, 0);
      const fotos = protokolle.reduce((s, p) => s + p.eintraege.reduce((t, e) => t + e.fotos.length, 0), 0);
      const frage = `${protokolle.length} Protokoll(e) mit ${punkte} Punkten und ${fotos} Fotos importieren?\n\n` +
        `• ${neu} neu\n• ${ersetzt} vorhanden – werden durch den Stand aus der Datei ersetzt\n\nAndere Protokolle bleiben unverändert.`;
      if (!confirm(frage)) return;

      const vorbereitet = protokolle.map(p => ({
        ...p,
        uid: p.uid || neueUid(),
        eintraege: p.eintraege.map((e, k) => ({
          ...e,
          uid: e.uid || neueUid(),
          sort: e.sort || k + 1,
          status: e.status === 'erledigt' ? 'erledigt' : 'offen',
          fotos: e.fotos.slice(0, MAX_FOTOS)
        }))
      }));
      await db.transaction('rw', db.protokolle, db.eintraege, db.ordner, async () => {
        const namen = [...(await db.ordner.toArray()).map(o => o.name), ...(await db.protokolle.toArray()).map(p => p.ordner).filter(Boolean)];
        const ordnerName = async roh => { // vorhandenen Ordner gleichen Namens verwenden, sonst anlegen
          const name = String(roh || '').trim();
          if (!name) return '';
          const da = namen.find(n => gleicherName(n, name)) || name;
          namen.push(da);
          await db.ordner.put({ name: da });
          return da;
        };
        for (const o of ordner) await ordnerName(o);
        for (const p of vorbereitet) {
          const vorhanden = await db.protokolle.where('uid').equals(p.uid).first();
          if (vorhanden) {
            await db.eintraege.where('protokollId').equals(vorhanden.id).delete();
            await db.protokolle.delete(vorhanden.id);
          }
          const { eintraege, id, anzahl, offen, ...pdaten } = p;
          pdaten.ordner = await ordnerName(pdaten.ordner);
          if (vorhanden) {
            // Ältere Dateien und Excel kennen Ordner oder vergebene Höchstnummern nicht: Stand der App behalten
            if (!pdaten.ordner) pdaten.ordner = vorhanden.ordner || '';
            if (pdaten.nrVorsatz && pdaten.nrVorsatz === vorhanden.nrVorsatz) {
              if (pdaten.nrVorsatzNeu === undefined && vorhanden.nrVorsatzNeu !== undefined) pdaten.nrVorsatzNeu = vorhanden.nrVorsatzNeu;
              pdaten.nrMax = Math.max(pdaten.nrMax || 0, vorhanden.nrMax || 0);
              if (pdaten.nrVorsatzNeu === vorhanden.nrVorsatzNeu) pdaten.nrMaxNeu = Math.max(pdaten.nrMaxNeu || 0, vorhanden.nrMaxNeu || 0);
            }
          }
          if (!pdaten.erstellt) pdaten.erstellt = new Date().toISOString();
          const pid = await db.protokolle.add(pdaten);
          for (const e of eintraege) {
            const { id: _eid, protokollId: _p, ...edaten } = e;
            if (await db.eintraege.where('uid').equals(edaten.uid).count()) edaten.uid = neueUid();
            await db.eintraege.add({ ...edaten, protokollId: pid });
          }
        }
      });
      this.toast(`Import abgeschlossen: ${vorbereitet.length} Protokoll(e).`);
      if (location.hash === '#/' || location.hash === '') await this.ladeProtokolle();
      else this.gehe('#/');
    },

    /* ---------- Anzeige-Helfer ---------- */
    datumDE, datumZeitDE, punktNr, vorsatzNormal, ordnerLink
  }));
});

/* ---------- Service Worker ---------- */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(e => console.warn('Service Worker nicht registriert:', e));
  });
}
