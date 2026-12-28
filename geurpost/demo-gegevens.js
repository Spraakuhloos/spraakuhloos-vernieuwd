/* Begintoestand voor demo.html: twee telefoons en één machine, alles verzonnen. */
export const DEMO_SLEUTEL = '7K3M9QXT2VBN5RWD';
import { uitSleutel } from './protocol.js';
const { adres } = await uitSleutel(DEMO_SLEUTEL);
export const START = {
  zender: {
    naam: 'Samira',
    contacten: [{ adres, naam: 'Joris' }],
    concept: { aan: adres, tekst: 'Zondag, half elf.\nJij schilt, ik schenk in.\nNiemand zegt iets\nen dat is precies goed.', geuren: { koffie: 2, sinaasappel: 1 }, duur: 10 },
  },
  ontvanger: { naam: 'Joris', sleutel: DEMO_SLEUTEL },
};
