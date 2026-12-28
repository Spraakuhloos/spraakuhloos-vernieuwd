/* =========================================================
   GEURPOST — het gedrag van de geurmachine
   Pure logica: geen netwerk, geen scherm, tijd komt van buiten. De echte
   machine draait dezelfde regels in firmware/include/kern.h. Beide worden
   getest met dezelfde test/scenario.json: wijzig je hier iets, wijzig het
   daar dan ook.

   Veiligheidsregels (zitten expres in de machine, niet in de app):
   - er ruikt niets voordat de ontvanger op de knop drukt, tenzij de
     ontvanger zelf "meteen ruiken" heeft aangezet;
   - een bericht duurt hooguit 30 seconden;
   - daarna minstens 60 seconden rust;
   - alles bij elkaar hooguit 5 minuten geur per uur.
   ========================================================= */
export const VAKKEN = 6;
export const MAX_DUUR = 30;
export const RUST_MS = 60_000;
export const BUDGET_MS = 150_000;   // voorraad; vult per uur één keer bij, dus nooit meer dan 2x dit per uur
export const UUR_MS = 3_600_000;
export const PULS_MS = 1000;
export const PROEF_MS = 3000;
export const MAX_WACHT = 8;
export const MAX_GEHAD = 32;
export const HOUDBAAR_S = 7 * 24 * 3600;

export class Kern {
  constructor(vakken) {
    this.vakken = [...vakken];
    this.auto = false;
    this.wacht = [];
    this.gehad = [];
    this.vergeten = [];
    this.gemist = false;      // er paste iets niet in de wachtrij: later opnieuw ophalen
    this.nu = null;           // { id, van, tot, kanalen: [[vak, sterkte]] }
    this.rustTot = 0;
    this.budget = BUDGET_MS;
    this.budgetVan = 0;
  }

  beschikbaar() { return this.vakken.filter(Boolean); }

  ontvang(b, nuSec) {
    if (!b.id || !b.geuren.length || b.geuren.length > 3) return 'ongeldig';
    if (this.gehad.includes(b.id) || this.wacht.some((w) => w.id === b.id)) return 'dubbel';
    if (b.ts + HOUDBAAR_S < nuSec) return 'verlopen';
    if (this.wacht.length >= MAX_WACHT) { this.gemist = true; return 'vol'; }
    this.wacht.push({ ...b, duur: Math.min(MAX_DUUR, Math.max(3, b.duur)) });
    this.wacht.sort((x, y) => x.ts - y.ts);
    return 'nieuw';
  }

  verwijder(id) { this.wacht = this.wacht.filter((w) => w.id !== id); }

  vulBudget(nuMs) {
    const erbij = Math.floor(((nuMs - this.budgetVan) * BUDGET_MS) / UUR_MS);
    if (erbij > 0) {
      this.budget = Math.min(BUDGET_MS, this.budget + erbij);
      this.budgetVan += Math.floor((erbij * UUR_MS) / BUDGET_MS);
    }
  }

  /* Hoe lang duurt het nog voordat er zoveel ms geur mag? 0 = nu. */
  rustNog(nuMs, nodigMs) {
    this.vulBudget(nuMs);
    const pauze = Math.max(0, this.rustTot - nuMs);
    const tekort = Math.max(0, nodigMs - this.budget);
    return Math.max(pauze, Math.ceil((tekort * UUR_MS) / BUDGET_MS));
  }

  speel(id, nuMs) {
    if (this.nu) return 'bezig';
    const i = id ? this.wacht.findIndex((w) => w.id === id) : (this.wacht.length ? 0 : -1);
    if (i < 0) return 'onbekend';
    const b = this.wacht[i];
    if (this.rustNog(nuMs, b.duur * 1000) > 0) return 'rust';
    this.wacht.splice(i, 1);
    this.gehad.push(b.id);
    if (this.gehad.length > MAX_GEHAD) this.vergeten.push(this.gehad.shift());
    const vrij = this.beschikbaar();
    const kanalen = b.geuren.filter(([g]) => vrij.includes(g)).map(([g, s]) => [this.vakken.indexOf(g), Math.min(3, Math.max(1, s))]);
    if (!kanalen.length) return 'geengeur';
    this.nu = { id: b.id, van: nuMs, tot: nuMs + b.duur * 1000, kanalen };
    return 'speelt';
  }

  /* Eén vak kort testen. Alleen de eigenaar kan dit, dus zonder rustpauze. */
  proef(geur, nuMs) {
    if (this.nu) return 'bezig';
    const vak = this.vakken.indexOf(geur);
    if (vak < 0) return 'geengeur';
    this.vulBudget(nuMs);
    if (this.budget < PROEF_MS) return 'rust';
    this.nu = { id: '', van: nuMs, tot: nuMs + PROEF_MS, kanalen: [[vak, 3]] };
    return 'speelt';
  }

  stop(nuMs) {
    if (!this.nu) return;
    this.vulBudget(nuMs);
    this.budget = Math.max(0, this.budget - (Math.min(nuMs, this.nu.tot) - this.nu.van));
    if (this.nu.id) this.rustTot = nuMs + RUST_MS;
    this.nu = null;
  }

  /* Elke paar milliseconden aanroepen. Geeft per vak een bit: ventilator aan of uit.
     Sterkte 1, 2 of 3 = zoveel seconden aan per 3 seconden. De vakken lopen
     een seconde uit de pas, zodat zachte geuren om de beurt langskomen. */
  tik(nuMs) {
    if (this.nu && nuMs >= this.nu.tot) this.stop(this.nu.tot);
    if (!this.nu && this.auto && this.wacht.length) this.speel('', nuMs);
    if (!this.nu) return 0;
    const t = nuMs - this.nu.van;
    let bits = 0;
    this.nu.kanalen.forEach(([vak, sterkte], i) => {
      if ((t + i * PULS_MS) % (3 * PULS_MS) < sterkte * PULS_MS) bits |= 1 << vak;
    });
    return bits;
  }
}
