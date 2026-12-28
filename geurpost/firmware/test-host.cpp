/* Draait de firmware-logica op een gewone computer. Zie ../test/firmware.sh */
#include <cassert>
#include <cstdio>
#include <fstream>
#include <iostream>
#include <map>
#include <random>
#include <sstream>

#include "include/berichten.h"
#include "include/geheim.h"

using namespace geur;

static int rng(void*, unsigned char* b, size_t n) {
  static std::random_device rd;
  while (n--) *b++ = rd();
  return 0;
}
static Bytes vanHex(const std::string& h) {
  Bytes r;
  for (size_t i = 0; i + 1 < h.size(); i += 2) r += (char)std::stoi(h.substr(i, 2), nullptr, 16);
  return r;
}
#define EIS(x) do { if (!(x)) { fprintf(stderr, "MIS regel %d: %s (%s)\n", __LINE__, #x, waar.c_str()); exit(1); } } while (0)

static void scenarios(const char* pad) {
  std::map<Ontvangst, std::string> O{{Ontvangst::Nieuw, "nieuw"}, {Ontvangst::Dubbel, "dubbel"}, {Ontvangst::Verlopen, "verlopen"}, {Ontvangst::Vol, "vol"}, {Ontvangst::Ongeldig, "ongeldig"}};
  std::map<Start, std::string> S{{Start::Speelt, "speelt"}, {Start::Bezig, "bezig"}, {Start::Rust, "rust"}, {Start::Onbekend, "onbekend"}, {Start::GeenGeur, "geengeur"}};
  std::ifstream f(pad);
  JsonDocument d;
  std::string waar = pad;
  EIS(!deserializeJson(d, f));
  for (JsonObject sc : d.as<JsonArray>()) {
    Kern k;
    int teller = 0, nr = 0;
    k.automatisch = sc["instel"]["auto"] | false;
    for (JsonObject st : sc["stappen"].as<JsonArray>()) {
      int64_t t = st["t"];
      std::string is = st["is"] | "";
      waar = sc["naam"].as<std::string>() + ", stap " + std::to_string(nr++);
      auto maak = [](std::string id, int64_t ts, int duur) { Bericht b; b.id = id; b.ts = ts; b.duur = duur; return b; };
      if (st["ontvang"].is<JsonObject>()) {
        JsonObject o = st["ontvang"];
        Bericht b = maak(o["id"], o["ts"], o["duur"]);
        for (JsonArray g : o["geuren"].as<JsonArray>()) b.geuren.push_back({g[0].as<std::string>(), g[1]});
        EIS(O[k.ontvang(b, st["nuSec"])] == is);
      } else if (st["speel"].is<const char*>()) EIS(S[k.speel(st["speel"], t)] == is);
      else if (st["proef"].is<const char*>()) EIS(S[k.proef(st["proef"], t)] == is);
      else if (st["tik"].is<int>()) EIS(k.tik(t) == st["tik"].as<int>());
      else if (st["rust"].is<int>()) EIS(k.rustNog(t, st["nodig"]) == st["rust"].as<int64_t>());
      else if (st["stop"] | false) k.stop(t);
      else if (st["vul"].is<JsonObject>()) {
        for (int n = 0; n < st["vul"]["aantal"].as<int>(); n++) {
          Bericht b = maak("v" + std::to_string(teller++), 1, st["vul"]["duur"]);
          b.geuren.push_back({st["vul"]["geur"].as<std::string>(), 3});
          EIS(k.ontvang(b, 1) == Ontvangst::Nieuw);
        }
      } else if (st["speelReeks"].is<int>()) {
        int64_t elke = st["elke"];
        for (int n = 0; n < st["speelReeks"].as<int>(); n++) {
          k.tik(t + n * elke);
          EIS(k.speel("", t + n * elke) == Start::Speelt);
          k.tik(t + (n + 1) * elke - 1);
        }
      }
    }
    std::cerr << "ok  " << sc["naam"].as<std::string>() << "\n";
  }
}

int main(int, char** argv) {
  scenarios(argv[1]);
  std::string waar = "vectoren", sleutel, adres, basis, pub, id, env, baas;
  std::cin >> sleutel >> adres >> basis >> pub >> id >> env >> baas;
  Machine m;
  EIS(maakMachine(sleutel, m, rng));
  EIS(m.adres == adres);
  EIS(m.basis == basis);
  EIS(hex(m.pub) == pub);

  Bytes tekst;
  EIS(openAls(m, basis + "/in/" + id, vanHex(env), tekst, rng));
  EIS(!openAls(m, basis + "/in/0000000000000000", vanHex(env), tekst, rng));
  EIS(openAls(m, basis + "/in/" + id, vanHex(env), tekst, rng));
  Bericht b;
  EIS(leesBericht(tekst, id, b));
  EIS(b.duur == 20 && b.ts == 1700000000 && b.geuren.size() == 2 && b.geuren[0].geur == "koffie" && b.geuren[0].sterkte == 2);
  EIS(!leesBericht("{\"geuren\":{\"koffie\":7}}", id, b));
  EIS(!leesBericht("[1,2", id, b));

  EIS(open(m.baasSleutel, basis + "/baas", vanHex(baas), tekst));
  EIS(!open(m.adresSleutel, basis + "/baas", vanHex(baas), tekst));
  EIS(open(m.baasSleutel, basis + "/baas", vanHex(baas), tekst));
  Opdracht o;
  EIS(leesOpdracht(tekst, o));
  EIS(o.doe == "stel" && o.naam == "Keukentafel" && o.vakken.size() == 6 && o.vakken[1].empty() && o.vakken[2] == "roos");
  EIS(o.heeftAuto && o.automatisch && !o.heeftGeluid && o.ts == 1700000000123LL);
  std::cerr << "ok  berichten van de app openen en lezen\n";

  EIS(kort("café", 4) == "caf" && kort("café", 5) == "café" && kort("☕☕", 5) == "☕" && kort("", 3).empty());

  std::string topic = basis + "/bon/" + id;
  std::cout << topic << "\n" << hex(sluit(m.adresSleutel, topic, "{\"s\":\"geroken\"}", rng)) << "\n";
}
