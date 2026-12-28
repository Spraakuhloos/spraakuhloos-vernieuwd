/* GEURPOST — welke draad zit op welke pin. Zie de tekening op bouwen.html */
#pragma once
#include <cstdint>

constexpr uint8_t PIN_VENTILATOR[6] = {23, 22, 21, 19, 18, 4};  // vak 1 t/m 6
constexpr uint8_t PIN_KNOP = 27;       // naar GND
constexpr uint8_t PIN_LAMP = 26;       // led, met weerstand van 330 ohm naar GND
constexpr uint8_t PIN_ZOEMER = 25;     // passieve piëzo, mag je weglaten
