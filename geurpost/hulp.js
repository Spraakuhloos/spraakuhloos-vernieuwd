/* GEURPOST — kleine bouwstenen voor het scherm. Tekst gaat altijd via
   textContent, dus wat iemand in een bericht zet wordt nooit HTML. */
import { geurVan } from './geuren.js';

export const $ = (id) => document.getElementById(id);

export function h(tag, eigenschappen = {}, ...kinderen) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(eigenschappen ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') Object.entries(v).forEach(([n, w]) => el.style.setProperty(n, w));
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kinderen.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}

/* De drie puntjes uit het logo: elke geur een punt, hoe sterker hoe groter */
export function vulPuntjes(el, geuren) {
  const lijst = Object.entries(geuren);
  el.replaceChildren(...[0, 1, 2].map((i) => {
    const [id, sterkte] = lijst[i] ?? [];
    return h('i', { style: { '--k': geurVan(id)?.kleur ?? 'var(--turquoise)', '--s': sterkte ?? 0 } });
  }));
}

/* De geurwolk achter de tekst: per geur één zachte vlek */
export function vulWolk(el, geuren) {
  const plek = [[72, 72], [22, 60], [56, 18]];
  el.replaceChildren(...Object.entries(geuren).slice(0, 3).map(([id, sterkte], i) =>
    h('b', { style: { '--k': geurVan(id)?.kleur ?? '#2cc3c7', '--x': `${plek[i][0]}%`, '--y': `${plek[i][1]}%`, '--s': sterkte, '--i': i } })));
}

/* Een tekstballon zoals in het logo, met wolk, tekst, afzender en puntjes */
export function ballon({ tekst, van, geuren }, klein = false) {
  const wolk = h('div', { class: 'wolk', 'aria-hidden': 'true' });
  const punten = h('div', { class: 'puntjes', 'aria-hidden': 'true' });
  vulWolk(wolk, geuren);
  vulPuntjes(punten, geuren);
  return h('div', { class: `ballon${klein ? ' ballon--klein' : ''}` },
    wolk, ballonVorm(),
    h('div', { class: 'ballon__in' },
      tekst && h('p', { class: 'ballon__tekst' }, tekst),
      van && h('p', { class: 'ballon__van' }, van),
      punten));
}
export function ballonVorm() {
  const t = document.createElement('template');
  t.innerHTML = '<svg class="ballon__vorm" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><use href="#ballon-lijn"/></svg>';
  return t.content.firstChild;
}

let toastTijd;
export function toast(tekst) {
  const el = $('toast');
  el.textContent = tekst;
  /* Als popover komt de melding ook boven een open dialoog */
  if (el.showPopover) { if (el.matches(':popover-open')) el.hidePopover(); el.showPopover(); }
  el.classList.add('is-zichtbaar');
  clearTimeout(toastTijd);
  toastTijd = setTimeout(() => el.classList.remove('is-zichtbaar'), 4500);
}

export async function kopieer(tekst) {
  try { await navigator.clipboard.writeText(tekst); toast('Gekopieerd.'); }
  catch { toast('Kopiëren lukt hier niet. Selecteer de tekst en kopieer hem zelf.'); }
}
