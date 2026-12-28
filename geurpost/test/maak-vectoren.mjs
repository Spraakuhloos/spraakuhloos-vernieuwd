/* Schrijft een paar berichten weg zoals de app ze verstuurt; de firmwaretest leest ze terug. */
import * as p from '../protocol.js';
const sleutel = '7K3M9QXT2VBN5RWD';
const m = await p.uitSleutel(sleutel);
const id = '00112233aabbccdd';
const hex = (b) => Buffer.from(b).toString('hex');
const inTopic = `${m.basis}/in/${id}`;
const baasTopic = `${m.basis}/baas`;
console.log([
  sleutel, m.adres, m.basis, hex(m.pub),
  id, hex(await p.sluitVoor(await p.uitAdres(m.adres), m.pub, inTopic,
    { v: 1, id, ts: 1700000000, van: 'Noni', tekst: 'Ruik je dit? ☕ "aanhalingstekens"', geuren: { koffie: 2, munt: 1 }, duur: 20 })),
  hex(await p.sluit(m.baasSleutel, baasTopic,
    { ts: 1700000000123, n: 'ffeeddccbbaa9988', doe: 'stel', naam: 'Keukentafel', vakken: ['koffie', null, 'roos', 'munt', 'thee', 'kaneel'], auto: true })),
].join('\n'));
