#!/bin/sh
# Test de firmware-logica op een gewone computer (dus zonder geurmachine).
# Nodig: node 20+, g++, mbedTLS (Ubuntu: libmbedtls-dev) en ArduinoJson 7.
#   ARDUINOJSON=/map/met/ArduinoJson.h sh test/firmware.sh
set -e
cd "$(dirname "$0")/.."
bak=$(mktemp -d); trap 'rm -rf "$bak"' EXIT
g++ -std=c++17 -Wall -Wextra -I"${ARDUINOJSON:?map met ArduinoJson.h}" firmware/test-host.cpp -o "$bak/t" -lmbedcrypto
node test/maak-vectoren.mjs > "$bak/v"
"$bak/t" test/scenario.json < "$bak/v" > "$bak/bon"
node test/lees-bon.mjs < "$bak/bon"
