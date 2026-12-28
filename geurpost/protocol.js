/* =========================================================
   GEURPOST — protocol
   Codes, versleuteling en links. Werkt in de browser én in Node (tests).
   De firmware doet exact hetzelfde in firmware/include/geheim.h; de test
   test/firmware.sh controleert of beide kanten elkaar begrijpen.

   Twee codes per machine:
     sleutel-XXXX-XXXX-XXXX-XXXX   alleen voor de eigenaar (bedienen, lezen)
     geur-XXXX-XXXX-XXXX-XXXX      het geuradres, om te delen (versturen)
   Het geuradres volgt uit de sleutel, andersom kan niet.

   Topics (id = hash van het geuradres, dus niet te raden):
     geurpost/1/<id>/in/<bericht>   bericht, versleuteld voor de machine
     geurpost/1/<id>/bon/<bericht>  ontvangstbewijs voor de afzender
     geurpost/1/<id>/kaart          naam, geuren en publieke sleutel
     geurpost/1/<id>/online         "1" of "0"
     geurpost/1/<id>/stand          alles over de machine, voor de eigenaar
     geurpost/1/<id>/baas           opdrachten van de eigenaar
   ========================================================= */

const ALFABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });
const subtle = globalThis.crypto?.subtle;

export const MAX_TEKST = 1000;
export const MAX_GEUREN = 3;
export const DUREN = [5, 10, 20, 30];

/* ---------- bytes ---------- */
export function plak(...delen) {
  const bs = delen.map((d) => (typeof d === 'string' ? enc.encode(d) : d));
  const uit = new Uint8Array(bs.reduce((n, b) => n + b.length, 0));
  let i = 0;
  for (const b of bs) { uit.set(b, i); i += b.length; }
  return uit;
}
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const sha = async (...delen) => new Uint8Array(await subtle.digest('SHA-256', plak(...delen)));

export function naarB64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function vanB64url(tekst) {
  const s = atob(tekst.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

/* ---------- codes ---------- */
function naarCode(bytes10) {
  let bits = 0n;
  for (const b of bytes10) bits = (bits << 8n) | BigInt(b);
  let uit = '';
  for (let i = 0; i < 16; i++) { uit = ALFABET[Number(bits & 31n)] + uit; bits >>= 5n; }
  return uit;
}
const groepjes = (code) => code.match(/.{4}/g).join('-');
export const toonAdres = (adres) => `geur-${groepjes(adres)}`;
export const toonSleutel = (sleutel) => `sleutel-${groepjes(sleutel)}`;

/* Leest wat iemand typt of plakt. Geeft { soort: 'geur' | 'sleutel', code } of null.
   Zonder voorvoegsel is niet te zien welke van de twee het is: ook null. */
export function leesCode(invoer) {
  const m = /(geur|sleutel)[-\s]*([0-9a-z][0-9a-z\s-]*)/i.exec(String(invoer).trim());
  if (!m) return null;
  const code = m[2].toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (code.length !== 16 || [...code].some((c) => !ALFABET.includes(c))) return null;
  return { soort: m[1].toLowerCase(), code };
}
export const nieuweSleutel = () => naarCode(crypto.getRandomValues(new Uint8Array(10)));
export const nieuwId = () => hex(crypto.getRandomValues(new Uint8Array(8)));

/* ---------- P-256: publieke sleutel uit het geheim van de eigenaar ----------
   WebCrypto kan geen publieke sleutel uitrekenen bij een gegeven geheim getal,
   vandaar dit stukje rekenwerk. Het draait alleen op het toestel van de eigenaar. */
const P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const G = [0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296n,
           0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5n];
const mod = (a, m = P) => ((a % m) + m) % m;
function invers(a) {
  let [r0, r1, s0, s1] = [P, mod(a), 0n, 1n];
  while (r1) { const q = r0 / r1; [r0, r1, s0, s1] = [r1, r0 - q * r1, s1, s0 - q * s1]; }
  return mod(s0);
}
function telOp(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (a[0] === b[0] && a[1] !== b[1]) return null;
  const l = a[0] === b[0]
    ? mod((3n * a[0] * a[0] - 3n) * invers(2n * a[1]))
    : mod((b[1] - a[1]) * invers(b[0] - a[0]));
  const x = mod(l * l - a[0] - b[0]);
  return [x, mod(l * (a[0] - x) - a[1])];
}
function keerG(k) {
  let uit = null, punt = G;
  for (; k; k >>= 1n) { if (k & 1n) uit = telOp(uit, punt); punt = telOp(punt, punt); }
  return uit;
}
const getal = (b) => BigInt(`0x${hex(b)}`);
const bytes32 = (n) => Uint8Array.from(n.toString(16).padStart(64, '0').match(/../g), (h) => parseInt(h, 16));

/* ---------- alles wat uit een code volgt ---------- */
const gcmSleutel = (ruw) => subtle.importKey('raw', ruw, 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function uitAdres(adres) {
  const id = hex((await sha('geurpost/postbus/', adres)).slice(0, 16));
  const ruw = await sha('geurpost/bericht/', adres);
  return { adres, id, basis: `geurpost/1/${id}`, adresRuw: ruw, adresSleutel: await gcmSleutel(ruw) };
}

export async function uitSleutel(sleutel) {
  const adres = naarCode((await sha('geurpost/adres/', sleutel)).slice(0, 10));
  const d = mod(getal(await sha('geurpost/prive/', sleutel)), N - 1n) + 1n;
  const [x, y] = keerG(d).map(bytes32);
  const jwk = { kty: 'EC', crv: 'P-256', d: naarB64url(bytes32(d)), x: naarB64url(x), y: naarB64url(y), ext: true };
  return {
    ...(await uitAdres(adres)),
    sleutel,
    baasSleutel: await gcmSleutel(await sha('geurpost/baas/', sleutel)),
    pub: plak(Uint8Array.of(4), x, y),
    prive: await subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']),
  };
}

/* ---------- envelop met gedeelde sleutel: 01 | nonce(12) | tekst+tag ---------- */
export async function sluit(sleutel, topic, object) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(topic) }, sleutel, enc.encode(JSON.stringify(object)));
  return plak(Uint8Array.of(1), iv, new Uint8Array(ct));
}
export async function open(sleutel, topic, bytes) {
  if (bytes.length < 29 || bytes[0] !== 1) throw new Error('Onbekende envelop');
  const pt = await subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(1, 13), additionalData: enc.encode(topic) }, sleutel, bytes.slice(13));
  return JSON.parse(dec.decode(pt));
}

/* ---------- envelop voor één machine: 02 | efemere sleutel(65) | nonce(12) | tekst+tag ----------
   Alleen de machine (en de app van de eigenaar) kan dit openen, dus andere
   mensen met hetzelfde geuradres kunnen elkaars berichten niet lezen. */
const ecdh = { name: 'ECDH', namedCurve: 'P-256' };
async function eciesSleutel(prive, pub, efemeer, adresRuw) {
  const z = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: pub }, prive, 256));
  return gcmSleutel(await sha('geurpost/ecies/', z, efemeer, adresRuw));
}
export async function sluitVoor(machine, pubBytes, topic, object) {
  const paar = await subtle.generateKey(ecdh, false, ['deriveBits']);
  const efemeer = new Uint8Array(await subtle.exportKey('raw', paar.publicKey));
  const pub = await subtle.importKey('raw', pubBytes, ecdh, false, []);
  const sleutel = await eciesSleutel(paar.privateKey, pub, efemeer, machine.adresRuw);
  return plak(Uint8Array.of(2), efemeer, (await sluit(sleutel, topic, object)).slice(1));
}
export async function openAls(machine, topic, bytes) {
  if (bytes.length < 94 || bytes[0] !== 2) throw new Error('Onbekende envelop');
  const efemeer = bytes.slice(1, 66);
  const pub = await subtle.importKey('raw', efemeer, ecdh, false, []);
  const sleutel = await eciesSleutel(machine.prive, pub, efemeer, machine.adresRuw);
  return open(sleutel, topic, plak(Uint8Array.of(1), bytes.slice(66)));
}

/* ---------- controle van een bericht dat van buiten komt ---------- */
export function keurBericht(b) {
  if (!b || typeof b !== 'object' || !b.geuren || typeof b.geuren !== 'object') return null;
  const geuren = Object.entries(b.geuren)
    .filter(([id, s]) => /^[a-z]{2,20}$/.test(id) && Number.isInteger(s) && s >= 1 && s <= 3);
  if (!geuren.length || geuren.length > MAX_GEUREN) return null;
  return {
    id: /^[0-9a-f]{16}$/.test(b.id) ? b.id : nieuwId(),
    ts: Number.isFinite(b.ts) ? Math.trunc(b.ts) : 0,
    van: String(b.van ?? '').slice(0, 40),
    tekst: String(b.tekst ?? '').slice(0, MAX_TEKST),
    geuren: Object.fromEntries(geuren),
    duur: Math.min(30, Math.max(3, Math.trunc(Number(b.duur)) || 10)),
  };
}

/* ---------- links ----------
   Alles staat achter het #: dat deel gaat nooit naar een webserver. */
export const kaartLink = (pagina, bericht) =>
  `${pagina}#k=${naarB64url(enc.encode(JSON.stringify([bericht.van, bericht.tekst, bericht.geuren, bericht.duur, bericht.ts])))}`;
export const adresLink = (pagina, adres, naam) =>
  `${pagina}#a=${adres}${naam ? `&n=${encodeURIComponent(naam)}` : ''}`;

export function leesLink(hash) {
  const v = new URLSearchParams(String(hash).replace(/^#/, ''));
  try {
    if (v.has('k')) {
      const [van, tekst, geuren, duur, ts] = JSON.parse(dec.decode(vanB64url(v.get('k'))));
      const bericht = keurBericht({ van, tekst, geuren, duur, ts });
      return bericht ? { soort: 'kaart', bericht } : { soort: 'kapot' };
    }
    if (v.has('a')) {
      const c = leesCode(`geur-${v.get('a')}`);
      return c ? { soort: 'adres', adres: c.code, naam: (v.get('n') ?? '').slice(0, 40) } : { soort: 'kapot' };
    }
  } catch { return { soort: 'kapot' }; }
  return null;
}
