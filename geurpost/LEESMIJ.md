# Geurpost

Stuur een geur naar iemand anders. De app kiest de geur, de geurmachine bij de ontvanger maakt hem.

| Bestand | Wat het is |
| --- | --- |
| `index.html` | De app. Werkt in elke moderne browser en kan als app op het beginscherm. |
| `demo.html` | Twee telefoons en een machine op één pagina. Werkt zonder internetverkeer. |
| `proefmachine.html` | Een geurmachine in je browser, om te oefenen met echte verzending. |
| `bouwen.html` | Boodschappenlijst, bedrading en de knop die de software op een ESP32 zet. |
| `firmware/` | De broncode voor de geurmachine. |
| `installeer/` | De gebouwde firmware voor de knop op `bouwen.html`. |

## Zo reist een geur

1. De app versleutelt het bericht voor één machine.
2. Een MQTT-broker geeft het door en bewaart het als de machine uit staat.
3. De machine meldt dat er iets ligt. Er ruikt niets voordat de ontvanger op de knop drukt, of zelf "Meteen ruiken" aanzet.
4. De ventilatoren blazen de goede buizen aan. De afzender ziet "Geroken".

Wie geen machine heeft, krijgt een geurkaart als link. Die gaat buiten de broker om en vertelt hoe je de geur in huis vindt.

## Voordat jullie dit echt gebruiken

- **Neem een eigen broker.** Nu staat in `instellingen.js` de gratis publieke testbroker van HiveMQ. Die geeft geen garanties en is niet bedoeld voor echt gebruik. HiveMQ Cloud en EMQX hebben een gratis variant. Vul het adres in `instellingen.js` in, en op elke machine in het instelscherm.
- **Https is verplicht.** Zonder https werkt de versleuteling in de browser niet.
- **Bouw eerst één machine.** De software is getest, de bouw nog niet.

## Privacy

Alleen de machine en de app van de eigenaar kunnen een bericht lezen, de broker niet. Wel kan de broker zien dát er berichten langskomen en vanaf welk IP-adres. Een geurkaart als link is niet versleuteld: wie de link heeft, kan hem lezen. Er zijn geen accounts; namen en post staan alleen op het toestel zelf.

Elke machine heeft twee codes. Het **geuradres** deel je, daarmee kan iemand je iets sturen. De **sleutel** houd je zelf, daarmee bedien je de machine en lees je de post. Een nieuwe sleutel maak je in het instelscherm; oude geuradressen werken dan niet meer.

## Aanpassen

- **Geuren en mengsels:** `geuren.js`. Verander nooit een bestaande `id`.
- **Veiligheidsgrenzen** (30 seconden, rustpauze, hooguit 5 minuten per uur): `machine-kern.js` én `firmware/include/kern.h`. Die twee horen gelijk te blijven.
- **Bedrading:** `firmware/include/pinnen.h`.

## Testen

```sh
node --test geurpost/test/*.test.mjs                              # app en proefmachine
ARDUINOJSON=/map/met/ArduinoJson.h sh geurpost/test/firmware.sh   # firmware, zonder machine
cd geurpost/firmware && sh maak-installer.sh                      # bouwen, met PlatformIO
```

De eerste twee draaien dezelfde `test/scenario.json`, zodat de proefmachine en de echte machine zich hetzelfde gedragen.

## Van anderen

MQTT.js 5.18.1 (MIT), qrcode-generator 2.0.4 (MIT), ESP Web Tools 10.5.2 (Apache 2.0), ArduinoJson 7 (MIT), Arduino-ESP32.
