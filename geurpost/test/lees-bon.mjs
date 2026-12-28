/* Leest wat de firmware terugstuurt (via stdin: topic, hex) en controleert het in de app-code. */
import { readFileSync } from 'node:fs';
import * as p from '../protocol.js';
const m = await p.uitSleutel('7K3M9QXT2VBN5RWD');
const [topic, hex] = readFileSync(0, 'utf8').trim().split('\n');
const o = await p.open(m.adresSleutel, topic, Uint8Array.from(Buffer.from(hex, 'hex')));
if (o.s !== 'geroken') throw new Error('Bon klopt niet');
console.log('app leest bon van de firmware: ok');
