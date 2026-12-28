/* =========================================================
   GEURPOST — firmware voor de geurmachine (ESP32)

   Dit bestand verbindt de losse delen met de buitenwereld:
     kern.h       wat de machine wel en niet doet (en de veiligheidsregels)
     geheim.h     codes en versleuteling
     berichten.h  JSON lezen
     portaal.h    het instelscherm
     pinnen.h     de bedrading

   De lamp:  snel knipperen  instelscherm staat open
             kort flitsje    zoekt verbinding
             ademen          er wacht een geur, druk op de knop
             aan             je ruikt nu
             uit             niets te doen
             2x kort         kan nu niet (rustpauze, of geur zit er niet in)
   De knop:  indrukken       ruik het oudste bericht, of stop
             vasthouden bij het insteken van de stekker: instelscherm
   ========================================================= */
#include <Arduino.h>
#include <DNSServer.h>
#include <Preferences.h>
#include <WebServer.h>
#include <WiFi.h>
#include <bootloader_random.h>
#include <esp_crt_bundle.h>
#include <esp_random.h>
#include <esp_timer.h>
#include <mqtt_client.h>
#include <sys/time.h>

#include "berichten.h"
#include "geheim.h"
#include "kern.h"
#include "pinnen.h"
#include "portaal.h"

SET_LOOP_TASK_STACK_SIZE(16 * 1024);   // de sleuteluitwisseling heeft wat ruimte nodig

static const char* VERSIE = "1.0.0";
static const char* POST_URI = "mqtts://broker.hivemq.com:8883";   // gelijk aan instellingen.js

static Preferences doos;
static geur::Kern kern;
static geur::Machine ik;
static std::string naam;
static bool geluid = false;

static esp_mqtt_client_handle_t mqtt = nullptr;
static std::string postUri, postGebruiker, postWachtwoord, onlineTopic;   // moeten blijven bestaan voor mqtt
static QueueHandle_t post;
static volatile bool verbonden = false, netVerbonden = false;

static std::vector<std::string> gezien;      // laatste opdrachten, tegen herhaling
static std::string melding;
static int64_t meldingTs = 0;
static int64_t weigerSinds = -10000;

struct Pakje { std::string topic, data; };

/* ---------- kleine hulpjes ---------- */
static int toeval(void*, unsigned char* b, size_t n) { esp_fill_random(b, n); return 0; }
static int64_t nuMs() { return esp_timer_get_time() / 1000; }
static int64_t klokMs() { timeval t; gettimeofday(&t, nullptr); return (int64_t)t.tv_sec * 1000 + t.tv_usec / 1000; }
static bool klokGelijk() { return time(nullptr) > 1700000000; }

static std::string voegSamen(const std::vector<std::string>& v) {
  std::string r;
  for (size_t i = 0; i < v.size(); i++) r += (i ? "," : "") + v[i];
  return r;
}
static std::vector<std::string> splits(const std::string& s) {
  std::vector<std::string> r;
  if (s.empty()) return r;
  size_t i = 0, j;
  while ((j = s.find(',', i)) != std::string::npos) { r.push_back(s.substr(i, j - i)); i = j + 1; }
  r.push_back(s.substr(i));
  return r;
}
static std::string lees(const char* k, const char* anders = "") { return doos.getString(k, anders).c_str(); }
static void bewaar(const char* k, const std::string& v) { doos.putString(k, v.c_str()); }

/* ---------- versturen ---------- */
static void stuur(const std::string& topic, const std::string& data, bool bewaren) {
  if (mqtt && verbonden) esp_mqtt_client_enqueue(mqtt, topic.c_str(), data.data(), data.size(), 1, bewaren, true);
}
static void stuurJson(const std::string& sleutel, const std::string& deel, JsonDocument& d) {
  std::string t, topic = ik.basis + "/" + deel;
  serializeJson(d, t);
  stuur(topic, geur::sluit(sleutel, topic, t, toeval), true);
}
static void stuurBon(const std::string& id, const char* stand) {
  JsonDocument d;
  d["s"] = stand;
  d["ts"] = klokMs() / 1000;
  stuurJson(ik.adresSleutel, "bon/" + id, d);
}
/* Voor afzenders: welke geuren zitten er in deze machine? */
static void stuurKaart() {
  JsonDocument d;
  d["naam"] = naam;
  JsonArray g = d["geuren"].to<JsonArray>();
  for (auto& x : kern.beschikbaar()) g.add(x);
  d["pub"] = geur::hex(ik.pub);
  stuurJson(ik.adresSleutel, "kaart", d);
}
static void stuurStand() {
  JsonDocument d;
  int64_t klok = klokMs(), nu = nuMs();
  d["naam"] = naam;
  JsonArray v = d["vakken"].to<JsonArray>();
  for (auto& x : kern.vakken) v.add(x);
  d["auto"] = kern.automatisch;
  d["geluid"] = geluid;
  d["versie"] = VERSIE;
  d["ts"] = klok;
  d["speelt"] = kern.nuId;
  d["speeltTot"] = kern.bezig ? klok + kern.nuTot - nu : 0;
  int64_t rust = kern.rustNog(nu, 5000);
  d["rustTot"] = rust > 0 ? klok + rust : 0;
  d["melding"] = melding;
  d["meldingTs"] = meldingTs;
  stuurJson(ik.baasSleutel, "stand", d);
}
static void ruimOp(const std::string& id) {
  stuur(ik.basis + "/in/" + id, "", true);
  stuur(ik.basis + "/bon/" + id, "", true);
}

/* ---------- spelen ---------- */
static void meld(geur::Start s) {
  if (s == geur::Start::Speelt) return;
  melding = s == geur::Start::Rust ? "rust" : s == geur::Start::GeenGeur ? "geengeur" : s == geur::Start::Bezig ? "bezig" : "onbekend";
  meldingTs = klokMs();
  weigerSinds = nuMs();
}
static void bewaarGehad() {
  bewaar("gehad", voegSamen(kern.gehad));
  for (auto& id : kern.vergeten) ruimOp(id);
  kern.vergeten.clear();
}
static void naStart(geur::Start s) {
  meld(s);
  if (s == geur::Start::GeenGeur) bewaarGehad();
  stuurStand();
}

/* ---------- binnenkomende post ---------- */
static void verwerkIn(const std::string& id, const std::string& data) {
  if (data.empty()) { kern.verwijder(id); return; }
  geur::Bytes tekst;
  geur::Bericht b;
  std::string topic = ik.basis + "/in/" + id;
  if (geur::zitIn(kern.gehad, id)) return;                       // scheelt rekenwerk na elke herstart
  if (!geur::openAls(ik, topic, data, tekst, toeval) || !geur::leesBericht(tekst, id, b)) return;
  switch (kern.ontvang(b, klokMs() / 1000)) {
    case geur::Ontvangst::Nieuw:
      stuurBon(id, "ontvangen");
      if (geluid && !kern.automatisch) tone(PIN_ZOEMER, 880, 180);
      break;
    case geur::Ontvangst::Verlopen: ruimOp(id); break;
    default: break;
  }
}
static void verwerkBaas(const std::string& data) {
  geur::Bytes tekst;
  geur::Opdracht o;
  if (!geur::open(ik.baasSleutel, ik.basis + "/baas", data, tekst) || !geur::leesOpdracht(tekst, o)) return;
  if (llabs(klokMs() - o.ts) > 5 * 60 * 1000 || geur::zitIn(gezien, o.n)) return;   // oud of herhaald
  gezien.push_back(o.n);
  if (gezien.size() > 64) gezien.erase(gezien.begin());

  if (o.doe == "speel") naStart(kern.speel(o.id, nuMs()));
  else if (o.doe == "proef") naStart(kern.proef(o.geur, nuMs()));
  else if (o.doe == "stop") kern.stop(nuMs());                    // loop() merkt het en meldt het
  else if (o.doe == "stel") {
    if (o.heeftNaam) { naam = o.naam; bewaar("naam", naam); }
    if (o.heeftVakken && !kern.bezig) { kern.vakken = o.vakken; bewaar("vakken", voegSamen(kern.vakken)); }
    if (o.heeftAuto) { kern.automatisch = o.automatisch; doos.putBool("auto", o.automatisch); }
    if (o.heeftGeluid) { geluid = o.geluid; doos.putBool("geluid", geluid); }
    stuurKaart();
    stuurStand();
  }
}

/* Draait in de taak van mqtt: alleen doorgeven, het echte werk gebeurt in loop(). */
static void opMqtt(void*, esp_event_base_t, int32_t soort, void* data) {
  auto e = static_cast<esp_mqtt_event_handle_t>(data);
  if (soort == MQTT_EVENT_CONNECTED) { verbonden = true; netVerbonden = true; }
  else if (soort == MQTT_EVENT_DISCONNECTED) verbonden = false;
  else if (soort == MQTT_EVENT_DATA && e->current_data_offset == 0 && e->data_len == e->total_data_len) {
    auto* p = new Pakje{std::string(e->topic, e->topic_len), std::string(e->data, e->data_len)};
    if (xQueueSend(post, &p, pdMS_TO_TICKS(200)) != pdTRUE) { delete p; kern.gemist = true; }
  }
}
static void haalPost() {
  esp_mqtt_client_subscribe(mqtt, (ik.basis + "/in/+").c_str(), 1);
}
static void startMqtt() {
  postUri = lees("uri", POST_URI);
  postGebruiker = lees("mqgeb");
  postWachtwoord = lees("mqww");
  onlineTopic = ik.basis + "/online";
  esp_mqtt_client_config_t c = {};
  c.broker.address.uri = postUri.c_str();
  if (postUri.rfind("mqtts://", 0) == 0) c.broker.verification.crt_bundle_attach = esp_crt_bundle_attach;
  if (!postGebruiker.empty()) {
    c.credentials.username = postGebruiker.c_str();
    c.credentials.authentication.password = postWachtwoord.c_str();
  }
  c.session.last_will.topic = onlineTopic.c_str();
  c.session.last_will.msg = "0";
  c.session.last_will.msg_len = 1;
  c.session.last_will.qos = 1;
  c.session.last_will.retain = 1;
  c.session.keepalive = 30;
  c.buffer.size = 6144;
  c.task.stack_size = 8192;
  mqtt = esp_mqtt_client_init(&c);
  esp_mqtt_client_register_event(mqtt, MQTT_EVENT_ANY, opMqtt, nullptr);
  esp_mqtt_client_start(mqtt);
}

/* ---------- instelscherm ---------- */
static void portaal() {
  WebServer web(80);
  DNSServer dns;
  bool herstart = false;
  digitalWrite(PIN_LAMP, HIGH);

  WiFi.mode(WIFI_AP_STA);
  int n = WiFi.scanNetworks();
  String netwerken;
  for (int i = 0; i < n; i++)
    if (WiFi.SSID(i).length()) netwerken += "<option value=\"" + htmlVeilig(WiFi.SSID(i)) + "\">";
  WiFi.softAP("Geurpost", "geurpost");
  dns.start(53, "*", WiFi.softAPIP());

  web.on("/bewaar", HTTP_POST, [&]() {
    String ssid = web.arg("ssid");
    if (ssid.length()) {
      /* Leeg wachtwoord bij hetzelfde netwerk = niets veranderen */
      if (web.arg("ww").length() || ssid != doos.getString("ssid", "")) doos.putString("ww", web.arg("ww"));
      doos.putString("ssid", ssid);
    }
    if (web.arg("naam").length()) bewaar("naam", geur::kort(web.arg("naam").c_str(), 120));
    String uri = web.arg("uri");
    uri.trim();
    if (uri.startsWith("mqtt")) doos.putString("uri", uri);
    doos.putString("mqgeb", web.arg("mqgeb"));
    if (web.arg("mqww").length() || !web.arg("mqgeb").length()) doos.putString("mqww", web.arg("mqww"));
    if (web.hasArg("nieuw")) {
      geur::Bytes b(10, '\0');
      esp_fill_random(&b[0], 10);
      bewaar("sleutel", geur::naarCode(b));
      doos.remove("gehad");
    }
    String sleutel = geur::toonCode("sleutel", lees("sleutel")).c_str();
    web.send(200, "text/html; charset=utf-8", String(FPSTR(PORTAAL_KOP)) +
      "<h1>Klaar.</h1><section><p>De machine start opnieuw en zoekt je wifi. Verbind je telefoon weer met je gewone wifi, open Geurpost, "
      "kies <b>Machine</b> en plak daar je sleutel:</p><p class=\"code\">" + sleutel + "</p>" + FPSTR(PORTAAL_KOPIEER) +
      "</section><section><p>Knippert de lamp na een minuut nog steeds kort? Dan klopt het wifi-wachtwoord waarschijnlijk niet. "
      "Haal de stekker eruit, houd de knop ingedrukt en steek hem er weer in.</p></section>" + FPSTR(PORTAAL_VOET));
    herstart = true;
  });
  web.onNotFound([&]() {
    if (web.hostHeader() != WiFi.softAPIP().toString()) {          // zo springt het scherm vanzelf open
      web.sendHeader("Location", "http://" + WiFi.softAPIP().toString() + "/");
      web.send(302, "text/plain", "");
      return;
    }
    web.send(200, "text/html; charset=utf-8", String(FPSTR(PORTAAL_KOP)) +
      "<h1>Je geurmachine instellen</h1><form method=\"post\" action=\"/bewaar\"><section><h2>Wifi</h2>"
      "<label for=\"s\">Netwerk (alleen 2,4 GHz)</label><input id=\"s\" name=\"ssid\" list=\"l\" required autocomplete=\"off\" value=\"" +
      htmlVeilig(doos.getString("ssid", "")) + "\"><datalist id=\"l\">" + netwerken + "</datalist>"
      "<label for=\"w\">Wachtwoord</label><input id=\"w\" name=\"ww\" type=\"password\" autocomplete=\"off\">"
      "<label for=\"n\">Naam van deze machine</label><input id=\"n\" name=\"naam\" maxlength=\"40\" value=\"" +
      htmlVeilig(naam.c_str()) + "\"></section><section><h2>Jouw sleutel</h2><p>Hiermee bedien je de machine vanuit de app. "
      "Houd hem voor jezelf.</p><p class=\"code\">" + String(geur::toonCode("sleutel", ik.sleutel).c_str()) + "</p>" + FPSTR(PORTAAL_KOPIEER) +
      "<label><input type=\"checkbox\" name=\"nieuw\" value=\"1\">Maak een nieuwe sleutel. Iedereen met je oude geuradres kan dan niets meer sturen.</label>"
      "</section><section><h2>Postdienst</h2><p>Laat dit staan, tenzij je een eigen MQTT-broker gebruikt.</p>"
      "<label for=\"u\">Adres</label><input id=\"u\" name=\"uri\" value=\"" + htmlVeilig(lees("uri", POST_URI).c_str()) + "\">"
      "<label for=\"g\">Gebruiker</label><input id=\"g\" name=\"mqgeb\" autocomplete=\"off\" value=\"" + htmlVeilig(lees("mqgeb").c_str()) + "\">"
      "<label for=\"p\">Wachtwoord</label><input id=\"p\" name=\"mqww\" type=\"password\" autocomplete=\"off\"></section>"
      "<button>Bewaar en start</button></form>" + FPSTR(PORTAAL_VOET));
  });
  web.begin();

  int64_t begin = nuMs(), klaar = 0;
  while (true) {
    dns.processNextRequest();
    web.handleClient();
    digitalWrite(PIN_LAMP, (nuMs() / 150) % 2);
    if (herstart && !klaar) klaar = nuMs();
    if (klaar && nuMs() - klaar > 2500) ESP.restart();
    /* Per ongeluk geopend? Na tien minuten gaat de machine weer gewoon aan het werk. */
    if (!klaar && doos.getString("ssid", "").length() && nuMs() - begin > 600000 && !WiFi.softAPgetStationNum()) ESP.restart();
    delay(5);
  }
}

/* ---------- lamp en knop ---------- */
static void lamp(int64_t t) {
  int v = 0;
  if (t - weigerSinds < 600) v = (t - weigerSinds) % 300 < 120 ? 255 : 0;
  else if (kern.bezig) v = 255;
  else if (!verbonden) v = t % 2000 < 60 ? 160 : 0;
  else if (!kern.wacht.empty()) { int f = t % 3000; v = 12 + (f < 1500 ? f : 3000 - f) * 200 / 1500; }
  analogWrite(PIN_LAMP, v);
}
static bool ingedrukt(int64_t t) {
  static bool stabiel = false, vorige = false;
  static int64_t sinds = 0;
  bool nu = digitalRead(PIN_KNOP) == LOW;
  if (nu != vorige) { vorige = nu; sinds = t; }
  if (t - sinds > 30 && nu != stabiel) { stabiel = nu; return nu; }
  return false;
}

/* ---------- start ---------- */
void setup() {
  for (uint8_t p : PIN_VENTILATOR) { pinMode(p, OUTPUT); digitalWrite(p, LOW); }
  pinMode(PIN_KNOP, INPUT_PULLUP);
  pinMode(PIN_LAMP, OUTPUT);
  Serial.begin(115200);

  doos.begin("geurpost");
  std::string sleutel = lees("sleutel");
  if (sleutel.size() != 16) {
    bootloader_random_enable();                                   // echte ruis, ook zonder wifi
    geur::Bytes b(10, '\0');
    esp_fill_random(&b[0], 10);
    bootloader_random_disable();
    sleutel = geur::naarCode(b);
    bewaar("sleutel", sleutel);
  }
  naam = lees("naam", "Geurmachine");
  auto vakken = splits(lees("vakken"));
  if (vakken.size() == geur::VAKKEN) kern.vakken = vakken;
  kern.gehad = splits(lees("gehad"));
  kern.automatisch = doos.getBool("auto", false);
  geluid = doos.getBool("geluid", false);
  if (!geur::maakMachine(sleutel, ik, toeval)) { Serial.println("Sleutel maken mislukt"); delay(3000); ESP.restart(); }

  Serial.printf("\nGeurpost %s\n%s\n%s\n", VERSIE, geur::toonCode("sleutel", sleutel).c_str(), geur::toonCode("geur", ik.adres).c_str());

  delay(50);
  if (digitalRead(PIN_KNOP) == LOW || lees("ssid").empty()) portaal();

  post = xQueueCreate(24, sizeof(Pakje*));
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(lees("ssid").c_str(), lees("ww").c_str());
  configTime(0, 0, "nl.pool.ntp.org", "time.google.com");
  enableLoopWDT();                                                // hangt er iets, dan herstart: ventilatoren uit
}

void loop() {
  int64_t t = nuMs();

  /* Pas naar de broker als de klok gelijk staat; anders zijn oude opdrachten niet te herkennen. */
  if (!mqtt && WiFi.status() == WL_CONNECTED && klokGelijk()) startMqtt();

  if (netVerbonden) {
    netVerbonden = false;
    stuur(onlineTopic, "1", true);
    esp_mqtt_client_subscribe(mqtt, (ik.basis + "/baas").c_str(), 1);
    haalPost();
    stuurKaart();
    stuurStand();
  }

  Pakje* p;
  if (post && xQueueReceive(post, &p, 0) == pdTRUE) {
    const std::string in = ik.basis + "/in/";
    if (p->topic == ik.basis + "/baas") verwerkBaas(p->data);
    else if (p->topic.rfind(in, 0) == 0 && geur::goedeId(p->topic.substr(in.size()))) verwerkIn(p->topic.substr(in.size()), p->data);
    delete p;
  }

  if (ingedrukt(t)) {
    if (kern.bezig) kern.stop(t);
    else if (!kern.wacht.empty()) naStart(kern.speel("", t));
  }

  uint8_t aan = kern.tik(t);
  for (int i = 0; i < geur::VAKKEN; i++) digitalWrite(PIN_VENTILATOR[i], (aan >> i) & 1);
  lamp(t);

  /* Begon of eindigde er net iets? */
  static bool was = false;
  static std::string wasId;
  if (kern.bezig != was || kern.nuId != wasId) {
    if (kern.bezig && !kern.nuId.empty()) { stuurBon(kern.nuId, "geroken"); bewaarGehad(); }
    was = kern.bezig;
    wasId = kern.nuId;
    stuurStand();
    if (!was && kern.gemist) { kern.gemist = false; haalPost(); }  // er lag nog post op de broker
  }
  delay(10);
}
