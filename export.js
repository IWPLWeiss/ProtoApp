/* Baustellen-Protokoll – PDF- und Excel-Export/Import.
   Die großen Bibliotheken (jsPDF, ExcelJS) werden erst beim ersten Gebrauch geladen. */
'use strict';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/* Auswahllisten für Einträge (gelten in App, PDF und Excel) */
const PRIORITAETEN = ['sicherheitsrelevant', 'technisch notwendig', 'kosmetisch'];
const GEWERKE = ['Elektriker', 'Sanitär/Heizung', 'Maler/Gipser', 'Natursteinleger', 'Parkettleger', 'Glaser', 'Türen', 'Flaschner', 'Abdichtung/Dachdecker', 'Sonstige'];
const MASSNAHMEN = ['Rückbau', 'Reparatur', 'Fertigstellen'];

function ausListe(wert, liste, ersatz) {
  const t = String(wert || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!t) return '';
  const treffer = liste.find(x => x.toLowerCase() === t) || liste.find(x => x.toLowerCase().startsWith(t) || t.startsWith(x.toLowerCase().split(/[\s/]/)[0]));
  return treffer || ersatz || '';
}

/* Vorsatz für die Nummern eines Protokolls, z. B. „2.“ für 2.1, 2.2 … wie im Protokoll eines Sachverständigen.
   Gespeichert bleibt nr eine Zahl (Sortierung: 2.9 vor 2.10), der Vorsatz gilt für das ganze Protokoll. */
function vorsatzNormal(v) {
  const t = String(v || '').trim();
  return /[\p{L}\d]$/u.test(t) ? t + '.' : t;
}
/* Angezeigte Nummer eines Eintrags. Neu aufgenommene Punkte können eine eigene Reihe haben (e.vorsatz, z. B. „3.“ oder „N.“),
   sonst gilt der Vorsatz des Protokolls. */
function punktNr(e, p) { return (e.vorsatz || (p && p.nrVorsatz) || '') + e.nr; }
/* Reihenfolge nach Nummer: erst die Originalpunkte, dann die neue Reihe */
function nrVergleich(a, b) { return (a.vorsatz ? 1 : 0) - (b.vorsatz ? 1 : 0) || (a.vorsatz || '').localeCompare(b.vorsatz || '', 'de') || a.nr - b.nr; }

const geladeneSkripte = {};
function ladeSkript(src) {
  if (!geladeneSkripte[src]) {
    geladeneSkripte[src] = new Promise((ok, fehler) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = ok;
      s.onerror = () => { delete geladeneSkripte[src]; fehler(new Error('Bibliothek konnte nicht geladen werden: ' + src)); };
      document.head.appendChild(s);
    });
  }
  return geladeneSkripte[src];
}

async function bildMasse(blob) {
  if (window.createImageBitmap) {
    const bm = await createImageBitmap(blob);
    const r = { w: bm.width, h: bm.height };
    bm.close && bm.close();
    return r;
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((ok, f) => { const i = new Image(); i.onload = () => ok(i); i.onerror = f; i.src = url; });
    return { w: img.naturalWidth, h: img.naturalHeight };
  } finally { URL.revokeObjectURL(url); }
}

/* Foto für PDF/Excel verkleinern (kleinere Datei, weniger Speicher auf dem iPhone) */
async function pdfBild(blob, maxKante = 1000, qualitaet = 0.72) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((ok, f) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => f(new Error('Foto nicht lesbar')); i.src = url; });
    const faktor = Math.min(1, maxKante / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * faktor), h = Math.round(img.naturalHeight * faktor);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', qualitaet));
    c.width = c.height = 0;
    return { data: new Uint8Array(await b.arrayBuffer()), w, h };
  } finally { URL.revokeObjectURL(url); }
}

function einpassen(w, h, maxW, maxH) {
  const f = Math.min(maxW / w, maxH / h);
  return { w: w * f, h: h * f };
}

/* ================= PDF ================= */
/* p: Protokoll, eintraege: [{...eintrag, fotos: [Blob]}] in der gewünschten Reihenfolge */
async function protokollAlsPdf(p, eintraege, zusatz) {
  await ladeSkript('vendor/jspdf.umd.min.js');
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const RAND = 15, BREITE = 210 - 2 * RAND, UNTEN = 297 - 18;
  const FOTO_B = 78, ABSTAND = 6;
  const GRAU = [90, 90, 90], ROT = [179, 38, 30], GRUEN = [30, 122, 52];
  let y = RAND;

  // Kopf
  doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.setTextColor(0);
  const titelZeilen = doc.splitTextToSize(p.titel || 'Protokoll', BREITE);
  doc.text(titelZeilen, RAND, y + 6);
  y += 6 + titelZeilen.length * 7;
  const offen = eintraege.filter(e => e.status !== 'erledigt').length;
  const kopf = [
    ['Datum', datumDE(p.datum)],
    ['Ort / Projekt', p.ort || ''],
    ['Punkte', `${eintraege.length} (davon ${offen} offen)${zusatz ? ' – ' + zusatz : ''}`],
    ['Stand', datumZeitDE(new Date().toISOString())]
  ].filter(z => z[1]);
  doc.setFontSize(9.5);
  for (const [k, v] of kopf) {
    doc.setFont('helvetica', 'bold'); doc.text(k, RAND, y);
    doc.setFont('helvetica', 'normal'); doc.text(doc.splitTextToSize(v, BREITE - 30)[0], RAND + 30, y);
    y += 5;
  }
  doc.setLineWidth(0.5); doc.setDrawColor(0);
  doc.line(RAND, y, 210 - RAND, y);
  y += 6;

  if (!eintraege.length) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
    doc.text('Keine Einträge.', RAND, y + 4);
  }

  for (const e of eintraege) {
    const fotos = [];
    for (const b of (e.fotos || []).slice(0, 3)) fotos.push(await pdfBild(b));

    // Fotos anordnen: erstes groß, weitere klein nebeneinander darunter
    const plaetze = [];
    let fotoH = 0;
    if (fotos.length) {
      const g = einpassen(fotos[0].w, fotos[0].h, FOTO_B, 62);
      plaetze.push({ ...g, dx: 0, dy: 0 });
      fotoH = g.h;
      if (fotos.length > 1) {
        const kb = (FOTO_B - 2) / 2;
        let dx = 0, maxH = 0;
        for (const f of fotos.slice(1)) {
          const k = einpassen(f.w, f.h, kb, 32);
          plaetze.push({ ...k, dx, dy: fotoH + 2 });
          dx += kb + 2; maxH = Math.max(maxH, k.h);
        }
        fotoH += 2 + maxH;
      }
    }

    const tx = fotos.length ? RAND + FOTO_B + ABSTAND : RAND;
    const tb = 210 - RAND - tx;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5);
    const tZeilen = doc.splitTextToSize(`${e.nrAnzeige || punktNr(e, p) + (p.nrVorsatz ? '' : '.')} ${e.titel || ''}`, tb);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
    const meta = [e.protokollTitel ? 'Protokoll: ' + e.protokollTitel : '', e.ort ? 'Ort: ' + e.ort : '', e.gewerk ? 'Handwerker: ' + e.gewerk : '', e.massnahme ? 'Maßnahme: ' + e.massnahme : '',
      'Erfasst: ' + datumDE(e.datum), e.ergaenztAm ? 'Mangel, ergänzt am: ' + datumDE(e.ergaenztAm) : '', e.erledigtAm ? 'Erledigt: ' + datumDE(e.erledigtAm) : '']
      .filter(Boolean).join('   ');
    const mZeilen = doc.splitTextToSize(meta, tb);
    doc.setFontSize(10);
    const bZeilen = e.beschreibung ? doc.splitTextToSize(e.beschreibung, tb) : [];
    const textH = tZeilen.length * 5 + 4.5 + mZeilen.length * 3.8 + 1.5 + bZeilen.length * 4.6;
    const hoehe = Math.max(fotoH, textH) + 6;

    // Seitenumbruch, wenn der Punkt nicht mehr passt (sehr lange Texte laufen auf der nächsten Seite weiter)
    if (y + Math.min(hoehe, UNTEN - RAND) > UNTEN && y > RAND + 1) { doc.addPage(); y = RAND; }
    const start = y + 3;

    plaetze.forEach((pl, i) => doc.addImage(fotos[i].data, 'JPEG', RAND + pl.dx, start + pl.dy, pl.w, pl.h, undefined, 'FAST'));
    let fotoEnde = start + fotoH;

    let ty = start + 4;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); doc.setTextColor(0);
    for (const z of tZeilen) { doc.text(z, tx, ty); ty += 5; }
    // Status
    doc.setFontSize(8.5);
    const erledigt = e.status === 'erledigt';
    doc.setTextColor(...(erledigt ? GRUEN : ROT));
    const stText = erledigt ? 'ERLEDIGT' : 'OFFEN';
    doc.text(stText, tx, ty);
    if (e.prioritaet) {
      const px = tx + doc.getTextWidth(stText) + 4;
      doc.setTextColor(...(e.prioritaet === 'sicherheitsrelevant' ? ROT : GRAU));
      doc.text('Priorität: ' + e.prioritaet, px, ty);
    }
    ty += 4.5 - 0.7;
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...GRAU);
    for (const z of mZeilen) { doc.text(z, tx, ty); ty += 3.8; }
    ty += 1.5;
    doc.setFontSize(10); doc.setTextColor(0);
    for (const z of bZeilen) {
      if (ty > UNTEN) { doc.addPage(); ty = RAND + 4; fotoEnde = 0; }
      doc.text(z, tx, ty); ty += 4.6;
    }
    y = Math.max(fotoEnde, ty - 3) + 4;
    doc.setLineWidth(0.2); doc.setDrawColor(180);
    doc.line(RAND, y, 210 - RAND, y);
    y += 2;
  }

  // Fußzeile
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(120);
    doc.text(doc.splitTextToSize(p.titel || '', 120)[0], RAND, 297 - 9);
    doc.text(`Seite ${i} von ${n}`, 210 - RAND, 297 - 9, { align: 'right' });
  }
  return doc.output('blob');
}

/* ================= Excel ================= */
const SPALTEN = ['Nr.', 'Titel', 'Ort', 'Beschreibung', 'Status', 'Priorität', 'Handwerker', 'Maßnahme', 'Erfasst', 'Erledigt am', 'Mangel, ergänzt am', 'Foto 1', 'Foto 2', 'Foto 3', 'Kennung'];
const SP_FOTO = 12; // erste Fotospalte (1-basiert)
const KOPFZEILE = 6;
const AUSZUG = 'auszug'; // Kennung einer Liste aus mehreren Protokollen: nur zum Lesen, nicht zum Einlesen

/* Excel speichert Datum ohne Zeitzone: lokale Uhrzeit als "UTC" ablegen, damit Excel sie unverändert zeigt */
function alsExcelDatum(iso, mitZeit) {
  if (!iso) return null;
  if (iso.length === 10) { const [j, m, t] = iso.split('-').map(Number); return new Date(Date.UTC(j, m - 1, t)); }
  const d = new Date(iso);
  return mitZeit
    ? new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()))
    : new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}
function ausExcelDatum(v, nurTag) {
  if (v === null || v === undefined || v === '') return null;
  let d = null;
  if (v instanceof Date) {
    d = nurTag ? null : new Date(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate(), v.getUTCHours(), v.getUTCMinutes());
    if (nurTag) return `${v.getUTCFullYear()}-${String(v.getUTCMonth() + 1).padStart(2, '0')}-${String(v.getUTCDate()).padStart(2, '0')}`;
  } else if (typeof v === 'number') {
    const ms = Math.round((v - 25569) * 86400000); // Excel-Seriennummer
    return ausExcelDatum(new Date(ms), nurTag);
  } else {
    const s = String(v).trim();
    let m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})(?:,?\s+(\d{1,2}):(\d{2}))?/);
    if (m) {
      const j = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
      d = new Date(j, m[2] - 1, m[1], m[4] || 12, m[5] || 0);
    } else if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) {
      d = new Date(Number(m[1]), m[2] - 1, Number(m[3]), 12);
    }
    if (!d || isNaN(d)) return null;
    if (nurTag) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  return d ? d.toISOString() : null;
}
function zellText(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object' && !(v instanceof Date)) {
    if (Array.isArray(v.richText)) return v.richText.map(t => t.text).join('');
    if ('text' in v) return String(v.text);
    if ('result' in v) return zellText(v.result);
    return '';
  }
  if (v instanceof Date) return v.toISOString();
  return String(v);
}
function blattName(titel, vergeben) {
  let n = (titel || 'Protokoll').replace(/[\[\]:*?\/\\]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 28) || 'Protokoll';
  let k = n, i = 2;
  while (vergeben.has(k.toLowerCase())) k = `${n.slice(0, 26)} ${i++}`;
  vergeben.add(k.toLowerCase());
  return k;
}

/* liste: [{ p: Protokoll, eintraege: [{...eintrag, fotos:[Blob]}] }] */
async function protokolleAlsExcel(liste) {
  await ladeSkript('vendor/exceljs.min.js');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Baustellen-Protokoll';
  wb.created = new Date();
  const namen = new Set();
  const rahmen = { top: { style: 'thin', color: { argb: 'FFBBBBBB' } }, bottom: { style: 'thin', color: { argb: 'FFBBBBBB' } }, left: { style: 'thin', color: { argb: 'FFBBBBBB' } }, right: { style: 'thin', color: { argb: 'FFBBBBBB' } } };

  for (const { p, eintraege } of liste) {
    const ws = wb.addWorksheet(blattName(p.titel, namen), {
      views: [{ state: 'frozen', ySplit: KOPFZEILE }],
      pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 } }
    });
    ws.pageSetup.printTitlesRow = `${KOPFZEILE}:${KOPFZEILE}`;
    const breiten = [13, 28, 18, 48, 10, 19, 21, 14, 16, 12, 14, 19, 19, 19, 12];
    breiten.forEach((b, i) => { ws.getColumn(i + 1).width = b; });
    ws.getColumn(15).hidden = true;
    if (p.auszug) ws.getColumn(16).width = 34;

    const kopf = [['Titel', p.titel || ''], ['Datum', alsExcelDatum(p.datum, false)], ['Ort / Projekt', p.ort || ''], ['Kennung', p.auszug ? AUSZUG : p.uid || '']];
    if (p.nrVorsatz) kopf.push(['Nummern-Vorsatz', p.nrVorsatz]);
    kopf.forEach(([k, v], i) => {
      const r = ws.getRow(i + 1);
      r.getCell(1).value = k; r.getCell(1).font = { bold: true };
      r.getCell(2).value = v;
      if (v instanceof Date) r.getCell(2).numFmt = 'dd.mm.yyyy';
      r.getCell(2).alignment = { horizontal: 'left' };
    });
    if (p.ordner) {
      const r = ws.getRow(3);
      r.getCell(3).value = 'Projektordner'; r.getCell(3).font = { bold: true };
      r.getCell(4).value = p.ordner;
    }
    if (p.nrVorsatz && p.nrVorsatzNeu) {
      const r = ws.getRow(5);
      r.getCell(3).value = 'neue Punkte'; r.getCell(3).font = { bold: true };
      r.getCell(4).value = p.nrVorsatzNeu;
    }
    ws.getRow(1).getCell(2).font = { bold: true, size: 14 };
    ws.getRow(4).getCell(1).font = { color: { argb: 'FF999999' }, size: 8 };
    ws.getRow(4).getCell(2).font = { color: { argb: 'FF999999' }, size: 8 };

    const kz = ws.getRow(KOPFZEILE);
    [...SPALTEN, ...(p.auszug ? ['Protokoll'] : [])].forEach((s, i) => {
      const c = kz.getCell(i + 1);
      c.value = s; c.font = { bold: true };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFEFEF' } };
      c.border = rahmen;
    });
    ws.autoFilter = { from: { row: KOPFZEILE, column: 1 }, to: { row: KOPFZEILE, column: 11 } };
    // Auswahllisten in Excel (auch für neue Zeilen beim Bearbeiten am Mac)
    const liste = l => ({ type: 'list', allowBlank: true, formulae: ['"' + l.join(',') + '"'] });
    for (let z = KOPFZEILE + 1; z <= KOPFZEILE + Math.max(eintraege.length + 50, 100); z++) {
      if (p.nrVorsatz) ws.getCell(z, 1).numFmt = '@'; // als Text, sonst wird aus 2.10 in Excel 2.1
      ws.getCell(z, 5).dataValidation = liste(['offen', 'erledigt']);
      ws.getCell(z, 6).dataValidation = liste(PRIORITAETEN);
      ws.getCell(z, 7).dataValidation = liste(GEWERKE);
      ws.getCell(z, 8).dataValidation = liste(MASSNAHMEN);
    }

    let zeile = KOPFZEILE + 1;
    for (const e of eintraege) {
      const r = ws.getRow(zeile);
      r.values = [e.nrAnzeige || (p.nrVorsatz ? punktNr(e, p) : e.nr), e.titel || '', e.ort || '', e.beschreibung || '', e.status === 'erledigt' ? 'erledigt' : 'offen',
        e.prioritaet || '', e.gewerk || '', e.massnahme || '',
        alsExcelDatum(e.datum, true), alsExcelDatum(e.erledigtAm, false), alsExcelDatum(e.ergaenztAm, false), null, null, null, p.auszug ? '' : e.uid || ''];
      if (p.auszug) {
        const c = r.getCell(16);
        c.value = e.protokollTitel || ''; c.alignment = { vertical: 'top', wrapText: true }; c.border = rahmen;
      }
      if (p.nrVorsatz || p.auszug) r.getCell(1).numFmt = '@';
      r.getCell(9).numFmt = 'dd.mm.yyyy hh:mm';
      r.getCell(10).numFmt = 'dd.mm.yyyy';
      r.getCell(11).numFmt = 'dd.mm.yyyy';
      for (let i = 1; i <= 14; i++) {
        const c = r.getCell(i);
        c.alignment = { vertical: 'top', wrapText: i <= 4 || (i >= 6 && i <= 8) };
        c.border = rahmen;
      }
      const st = r.getCell(5);
      st.font = { bold: true, color: { argb: e.status === 'erledigt' ? 'FF1E7A34' : 'FFB3261E' } };
      st.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: e.status === 'erledigt' ? 'FFE2F4E6' : 'FFFDE7E5' } };
      if (e.prioritaet === 'sicherheitsrelevant') r.getCell(6).font = { bold: true, color: { argb: 'FFB3261E' } };

      const fotos = (e.fotos || []).slice(0, 3);
      if (fotos.length) r.height = 100;
      for (let j = 0; j < fotos.length; j++) {
        const bild = await pdfBild(fotos[j], 1200, 0.8); // 1200 px reichen für Bericht und Re-Import
        const g = einpassen(bild.w, bild.h, 132, 128);
        const id = wb.addImage({ buffer: bild.data.buffer, extension: 'jpeg' });
        ws.addImage(id, { tl: { col: SP_FOTO - 1 + j + 0.05, row: zeile - 1 + 0.05 }, ext: { width: Math.round(g.w), height: Math.round(g.h) }, editAs: 'oneCell' });
      }
      zeile++;
    }
  }
  const puffer = await wb.xlsx.writeBuffer();
  return new Blob([puffer], { type: XLSX_MIME });
}

/* Liest eine Excel-Datei: jedes Blatt mit einer Kopfzeile "Nr. | Titel | …" wird ein Protokoll */
async function excelLesen(arrayBuffer) {
  await ladeSkript('vendor/exceljs.min.js');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(arrayBuffer);
  const ergebnis = [];
  let auszug = false;

  for (const ws of wb.worksheets) {
    const meta = {};
    let kopfZeile = 0;
    for (let n = 1; n <= Math.min(ws.rowCount, 40); n++) {
      const a = zellText(ws.getRow(n).getCell(1).value).trim();
      if (/^nr\.?$/i.test(a)) { kopfZeile = n; break; }
      if (a) meta[a.toLowerCase()] = ws.getRow(n).getCell(2).value;
      if (/^projektordner$/i.test(zellText(ws.getRow(n).getCell(3).value).trim())) meta['projektordner'] = ws.getRow(n).getCell(4).value;
      if (/^nummern-vorsatz$/i.test(a)) meta['vorsatz neue punkte'] = ws.getRow(n).getCell(4).value;
    }
    if (!kopfZeile) continue;
    if (zellText(meta['kennung']).trim() === AUSZUG) { auszug = true; continue; }

    // Spalten anhand der Überschriften finden (Reihenfolge darf abweichen)
    const sp = {};
    ws.getRow(kopfZeile).eachCell((c, col) => {
      const t = zellText(c.value).trim().toLowerCase();
      const schluessel = t.startsWith('nr') ? 'nr' : t.startsWith('titel') ? 'titel' : t === 'ort' ? 'ort'
        : t.startsWith('beschreibung') ? 'beschreibung' : t.startsWith('status') ? 'status' : t.startsWith('erfasst') ? 'datum'
        : t.startsWith('erledigt') ? 'erledigtAm' : t.startsWith('mangel') ? 'ergaenztAm' : t.startsWith('kennung') ? 'uid'
        : t.startsWith('priorit') ? 'prioritaet' : (t.startsWith('handwerker') || t.startsWith('gewerk') || t.startsWith('zuständig')) ? 'gewerk'
        : (t.startsWith('maßnahme') || t.startsWith('massnahme')) ? 'massnahme' : null;
      if (schluessel && !sp[schluessel]) sp[schluessel] = col;
    });
    if (!sp.titel) continue;

    // Bilder den Zeilen zuordnen
    const bilderJeZeile = {};
    for (const bild of ws.getImages()) {
      const tl = bild.range && bild.range.tl;
      if (!tl) continue;
      const zeile = Math.floor(tl.nativeRow !== undefined ? tl.nativeRow : tl.row) + 1;
      const spalte = tl.nativeCol !== undefined ? tl.nativeCol : tl.col;
      const media = wb.getImage(Number(bild.imageId));
      if (!media || !media.buffer) continue;
      const ext = (media.extension || 'jpeg').toLowerCase();
      (bilderJeZeile[zeile] = bilderJeZeile[zeile] || []).push({ spalte, blob: new Blob([media.buffer], { type: ext === 'png' ? 'image/png' : 'image/jpeg' }) });
    }

    const nrVorsatz = vorsatzNormal(zellText(meta['nummern-vorsatz']));
    const nrVorsatzNeu = nrVorsatz ? vorsatzNormal(zellText(meta['vorsatz neue punkte'])) : '';
    const eintraege = [];
    for (let n = kopfZeile + 1; n <= ws.rowCount; n++) {
      const r = ws.getRow(n);
      const wert = k => sp[k] ? r.getCell(sp[k]).value : null;
      const titel = zellText(wert('titel')).trim();
      const beschreibung = zellText(wert('beschreibung')).trim();
      if (!titel && !beschreibung) continue;
      const nrRoh = zellText(wert('nr')).trim();
      const teile = nrVorsatz && nrRoh.match(/^(.*?)(\d+)$/); // „3.12“ -> „3.“ und 12
      const nr = parseInt(teile ? teile[2] : nrRoh, 10);
      const vorsatz = teile && teile[1] !== nrVorsatz ? teile[1] : '';
      const fotos = (bilderJeZeile[n] || []).sort((a, b) => a.spalte - b.spalte).slice(0, 3).map(x => x.blob);
      eintraege.push({
        nr: Number.isFinite(nr) ? nr : eintraege.length + 1,
        ...(vorsatz ? { vorsatz } : {}),
        titel: titel || '(ohne Titel)',
        ort: zellText(wert('ort')).trim(),
        beschreibung,
        status: /erledigt|^ja$|^x$|✓/i.test(zellText(wert('status')).trim()) ? 'erledigt' : 'offen',
        prioritaet: ausListe(zellText(wert('prioritaet')), PRIORITAETEN),
        gewerk: ausListe(zellText(wert('gewerk')), GEWERKE, 'Sonstige'),
        massnahme: ausListe(zellText(wert('massnahme')), MASSNAHMEN),
        datum: ausExcelDatum(wert('datum'), false) || new Date().toISOString(),
        erledigtAm: ausExcelDatum(wert('erledigtAm'), false),
        ergaenztAm: ausExcelDatum(wert('ergaenztAm'), true) || '',
        uid: zellText(wert('uid')).trim() || undefined,
        sort: eintraege.length + 1,
        fotos
      });
    }
    ergebnis.push({
      titel: zellText(meta['titel']).trim() || ws.name,
      datum: ausExcelDatum(meta['datum'], true) || heuteISO(),
      ort: zellText(meta['ort / projekt'] || meta['ort'] || meta['projekt']).trim(),
      uid: zellText(meta['kennung']).trim() || undefined,
      ordner: zellText(meta['projektordner']).trim(),
      ...(nrVorsatz ? { nrVorsatz } : {}),
      ...(nrVorsatzNeu ? { nrVorsatzNeu } : {}),
      eintraege
    });
  }
  if (!ergebnis.length && auszug) throw new Error('Diese Excel-Datei ist nur ein Auszug (neu ergänzte Mängel) und wird nicht eingelesen. Bitte ein ganzes Protokoll exportieren und bearbeiten.');
  return ergebnis;
}
