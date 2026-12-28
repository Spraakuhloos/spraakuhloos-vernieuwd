/* =========================================================
   GEURPOST — het instelscherm
   De machine maakt zelf een wifi-netwerk "Geurpost". Wie daarmee verbindt
   krijgt deze pagina: wifi kiezen, naam geven, sleutel overnemen.
   ========================================================= */
#pragma once
#include <Arduino.h>

inline String htmlVeilig(const String& s) {
  String r;
  for (char c : s) {
    switch (c) {
      case '&': r += "&amp;"; break;
      case '<': r += "&lt;"; break;
      case '>': r += "&gt;"; break;
      case '"': r += "&quot;"; break;
      case '\'': r += "&#39;"; break;
      default: r += c;
    }
  }
  return r;
}

static const char PORTAAL_KOP[] PROGMEM = R"HTML(<!DOCTYPE html><html lang="nl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Geurpost instellen</title><style>
*{box-sizing:border-box}body{margin:0;background:#2cc3c7;color:#0a0a0a;font:17px/1.5 system-ui,sans-serif}
main{max-width:30rem;margin:0 auto;padding:1.5rem 1.25rem 3rem}h1{font-size:2rem;line-height:1.1;margin:.5rem 0 1rem}
section{background:#fff;border-radius:18px;padding:1.25rem;margin:0 0 1rem}h2{font-size:1.15rem;margin:0 0 .5rem}p{margin:0 0 .75rem}
label{display:block;font-weight:700;margin:.9rem 0 .3rem}input,select{width:100%;font:inherit;padding:.7rem;border:2px solid #0a0a0a;border-radius:10px;background:#fff;color:#0a0a0a}
input[type=checkbox]{width:1.4rem;height:1.4rem;vertical-align:-.3rem;margin-right:.5rem}
button{font:inherit;font-weight:700;padding:.85rem 1.2rem;border:0;border-radius:999px;background:#0a0a0a;color:#fff;margin-top:1rem;width:100%}
.code{font:700 1.15rem/1.4 ui-monospace,monospace;background:#e6f8f8;padding:.8rem;border-radius:10px;user-select:all;-webkit-user-select:all;overflow-wrap:anywhere}
:focus-visible{outline:3px solid #0a0a0a;outline-offset:3px}</style></head><body><main>)HTML";

static const char PORTAAL_VOET[] PROGMEM = R"HTML(</main></body></html>)HTML";

static const char PORTAAL_KOPIEER[] PROGMEM = R"HTML(<button type="button" id="k">Kopieer sleutel</button>
<script>document.getElementById('k').onclick=function(){var c=document.querySelector('.code'),r=document.createRange(),s=getSelection();
r.selectNodeContents(c);s.removeAllRanges();s.addRange(r);this.textContent=document.execCommand('copy')?'Gekopieerd':'Houd de code ingedrukt om te kopieren'}</script>)HTML";
