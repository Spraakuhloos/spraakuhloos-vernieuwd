/* GEURPOST — JSON lezen. Alles wat van buiten komt gaat hier doorheen. */
#pragma once
#include <ArduinoJson.h>

#include "kern.h"

namespace geur {

/* Inkorten zonder een teken doormidden te knippen (é = 2 bytes, ☕ = 3) */
inline std::string kort(const std::string& s, size_t max) {
  if (s.size() <= max) return s;
  while (max > 0 && ((unsigned char)s[max] & 0xC0) == 0x80) max--;
  return s.substr(0, max);
}
inline bool goedeId(const std::string& s) {
  return s.size() == 16 && s.find_first_not_of("0123456789abcdef") == std::string::npos;
}
inline bool goedeGeur(const std::string& s) {
  return s.size() >= 2 && s.size() <= 20 && s.find_first_not_of("abcdefghijklmnopqrstuvwxyz") == std::string::npos;
}

/* `id` komt uit de topic, zodat een bericht niet onder een ander nummer kan binnenkomen. */
inline bool leesBericht(const std::string& json, const std::string& id, Bericht& b) {
  JsonDocument d;
  if (deserializeJson(d, json) || !goedeId(id) || !d["geuren"].is<JsonObject>()) return false;
  b.id = id;
  b.ts = d["ts"] | (int64_t)0;
  b.duur = std::min(MAX_DUUR, std::max(3, d["duur"] | 10));
  b.geuren.clear();
  for (JsonPair p : d["geuren"].as<JsonObject>()) {
    std::string g = p.key().c_str();
    int s = p.value() | 0;
    if (goedeGeur(g) && s >= 1 && s <= 3) b.geuren.push_back({g, s});
  }
  return !b.geuren.empty() && b.geuren.size() <= 3;
}

struct Opdracht {
  std::string doe, id, geur, n;
  int64_t ts = 0;
  bool heeftNaam = false, heeftVakken = false, heeftAuto = false, heeftGeluid = false;
  std::string naam;
  std::vector<std::string> vakken;
  bool automatisch = false, geluid = false;
};

inline bool leesOpdracht(const std::string& json, Opdracht& o) {
  JsonDocument d;
  if (deserializeJson(d, json)) return false;
  o.doe = d["doe"] | "";
  o.n = d["n"] | "";
  o.ts = d["ts"] | (int64_t)0;
  o.id = d["id"] | "";
  o.geur = d["geur"] | "";
  if (o.doe.empty() || !goedeId(o.n) || o.ts <= 0) return false;
  if ((o.heeftNaam = d["naam"].is<const char*>())) o.naam = kort(d["naam"].as<const char*>(), 120);
  if ((o.heeftVakken = d["vakken"].is<JsonArray>())) {
    for (JsonVariant v : d["vakken"].as<JsonArray>()) {
      std::string g = v | "";
      o.vakken.push_back(goedeGeur(g) ? g : "");
    }
    o.vakken.resize(VAKKEN);
  }
  if ((o.heeftAuto = d["auto"].is<bool>())) o.automatisch = d["auto"];
  if ((o.heeftGeluid = d["geluid"].is<bool>())) o.geluid = d["geluid"];
  return true;
}

}  // namespace geur
