/* =========================================================
   GEURPOST — de app
   ========================================================= */
import { GEUREN, RECEPTEN, STANDAARD_VAKKEN, STERKTES, geurVan, geurZin } from './geuren.js';
import * as p from './protocol.js';
import { DEMO, maakPost } from './post.js';
import { $, ballon, h, kopieer, toast, vulPuntjes, vulWolk } from './hulp.js';
import qrcode from './vendor/qrcode-2.0.4.mjs';

/* ---------- opslag: alles blijft op dit toestel ---------- */
const VAK = 'geurpost:v1';
const leeg = {
  naam: '', sleutel: null, contacten: [], ontvangen: [], verstuurd: [],
  concept: { aan: 'link', tekst: '', geuren: {}, duur: 10 },
};
let s = structuredClone(leeg);
if (DEMO) Object.assign(s, structuredClone((await import('./demo-gegevens.js')).START[DEMO]));
else try { s = { ...s, ...JSON.parse(localStorage.getItem(VAK) ?? '{}') }; } catch { /* privémodus of kapot: leeg beginnen */ }

function bewaar() {
  s.ontvangen = s.ontvangen.slice(-100);
  s.verstuurd = s.verstuurd.slice(-60);
  if (!DEMO) try { localStorage.setItem(VAK, JSON.stringify(s)); } catch { /* dan alleen voor nu */ }
}

/* ---------- toestand die niet bewaard hoeft ---------- */
let mijn = null;                        // sleutels van mijn eigen machine
let stand = null;                       // wat mijn machine over zichzelf vertelt
let mijnOnline = false;
const adressen = new Map();             // geuradres -> { sleutels, online }
const hex = (t) => Uint8Array.from((t.match(/../g) ?? []), (x) => parseInt(x, 16));
const pagina = location.href.split('#')[0];
const nuS = () => Math.floor(Date.now() / 1000);

if (!globalThis.crypto?.subtle) {
  toast('Geurpost werkt alleen via een beveiligde verbinding (https).');
  throw new Error('Geen WebCrypto');
}
const post = maakPost();

/* =========================================================
   CONTACTEN EN VERSTUREN
   ========================================================= */
const alleContacten = () => [
  ...(mijn ? [{ adres: mijn.adres, naam: 'Mijn machine', kaart: s.mijnKaart }] : []),
  ...s.contacten.filter((c) => c.adres !== mijn?.adres),
];
const contactVan = (adres) => alleContacten().find((c) => c.adres === adres);

async function volgAdres(adres) {
  if (adressen.has(adres)) return adressen.get(adres);
  const a = { ...(await p.uitAdres(adres)), online: false };
  adressen.set(adres, a);
  post.abonneer(`${a.basis}/kaart`, async (topic, b) => {
    const kaart = await p.open(a.adresSleutel, topic, b).catch(() => null);
    if (!kaart || !Array.isArray(kaart.geuren)) return;
    const nieuw = { naam: String(kaart.naam ?? '').slice(0, 60), geuren: kaart.geuren.filter(geurVan), pub: String(kaart.pub) };
    if (adres === mijn?.adres) s.mijnKaart = nieuw;
    const c = s.contacten.find((x) => x.adres === adres);
    if (c) c.kaart = nieuw;
    bewaar();
    tekenMaken();
    bezorgWachtenden();
  });
  post.abonneer(`${a.basis}/online`, (_, b) => {
    a.online = b[0] === 49;             // "1"
    if (adres === mijn?.adres) { mijnOnline = a.online; tekenMachine(); }
    tekenMaken();
    tekenStatus();
  });
  return a;
}

async function volgBon(v) {
  const a = await volgAdres(v.adres);
  post.abonneer(`${a.basis}/bon/${v.id}`, async (topic, b) => {
    const bon = b.length ? await p.open(a.adresSleutel, topic, b).catch(() => null) : null;
    const brief = s.verstuurd.find((x) => x.id === v.id);
    if (!bon || !brief || brief.status === 'geroken' || brief.status === bon.s) return;
    if (!['ontvangen', 'geroken'].includes(bon.s)) return;
    brief.status = bon.s;
    if (bon.s === 'geroken') toast(`${brief.naar} heeft je geur geroken.`);
    bewaar();
    tekenPost();
  });
}

async function bezorg(brief) {
  const a = await volgAdres(brief.adres);
  const pub = contactVan(brief.adres)?.kaart?.pub;
  if (!pub) return;                     // machine nog nooit online gezien; zie bezorgWachtenden
  const topic = `${a.basis}/in/${brief.id}`;
  const { id, ts, van, tekst, geuren, duur } = brief;
  await post.stuur(topic, await p.sluitVoor(a, hex(pub), topic, { v: 1, id, ts, van, tekst, geuren, duur }), true);
  if (brief.status === 'wacht') { brief.status = 'verzonden'; bewaar(); tekenPost(); }
}
const onderweg = new Set();
function bezorgWachtenden() {
  if (!post.verbonden) return;
  s.verstuurd.filter((v) => v.status === 'wacht' && !onderweg.has(v.id)).forEach((v) => {
    onderweg.add(v.id);
    bezorg(v).catch((e) => console.warn('Bezorgen mislukt', e)).finally(() => onderweg.delete(v.id));
  });
}

async function verstuur() {
  const c = s.concept;
  if (!Object.keys(c.geuren).length) return;
  const bericht = { van: s.naam.trim(), tekst: c.tekst.trim(), geuren: { ...c.geuren }, duur: c.duur, ts: nuS() };
  if (c.aan === 'link') return deel({
    titel: 'Je geurkaart is klaar',
    uitleg: 'Stuur deze link via WhatsApp, mail of hoe je wilt. Heeft de ander een geurmachine, dan speelt die hem af. Zo niet, dan staat erbij hoe je de geur in huis vindt.',
    link: p.kaartLink(pagina, bericht),
    deeltekst: `${bericht.van || 'Iemand'} stuurt je een geur: ${geurZin(bericht.geuren).toLowerCase()}.`,
    klaar: leegConcept,
  });
  const naar = contactVan(c.aan);
  const brief = { id: p.nieuwId(), adres: naar.adres, naar: naar.naam, status: 'wacht', ...bericht };
  s.verstuurd.push(brief);
  leegConcept();
  await volgBon(brief);
  bezorgWachtenden();
  toast(adressen.get(naar.adres).online
    ? `Verstuurd. ${naar.naam === 'Mijn machine' ? 'Druk op de knop om te ruiken.' : `${naar.naam} bepaalt zelf wanneer.`}`
    : 'Verstuurd. De machine staat uit; je geur ligt klaar tot hij weer aangaat.');
  tekenPost();
}
function leegConcept() {
  Object.assign(s.concept, { tekst: '', geuren: {} });
  $('tekst').value = '';
  bewaar();
  tekenMaken();
}

/* =========================================================
   MIJN EIGEN MACHINE
   ========================================================= */
async function koppelMachine(sleutel) {
  mijn = await p.uitSleutel(sleutel);
  s.sleutel = sleutel;
  bewaar();
  await volgAdres(mijn.adres);
  post.abonneer(`${mijn.basis}/stand`, async (topic, b) => {
    const nieuw = await p.open(mijn.baasSleutel, topic, b).catch(() => null);
    if (!nieuw || !Array.isArray(nieuw.vakken)) return;
    const oud = stand;
    stand = nieuw;
    tekenMachine();
    tekenPost();
    volgSpelen();
    if (oud && nieuw.meldingTs > (oud.meldingTs ?? 0)) toast({
      rust: `De machine rust nog even, dat is beter voor je neus. Over ${wachttijd()} kan het weer.`,
      geengeur: 'Deze geuren zitten niet in je machine.',
      bezig: 'De machine is al bezig.',
      onbekend: 'De machine heeft dit bericht niet meer.',
    }[nieuw.melding] ?? 'Dat lukte niet.');
  });
  post.abonneer(`${mijn.basis}/in/+`, async (topic, b) => {
    const id = topic.split('/').at(-1);
    if (!b.length || s.ontvangen.some((x) => x.id === id)) return;
    const bericht = p.keurBericht(await p.openAls(mijn, topic, b).catch(() => null));
    if (!bericht || s.ontvangen.some((x) => x.id === id)) return;
    s.ontvangen.push({ ...bericht, id, status: 'nieuw' });
    s.ontvangen.sort((x, y) => x.ts - y.ts);
    bewaar();
    tekenPost();
    volgSpelen();
  });
  post.abonneer(`${mijn.basis}/bon/+`, async (topic, b) => {
    const bon = b.length ? await p.open(mijn.adresSleutel, topic, b).catch(() => null) : null;
    const brief = s.ontvangen.find((x) => x.id === topic.split('/').at(-1));
    if (bon?.s !== 'geroken') return;
    if (brief) { brief.status = 'geroken'; bewaar(); tekenPost(); }
    else gerokenZonderBrief.add(topic.split('/').at(-1));
  });
  tekenAlles();
}
const gerokenZonderBrief = new Set();

async function opdracht(doe, rest = {}) {
  if (!mijnOnline) return toast('Je machine staat uit of heeft geen wifi.');
  const topic = `${mijn.basis}/baas`;
  await post.stuur(topic, await p.sluit(mijn.baasSleutel, topic, { doe, ts: Date.now(), n: p.nieuwId(), ...rest }), false);
}
function wachttijd() {
  const sec = Math.max(1, Math.ceil(((stand?.rustTot ?? 0) - Date.now()) / 1000));
  return sec > 90 ? `${Math.ceil(sec / 60)} minuten` : sec === 1 ? '1 seconde' : `${sec} seconden`;
}

/* Een kaart die via een link kwam eerst in de eigen postbus leggen, dan afspelen */
async function ruikLosseKaart(bericht) {
  if (!mijnOnline) return toast('Je machine staat uit of heeft geen wifi.');
  const brief = { ...bericht, id: p.nieuwId(), ts: nuS(), adres: mijn.adres };
  const topic = `${mijn.basis}/in/${brief.id}`;
  await post.stuur(topic, await p.sluitVoor(mijn, mijn.pub, topic, { v: 1, ...brief }), true);
  await opdracht('speel', { id: brief.id });
}

/* =========================================================
   TEKENEN: MAKEN
   ========================================================= */
const paletVoorOntvanger = () =>
  (s.concept.aan === 'link' ? GEUREN.map((g) => g.id) : contactVan(s.concept.aan)?.kaart?.geuren ?? STANDAARD_VAKKEN);

function tekenMaken() {
  const c = s.concept;
  if (c.aan !== 'link' && !contactVan(c.aan)) c.aan = 'link';
  const palet = paletVoorOntvanger();
  const weg = Object.keys(c.geuren).filter((g) => !palet.includes(g));
  if (weg.length) {
    weg.forEach((g) => delete c.geuren[g]);
    toast(`${geurZin(Object.fromEntries(weg.map((g) => [g, 1])))} zit niet in die machine en is weggehaald.`);
  }

  const chip = (waarde, ...inhoud) => h('button', { type: 'button', class: 'chip', id: `aan-${waarde}`, 'aria-pressed': String(c.aan === waarde), onclick: () => { c.aan = waarde; bewaar(); tekenMaken(); } }, ...inhoud);
  hertekenMetFocus($('ontvangers'), [
    ...alleContacten().map((k) => {
      const aan = adressen.get(k.adres)?.online;
      return chip(k.adres, h('span', { class: `aan${aan ? ' is-aan' : ''}`, 'aria-hidden': 'true' }), k.naam, h('span', { class: 'sr' }, aan ? ' (machine staat aan)' : ' (machine staat uit)'));
    }),
    chip('link', 'Via een link'),
    h('button', { type: 'button', class: 'chip chip--nieuw', id: 'nieuw-adres', onclick: () => vraagAdres() }, 'Geuradres toevoegen'),
  ]);

  hertekenMetFocus($('tegels'), palet.map(geurVan).filter(Boolean).map((g) => {
    const st = c.geuren[g.id] ?? 0;
    return h('button', {
      type: 'button', class: `tegel${g.licht ? '' : ' tegel--donker'}`, id: `geur-${g.id}`, 'data-s': String(st),
      style: { '--k': g.kleur, '--s': st }, 'aria-pressed': String(st > 0), 'aria-label': `${g.naam}, ${st ? `${STERKTES[st]}, tik voor ${STERKTES[(st + 1) % 4]}` : g.woorden}`,
      onclick: () => kiesGeur(g.id),
    }, h('strong', {}, g.naam), st ? h('em', {}, STERKTES[st]) : h('span', {}, g.woorden), h('i', { 'aria-hidden': 'true' }));
  }));

  const gelijk = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
  hertekenMetFocus($('recepten'), RECEPTEN.filter((r) => Object.keys(r.geuren).every((g) => palet.includes(g))).map((r, i) =>
    h('button', { type: 'button', class: 'chip', id: `recept-${i}`, 'aria-pressed': String(gelijk(r.geuren, c.geuren)), onclick: () => { c.geuren = { ...r.geuren }; bewaar(); tekenMaken(); } }, r.naam)));
  $('recepten').parentElement.hidden = !$('recepten').children.length;

  hertekenMetFocus($('duren'), p.DUREN.map((d) =>
    h('button', { type: 'button', class: 'chip', id: `duur-${d}`, 'aria-pressed': String(c.duur === d), 'aria-label': `${d} seconden`, onclick: () => { c.duur = d; bewaar(); tekenMaken(); } }, `${d} sec`)));

  vulWolk($('wolk'), c.geuren);
  vulPuntjes($('puntjes'), c.geuren);
  const knop = $('verstuur');
  knop.disabled = !Object.keys(c.geuren).length;
  knop.textContent = knop.disabled ? 'Kies eerst een geur' : c.aan === 'link' ? 'Maak de geurkaart' : `Verstuur naar ${contactVan(c.aan).naam.replace(/^Mijn/, 'mijn')}`;
}
function kiesGeur(id) {
  const g = s.concept.geuren;
  const st = ((g[id] ?? 0) + 1) % 4;
  if (!g[id] && Object.keys(g).length >= p.MAX_GEUREN) return toast('Drie geuren is het maximum. Tik er een door tot hij uit is.');
  if (st) g[id] = st; else delete g[id];
  bewaar();
  tekenMaken();
}
/* Knoppen worden vervangen; wie met het toetsenbord werkt houdt zijn plek */
function hertekenMetFocus(el, kinderen) {
  const id = el.contains(document.activeElement) ? document.activeElement.id : '';
  el.replaceChildren(...kinderen);
  if (id) $(id)?.focus();
}

/* =========================================================
   TEKENEN: POST
   ========================================================= */
let bak = 'ontvangen';
const tijd = (ts) => {
  const d = new Date(ts * 1000);
  const vandaag = d.toDateString() === new Date().toDateString();
  return d.toLocaleString('nl-NL', vandaag ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};
const VERSTUURD = {
  wacht: 'Wacht op verbinding',
  verzonden: 'Onderweg. Ligt klaar tot de machine aangaat.',
  ontvangen: 'In de machine, nog niet geroken',
  geroken: 'Geroken',
};

function tekenPost() {
  s.ontvangen.forEach((b) => { if (gerokenZonderBrief.delete(b.id)) b.status = 'geroken'; });
  const nieuw = s.ontvangen.filter((b) => b.status === 'nieuw').length;
  $('teller').hidden = !nieuw;
  $('teller').textContent = nieuw;
  $('teller').setAttribute('aria-label', `${nieuw} nieuw`);
  document.querySelectorAll('[data-bak]').forEach((k) => k.setAttribute('aria-pressed', String(k.dataset.bak === bak)));

  const lijst = [...s[bak]].reverse();
  hertekenMetFocus($('brieven'), lijst.length ? lijst.map((b) => (bak === 'ontvangen' ? briefIn(b) : briefUit(b))) : [
    h('div', { class: 'leeg' }, ...(bak === 'verstuurd'
      ? [h('p', {}, 'Je hebt nog niets verstuurd. Geurkaarten die je als link deelt staan hier niet: die gaan buiten Geurpost om.')]
      : mijn
        ? [h('p', {}, 'Nog geen post. Deel je geuradres, dan kunnen anderen je iets sturen.'), h('div', { class: 'rij' }, h('button', { type: 'button', class: 'knop', onclick: deelMijnAdres }, 'Deel mijn geuradres'))]
        : [h('p', {}, 'Hier komt je post zodra je een geurmachine hebt gekoppeld. Een geurkaart via een link kun je ook zonder machine openen.'), h('div', { class: 'rij' }, h('button', { type: 'button', class: 'knop', onclick: () => ga('machine') }, 'Machine koppelen'))])),
  ]);
}
function briefIn(b) {
  const mist = stand ? Object.keys(b.geuren).filter((g) => !stand.vakken.includes(g)) : [];
  return h('article', { class: 'brief' },
    h('div', { class: 'brief__kop' }, h('strong', {}, geurZin(b.geuren)), h('time', {}, tijd(b.ts))),
    ballon(b, true),
    mist.length > 0 && h('p', { class: 'brief__stand' }, `Niet in je machine: ${geurZin(Object.fromEntries(mist.map((g) => [g, 1]))).toLowerCase()}.`),
    h('div', { class: 'rij' },
      b.status === 'nieuw'
        ? h('button', { type: 'button', class: 'knop', id: `ruik-${b.id}`, onclick: () => opdracht('speel', { id: b.id }) }, 'Ruik nu')
        : h('button', { type: 'button', class: 'knop', id: `ruik-${b.id}`, onclick: () => ruikLosseKaart(b) }, 'Ruik nog eens'),
      b.tekst && leesKnop(b),
      h('button', { type: 'button', class: 'knop knop--licht', id: `weg-${b.id}`, onclick: () => gooiWeg(b) }, 'Verwijder')));
}
function briefUit(b) {
  return h('article', { class: 'brief' },
    h('div', { class: 'brief__kop' }, h('strong', {}, `Naar ${b.naar}`), h('time', {}, tijd(b.ts))),
    ballon({ tekst: b.tekst || geurZin(b.geuren), geuren: b.geuren }, true),
    h('p', { class: 'brief__stand' }, VERSTUURD[b.status]));
}
function gooiWeg(b) {
  s.ontvangen = s.ontvangen.filter((x) => x.id !== b.id);
  post.stuur(`${mijn.basis}/in/${b.id}`, new Uint8Array(), true);
  if (b.status === 'nieuw') post.stuur(`${mijn.basis}/bon/${b.id}`, new Uint8Array(), true);
  bewaar();
  tekenPost();
  toast('Verwijderd.');
}

/* ---------- voorlezen ---------- */
const kanLezen = 'speechSynthesis' in window;
function leesKnop(b) {
  if (!kanLezen) return null;
  return h('button', { type: 'button', class: 'knop knop--licht', id: `lees-${b.id}`, onclick: () => {
    if (speechSynthesis.speaking) return speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance([b.tekst, b.van].filter(Boolean).join('. '));
    u.lang = 'nl-NL';
    speechSynthesis.speak(u);
  } }, 'Lees voor');
}

/* =========================================================
   HET RUIKMOMENT — opent vanzelf zodra de machine begint, ook als
   iemand op de knop van de machine zelf drukt
   ========================================================= */
let ruikt = '';
function volgSpelen() {
  const id = stand?.speelt;
  const nog = (stand?.speeltTot ?? 0) - Date.now();
  if (id && nog > 0) {
    const b = s.ontvangen.find((x) => x.id === id);
    if (b && ruikt !== id) { ruikt = id; toonRuikmoment(b, nog); }
  } else if (ruikt) { ruikt = ''; $('kaart-dialoog').close(); }
}
function toonRuikmoment(b, nogMs) {
  const d = $('kaart-dialoog');
  const balk = h('div');
  d.replaceChildren(h('div', { class: 'kaartvak speelt' },
    h('h2', {}, 'Ruik maar.'),
    ballon(b),
    h('div', { class: 'aftel', role: 'img', 'aria-label': `Duurt nog ${Math.round(nogMs / 1000)} seconden` }, balk),
    h('p', {}, geurZin(b.geuren)),
    h('div', { class: 'rij' }, h('button', { type: 'button', class: 'knop knop--rood', autofocus: true, onclick: () => opdracht('stop') }, 'Stop de geur'), b.tekst && leesKnop(b))));
  if (!d.open) d.showModal();
  balk.animate([{ transform: `scaleX(${Math.min(1, nogMs / (b.duur * 1000))})` }, { transform: 'scaleX(0)' }], { duration: nogMs, fill: 'forwards' });
  const deze = b.id;
  setTimeout(() => { if (ruikt === deze) { ruikt = ''; d.close(); } }, nogMs + 1500);   // vangnet als de verbinding wegvalt
}

/* ---------- een geurkaart uit een link ---------- */
function toonKaart(b) {
  const d = $('kaart-dialoog');
  const lijst = h('ul', { class: 'thuislijst' }, ...Object.entries(b.geuren).map(([g, st]) =>
    h('li', { style: { '--k': geurVan(g)?.kleur ?? '#fff' } }, geurVan(g) ? `${hoofd(geurVan(g).thuis)}${st === 3 ? ', van heel dichtbij' : ''}.` : g)));
  d.replaceChildren(h('div', { class: 'kaartvak' },
    h('button', { type: 'button', class: 'knop knop--licht sluit', onclick: () => d.close() }, 'Sluiten'),
    h('h2', {}, `${b.van || 'Iemand'} stuurt je ${geurZin(b.geuren).toLowerCase()}.`),
    ballon(b),
    mijn && h('button', { type: 'button', class: 'knop knop--groot', onclick: () => ruikLosseKaart(b) }, 'Ruik op mijn machine'),
    h('p', {}, h('strong', {}, mijn ? 'Of ruik het zonder machine:' : 'Zo ruik je het zonder geurmachine:')),
    lijst,
    h('div', { class: 'rij' },
      b.tekst && leesKnop({ ...b, id: 'link' }),
      h('button', { type: 'button', class: 'knop knop--licht', onclick: () => { d.close(); ga('maken'); } }, 'Stuur iets terug'))));
  if (!d.open) d.showModal();
}
const hoofd = (t) => t[0].toUpperCase() + t.slice(1);

/* =========================================================
   TEKENEN: MACHINE
   ========================================================= */
function tekenMachine() {
  const vak = $('machinevak');
  if (vak.contains(document.activeElement) && ['INPUT', 'SELECT'].includes(document.activeElement.tagName) && document.activeElement.type !== 'checkbox') return;
  hertekenMetFocus(vak, mijn ? machineAan() : machineLeeg());
}
function machineLeeg() {
  const fout = h('p', { class: 'fout', role: 'alert' });
  const veld = h('input', { id: 'sleutelveld', placeholder: 'sleutel-XXXX-XXXX-XXXX-XXXX', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });
  return [
    h('div', { class: 'vlak' },
      h('h2', {}, 'Koppel je geurmachine'),
      h('p', {}, 'De sleutel staat op het instelscherm van je machine. Zo stuur je hem aan vanaf dit toestel.'),
      h('form', { onsubmit: (e) => {
        e.preventDefault();
        const c = p.leesCode(veld.value);
        if (!c) { fout.textContent = 'Dit is geen geldige sleutel. Hij begint met "sleutel-" en heeft daarna zestien tekens.'; return; }
        if (c.soort === 'geur') { fout.textContent = 'Dit is een geuradres. Daarmee kun je iets sturen; om te bedienen heb je de sleutel nodig.'; return; }
        veld.blur();
        koppelMachine(c.code).then(() => toast('Gekoppeld.'));
      } }, h('label', { for: 'sleutelveld' }, 'Sleutel'), veld, fout, h('div', { class: 'rij', style: { 'margin-top': '1rem' } }, h('button', { class: 'knop' }, 'Koppel')))),
    h('div', { class: 'vlak' },
      h('h2', {}, 'Nog geen machine?'),
      h('p', {}, 'Je bouwt hem zelf: zes stukjes pvc-buis, zes kleine ventilatoren en een ESP32. Geen 3D-printer nodig.'),
      !DEMO && h('div', { class: 'rij' },
        h('a', { class: 'knop', href: 'bouwen.html' }, 'Bouw een geurmachine'),
        h('a', { class: 'knop knop--licht', href: 'proefmachine.html' }, 'Probeer de proefmachine')),
      h('p', {}, 'De proefmachine draait in je browser. Hij doet alles wat de echte doet, behalve ruiken.')),
  ];
}
function machineAan() {
  const st = stand;
  const uit = !mijnOnline;
  const naam = h('input', { id: 'machinenaam', maxlength: '40', value: st?.naam ?? '', disabled: uit, onchange: (e) => { opdracht('stel', { naam: e.target.value.trim() || 'Geurmachine' }); e.target.blur(); } });
  const schakel = (id, titel, uitleg, veld) => h('label', { class: 'schakel', for: id },
    h('span', {}, h('strong', {}, titel), uitleg),
    h('input', { type: 'checkbox', role: 'switch', id, checked: !!st?.[veld], disabled: uit, onchange: (e) => opdracht('stel', { [veld]: e.target.checked }) }));
  return [
    h('p', { class: 'breed', style: { 'font-size': '1.15rem' } }, uit
      ? 'Je machine staat uit of heeft geen wifi. Zodra hij aangaat kun je hem hier instellen.'
      : st?.speeltTot > Date.now() ? 'Je machine ruikt nu.' : st?.rustTot > Date.now() ? 'Je machine staat aan en rust even uit.' : 'Je machine staat aan.'),
    h('div', { class: 'vlak' },
      h('h2', {}, 'Jouw geuradres'),
      h('p', {}, 'Wie dit heeft kan je een geur sturen. Er ruikt niets voordat jij op de knop drukt.'),
      h('div', { class: 'adresvak', style: { 'margin-top': '.8rem' } },
        h('div', {}, h('p', { class: 'code' }, p.toonAdres(mijn.adres)), h('div', { class: 'rij' }, h('button', { type: 'button', class: 'knop', id: 'deel-adres', onclick: deelMijnAdres }, 'Deel mijn geuradres'))))),
    h('div', { class: 'vlak' },
      h('h2', {}, 'Wat zit er in de machine?'),
      h('p', { style: { 'margin-bottom': '1rem' } }, 'Afzenders kunnen alleen kiezen uit wat hier staat. Kun je ergens niet tegen? Zet dat vak op leeg.'),
      h('ol', { class: 'vakken' }, ...(st?.vakken ?? STANDAARD_VAKKEN).map((id, i) => vakRij(id, i, uit)))),
    h('div', { class: 'vlak' },
      h('h2', {}, 'Instellingen'),
      h('label', { for: 'machinenaam' }, 'Naam van de machine'), naam,
      schakel('s-auto', 'Meteen ruiken', 'Geuren komen vrij zodra ze binnenkomen, zonder dat je op de knop drukt.', 'auto'),
      schakel('s-geluid', 'Piepje bij nieuwe post', 'Alleen als er een zoemer in je machine zit.', 'geluid'),
      h('p', { style: { 'margin-top': '1.2rem' } }, 'Een geur duurt hooguit 30 seconden, daarna rust de machine een minuut. Per uur is het nooit meer dan vijf minuten. Dat zit in de machine zelf en kan niemand op afstand uitzetten.')),
    h('div', { class: 'vlak vlak--open' },
      h('h2', {}, 'Dit toestel'),
      h('p', {}, 'Ontkoppelen haalt de machine van dit toestel af. Je ontvangen post hier verdwijnt ook. Bewaar eerst je sleutel als je later weer wilt koppelen.'),
      h('div', { class: 'rij' },
        h('button', { type: 'button', class: 'knop knop--licht', id: 'toon-sleutel', onclick: toonSleutel }, 'Toon mijn sleutel'),
        h('button', { type: 'button', class: 'knop knop--licht', id: 'ontkoppel', onclick: vraagOntkoppel }, 'Ontkoppel'))),
  ];
}
function vakRij(id, i, uit) {
  const g = geurVan(id);
  const vakken = stand?.vakken ?? STANDAARD_VAKKEN;
  return h('li', {},
    h('b', { class: g && !g.licht ? 'donker' : '', style: { '--k': g?.kleur ?? '#fff' }, 'aria-hidden': 'true' }, String(i + 1)),
    h('select', { id: `vak-${i}`, 'aria-label': `Vak ${i + 1}`, disabled: uit, onchange: (e) => {
      const nieuw = [...vakken];
      nieuw[i] = e.target.value;
      e.target.blur();
      opdracht('stel', { vakken: nieuw });
    } },
    h('option', { value: '' }, 'Leeg'),
    ...GEUREN.filter((x) => x.id === id || !vakken.includes(x.id)).map((x) => h('option', { value: x.id, selected: x.id === id }, x.naam))),
    h('button', { type: 'button', class: 'knop knop--licht', id: `proef-${i}`, disabled: uit || !g, onclick: () => opdracht('proef', { geur: id }), 'aria-label': `Test vak ${i + 1}` }, 'Test'),
    g && h('p', {}, `${hoofd(g.vulling)}.${g.stoffen.length ? ` Kan bevatten: ${g.stoffen.join(', ')}.` : ''}`));
}

/* =========================================================
   DIALOGEN
   ========================================================= */
function qr(tekst) {
  const q = qrcode(0, 'M');
  q.addData(tekst);
  q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) d += `M${k} ${r}h1v1h-1z`;
  const t = document.createElement('template');
  t.innerHTML = `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" role="img" aria-label="QR-code" shape-rendering="crispEdges"><path fill="#fff" d="M-2-2h${n + 4}v${n + 4}h-${n + 4}z"/><path fill="#0a0a0a" d="${d}"/></svg>`;
  return h('div', { class: 'qr' }, t.content.firstChild);
}
function deel({ titel, uitleg, link, deeltekst, code, klaar }) {
  const d = $('deel-dialoog');
  let plaatje = null;
  try { if (link.length < 900) plaatje = qr(link); } catch { /* te lang voor een QR-code */ }
  d.replaceChildren(...[
    h('h2', { id: 'deel-titel' }, titel),
    h('p', {}, uitleg),
    code && h('p', { class: 'code', style: { 'margin-top': '.8rem' } }, code),
    plaatje && h('div', { style: { 'margin-top': '1rem' } }, plaatje),
    h('div', { class: 'rij' },
      navigator.share && !DEMO && h('button', { type: 'button', class: 'knop', onclick: () => navigator.share({ title: 'Geurpost', text: deeltekst, url: link }).then(() => { d.close(); klaar?.(); }).catch(() => {}) }, 'Delen'),
      h('button', { type: 'button', class: `knop${navigator.share && !DEMO ? ' knop--licht' : ''}`, onclick: () => kopieer(link) }, 'Kopieer link'),
      h('button', { type: 'button', class: 'knop knop--licht', onclick: () => { d.close(); klaar?.(); } }, 'Klaar')),
  ].filter(Boolean));
  d.showModal();
}
const deelMijnAdres = () => deel({
  titel: 'Deel je geuradres',
  uitleg: 'Laat de ander deze code scannen of stuur de link. Daarna kunnen ze je geuren sturen. Wil je dat later stoppen, maak dan op de machine een nieuwe sleutel.',
  code: p.toonAdres(mijn.adres),
  link: p.adresLink(pagina, mijn.adres, s.naam.trim()),
  deeltekst: 'Stuur me een geur via Geurpost.',
});
function toonSleutel() {
  const d = $('deel-dialoog');
  d.replaceChildren(
    h('h2', { id: 'deel-titel' }, 'Jouw sleutel'),
    h('p', {}, 'Wie deze sleutel heeft kan je machine bedienen en je post lezen. Deel hem alleen met huisgenoten.'),
    h('p', { class: 'code', style: { 'margin-top': '.8rem' } }, p.toonSleutel(mijn.sleutel)),
    h('div', { class: 'rij' },
      h('button', { type: 'button', class: 'knop', onclick: () => kopieer(p.toonSleutel(mijn.sleutel)) }, 'Kopieer sleutel'),
      h('button', { type: 'button', class: 'knop knop--licht', onclick: () => d.close() }, 'Klaar')));
  d.showModal();
}
function vraagOntkoppel() {
  const d = $('deel-dialoog');
  d.replaceChildren(
    h('h2', { id: 'deel-titel' }, 'Machine ontkoppelen?'),
    h('p', {}, 'De machine blijft gewoon werken met zijn eigen knop. Op dit toestel verdwijnen de koppeling en je ontvangen post.'),
    h('div', { class: 'rij' },
      h('button', { type: 'button', class: 'knop knop--rood', onclick: () => { Object.assign(s, { sleutel: null, mijnKaart: null, ontvangen: [] }); bewaar(); location.reload(); } }, 'Ontkoppel'),
      h('button', { type: 'button', class: 'knop knop--licht', autofocus: true, onclick: () => d.close() }, 'Laat maar')));
  d.showModal();
}
function vraagAdres(adres = '', naam = '') {
  $('ad-code').value = adres ? p.toonAdres(adres) : '';
  $('ad-naam').value = naam;
  $('ad-fout').textContent = '';
  $('adres-dialoog').showModal();
}
$('adres-formulier').addEventListener('submit', (e) => {
  if (e.submitter?.value === 'nee') return;
  e.preventDefault();
  const c = p.leesCode($('ad-code').value);
  if (!c || c.soort !== 'geur') {
    $('ad-fout').textContent = c ? 'Dit is een sleutel, geen geuradres. Vraag de ander om het geuradres.' : 'Dit is geen geldig geuradres. Het begint met "geur-" en heeft daarna zestien tekens.';
    return;
  }
  const naam = $('ad-naam').value.trim() || 'Geuradres';
  const bestaand = s.contacten.find((x) => x.adres === c.code);
  if (bestaand) bestaand.naam = naam; else s.contacten.push({ adres: c.code, naam });
  s.concept.aan = c.code;
  bewaar();
  $('adres-dialoog').close();
  volgAdres(c.code);
  ga('maken');
  toast(`${naam} staat erbij.`);
});

/* =========================================================
   ALGEMEEN
   ========================================================= */
function tekenStatus() {
  $('status').textContent = !post.verbonden ? (navigator.onLine ? 'Verbinden…' : 'Geen internet') : mijn ? (mijnOnline ? 'Machine aan' : 'Machine uit') : 'Verbonden';
}
function tekenAlles() { tekenStatus(); tekenMaken(); tekenPost(); tekenMachine(); }
function ga(tab) {
  document.querySelectorAll('.tab').forEach((t) => { t.hidden = t.id !== tab; });
  document.querySelectorAll('[data-tab]').forEach((k) => (k.dataset.tab === tab ? k.setAttribute('aria-current', 'page') : k.removeAttribute('aria-current')));
  window.scrollTo(0, 0);
  tekenAlles();
}
document.querySelectorAll('[data-tab]').forEach((k) => k.addEventListener('click', () => ga(k.dataset.tab)));
document.querySelectorAll('[data-bak]').forEach((k) => k.addEventListener('click', () => { bak = k.dataset.bak; tekenPost(); }));
$('verstuur').addEventListener('click', verstuur);
$('tekst').value = s.concept.tekst;
$('van').value = s.naam;
$('tekst').addEventListener('input', (e) => { s.concept.tekst = e.target.value; bewaar(); });
$('van').addEventListener('input', (e) => { s.naam = e.target.value; bewaar(); });
$('kaart-dialoog').addEventListener('cancel', (e) => { if (ruikt) { e.preventDefault(); opdracht('stop'); } });
$('kaart-dialoog').addEventListener('close', () => kanLezen && speechSynthesis.cancel());

function openLink() {
  const l = p.leesLink(location.hash);
  if (!l) return;
  history.replaceState(null, '', pagina);
  if (l.soort === 'kaart') toonKaart(l.bericht);
  else if (l.soort === 'adres') vraagAdres(l.adres, l.naam);
  else toast('Deze link is niet compleet. Vraag de ander om hem opnieuw te sturen.');
}

tekenAlles();
post.opStatus((aan) => { tekenAlles(); if (aan) bezorgWachtenden(); });
if (s.sleutel) await koppelMachine(s.sleutel);
await Promise.all(s.contacten.map((c) => volgAdres(c.adres)));
s.verstuurd.filter((v) => v.status !== 'geroken').forEach(volgBon);
bezorgWachtenden();
if (DEMO) $('thuis').addEventListener('click', (e) => e.preventDefault());
else {
  openLink();
  window.addEventListener('hashchange', openLink);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
