/* =========================================================
   GEURPOST — de postbode
   Eén verbinding met de MQTT-broker, voor de app en de proefmachine.
   In demo.html loopt alles via de pagina eromheen: dan gaat er niets
   het internet op.
   ========================================================= */
import { POSTDIENST } from './instellingen.js';

export const DEMO = window.name.startsWith('geurpost-demo:') ? window.name.split(':')[1] : null;

const past = (filter, topic) => {
  const f = filter.split('/'), t = topic.split('/');
  return f.length === t.length && f.every((d, i) => d === '+' || d === t[i]);
};

/* Geeft { abonneer(filter, fn), stuur(topic, bytes, bewaren), opStatus(fn), verbonden } */
export function maakPost({ testament } = {}) {
  const abos = [];
  const luisteraars = [];
  const post = {
    verbonden: false,
    opStatus(fn) { luisteraars.push(fn); if (post.verbonden) fn(true); },
    abonneer(filter, fn) { abos.push([filter, fn]); ga.abonneer(filter); },
    stuur: (topic, bytes, bewaren = false) => ga.stuur(topic, bytes, bewaren),
  };
  const status = (aan) => { post.verbonden = aan; luisteraars.forEach((fn) => fn(aan)); };
  const binnen = (topic, bytes) => abos.filter(([f]) => past(f, topic)).forEach(([, fn]) => fn(topic, bytes));
  const ga = DEMO ? viaPagina(status, binnen) : viaMqtt(status, binnen, testament);
  return post;
}

function viaMqtt(status, binnen, testament) {
  const klant = window.mqtt.connect(POSTDIENST.url, {
    clientId: `geurpost-${crypto.randomUUID().slice(0, 13)}`,
    username: POSTDIENST.gebruiker || undefined,
    password: POSTDIENST.wachtwoord || undefined,
    reconnectPeriod: 3000,
    connectTimeout: 10_000,
    will: testament && { topic: testament, payload: '0', qos: 1, retain: true },
  });
  klant.on('connect', () => status(true));
  klant.on('close', () => status(false));
  klant.on('error', (e) => console.warn('Postdienst:', e.message));
  klant.on('message', (topic, data) => binnen(topic, new Uint8Array(data)));
  return {
    abonneer: (f) => klant.subscribe(f, { qos: 1 }),      // mqtt.js herhaalt dit zelf na een herverbinding
    stuur: (topic, bytes, retain) => klant.publishAsync(topic, bytes.length ? Buf(bytes) : '', { qos: 1, retain }),
  };
}
/* mqtt.js wil een Buffer; de browserversie neemt een Uint8Array ook aan */
const Buf = (b) => (typeof b === 'string' ? b : new Uint8Array(b));

function viaPagina(status, binnen) {
  window.addEventListener('message', (e) => {
    if (e.source === window.parent && e.data?.geurpost) binnen(e.data.topic, e.data.bytes);
  });
  setTimeout(() => status(true), 50);
  const zeg = (m) => window.parent.postMessage({ geurpost: 1, ...m }, '*');
  return {
    abonneer: (filter) => zeg({ soort: 'abonneer', filter }),
    stuur: async (topic, bytes, bewaren) => zeg({ soort: 'stuur', topic, bytes: typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes, bewaren }),
  };
}
