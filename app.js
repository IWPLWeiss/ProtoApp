/* Baustellen-Protokoll – reine Browser-App, Daten lokal in IndexedDB (Dexie) */
'use strict';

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

/* Nicht-reaktiver Speicher: Blobs dürfen nicht in Alpine-Proxys landen */
const blobSpeicher = new Map();   // objectURL -> Blob
let fertigeDatei = null;          // zuletzt erstellte Export-Datei (File)

/* ---------- Alpine-Komponente ---------- */
document.addEventListener('alpine:init', () => {
  Alpine.data('app', () => ({
    ansicht: 'liste',
    laedt: true,
    protokolle: [],
    aktuell: null,
    eintraege: [],
    fotoUrls: {},            // eintragId -> [objectURL]
    sortierung: localStorage.getItem('bp-sortierung') || 'manuell',
    filter: 'alle',
    pform: {},
    form: { fotos: [] },
    fotoLaedt: false,
    speichert: false,
    meldung: '',
    meldungTimer: null,
    datei: null,              // { name, groesse, info } der fertigen Export-Datei
    arbeitet: '',             // Text während Export/Import läuft
    MAX_FOTOS,

    async init() {
      if (navigator.storage && navigator.storage.persist) {
        try { await navigator.storage.persist(); } catch (e) { /* egal */ }
      }
      window.addEventListener('hashchange', () => this.route());
      await this.route();
      this.laedt = false;
    },

    /* ---------- Navigation ---------- */
    gehe(hash) { location.hash = hash; },
    zurueck() {
      if (['eintrag', 'bericht', 'protokollForm'].includes(this.ansicht) && this.aktuell) this.gehe('#/p/' + this.aktuell.id);
      else this.gehe('#/');
    },
    async route() {
      const teile = (location.hash.replace(/^#\/?/, '') || '').split('/').filter(Boolean);
      window.scrollTo(0, 0);
      try {
        if (teile.length === 0) { await this.ladeProtokolle(); this.ansicht = 'liste'; return; }
        if (teile[0] === 'neu') { this.neuesProtokollForm(); return; }
        if (teile[0] === 'sicherung') { this.ansicht = 'sicherung'; return; }
        if (teile[0] === 'p') {
          const pid = Number(teile[1]);
          const p = await db.protokolle.get(pid);
          if (!p) { this.toast('Protokoll nicht gefunden.'); this.gehe('#/'); return; }
          this.aktuell = p;
          if (teile[2] === 'bearbeiten') { this.pform = { ...p }; this.ansicht = 'protokollForm'; return; }
          await this.ladeEintraege();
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
    },
    neuesProtokollForm() {
      this.aktuell = null;
      this.pform = { titel: '', datum: heuteISO(), ort: '' };
      this.ansicht = 'protokollForm';
    },
    async protokollSpeichern() {
      const titel = (this.pform.titel || '').trim();
      if (!titel) { this.toast('Bitte einen Titel eingeben.'); return; }
      const daten = { titel, datum: this.pform.datum || heuteISO(), ort: (this.pform.ort || '').trim() };
      if (this.pform.id) {
        await db.protokolle.update(this.pform.id, { ...daten, geaendert: new Date().toISOString() });
        this.gehe('#/p/' + this.pform.id);
      } else {
        const id = await db.protokolle.add({ ...daten, uid: neueUid(), erstellt: new Date().toISOString() });
        this.gehe('#/p/' + id);
      }
    },
    async protokollLoeschen() {
      const p = this.aktuell;
      if (!p) return;
      if (!confirm(`Protokoll „${p.titel}“ mit allen Einträgen und Fotos löschen?\n\nDas kann nicht rückgängig gemacht werden.`)) return;
      await db.transaction('rw', db.protokolle, db.eintraege, async () => {
        await db.eintraege.where('protokollId').equals(p.id).delete();
        await db.protokolle.delete(p.id);
      });
      this.toast('Protokoll gelöscht.');
      this.gehe('#/');
    },

    /* ---------- Einträge ---------- */
    async ladeEintraege() {
      Object.values(this.fotoUrls).flat().forEach(u => URL.revokeObjectURL(u));
      const liste = await db.eintraege.where('protokollId').equals(this.aktuell.id).toArray();
      const urls = {};
      for (const e of liste) {
        urls[e.id] = (e.fotos || []).map(b => URL.createObjectURL(b));
        delete e.fotos; // Blobs nicht in den reaktiven Zustand
      }
      this.fotoUrls = urls;
      this.eintraege = liste;
    },
    sortiert(liste) {
      const l = [...liste];
      const s = this.sortierung;
      if (s === 'manuell') l.sort((a, b) => a.sort - b.sort || a.nr - b.nr);
      else if (s === 'nr') l.sort((a, b) => a.nr - b.nr);
      else if (s === 'status') l.sort((a, b) => (a.status === 'erledigt') - (b.status === 'erledigt') || a.nr - b.nr);
      else if (s === 'neueste') l.sort((a, b) => (b.datum || '').localeCompare(a.datum || '') || b.nr - a.nr);
      else if (s === 'ort') l.sort((a, b) => (a.ort || '').localeCompare(b.ort || '', 'de') || a.nr - b.nr);
      return l;
    },
    get sichtbareEintraege() {
      let l = this.eintraege;
      if (this.filter === 'offen') l = l.filter(e => e.status !== 'erledigt');
      if (this.filter === 'erledigt') l = l.filter(e => e.status === 'erledigt');
      return this.sortiert(l);
    },
    get anzahlOffen() { return this.eintraege.filter(e => e.status !== 'erledigt').length; },
    get bekannteOrte() { return [...new Set(this.eintraege.map(e => e.ort).filter(Boolean))].sort(); },
    sortierungMerken() { localStorage.setItem('bp-sortierung', this.sortierung); },

    leereFormFotos() {
      for (const f of this.form.fotos || []) { URL.revokeObjectURL(f.url); blobSpeicher.delete(f.url); }
    },
    async neuerEintragForm() {
      this.leereFormFotos();
      const nr = this.eintraege.reduce((m, e) => Math.max(m, e.nr || 0), 0) + 1;
      this.form = { id: null, nr, titel: '', ort: '', beschreibung: '', status: 'offen', datum: new Date().toISOString(), fotos: [] };
      this.ansicht = 'eintrag';
    },
    async eintragBearbeitenForm(id) {
      const e = await db.eintraege.get(id);
      if (!e || e.protokollId !== this.aktuell.id) { this.toast('Eintrag nicht gefunden.'); this.gehe('#/p/' + this.aktuell.id); return; }
      this.leereFormFotos();
      const fotos = (e.fotos || []).map(b => { const url = URL.createObjectURL(b); blobSpeicher.set(url, b); return { url }; });
      this.form = { ...e, fotos };
      this.ansicht = 'eintrag';
    },
    async fotosHinzufuegen(ev) {
      const dateien = [...(ev.target.files || [])];
      ev.target.value = '';
      if (!dateien.length) return;
      const frei = MAX_FOTOS - this.form.fotos.length;
      if (frei <= 0) { this.toast(`Maximal ${MAX_FOTOS} Fotos pro Eintrag.`); return; }
      if (dateien.length > frei) this.toast(`Nur ${frei} weitere(s) Foto(s) möglich – Rest ignoriert.`);
      this.fotoLaedt = true;
      try {
        for (const d of dateien.slice(0, frei)) {
          const blob = await bildVerkleinern(d);
          const url = URL.createObjectURL(blob);
          blobSpeicher.set(url, blob);
          this.form.fotos.push({ url });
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
    async eintragSpeichern() {
      if (this.speichert || this.fotoLaedt) return;
      const titel = (this.form.titel || '').trim();
      if (!titel) { this.toast('Bitte einen Titel eingeben.'); return; }
      this.speichert = true;
      try {
        const fotos = this.form.fotos.map(f => blobSpeicher.get(f.url)).filter(Boolean);
        const daten = {
          titel,
          ort: (this.form.ort || '').trim(),
          beschreibung: (this.form.beschreibung || '').trim(),
          status: this.form.status === 'erledigt' ? 'erledigt' : 'offen',
          nr: Number(this.form.nr) || 1,
          fotos,
          geaendert: new Date().toISOString()
        };
        if (this.form.id) {
          const alt = await db.eintraege.get(this.form.id);
          if (daten.status === 'erledigt' && alt.status !== 'erledigt') daten.erledigtAm = new Date().toISOString();
          if (daten.status !== 'erledigt') daten.erledigtAm = null;
          await db.eintraege.update(this.form.id, daten);
        } else {
          const maxSort = this.eintraege.reduce((m, e) => Math.max(m, e.sort || 0), 0);
          await db.eintraege.add({
            ...daten,
            uid: neueUid(),
            protokollId: this.aktuell.id,
            datum: new Date().toISOString(),
            erledigtAm: daten.status === 'erledigt' ? new Date().toISOString() : null,
            sort: maxSort + 1
          });
        }
        this.leereFormFotos();
        this.form = { fotos: [] };
        this.toast('Gespeichert.');
        this.gehe('#/p/' + this.aktuell.id);
      } catch (e) {
        console.error(e);
        this.toast('Speichern fehlgeschlagen: ' + e.message);
      } finally {
        this.speichert = false;
      }
    },
    async eintragLoeschen() {
      if (!this.form.id) return;
      if (!confirm(`Eintrag Nr. ${this.form.nr} „${this.form.titel}“ löschen?`)) return;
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
      const alle = [...this.eintraege].sort((a, b) => a.sort - b.sort || a.nr - b.nr);
      alle.forEach((x, k) => { x.sort = k + 1; });
      const a = l[i], b = l[j];
      [a.sort, b.sort] = [b.sort, a.sort];
      await db.transaction('rw', db.eintraege, async () => {
        for (const x of alle) await db.eintraege.update(x.id, { sort: x.sort });
      });
    },
    async neuNummerieren() {
      if (!confirm('Alle Einträge in der aktuell angezeigten Reihenfolge neu durchnummerieren (1, 2, 3 …)?\n\nGefilterte (ausgeblendete) Einträge werden hinten angehängt.')) return;
      const sichtbar = this.sichtbareEintraege;
      const rest = this.eintraege.filter(e => !sichtbar.includes(e)).sort((a, b) => a.nr - b.nr);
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
    drucken() {
      // In der iPhone-App vom Home-Bildschirm sperrt iOS window.print(): stattdessen PDF erzeugen und über das Teilen-Menü drucken
      if (this.istIosApp) { this.exportStarten('pdf', true); return; }
      // Direkt im Klick aufrufen (ohne await): Firefox und Safari erlauben den Druckdialog
      // nur zuverlässig, solange die Nutzer-Aktion noch "frisch" ist.
      if (typeof window.print !== 'function') { this.toast('Drucken wird hier nicht unterstützt – bitte „PDF erstellen“ verwenden.'); return; }
      try {
        window.print();
      } catch (e) {
        console.error(e);
        this.toast('Drucken nicht möglich – bitte „PDF erstellen“ verwenden.');
      }
    },
    get filterText() {
      return this.filter === 'offen' ? 'nur offene Punkte' : this.filter === 'erledigt' ? 'nur erledigte Punkte' : '';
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
            const blob = await this.alsJson(liste);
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
      return alle.sort((a, b) => (a.sort || 0) - (b.sort || 0) || a.nr - b.nr).map(e => ({ ...e, fotos: e.fotos || [] }));
    },
    async alsJson(liste) {
      const aus = [];
      for (const { p, eintraege } of liste) {
        const eaus = [];
        for (const e of eintraege) {
          const fotos = [];
          for (const b of e.fotos) fotos.push(await blobZuDataUrl(b));
          const { id, protokollId, ...rest } = e;
          eaus.push({ ...rest, fotos });
        }
        const { id, anzahl, offen, ...prest } = p;
        aus.push({ ...prest, eintraege: eaus });
      }
      const daten = { app: APP_KENNUNG, version: EXPORT_VERSION, exportiert: new Date().toISOString(), protokolle: aus };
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
        let protokolle;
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
          protokolle = daten.protokolle.map(p => ({
            ...p,
            eintraege: (p.eintraege || []).map(e => ({ ...e, fotos: (e.fotos || []).slice(0, MAX_FOTOS).map(dataUrlZuBlob) }))
          }));
        }
        this.arbeitet = '';
        await this.protokolleUebernehmen(protokolle);
      } catch (e) {
        console.error(e);
        this.toast(e.message);
      } finally {
        this.arbeitet = '';
      }
    },
    async protokolleUebernehmen(protokolle) {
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
      await db.transaction('rw', db.protokolle, db.eintraege, async () => {
        for (const p of vorbereitet) {
          const vorhanden = await db.protokolle.where('uid').equals(p.uid).first();
          if (vorhanden) {
            await db.eintraege.where('protokollId').equals(vorhanden.id).delete();
            await db.protokolle.delete(vorhanden.id);
          }
          const { eintraege, id, anzahl, offen, ...pdaten } = p;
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
    datumDE, datumZeitDE
  }));
});

/* ---------- Service Worker ---------- */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(e => console.warn('Service Worker nicht registriert:', e));
  });
}
