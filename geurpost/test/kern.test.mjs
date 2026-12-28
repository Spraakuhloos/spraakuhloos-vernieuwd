import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Kern } from '../machine-kern.js';
import { GEUREN, RECEPTEN, STANDAARD_VAKKEN, geurZin } from '../geuren.js';
import * as p from '../protocol.js';

/* ---------- gedrag van de machine: zelfde scenario's als de firmware ---------- */
for (const s of JSON.parse(readFileSync(new URL('./scenario.json', import.meta.url)))) {
  test(`machine: ${s.naam}`, () => {
    const k = new Kern(STANDAARD_VAKKEN);
    Object.assign(k, s.instel ?? {});
    let teller = 0;
    s.stappen.forEach((st, i) => {
      const waar = `stap ${i} (t=${st.t})`;
      if (st.ontvang) assert.equal(k.ontvang(st.ontvang, st.nuSec), st.is, waar);
      else if ('speel' in st) assert.equal(k.speel(st.speel, st.t), st.is, waar);
      else if ('proef' in st) assert.equal(k.proef(st.proef, st.t), st.is, waar);
      else if ('tik' in st) assert.equal(k.tik(st.t), st.tik, waar);
      else if ('rust' in st) assert.equal(k.rustNog(st.t, st.nodig), st.rust, waar);
      else if (st.stop) k.stop(st.t);
      else if (st.vul) for (let n = 0; n < st.vul.aantal; n++)
        assert.equal(k.ontvang({ id: `v${teller++}`, ts: 1, duur: st.vul.duur, geuren: [[st.vul.geur, 3]] }, 1), 'nieuw', waar);
      else if (st.speelReeks) for (let n = 0; n < st.speelReeks; n++) {
        const t = st.t + n * st.elke;
        k.tik(t);
        assert.equal(k.speel('', t), 'speelt', `${waar}, nr ${n}`);
        k.tik(t + st.elke - 1);
      }
    });
  });
}

test('machine: onthoudt 32 berichten en meldt wat eruit valt', () => {
  const k = new Kern(STANDAARD_VAKKEN);
  for (let i = 0; i < 34; i++) {
    const t = i * 600_000;
    k.tik(t);
    k.ontvang({ id: `m${i}`, ts: 1, duur: 3, geuren: [['munt', 1]] }, 1);
    assert.equal(k.speel('', t), 'speelt');
  }
  assert.deepEqual(k.vergeten, ['m0', 'm1']);
  assert.equal(k.gehad.length, 32);
});

test('machine: nooit meer dan vijf minuten geur in welk uur dan ook', () => {
  const k = new Kern(STANDAARD_VAKKEN);
  k.auto = true;
  const aan = [];
  for (let s = 0; s < 4 * 3600; s++) {
    if (k.wacht.length < 4) k.ontvang({ id: `s${s}`, ts: 1, duur: 30, geuren: [['koffie', 3]] }, 1);
    aan.push(k.tik(s * 1000) ? 1 : 0);
  }
  let som = 0, max = 0;
  aan.forEach((a, i) => { som += a - (aan[i - 3600] ?? 0); max = Math.max(max, som); });
  assert.ok(max <= 300, `${max} s in één uur`);
  assert.ok(max > 200, 'maar er mag wel iets');
});

/* ---------- codes ---------- */
test('codes: heen en terug, met slordig getypte tekens', () => {
  const s = p.nieuweSleutel();
  assert.match(s, /^[0-9A-HJKMNP-TV-Z]{16}$/);
  assert.deepEqual(p.leesCode(p.toonSleutel(s)), { soort: 'sleutel', code: s });
  assert.deepEqual(p.leesCode('  GEUR abcd-O1l0 5678 9xyz '), { soort: 'geur', code: 'ABCD011056789XYZ' });
  assert.equal(p.leesCode('ABCD-0110-5678-9XYZ'), null, 'zonder voorvoegsel');
  assert.equal(p.leesCode('geur-ABCD-0110'), null, 'te kort');
  assert.equal(p.leesCode('geur-UUUU-0110-5678-9XYZ'), null, 'U bestaat niet');
});

test('codes: eigen P-256-rekenwerk geeft een geldig sleutelpaar', async () => {
  const { createECDH } = await import('node:crypto');
  for (let i = 0; i < 5; i++) {
    const m = await p.uitSleutel(p.nieuweSleutel());
    const jwk = await crypto.subtle.exportKey('raw', await crypto.subtle.importKey('raw', m.pub, { name: 'ECDH', namedCurve: 'P-256' }, true, []));
    assert.equal(jwk.byteLength, 65);
    const e = createECDH('prime256v1');
    e.generateKeys();
    const z = await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', e.getPublicKey(), { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, m.prive, 256);
    assert.deepEqual(Buffer.from(z), e.computeSecret(Buffer.from(m.pub)));
  }
});

/* ---------- versleuteling ---------- */
test('bericht: alleen de machine kan het openen', async () => {
  const machine = await p.uitSleutel(p.nieuweSleutel());
  const afzender = await p.uitAdres(machine.adres);
  const topic = `${afzender.basis}/in/0123456789abcdef`;
  const env = await p.sluitVoor(afzender, machine.pub, topic, { tekst: 'Hé, ruik eens ☕' });
  assert.equal((await p.openAls(machine, topic, env)).tekst, 'Hé, ruik eens ☕');
  await assert.rejects(p.openAls(machine, `${topic}x`, env), 'andere topic');
  const ander = await p.uitSleutel(p.nieuweSleutel());
  await assert.rejects(p.openAls(ander, topic, env), 'andere machine');
  env[env.length - 1] ^= 1;
  await assert.rejects(p.openAls(machine, topic, env), 'geknoeid');
});

test('opdracht: het geuradres is niet genoeg om de machine te bedienen', async () => {
  const machine = await p.uitSleutel(p.nieuweSleutel());
  const afzender = await p.uitAdres(machine.adres);
  const topic = `${machine.basis}/baas`;
  const nep = await p.sluit(afzender.adresSleutel, topic, { doe: 'speel' });
  await assert.rejects(p.open(machine.baasSleutel, topic, nep));
});

/* ---------- links ---------- */
test('links: geurkaart en geuradres overleven de reis', () => {
  const b = { van: 'Noni', tekst: 'Regel één\nregel twee ✨', geuren: { koffie: 2, munt: 1 }, duur: 20, ts: 5 };
  const l = p.leesLink(new URL(p.kaartLink('https://x.nl/geurpost/', b)).hash);
  assert.equal(l.soort, 'kaart');
  assert.deepEqual({ ...l.bericht, id: undefined }, { ...b, id: undefined });
  assert.deepEqual(p.leesLink(new URL(p.adresLink('https://x.nl/', 'ABCD011056789XYZ', 'Té & Co')).hash), { soort: 'adres', adres: 'ABCD011056789XYZ', naam: 'Té & Co' });
  assert.deepEqual(p.leesLink('#k=onzin!!'), { soort: 'kapot' });
  assert.equal(p.leesLink(''), null);
});

test('berichten van buiten worden gekeurd', () => {
  assert.equal(p.keurBericht({ geuren: { koffie: 9 } }), null);
  assert.equal(p.keurBericht({ geuren: { a1: 1 } }), null);
  assert.equal(p.keurBericht({ geuren: { aa: 1, bb: 1, cc: 1, dd: 1 } }), null);
  assert.equal(p.keurBericht({ geuren: { koffie: 1 }, duur: 9999 }).duur, 30);
});

test('palet: recepten gebruiken bestaande geuren, hooguit drie', () => {
  const ids = GEUREN.map((g) => g.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const r of RECEPTEN) assert.ok(p.keurBericht(r) && Object.keys(r.geuren).every((g) => ids.includes(g)), r.naam);
  assert.equal(geurZin({ koffie: 1, sinaasappel: 1, munt: 1 }), 'Koffie, sinaasappel en munt');
});
