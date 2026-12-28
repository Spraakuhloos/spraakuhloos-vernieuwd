/* =========================================================
   GEURPOST — het geurpalet
   Een geurmachine heeft zes vakken. In elk vak past een theefilter met
   een droge vulling uit deze lijst. De `id` staat in de berichten: pas een
   bestaande id dus nooit aan, want dan herkennen machines hem niet meer.
   ========================================================= */

/* kleur  = vlak van de geurtegel, `licht: true` = donkere tekst erop
   vulling = wat er in het theefilter gaat
   thuis   = zo ruik je het zonder machine
   stoffen = geurallergenen die van nature in deze vulling kunnen zitten */
export const GEUREN = [
  { id: 'koffie',      naam: 'Koffie',      woorden: 'bitter, warm, wakker',     kleur: '#4a2c1d', licht: false,
    vulling: '2 theelepels hele koffiebonen',               thuis: 'open een pak koffie',                       stoffen: [] },
  { id: 'kaneel',      naam: 'Kaneel',      woorden: 'zoet, stoffig, december',  kleur: '#a8481f', licht: false,
    vulling: '2 gebroken kaneelstokjes',                    thuis: 'breek een kaneelstokje',                    stoffen: ['kaneelaldehyde', 'cumarine'] },
  { id: 'sinaasappel', naam: 'Sinaasappel', woorden: 'fris, plakkerig, zon',     kleur: '#ff9330', licht: true,
    vulling: 'gedroogde sinaasappelschil',                  thuis: 'schil een sinaasappel',                     stoffen: ['limoneen', 'linalool'] },
  { id: 'lavendel',    naam: 'Lavendel',    woorden: 'zacht, paars, slaap',      kleur: '#b39df0', licht: true,
    vulling: '1 eetlepel gedroogde lavendelbloemen',        thuis: 'wrijf wat lavendel tussen je vingers',      stoffen: ['linalool', 'limoneen'] },
  { id: 'cederhout',   naam: 'Cederhout',   woorden: 'droog, kast, potlood',     kleur: '#d3a468', licht: true,
    vulling: 'een geschuurd blokje cederhout',              thuis: 'slijp een houten potlood',                  stoffen: [] },
  { id: 'munt',        naam: 'Munt',        woorden: 'koud, scherp, adem',       kleur: '#93e6b8', licht: true,
    vulling: '1 eetlepel gedroogde muntblaadjes',           thuis: 'open een zakje muntthee',                   stoffen: ['limoneen', 'menthol'] },
  { id: 'roos',        naam: 'Roos',        woorden: 'vol, fluweel, oma',        kleur: '#f58ba3', licht: true,
    vulling: 'een handje gedroogde rozenblaadjes',          thuis: 'ruik aan een roos of rozenwater',           stoffen: ['geraniol', 'citronellol'] },
  { id: 'vanille',     naam: 'Vanille',     woorden: 'rond, romig, thuis',       kleur: '#f8e7ae', licht: true,
    vulling: 'een half vanillestokje in stukjes',           thuis: 'open een zakje vanillesuiker',              stoffen: [] },
  { id: 'kruidnagel',  naam: 'Kruidnagel',  woorden: 'prikkelend, diep, winter', kleur: '#6b2438', licht: false,
    vulling: '1 theelepel hele kruidnagels',                thuis: 'open het potje kruidnagel',                 stoffen: ['eugenol'] },
  { id: 'rozemarijn',  naam: 'Rozemarijn',  woorden: 'groen, hars, buiten',      kleur: '#35603f', licht: false,
    vulling: '1 eetlepel gedroogde rozemarijn',             thuis: 'wrijf een takje rozemarijn',                stoffen: ['limoneen', 'linalool'] },
  { id: 'citroen',     naam: 'Citroen',     woorden: 'zuur, helder, ochtend',    kleur: '#f3ea45', licht: true,
    vulling: 'gedroogde citroenschil',                      thuis: 'snijd een citroen door',                    stoffen: ['limoneen', 'citral'] },
  { id: 'thee',        naam: 'Zwarte thee', woorden: 'rokerig, rustig, damp',    kleur: '#83461a', licht: false,
    vulling: '1 eetlepel losse zwarte thee',                thuis: 'open een blik zwarte thee',                 stoffen: [] },
];

export const geurVan = (id) => GEUREN.find((g) => g.id === id);

/* Zo komt een nieuwe machine uit de doos. Houd gelijk met firmware/include/kern.h */
export const STANDAARD_VAKKEN = ['koffie', 'kaneel', 'sinaasappel', 'lavendel', 'cederhout', 'munt'];

export const RECEPTEN = [
  { naam: 'Zondagochtend',        geuren: { koffie: 2, sinaasappel: 1 } },
  { naam: 'Backstage',            geuren: { koffie: 3, cederhout: 1 } },
  { naam: 'Kerst in huis',        geuren: { kaneel: 2, sinaasappel: 2, cederhout: 1 } },
  { naam: 'Boswandeling',         geuren: { cederhout: 3, munt: 1 } },
  { naam: 'Slaap lekker',         geuren: { lavendel: 2 } },
  { naam: 'Oma’s linnenkast', geuren: { cederhout: 2, lavendel: 1 } },
  { naam: 'Speculaas',            geuren: { kaneel: 2, kruidnagel: 1, vanille: 1 } },
  { naam: 'Theepauze',            geuren: { thee: 2, citroen: 1 } },
  { naam: 'Rozentuin',            geuren: { roos: 3, citroen: 1 } },
  { naam: 'Moestuin',             geuren: { rozemarijn: 2, munt: 1 } },
];

/* "Koffie, sinaasappel en munt" */
export function geurZin(geuren) {
  const namen = Object.keys(geuren).map((id) => geurVan(id)?.naam ?? id);
  const klein = namen.map((n, i) => (i ? n.toLowerCase() : n));
  return klein.length > 1 ? `${klein.slice(0, -1).join(', ')} en ${klein.at(-1)}` : klein[0] ?? '';
}
export const STERKTES = ['uit', 'zacht', 'gewoon', 'sterk'];
