/* =========================================================
   GEURPOST — de proefmachine
   Zelfde gedrag als firmware/src/main.cpp, maar dan in de browser. Handig
   om alles te proberen voordat je gaat solderen.
   ========================================================= */
import { STANDAARD_VAKKEN, geurVan, geurZin } from './geuren.js';
import { Kern } from './machine-kern.js';
import * as p from './protocol.js';
import { DEMO, maakPost } from './post.js';
import { $, kopieer } from './hulp.js';

const VAK = 'geurpost:proefmachine:v1';
let doos = {};
if (DEMO) doos = { sleutel: (await import('./demo-gegevens.js')).DEMO_SLEUTEL };
else try { doos = JSON.parse(localStorage.getItem(VAK) ?? '{}'); } catch { /* leeg beginnen */ }
doos = { naam: 'Proefmachine', vakken: STANDAARD_VAKKEN, auto: false, geluid: false, gehad: [], ...doos, sleutel: doos.sleutel ?? p.nieuweSleutel() };
const bewaar = () => { if (!DEMO) try { localStorage.setItem(VAK, JSON.stringify(doos)); } catch { /* dan niet */ } };
bewaar();

const ik = await p.uitSleutel(doos.sleutel);
const kern = new Kern(doos.vakken);
kern.auto = doos.auto;
kern.gehad = [...doos.gehad];
const post = maakPost({ testament: `${ik.basis}/online` });
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const nu = () => Math.floor(performance.now());
const gezien = [];
let melding = '', meldingTs = 0;

/* ---------- versturen ---------- */
async function stuur(sleutel, deel, object) {
  const topic = `${ik.basis}/${deel}`;
  await post.stuur(topic, await p.sluit(sleutel, topic, object), true);
}
const stuurBon = (id, s) => stuur(ik.adresSleutel, `bon/${id}`, { s, ts: Math.floor(Date.now() / 1000) });
const stuurKaart = () => stuur(ik.adresSleutel, 'kaart', { naam: doos.naam, geuren: kern.beschikbaar(), pub: hex(ik.pub) });
const stuurStand = () => {
  const rust = kern.rustNog(nu(), 5000);
  return stuur(ik.baasSleutel, 'stand', {
    naam: doos.naam, vakken: kern.vakken, auto: kern.auto, geluid: doos.geluid, versie: 'proef', ts: Date.now(),
    speelt: kern.nu?.id ?? '', speeltTot: kern.nu ? Date.now() + kern.nu.tot - nu() : 0,
    rustTot: rust > 0 ? Date.now() + rust : 0, melding, meldingTs,
  });
};
const ruimOp = (id) => { post.stuur(`${ik.basis}/in/${id}`, new Uint8Array(), true); post.stuur(`${ik.basis}/bon/${id}`, new Uint8Array(), true); };

function naStart(uitkomst) {
  if (uitkomst !== 'speelt') {
    melding = uitkomst; meldingTs = Date.now();
    $('toestel').classList.remove('is-weiger'); void $('toestel').offsetWidth; $('toestel').classList.add('is-weiger');
  }
  bewaarGehad();
  stuurStand();
}
function bewaarGehad() { doos.gehad = kern.gehad; bewaar(); kern.vergeten.splice(0).forEach(ruimOp); }

/* ---------- ontvangen ---------- */
async function opIn(topic, b) {
  const id = topic.split('/').at(-1);
  if (!b.length) return kern.verwijder(id);
  if (kern.gehad.includes(id)) return;
  const bericht = p.keurBericht(await p.openAls(ik, topic, b).catch(() => null));
  if (!bericht) return;
  const uit = kern.ontvang({ id, ts: bericht.ts, duur: bericht.duur, geuren: Object.entries(bericht.geuren) }, Math.floor(Date.now() / 1000));
  if (uit === 'nieuw') stuurBon(id, 'ontvangen');
  if (uit === 'verlopen') ruimOp(id);
}
async function opBaas(topic, b) {
  const o = await p.open(ik.baasSleutel, topic, b).catch(() => null);
  if (!o || Math.abs(Date.now() - o.ts) > 5 * 60_000 || gezien.includes(o.n)) return;
  gezien.push(o.n);
  if (o.doe === 'speel') naStart(kern.speel(o.id, nu()));
  else if (o.doe === 'proef') naStart(kern.proef(o.geur, nu()));
  else if (o.doe === 'stop') kern.stop(nu());
  else if (o.doe === 'stel') {
    if (typeof o.naam === 'string') doos.naam = o.naam.slice(0, 60);
    if (Array.isArray(o.vakken) && !kern.nu) doos.vakken = kern.vakken = Array.from({ length: 6 }, (_, i) => (geurVan(o.vakken[i]) ? o.vakken[i] : ''));
    if (typeof o.auto === 'boolean') doos.auto = kern.auto = o.auto;
    if (typeof o.geluid === 'boolean') doos.geluid = o.geluid;
    bewaar();
    tekenBuizen();
    stuurKaart();
    stuurStand();
  }
}
post.abonneer(`${ik.basis}/baas`, opBaas);
post.abonneer(`${ik.basis}/in/+`, opIn);
post.opStatus((aan) => {
  if (!aan) return;
  post.stuur(`${ik.basis}/online`, Uint8Array.of(49), true);
  stuurKaart();
  stuurStand();
});
window.addEventListener('pagehide', () => post.stuur(`${ik.basis}/online`, Uint8Array.of(48), true));

/* ---------- tekenen ---------- */
const plek = (i) => [104 + (i % 3) * 136, 128 + Math.floor(i / 3) * 166];
function tekenBuizen() {
  $('buizen').innerHTML = kern.vakken.map((id, i) => {      // alleen eigen gegevens uit geuren.js
    const [x, y] = plek(i);
    const g = geurVan(id);
    const k = g?.kleur ?? '#fff';
    return `<g id="buis${i}">
      <circle class="damp" cx="${x}" cy="${y}" r="58" fill="${k}" fill-opacity=".35"/>
      <circle cx="${x}" cy="${y}" r="52" fill="${k}" stroke="#0a0a0a" stroke-width="5"/>
      <circle cx="${x}" cy="${y}" r="37" fill="#0a0a0a"/>
      <g class="wieken" fill="${g ? '#fff' : '#555'}"><circle cx="${x}" cy="${y}" r="33" fill="none"/>${[0, 72, 144, 216, 288].map((h) => `<path transform="rotate(${h} ${x} ${y})" d="M${x} ${y}c-3-12 3-26 15-29c7 9 1 23-15 29z"/>`).join('')}<circle cx="${x}" cy="${y}" r="7" fill="#0a0a0a" stroke="#fff" stroke-width="3"/></g>
      <text x="${x}" y="${y + 78}" text-anchor="middle" font-family="Bebas Neue, Impact, sans-serif" font-size="25" fill="#0a0a0a">${g?.naam ?? 'Leeg'}</text></g>`;
  }).join('');
}
$('knop').addEventListener('click', () => {
  if (kern.nu) kern.stop(nu());
  else if (kern.wacht.length) naStart(kern.speel('', nu()));
});

let was = null, vorigeTekst = '';
function lus() {
  const bits = kern.tik(nu());
  for (let i = 0; i < 6; i++) $(`buis${i}`).classList.toggle('waait', !!(bits & (1 << i)));
  $('toestel').classList.toggle('is-bezig', !!kern.nu);
  $('toestel').classList.toggle('is-wacht', !kern.nu && kern.wacht.length > 0);
  if ((kern.nu?.van ?? null) !== was) {
    was = kern.nu?.van ?? null;
    if (kern.nu?.id) { stuurBon(kern.nu.id, 'geroken'); bewaarGehad(); }
    stuurStand();
    if (!kern.nu && kern.gemist) { kern.gemist = false; post.abonneer(`${ik.basis}/in/+`, () => {}); }
  }
  const n = kern.wacht.length;
  const rust = Math.ceil(kern.rustNog(nu(), 5000) / 1000);
  const tekst = !post.verbonden ? 'Zoekt verbinding…'
    : kern.nu ? `Je ruikt ${geurZin(Object.fromEntries(kern.nu.kanalen.map(([v, st]) => [kern.vakken[v], st]))).toLowerCase()}. Druk op de knop om te stoppen.`
      : n && rust ? `${n === 1 ? 'Er wacht een geur' : `Er wachten ${n} geuren`}. De machine rust nog even.`
        : n ? `${n === 1 ? 'Er wacht een geur' : `Er wachten ${n} geuren`}. Druk op de rode knop.`
          : 'Klaar voor post.';
  if (tekst !== vorigeTekst) $('stand').textContent = vorigeTekst = tekst;
}
tekenBuizen();
setInterval(lus, 50);

/* ---------- koppelen ---------- */
$('sleutel').textContent = p.toonSleutel(doos.sleutel);
$('kopieer').addEventListener('click', () => kopieer(p.toonSleutel(doos.sleutel)));
$('koppel').addEventListener('click', () => {
  try {
    const app = JSON.parse(localStorage.getItem('geurpost:v1') ?? '{}');
    localStorage.setItem('geurpost:v1', JSON.stringify({ ...app, sleutel: doos.sleutel }));
    window.open('index.html', '_blank');
  } catch { kopieer(p.toonSleutel(doos.sleutel)); }
});
if (DEMO) { $('koppelvak').hidden = true; $('terug').hidden = true; document.body.classList.add('in-demo'); }
