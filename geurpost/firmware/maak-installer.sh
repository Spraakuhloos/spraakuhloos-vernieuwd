#!/bin/sh
# Bouwt de firmware en zet de bestanden klaar voor de knop op bouwen.html.
# Losse delen in plaats van een groot bestand: zo blijven bij een update de
# sleutel en het wifi-wachtwoord op de machine staan.
set -e
cd "$(dirname "$0")"
pio run
B=.pio/build/geurmachine
BOOT=$(find "${PLATFORMIO_CORE_DIR:-$HOME/.platformio}/packages/framework-arduinoespressif32" -name boot_app0.bin | head -1)
mkdir -p ../installeer
cp $B/bootloader.bin $B/partitions.bin $B/firmware.bin "$BOOT" ../installeer/
