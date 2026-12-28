/* =========================================================
   GEURPOST — het gedrag van de geurmachine (C++)
   Spiegelbeeld van ../../machine-kern.js. Pure logica: geen wifi, geen
   pinnen, tijd komt van buiten. Beide versies draaien dezelfde
   test/scenario.json. Wijzig je hier iets, wijzig het daar dan ook.
   ========================================================= */
#pragma once
#include <algorithm>
#include <cstdint>
#include <string>
#include <vector>

namespace geur {

constexpr int VAKKEN = 6;
constexpr int MAX_DUUR = 30;             // seconden per bericht
constexpr int64_t RUST_MS = 60000;       // verplichte pauze na een bericht
constexpr int64_t BUDGET_MS = 150000;    // voorraad geurtijd; vult per uur een keer bij,
constexpr int64_t UUR_MS = 3600000;      // dus nooit meer dan 2x dit (5 minuten) per uur
constexpr int64_t PULS_MS = 1000;
constexpr int64_t PROEF_MS = 3000;
constexpr size_t MAX_WACHT = 8;
constexpr size_t MAX_GEHAD = 32;
constexpr int64_t HOUDBAAR_S = 7 * 24 * 3600;

struct Toon { std::string geur; int sterkte; };
struct Bericht { std::string id; int64_t ts = 0; int duur = 10; std::vector<Toon> geuren; };
struct Kanaal { int vak; int sterkte; };

enum class Ontvangst { Nieuw, Dubbel, Verlopen, Vol, Ongeldig };
enum class Start { Speelt, Bezig, Rust, Onbekend, GeenGeur };

inline bool zitIn(const std::vector<std::string>& v, const std::string& s) {
  return std::find(v.begin(), v.end(), s) != v.end();
}

class Kern {
 public:
  std::vector<std::string> vakken = {"koffie", "kaneel", "sinaasappel", "lavendel", "cederhout", "munt"};
  bool automatisch = false;
  std::vector<Bericht> wacht;
  std::vector<std::string> gehad;
  std::vector<std::string> vergeten;  // uit `gehad` geduwd: mag van de broker af
  bool gemist = false;                // er paste iets niet in de wachtrij

  bool bezig = false;
  std::string nuId;
  int64_t nuVan = 0, nuTot = 0, rustTot = 0;
  std::vector<Kanaal> kanalen;

  std::vector<std::string> beschikbaar() const {
    std::vector<std::string> r;
    for (auto& g : vakken) if (!g.empty()) r.push_back(g);
    return r;
  }

  Ontvangst ontvang(Bericht b, int64_t nuSec) {
    if (b.id.empty() || b.geuren.empty() || b.geuren.size() > 3) return Ontvangst::Ongeldig;
    if (zitIn(gehad, b.id)) return Ontvangst::Dubbel;
    for (auto& w : wacht) if (w.id == b.id) return Ontvangst::Dubbel;
    if (b.ts + HOUDBAAR_S < nuSec) return Ontvangst::Verlopen;
    if (wacht.size() >= MAX_WACHT) { gemist = true; return Ontvangst::Vol; }
    b.duur = std::min(MAX_DUUR, std::max(3, b.duur));
    wacht.push_back(b);
    std::stable_sort(wacht.begin(), wacht.end(), [](const Bericht& x, const Bericht& y) { return x.ts < y.ts; });
    return Ontvangst::Nieuw;
  }

  void verwijder(const std::string& id) {
    wacht.erase(std::remove_if(wacht.begin(), wacht.end(), [&](const Bericht& w) { return w.id == id; }), wacht.end());
  }

  int64_t rustNog(int64_t nuMs, int64_t nodigMs) {
    vulBudget(nuMs);
    int64_t pauze = std::max<int64_t>(0, rustTot - nuMs);
    int64_t tekort = std::max<int64_t>(0, nodigMs - budget_);
    return std::max(pauze, (tekort * UUR_MS + BUDGET_MS - 1) / BUDGET_MS);
  }

  /* Leeg id = het oudste wachtende bericht (de knop op de machine). */
  Start speel(const std::string& id, int64_t nuMs) {
    if (bezig) return Start::Bezig;
    size_t i = 0;
    if (!id.empty()) while (i < wacht.size() && wacht[i].id != id) i++;
    if (i >= wacht.size()) return Start::Onbekend;
    Bericht b = wacht[i];
    if (rustNog(nuMs, b.duur * 1000LL) > 0) return Start::Rust;
    wacht.erase(wacht.begin() + i);
    gehad.push_back(b.id);
    if (gehad.size() > MAX_GEHAD) { vergeten.push_back(gehad.front()); gehad.erase(gehad.begin()); }
    auto vrij = beschikbaar();
    std::vector<Kanaal> k;
    for (auto& t : b.geuren) if (zitIn(vrij, t.geur)) k.push_back({vakVan(t.geur), std::min(3, std::max(1, t.sterkte))});
    if (k.empty()) return Start::GeenGeur;
    begin(b.id, k, nuMs, b.duur * 1000LL);
    return Start::Speelt;
  }

  Start proef(const std::string& g, int64_t nuMs) {
    if (bezig) return Start::Bezig;
    int vak = vakVan(g);
    if (g.empty() || vak < 0) return Start::GeenGeur;
    vulBudget(nuMs);
    if (budget_ < PROEF_MS) return Start::Rust;
    begin("", {{vak, 3}}, nuMs, PROEF_MS);
    return Start::Speelt;
  }

  void stop(int64_t nuMs) {
    if (!bezig) return;
    vulBudget(nuMs);
    budget_ = std::max<int64_t>(0, budget_ - (std::min(nuMs, nuTot) - nuVan));
    if (!nuId.empty()) rustTot = nuMs + RUST_MS;
    bezig = false;
    nuId.clear();
    kanalen.clear();
  }

  /* Eén bit per vak: ventilator aan of uit. Sterkte = seconden aan per 3 seconden. */
  uint8_t tik(int64_t nuMs) {
    if (bezig && nuMs >= nuTot) stop(nuTot);
    if (!bezig && automatisch && !wacht.empty()) speel("", nuMs);
    if (!bezig) return 0;
    int64_t t = nuMs - nuVan;
    uint8_t bits = 0;
    for (size_t i = 0; i < kanalen.size(); i++)
      if ((t + (int64_t)i * PULS_MS) % (3 * PULS_MS) < kanalen[i].sterkte * PULS_MS) bits |= 1 << kanalen[i].vak;
    return bits;
  }

 private:
  int64_t budget_ = BUDGET_MS, budgetVan_ = 0;

  int vakVan(const std::string& g) const {
    auto it = std::find(vakken.begin(), vakken.end(), g);
    return it == vakken.end() ? -1 : (int)(it - vakken.begin());
  }
  void vulBudget(int64_t nuMs) {
    int64_t erbij = (nuMs - budgetVan_) * BUDGET_MS / UUR_MS;
    if (erbij > 0) {
      budget_ = std::min(BUDGET_MS, budget_ + erbij);
      budgetVan_ += erbij * UUR_MS / BUDGET_MS;
    }
  }
  void begin(const std::string& id, const std::vector<Kanaal>& k, int64_t nuMs, int64_t duurMs) {
    bezig = true; nuId = id; nuVan = nuMs; nuTot = nuMs + duurMs; kanalen = k;
  }
};

}  // namespace geur
