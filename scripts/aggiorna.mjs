// Aggiorna istat.json con le variazioni annuali (100%) dell'indice ISTAT FOI senza tabacchi.
// Fonte: tabella pubblica di avvocatoandreani.it (valori verificati a campione con i comunicati ISTAT).
// Regole: aggiunge solo mesi nuovi; non modifica mai un mese già registrato (le differenze vengono segnalate).
import { readFileSync, writeFileSync } from 'node:fs';

const FONTE = 'https://www.avvocatoandreani.it/servizi/variazioni_indici_istat_locazioni.php';
const FILE = new URL('../istat.json', import.meta.url);
const MESI = { gennaio: 1, febbraio: 2, marzo: 3, aprile: 4, maggio: 5, giugno: 6, luglio: 7, agosto: 8, settembre: 9, ottobre: 10, novembre: 11, dicembre: 12 };
const KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function leggiTabella(html) {
  const start = html.indexOf('<table class="lista"');
  if (start < 0) throw new Error('tabella non trovata');
  const table = html.slice(start, html.indexOf('</table>', start));
  if (!/Variazioni Annuali/.test(table) || !/100%/.test(table)) throw new Error('intestazione inattesa');
  const out = {};
  for (const row of table.split(/<tr[^>]*>/).slice(1)) {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => m[1].replace(/<[^>]+>/g, '').trim());
    if (cells.length < 3) continue;
    const mese = MESI[cells[0].toLowerCase()], anno = +cells[1], m = /^(-?\d+(?:,\d+)?)%$/.exec(cells[2]);
    if (!mese || !(anno >= 2000 && anno <= 2100) || !m) throw new Error('riga non valida: ' + cells.slice(0, 3).join(' | '));
    const v = Math.round(parseFloat(m[1].replace(',', '.')) * 10) / 10;
    if (!(v >= -10 && v <= 30)) throw new Error('valore fuori intervallo: ' + cells.slice(0, 3).join(' | '));
    out[`${anno}-${String(mese).padStart(2, '0')}`] = v;
  }
  if (Object.keys(out).length < 12) throw new Error('troppo poche righe: ' + Object.keys(out).length);
  return out;
}

export function unisci(attuali, nuovi) {
  const valori = { ...attuali }, aggiunti = [], differenze = [];
  for (const [k, v] of Object.entries(nuovi)) {
    if (!KEY_RE.test(k)) continue;
    if (!(k in valori)) { valori[k] = v; aggiunti.push(`${k}: ${v}`); }
    else if (valori[k] !== v) differenze.push(`${k}: registrato ${valori[k]}, fonte ${v}`);
  }
  const ordinati = Object.fromEntries(Object.keys(valori).sort().map(k => [k, valori[k]]));
  return { valori: ordinati, aggiunti, differenze };
}

async function main() {
  const doc = JSON.parse(readFileSync(FILE, 'utf8'));
  const r = await fetch(FONTE, { headers: { 'User-Agent': 'aggiornamento-indici-istat (GitHub Actions)' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error('fonte non raggiungibile: HTTP ' + r.status);
  const { valori, aggiunti, differenze } = unisci(doc.valori || {}, leggiTabella(await r.text()));
  for (const d of differenze) console.log('::warning::Valore diverso dalla fonte, non modificato: ' + d);
  if (!aggiunti.length) { console.log('Nessun indice nuovo.'); return; }
  const oggi = new Date().toISOString().slice(0, 10);
  writeFileSync(FILE, JSON.stringify({ descrizione: doc.descrizione, fonte: FONTE, aggiornato: oggi, valori }, null, 2) + '\n');
  console.log('Aggiunti: ' + aggiunti.join(', '));
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error('::error::' + e.message); process.exit(1); });
