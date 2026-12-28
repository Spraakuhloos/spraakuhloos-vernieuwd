/* =========================================================
   GEURPOST — instellingen
   De "postdienst" is een MQTT-broker: een doorgeefluik tussen app en
   geurmachine. Standaard staat hier de gratis publieke testbroker van
   HiveMQ. Prima om te proberen, maar zonder garanties.

   Voor echt gebruik: maak een eigen broker aan (bv. HiveMQ Cloud of EMQX,
   beide hebben een gratis variant) en vul hieronder adres, gebruiker en
   wachtwoord in. Vul op elke geurmachine hetzelfde in via het
   instelscherm. Gebruiker/wachtwoord zijn hier voor iedereen leesbaar;
   berichten zelf zijn los daarvan versleuteld.
   ========================================================= */
export const POSTDIENST = {
  url: 'wss://broker.hivemq.com:8884/mqtt',
  gebruiker: '',
  wachtwoord: '',
};
