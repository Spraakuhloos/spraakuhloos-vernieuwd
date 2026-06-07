// ============== MOBILE NAV TOGGLE ==============
const navToggle = document.querySelector('.nav-toggle');
const nav = document.getElementById('primary-nav');
if (navToggle && nav) {
  navToggle.addEventListener('click', () => {
    const isOpen = nav.classList.toggle('is-open');
    navToggle.setAttribute('aria-expanded', String(isOpen));
  });
  nav.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
    nav.classList.remove('is-open');
    navToggle.setAttribute('aria-expanded', 'false');
  }));
}

// ============== SCROLL REVEAL ==============
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (!reduceMotion && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        e.target.classList.add('is-visible');
        io.unobserve(e.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('.reveal').forEach(el => io.observe(el));
} else {
  document.querySelectorAll('.reveal').forEach(el => el.classList.add('is-visible'));
}

// ============== DEMO FORM HANDLER ==============
document.querySelectorAll('form[data-demo]').forEach(form => {
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const required = form.querySelectorAll('[required]');
    let valid = true;
    required.forEach(input => { if (!input.value.trim()) valid = false; });
    if (!valid) { return; }
    const btn = form.querySelector('[type="submit"]');
    if (btn) {
      const original = btn.textContent;
      btn.textContent = btn.dataset.successMessage || (currentLang() === 'en' ? 'Thanks — we’ll be in touch soon.' : 'Bedankt — we komen snel bij je terug.');
      btn.disabled = true;
      setTimeout(() => { btn.textContent = original; btn.disabled = false; form.reset(); }, 4500);
    }
  });
});

// Mailchimp-formulieren — JSONP-submit zodat bezoeker op onze pagina blijft
// (Mailchimp's standaard /subscribe/post redirect anders naar list-manage.com)
document.querySelectorAll('form[data-mailchimp]').forEach(form => {
  form.addEventListener('submit', (e) => {
    e.preventDefault();

    // Validatie
    const required = form.querySelectorAll('[required]');
    let valid = true;
    required.forEach(input => { input.classList.remove('is-invalid'); if (!input.value.trim()) { valid = false; input.classList.add('is-invalid'); } });
    if (!valid) return;

    const btn = form.querySelector('[type="submit"]');
    const original = btn ? btn.textContent : '';
    if (btn) {
      btn.disabled = true;
      btn.textContent = document.documentElement.lang === 'en' ? 'Subscribing…' : 'Aanmelden…';
    }

    // Build JSONP URL: /post → /post-json + callback parameter
    const action = form.getAttribute('action').replace('/post?', '/post-json?');
    const data = new URLSearchParams(new FormData(form));
    const cb = 'mc_cb_' + Date.now();
    const url = action + '&' + data.toString() + '&c=' + cb;

    function done(success, msg) {
      if (!btn) return;
      btn.textContent = msg;
      if (success) {
        btn.style.background = 'var(--green)';
        btn.style.borderColor = 'var(--green)';
        btn.style.color = 'var(--paper)';
        form.reset();
      } else {
        btn.style.background = 'var(--red)';
        btn.style.borderColor = 'var(--red)';
        btn.style.color = 'var(--paper)';
        btn.disabled = false;
      }
      setTimeout(() => {
        btn.textContent = original;
        btn.style.background = '';
        btn.style.borderColor = '';
        btn.style.color = '';
        if (success) btn.disabled = false;
      }, 10000);
    }

    // JSONP-callback installeren
    window[cb] = (resp) => {
      delete window[cb];
      if (script.parentNode) script.parentNode.removeChild(script);
      clearTimeout(timer);
      const ok = resp && resp.result === 'success';
      const succesMsg = form.dataset.successMessage ||
        (document.documentElement.lang === 'en' ? 'Thanks — check your inbox!' : 'Bedankt — check je inbox!');
      // Vertaling van Mailchimp's foutboodschappen
      let errMsg = (resp && resp.msg) || 'Er ging iets mis. Probeer opnieuw.';
      if (errMsg.match(/already subscribed/i)) errMsg = document.documentElement.lang === 'en'
        ? 'You\'re already subscribed — thanks!'
        : 'Je staat al ingeschreven — bedankt!';
      done(ok, ok ? succesMsg : errMsg);
    };

    // Timeout van 12s — script tag fail = error
    const timer = setTimeout(() => {
      if (window[cb]) {
        delete window[cb];
        if (script.parentNode) script.parentNode.removeChild(script);
        done(false, document.documentElement.lang === 'en'
          ? 'Something went wrong — try again later.'
          : 'Er ging iets mis — probeer het later opnieuw.');
      }
    }, 12000);

    const script = document.createElement('script');
    script.src = url;
    script.onerror = () => {
      delete window[cb];
      clearTimeout(timer);
      done(false, document.documentElement.lang === 'en'
        ? 'Could not reach Mailchimp.'
        : 'Mailchimp niet bereikbaar.');
    };
    document.body.appendChild(script);
  });
});

// FormSubmit-formulieren (echte verzending via formsubmit.co AJAX-endpoint)
// — verstuurt naar het emailadres in de action URL, toont eigen succes/fout-melding
document.querySelectorAll('form[data-formsubmit]').forEach(form => {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const required = form.querySelectorAll('[required]');
    let valid = true;
    required.forEach(input => { input.classList.remove('is-invalid'); if (!input.value.trim()) { valid = false; input.classList.add('is-invalid'); } });
    if (!valid) return;

    const btn = form.querySelector('[type="submit"]');
    const original = btn ? btn.textContent : '';
    if (btn) {
      btn.disabled = true;
      btn.textContent = document.documentElement.lang === 'en' ? 'Sending…' : 'Versturen…';
    }

    // Wissel form-action naar de AJAX-variant (zelfde endpoint, andere pad)
    const action = form.getAttribute('action').replace(
      'https://formsubmit.co/',
      'https://formsubmit.co/ajax/'
    );
    const data = new FormData(form);

    try {
      const res = await fetch(action, {
        method: 'POST',
        body: data,
        headers: { 'Accept': 'application/json' }
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      // Succes — toon bevestigingsbericht, leeg het formulier
      const msg = form.dataset.successMessage ||
        (document.documentElement.lang === 'en'
          ? 'Thanks — we’ll be in touch soon.'
          : 'Bedankt — we komen snel bij je terug.');
      if (btn) { btn.textContent = msg; btn.style.background = 'var(--green)'; btn.style.borderColor = 'var(--green)'; btn.style.color = 'var(--paper)'; }
      form.reset();
      setTimeout(() => {
        if (btn) { btn.textContent = original; btn.disabled = false; btn.style.background = ''; btn.style.borderColor = ''; btn.style.color = ''; }
      }, 8000);
    } catch (err) {
      console.error('[FormSubmit] verzending mislukt:', err);
      if (btn) {
        btn.textContent = document.documentElement.lang === 'en'
          ? 'Something went wrong — try again or mail us directly.'
          : 'Er ging iets mis — probeer opnieuw of mail ons direct.';
        btn.style.background = 'var(--red)';
        btn.style.borderColor = 'var(--red)';
        btn.style.color = 'var(--paper)';
        btn.disabled = false;
      }
      setTimeout(() => {
        if (btn) { btn.textContent = original; btn.style.background = ''; btn.style.borderColor = ''; btn.style.color = ''; }
      }, 6000);
    }
  });
});

// ============== LANGUAGE SWITCHER ==============
// Auto-translates every visible text node on the page using the NL→EN dictionary below.
// To add a translation: add a "Nederlandse tekst": "English text" entry.

const NL_EN = {
  // Navigation
  "Wat we doen": "What we do",
  "Over ons": "About",
  "Agency": "Agency",
  "Steun ons": "Support us",
  "Merchandise": "Merch",
  "Nieuws": "News",
  "Toegankelijkheid": "Accessibility",
  "Contact": "Contact",
  "Voorlezen": "Read aloud",
  "Stop voorlezen": "Stop reading",
  "Evenementfoto van 8 zittende vrouwen op een podium, waarvan er drie in een rolstoel zitten. De vrouwen kijken allemaal naar de 4e persoon van links, die aan het praten is.":
    "Event photo of 8 seated women on a stage, three of whom are in a wheelchair. The women are all looking at the 4th person from the left, who is speaking.",
  "Menu": "Menu",
  "Direct naar de inhoud": "Skip to content",
  "Taal kiezen": "Choose language",

  // Hero (homepage)
  "Sinds 2014 · Rotterdam": "Since 2014 · Rotterdam",
  "Waar": "Where",
  "spoken word": "spoken word",
  "thuiskomt.": "comes home.",
  "Festivals, open mics, workshops en een agency vol woordkunstenaars. We geven taal een podium — toegankelijk, scherp, en met ritme.": "Festivals, open mics, workshops and an agency full of spoken word artists. We give language a stage — accessible, sharp, and with rhythm.",
  "Boek een spoken word artiest": "Book a spoken word artist",
  "Boek een woordkunstenaar": "Book a spoken word artist",

  // Home page sections
  "Vier podia,": "Four stages,",
  "één missie": "one mission",
  "Vier podia, één missie .": "Four stages, one mission.",
  "Van het grootste spoken word festival van Rotterdam tot een open community waar iedere stem telt.": "From Rotterdam’s biggest spoken word festival to an open community where every voice counts.",
  "Tell ‘em Festival": "Tell ‘em Festival",
  "Hét spoken word festival van Rotterdam komt terug in 2026. Drie dagen lang taal, ritme en ontmoeting.": "Rotterdam’s biggest spoken word festival is back in 2026. Three days of language, rhythm and connection.",
  "Hét spoken word festival van Rotterdam komt terug. Drie dagen lang taal, ritme en ontmoeting in het hart van de stad.": "Rotterdam’s biggest spoken word festival is back. Three days of language, rhythm and connection in the heart of the city.",
  "Lees meer over Tell ‘em Festival": "Read more about Tell ‘em Festival",
  "30 mei · Café Dox": "May 30 · Café Dox",
  "Open Mic": "Open Mic",
  "Open mic": "Open mic",
  "Voor elke artiest, met of zonder ervaring. Woordkunstenaars, muzikanten, grappenmakers — voel je geroepen.": "For every artist, with or without experience. Spoken word artists, musicians, comedians — feel called.",
  "Voor elke artiest, met of zonder ervaring. Woordkunstenaars, muzikanten, grappenmakers — voel je geroepen, kom langs, pak die mic.": "For every artist, with or without experience. Spoken word artists, musicians, comedians — feel called, drop by, grab that mic.",
  "Lees meer over de Open Mic": "Read more about the Open Mic",
  "Doorlopend 2026": "Ongoing 2026",
  "Doorlopend": "Ongoing",
  "Onbeperkt": "Unlimited",
  "Spraakuhloos Onbeperkt": "Spraakuhloos Unlimited",
  "De inclusieve schrijverscommunity. Open schrijfsessies en masterclasses, toegankelijk voor iedereen ongeacht je omstandigheden.": "The inclusive writers’ community. Open writing sessions and masterclasses, accessible to everyone regardless of circumstance.",
  "De inclusieve schrijverscommunity. Open schrijfsessies en masterclasses door gastdocenten — toegankelijk voor iedereen, ongeacht je omstandigheden.": "The inclusive writers’ community. Open writing sessions and guest-led masterclasses — accessible to everyone, regardless of circumstance.",
  "Lees meer over Spraakuhloos Onbeperkt": "Read more about Spraakuhloos Unlimited",
  "Media": "Media",
  "Innovatieve content op social en YouTube. Volg ons en blijf dichtbij de stemmen die ertoe doen.": "Innovative content on social and YouTube. Follow us and stay close to the voices that matter.",
  "Bekijk onze media": "See our media",

  // Quote
  "Een podium is een plek waar stilte wordt onderbroken door iemand die de moed had om iets te zeggen.": "A stage is a place where silence is broken by someone with the courage to say something.",
  "Spraakuhloos: waar spoken word thuiskomt.": "Spraakuhloos: where spoken word comes home.",
  "— Spraakuhloos": "— Spraakuhloos",
  "— Onze missie": "— Our mission",

  // Agency on home
  "Spraakuhloos Agency": "Spraakuhloos Agency",
  "Stemmen die": "Voices that",
  "blijven hangen": "stay with you",
  "Stemmen die blijven hangen .": "Voices that stay with you.",
  "Workshops, optredens, cultureel of commercieel: bij Spraakuhloos Agency vind je dé spoken word artiest die past bij jouw organisatie. Boek direct online.": "Workshops, performances, cultural or commercial: at Spraakuhloos Agency you’ll find the spoken word artist that fits your organization. Book online.",
  "Bekijk Amara van der Elst": "View Amara van der Elst",
  "Bekijk Tyler Koudijzer": "View Tyler Koudijzer",
  "Bekijk Ivan Words": "View Ivan Words",
  "Bekijk Halima Ikane": "View Halima Ikane",
  "Boek Amara →": "Book Amara →",
  "Boek Tyler →": "Book Tyler →",
  "Boek Ivan →": "Book Ivan →",
  "Boek Halima →": "Book Halima →",
  "Boek Amara": "Book Amara",
  "Boek Tyler": "Book Tyler",
  "Boek Ivan": "Book Ivan",
  "Boek Halima": "Book Halima",
  "Maakte indruk op heel Nederland tijdens de Nationale Dodenherdenking 2021. Treedt nu nationaal en internationaal op.": "Made an impression on the entire Netherlands during the 2021 National Remembrance Day. Now performs nationally and internationally.",
  "Maak kennis met zijn bars — verhalen over familietradities, diaspora en koloniale geschiedenis.": "Get to know his bars — stories about family traditions, diaspora and colonial history.",
  "Zijn woorden komen van een plek waar autonomie centraal staat, en creatie naar eigen inzicht ontstaat.": "His words come from a place where autonomy is central, and creation flows from his own vision.",
  "Verhalenverteller die het persoonlijke naar het universele vertaalt — met rust en scherpte.": "A storyteller who translates the personal into the universal — with calm and sharpness.",

  // Partners
  "Mede mogelijk gemaakt door": "Made possible by",

  // Newsletter
  "Hou de": "Keep the",
  "woorden": "words",
  "dichtbij.": "close.",
  "Hou de woorden dichtbij.": "Keep the words close.",
  "Weet alles als eerste over Tell ‘em Festival, open mics, workshops en evenementen. Geen spam — wel verhalen.": "Be first to know about Tell ‘em Festival, open mics, workshops and events. No spam — just stories.",
  "Naam": "Name",
  "Jouw naam": "Your name",
  "E-mailadres": "Email address",
  "Aanmelden voor de nieuwsbrief": "Subscribe to newsletter",
  "Door je aan te melden ga je akkoord met ons privacybeleid.": "By subscribing you agree to our privacy policy.",
  "Bedankt — we houden je op de hoogte.": "Thanks — we’ll keep you posted.",

  // News section on home
  "Actueel": "Latest",
  "Vers van het": "Fresh from the",
  "podium": "stage",
  "Vers van het podium .": "Fresh from the stage.",
  "Maart 2026": "March 2026",
  "Februari 2026": "February 2026",
  "Januari 2026": "January 2026",
  "December 2025": "December 2025",
  "November 2025": "November 2025",
  "7 mei 2026": "May 7, 2026",
  "Nieuwe agent versterkt het team": "New agent joins the team",
  "We verwelkomen Noni Lamur-Jonas als agent — haar visie op verbinding tilt onze roster naar een nieuw niveau.": "We welcome Noni Lamur-Jonas as agent — her vision for connection takes our roster to a new level.",
  "Tell ‘em Festival 2026 aangekondigd": "Tell ‘em Festival 2026 announced",
  "Drie dagen vol spoken word, performances en ontmoetingen in het hart van Rotterdam. Save the date: 11 – 13 november.": "Three days of spoken word, performances and meetings in the heart of Rotterdam. Save the date: November 11–13.",
  "Drie dagen vol spoken word, performances en ontmoetingen in het hart van Rotterdam. Save the date: 11 — 13 november 2026.": "Three days of spoken word, performances and meetings in the heart of Rotterdam. Save the date: November 11–13, 2026.",
  "Onbeperkt opent nieuwe ronde": "Unlimited opens a new round",
  "Onze inclusieve schrijverscommunity start een nieuw seizoen met masterclasses van toonaangevende gastdocenten.": "Our inclusive writers’ community starts a new season with masterclasses from leading guest teachers.",
  "Lees verder": "Read more",
  "Save the date": "Save the date",

  // Footer
  "Waar spoken word thuiskomt — sinds 2014.": "Where spoken word comes home — since 2014.",
  "Adres": "Address",
  "Stichting Spraakuhloos": "Stichting Spraakuhloos",
  "Posthumalaan 1": "Posthumalaan 1",
  "3072 AG Rotterdam": "3072 AG Rotterdam",
  "KvK 854397619": "Chamber of Commerce 854397619",
  "Meer info": "More info",
  "Meerjarenbeleidsplan": "Multi-year policy plan",
  "ANBI-status": "Public benefit status (ANBI)",
  "Privacy & cookies": "Privacy & cookies",
  "Vacatures": "Vacancies",
  "© 2026 Stichting Spraakuhloos. Alle rechten voorbehouden.": "© 2026 Stichting Spraakuhloos. All rights reserved.",
  "Sociale media": "Social media",

  // ===== Breadcrumb tails (text node after <a>Home</a>) =====
  "· Wat we doen": "· What we do",
  "· Over ons": "· About",
  "· Agency": "· Agency",
  "· Steun ons": "· Support us",
  "· Merchandise": "· Merch",
  "· Nieuws": "· News",
  "· Contact": "· Contact",

  // ===== WAT WE DOEN page =====
  "Home": "Home",
  "Wat we doen .": "What we do.",
  "Vier podia, één missie: taal een plek geven die toegankelijk, scherp en vol ritme is. Van het grootste spoken word festival van Rotterdam tot een open community waar iedere stem telt.": "Four stages, one mission: giving language a place that’s accessible, sharp, and full of rhythm. From Rotterdam’s biggest spoken word festival to an open community where every voice counts.",
  "11 — 13 NOV 2026": "Nov 11–13, 2026",
  "Tell ‘em Festival .": "Tell ‘em Festival.",
  "Tell ‘em": "Tell ‘em",
  "Festival": "Festival",
  "Programma": "Programme",
  "Performances": "Performances",
  "Nederlandse en internationale woordkunstenaars op meerdere podia.": "Dutch and international spoken word artists on multiple stages.",
  "Workshops": "Workshops",
  "Schrijven, performen en stem — voor beginners en gevorderden.": "Writing, performing and voice — for beginners and advanced.",
  "Talks & Specials": "Talks & Specials",
  "Gesprekken over taal, identiteit en kunst — soms scherp, altijd echt.": "Conversations about language, identity and art — sometimes sharp, always real.",
  "Bekijk programma": "View programme",
  "Tickets": "Tickets",
  "Open Mic .": "Open Mic.",
  "Voor wie": "For who",
  "Iedereen": "Everyone",
  "Geen ervaring nodig. Alleen lef, een idee en de zin om iets te delen.": "No experience needed. Just guts, an idea and the desire to share something.",
  "Wanneer": "When",
  "Maandelijks": "Monthly",
  "Eerste dinsdagen van de maand bij Café Dox in Rotterdam. Inloop om 19:30.": "First Tuesdays of the month at Café Dox in Rotterdam. Doors at 19:30.",
  "Hoe": "How",
  "Schrijf je in": "Sign up",
  "Online aanmelden of spontaan inschrijven aan de deur — vol = vol.": "Sign up online or sign up at the door — first come, first served.",
  "Inschrijven open mic": "Sign up for open mic",
  "Spraakuhloos Onbeperkt .": "Spraakuhloos Unlimited.",
  "Open schrijfsessies": "Open writing sessions",
  "Wekelijks samen schrijven, vrijblijvend, zonder oordeel. Met of zonder ervaring.": "Weekly writing together, informal, without judgment. With or without experience.",
  "Masterclasses": "Masterclasses",
  "Diepgaande sessies met gastdocenten uit het veld — van performance tot het bewerken van je eigen werk.": "In-depth sessions with guest teachers from the field — from performance to editing your own work.",
  "Toegankelijk": "Accessible",
  "Locaties, taal en faciliteiten zijn afgestemd op een breed publiek. Speciale wensen? Laat het weten.": "Locations, language and facilities are tailored to a broad audience. Special needs? Let us know.",
  "Meld je aan": "Sign up",
  "Media & verhalen .": "Media & stories.",
  "We publiceren regelmatig innovatieve content op social media en YouTube. Spoken word in beeld, in geluid, in beweging.": "We regularly publish innovative content on social media and YouTube. Spoken word in image, in sound, in motion.",
  "YouTube": "YouTube",
  "Instagram": "Instagram",
  "TikTok": "TikTok",
  "Spotify": "Spotify",

  // ===== OVER ONS page =====
  "Over ons .": "About us.",
  "Stichting Spraakuhloos is een team van creatieve professionals dat zich inzet voor het professioneel presenteren van spoken word. Sinds 2014, vanuit Rotterdam, voor de wereld.": "Stichting Spraakuhloos is a team of creative professionals dedicated to presenting spoken word professionally. Since 2014, from Rotterdam, for the world.",
  "Ons verhaal": "Our story",
  "Tien jaar woord,": "Ten years of word,",
  "en we zijn nog niet klaar": "and we’re not done yet",
  "Tien jaar woord, en we zijn nog niet klaar .": "Ten years of word, and we’re not done yet.",
  "De oprichting": "The founding",
  "Garryl Tjon Poen Gie en Tomáš de Paauw richten Stichting Spraakuhloos op. Vanaf dag één: spoken word toegankelijk maken voor wie het nodig heeft — en voor wie het nog niet wist.": "Garryl Tjon Poen Gie and Tomáš de Paauw found Stichting Spraakuhloos. From day one: making spoken word accessible to those who need it — and to those who didn’t yet know.",
  "Doro Siepelprijs": "Doro Siepelprijs Award",
  "Voor het festival \"010 SAYS IT ALL\" — nu Tell ‘em Festival. Een bevestiging dat onze stem ergens landde.": "For the festival \"010 SAYS IT ALL\" — now Tell ‘em Festival. Confirmation that our voice landed somewhere.",
  "Spreekballon-logo": "Speech bubble logo",
  "De spreekballon wordt een stand-alone logo — een visuele knipoog naar wat we doen: ruimte geven aan iedere stem.": "The speech bubble becomes a standalone logo — a visual nod to what we do: giving room to every voice.",
  "Onbeperkt & agency": "Unlimited & agency",
  "Onbeperkt — onze inclusieve schrijverscommunity — bloeit, en het agency vertegenwoordigt een groeiende roster van topartiesten.": "Unlimited — our inclusive writers’ community — flourishes, and the agency represents a growing roster of top artists.",
  "Het team": "The team",
  "De mensen": "The people",
  "achter de mic": "behind the mic",
  "De mensen achter de mic .": "The people behind the mic.",
  "Een hechte ploeg die elke dag werkt aan een sterker, opener en inclusiever spoken word landschap.": "A close-knit crew working every day toward a stronger, more open and inclusive spoken word landscape.",
  "Zakelijk Directeur · Mede-oprichter": "Managing Director · Co-founder",
  "Artistiek Directeur · Mede-oprichter": "Artistic Director · Co-founder",
  "Marketing & Communicatie": "Marketing & Communications",
  "Coördinator Toegankelijkheid & Workshops": "Coordinator Accessibility & Workshops",
  "Financieel Controller": "Financial Controller",
  "Office Manager": "Office Manager",
  "Agent": "Agent",
  "Missie & visie": "Mission & vision",
  "Wat ons": "What",
  "drijft": "drives us",
  "Wat ons drijft .": "What drives us.",
  "Voor iedereen": "For everyone",
  "Spoken word is van iedereen, voor iedereen. Onze programma's zijn opgezet zodat iedereen kan meedoen — ongeacht ervaring of achtergrond.": "Spoken word is by everyone, for everyone. Our programs are set up so anyone can join — regardless of experience or background.",
  "Professioneel": "Professional",
  "Op het hoogste niveau": "At the highest level",
  "We zijn een serieuze podiumkunst-organisatie en presenteren spoken word zoals het verdient: scherp, doordacht en gedragen.": "We are a serious performing arts organization and present spoken word as it deserves: sharp, thoughtful and supported.",
  "Verbindend": "Connecting",
  "Bruggen bouwen": "Building bridges",
  "Tussen artiesten en publiek, tussen tradities en vernieuwing, tussen de stille en de stem die het zegt.": "Between artists and audience, between tradition and innovation, between the silent and the voice that speaks.",

  // ===== AGENCY page =====
  "Boek een": "Book a",
  "artiest.": "artist.",
  "Boek een spoken word artiest.": "Book a spoken word artist.",
  "Workshops, optredens, cultureel of commercieel. Bij Spraakuhloos Agency vind je dé spoken word artiest die past bij jouw organisatie of evenement. Direct online te boeken.": "Workshops, performances, cultural or commercial. At Spraakuhloos Agency you’ll find the spoken word artist that fits your organization or event. Bookable online.",
  "Direct boeken": "Book now",
  "Bekijk roster": "View roster",
  "Onze roster": "Our roster",
  "Amara van der Elst": "Amara van der Elst",
  "Stem van een generatie.": "Voice of a generation.",
  "Amara maakte indruk op heel Nederland tijdens de Nationale Dodenherdenking in 2021. Sindsdien treedt ze nationaal en internationaal op — haar werk verbindt het persoonlijke met het politieke, met een precisie die je bij blijft.": "Amara made an impression on the entire Netherlands during the National Remembrance Day in 2021. Since then she has performed nationally and internationally — her work connects the personal with the political, with a precision that stays with you.",
  "Performance": "Performance",
  "Keynote": "Keynote",
  "Cultureel": "Cultural",
  "Tyler Koudijzer": "Tyler Koudijzer",
  "Bars met laagjes.": "Bars with layers.",
  "Maak kennis met zijn bars en ontdek nog veel meer lagen van verhalen over onder andere familietradities, diaspora en koloniale geschiedenis. Tyler weet zwaarte te dragen zonder zijn ritme te verliezen.": "Meet his bars and discover many more layers of stories about family traditions, diaspora and colonial history. Tyler carries weight without losing his rhythm.",
  "Hip-hop": "Hip-hop",
  "Educatie": "Education",
  "Ivan Words": "Ivan Words",
  "Autonomie als kompas.": "Autonomy as compass.",
  "Ivan zijn woorden komen van een plek waar autonomie in het middelpunt staat, en creatie naar eigen inzicht komt. Verwacht onverwachte hoeken en zinnen die niet meer loslaten.": "Ivan’s words come from a place where autonomy is central, and creation flows from his own vision. Expect unexpected angles and sentences that won’t let go.",
  "Schrijfworkshops": "Writing workshops",
  "Commercieel": "Commercial",
  "Halima Ikane": "Halima Ikane",
  "Verhalenverteller met scherpte.": "Storyteller with sharpness.",
  "Halima vindt zelf dat ze meer een verhalenverteller is dan een dichter. Met rust, maar toch scherpte vertaalt ze het persoonlijke naar het universele — teksten die net zo goed werken op het podium als op papier.": "Halima feels she’s more a storyteller than a poet. With calm but also sharpness she translates the personal into the universal — texts that work just as well on stage as on paper.",
  "Storytelling": "Storytelling",
  "Voor welke": "For which",
  "gelegenheid": "occasion",
  "Voor welke gelegenheid ?": "For which occasion?",
  "Festivals & podia": "Festivals & venues",
  "Hoofdacts, openings, themaprogrammering — wij stemmen het af op jouw avond.": "Headliners, openings, themed programming — we tailor it to your evening.",
  "Bedrijfsevents": "Corporate events",
  "Een spoken word performance op maat voor jouw merk, kick-off of jubileum.": "A custom spoken word performance for your brand, kick-off or anniversary.",
  "Educatief": "Educational",
  "Scholen & workshops": "Schools & workshops",
  "Schrijven, performen en verhalen vertellen — voor MBO, HBO en WO.": "Writing, performing and storytelling — for vocational, bachelor and master level.",
  "Maatschappelijk": "Social",
  "Conferenties & talks": "Conferences & talks",
  "Een keynote in beelden en ritme — spoken word als opening of slotmoment.": "A keynote in images and rhythm — spoken word as opening or closing moment.",
  "Boek direct": "Book directly",
  "Vertel ons": "Tell us",
  "over je event": "about your event",
  "Vertel ons over je event .": "Tell us about your event.",
  "Vul het formulier in en wij komen binnen twee werkdagen bij je terug met een passend voorstel.": "Fill in the form and we’ll get back to you within two working days with a suitable proposal.",
  "Jouw naam": "Your name",
  "Voor- en achternaam": "First and last name",
  "Organisatie": "Organisation",
  "Bedrijf, school of festival": "Company, school or festival",
  "Voorkeur artiest": "Preferred artist",
  "Geen voorkeur — adviseer me": "No preference — advise me",
  "Vertel ons over het event": "Tell us about the event",
  "Datum, locatie, doelgroep, gewenste duur…": "Date, location, audience, desired duration…",
  "Verstuur boekingsaanvraag": "Send booking request",
  "Bedankt — we komen binnen 2 werkdagen bij je terug.": "Thanks — we’ll be in touch within 2 working days.",

  // ===== STEUN ONS page =====
  "Steun": "Support",
  "ons": "us",
  "Steun ons .": "Support us.",
  "Spraakuhloos is een ANBI-stichting. Met jouw bijdrage maken we spoken word toegankelijk voor wie het anders niet zou bereiken — en geven we artiesten een eerlijk podium.": "Spraakuhloos is an ANBI-registered foundation. Your contribution makes spoken word accessible to those who otherwise wouldn’t reach it — and gives artists a fair stage.",
  "Waarom steunen": "Why support",
  "Elke euro": "Every euro",
  "geeft een stem": "gives a voice",
  "Elke euro geeft een stem .": "Every euro gives a voice.",
  "Onze open mics, schrijfsessies en Onbeperkt-programma blijven gratis of laagdrempelig — juist dankzij donateurs.": "Our open mics, writing sessions and Unlimited program stay free or low-threshold — thanks to donors.",
  "Eerlijk": "Fair",
  "Eerlijk betaalde artiesten": "Fairly paid artists",
  "We betalen iedere artiest volgens de Fair Practice Code. Geen onkostenvergoedingen verkocht als gage.": "We pay every artist according to the Fair Practice Code. No expense reimbursements sold as fees.",
  "Toekomst": "Future",
  "Volgende generatie": "Next generation",
  "We investeren in talent — van eerste open mic tot internationaal podium. Zo bouwen we mee aan het spoken word landschap van morgen.": "We invest in talent — from first open mic to international stage. Building tomorrow’s spoken word landscape.",
  "Doneer": "Donate",
  "Kies een": "Choose an",
  "bedrag": "amount",
  "Kies een bedrag .": "Choose an amount.",
  "Eenmalig of maandelijks — elke bijdrage telt. Als ANBI-stichting is je gift fiscaal aftrekbaar.": "One-time or monthly — every contribution counts. As an ANBI foundation your gift is tax-deductible.",
  "Eén plek op de open mic voor een beginnende artiest — gratis, zonder drempel.": "One spot on the open mic for a beginning artist — free, no barrier.",
  "Doneer €10": "Donate €10",
  "Vriend": "Friend",
  "Word maandelijks vriend van Spraakuhloos. Voorrang op tickets en een handgeschreven dankwoord van een van onze artiesten.": "Become a monthly friend of Spraakuhloos. Priority tickets and a handwritten thank-you from one of our artists.",
  "Word vriend": "Become a friend",
  "Mecenas": "Patron",
  "Een avond met een van onze artiesten, vermelding op onze mecenaslijst en exclusieve previews.": "An evening with one of our artists, mention on our patron list and exclusive previews.",
  "Word mecenas": "Become a patron",
  "ANBI": "ANBI",
  "Fiscaal": "Tax",
  "aftrekbaar": "deductible",
  "Fiscaal aftrekbaar .": "Tax deductible.",
  "Spraakuhloos heeft een ANBI-status. Dat betekent dat jouw gift fiscaal aftrekbaar is. Periodieke giften zijn zelfs volledig aftrekbaar.": "Spraakuhloos has ANBI status. This means your gift is tax-deductible. Periodic gifts are even fully deductible.",
  "RSIN": "RSIN",
  "Onze KvK / RSIN voor giftverklaringen.": "Our Chamber of Commerce / RSIN for gift declarations.",
  "IBAN": "IBAN",
  "Stuur een bericht voor het volledige rekeningnummer.": "Send a message for the full account number.",
  "Documenten": "Documents",
  "Beleidsplan": "Policy plan",
  "Lees onze meerjarenbeleidsplan en jaarverslagen.": "Read our multi-year policy plan and annual reports.",
  "Download": "Download",
  "Word partner": "Become partner",
  "Voor": "For",
  "bedrijven": "companies",
  "en fondsen.": "and funds.",
  "Voor bedrijven en fondsen.": "For companies and funds.",
  "Een meerjarig partnerschap geeft jouw organisatie zichtbaarheid bij een betrokken cultureel publiek — en helpt ons stabiel programmeren.": "A multi-year partnership gives your organization visibility with an engaged cultural audience — and helps us program consistently.",
  "Neem contact op": "Get in touch",

  // ===== MERCHANDISE page =====
  "Draag": "Wear",
  "Draag spoken word .": "Wear spoken word.",
  "Beperkte oplages, ontworpen in Rotterdam, gedrukt op duurzame stoffen. Elke aankoop steunt onze open mics en het Onbeperkt-programma.": "Limited editions, designed in Rotterdam, printed on sustainable fabrics. Every purchase supports our open mics and the Unlimited program.",
  "Shop": "Shop",
  "Onze": "Our",
  "collectie": "collection",
  "Onze collectie .": "Our collection.",
  "Nieuw": "New",
  "Tee": "Tee",
  "Logo T-Shirt": "Logo T-Shirt",
  "100% biologisch katoen, zwart met turquoise print. Unisex fit.": "100% organic cotton, black with turquoise print. Unisex fit.",
  "Bestel": "Order",
  "Tell ‘em Hoodie": "Tell ‘em Hoodie",
  "Zware kwaliteit zwarte hoodie met festival-print in groen.": "Heavy-weight black hoodie with festival print in green.",
  "Tote Bag": "Tote Bag",
  "Stevige canvas tote, onbedrukt aan de binnenkant. Voor je notebook én je groente.": "Sturdy canvas tote, unprinted inside. For your notebook and your groceries.",
  "Bundel": "Bundle",
  "10 jaar": "10 years",
  "Anniversary Poster": "Anniversary Poster",
  "A2-print ter ere van 10 jaar Spraakuhloos. Gesigneerd, beperkte oplage.": "A2 print celebrating 10 years of Spraakuhloos. Signed, limited edition.",
  "Beperkt": "Limited",
  "album": "album",
  "Bloemlezing 2014–2026": "Anthology 2014–2026",
  "Een bundel met poëzie en spoken word teksten van onze artiesten. Hardcover, 240 p.": "An anthology of poetry and spoken word texts by our artists. Hardcover, 240 pp.",
  "Cap": "Cap",
  "Dad Cap": "Dad Cap",
  "Klassieke zwarte cap met geborduurd Spraakuhloos-logo in turquoise.": "Classic black cap with embroidered Spraakuhloos logo in turquoise.",
  "Goed om te weten": "Good to know",
  "Verzending &": "Shipping &",
  "retour": "returns",
  "Verzending & retour .": "Shipping & returns.",
  "Verzending": "Shipping",
  "Binnen 3 werkdagen": "Within 3 working days",
  "Wij verzenden binnen Nederland met PostNL. Gratis vanaf €50.": "We ship within the Netherlands via PostNL. Free over €50.",
  "Retour": "Returns",
  "14 dagen bedenktijd": "14 days to reconsider",
  "Niet tevreden? Stuur het ongebruikt terug binnen 14 dagen na ontvangst.": "Not happy? Send it back unused within 14 days of receipt.",
  "Steun": "Support",
  "100% terug naar de stichting": "100% back to the foundation",
  "Alle opbrengsten gaan naar onze open mics, workshops en het Onbeperkt-programma.": "All proceeds go to our open mics, workshops and the Unlimited program.",

  // ===== NIEUWS page =====
  "Vers van het podium .": "Fresh from the stage.",
  "Aankondigingen, verhalen en updates — over wie er bij komt, wat er staat te gebeuren en wat ons bezighoudt.": "Announcements, stories and updates — about who’s joining, what’s coming and what occupies us.",
  "Uitgelicht": "Highlighted",
  "Tell ‘em Festival 2026 .": "Tell ‘em Festival 2026.",
  "Drie dagen vol spoken word, performances en ontmoetingen in het hart van Rotterdam. Save the date: 11 — 13 november 2026.": "Three days of spoken word, performances and meetings in the heart of Rotterdam. Save the date: November 11–13, 2026.",
  "Lees meer": "Read more",
  "Tickets binnenkort": "Tickets soon",
  "Archief": "Archive",
  "Alle": "All",
  "updates": "updates",
  "Alle updates .": "All updates.",
  "Aankondiging": "Announcement",
  "Programma Onbeperkt mei–juli 2026": "Unlimited Programme May–July 2026",
  "Drie nieuwe gastdocenten, één kernthema: stem & lichaam. Inschrijven is geopend voor de eerstvolgende ronde.": "Three new guest teachers, one core theme: voice & body. Registration is open for the next round.",
  "Team": "Team",
  "Terugblik": "Looking back",
  "10 jaar Spraakuhloos — in zes momenten": "10 years of Spraakuhloos — in six moments",
  "Van eerste open mic tot internationale podia — we kijken terug op een decennium spoken word.": "From first open mic to international stages — we look back on a decade of spoken word.",
  "Pers": "Press",
  "Spraakuhloos in NRC: \"Een Rotterdams geluid dat blijft\"": "Spraakuhloos in NRC: “A Rotterdam sound that stays”",
  "In een groot interview spreken Garryl en Tomáš over tien jaar opbouwen, en wat de volgende tien jaar moet brengen.": "In a long interview Garryl and Tomáš talk about ten years of building, and what the next ten years should bring.",

  // ===== CONTACT page =====
  "Zeg": "Say",
  "iets": "something",
  "Zeg iets .": "Say something.",
  "Vraag, voorstel, samenwerking, perscontact of gewoon hallo. Wij houden van mensen die hun stem laten horen.": "Question, proposal, collaboration, press contact or just hello. We love people who let their voice be heard.",
  "Direct in": "Directly in",
  "gesprek": "conversation",
  "Direct in gesprek .": "Directly in conversation.",
  "Bezoekadres": "Visiting address",
  "Algemeen": "General",
  "Garryl Tjon Poen Gie": "Garryl Tjon Poen Gie",
  "Zakelijk Directeur": "Managing Director",
  "Tomáš de Paauw": "Tomáš de Paauw",
  "Artistiek Directeur": "Artistic Director",
  "Boekingen & agency": "Bookings & agency",
  "Noni Lamur-Jonas, Agent": "Noni Lamur-Jonas, Agent",
  "of via": "or via",
  "het boekingsformulier": "the booking form",
  "KvK / RSIN": "Chamber of Commerce / RSIN",
  "ANBI erkend": "ANBI-recognized",
  "854397619 — ANBI erkend": "854397619 — ANBI-recognized",
  "Onderwerp": "Subject",
  "Algemene vraag": "General question",
  "Boeking / agency": "Booking / agency",
  "Pers": "Press",
  "Samenwerking / partnerschap": "Collaboration / partnership",
  "Onbeperkt / workshops": "Unlimited / workshops",
  "Anders": "Other",
  "Jouw bericht": "Your message",
  "Vertel ons wat er speelt…": "Tell us what’s going on…",
  "Verstuur bericht": "Send message",
  "We reageren meestal binnen twee werkdagen.": "We usually respond within two working days.",
  "Bedankt — we komen snel bij je terug.": "Thanks — we’ll get back to you soon.",
  "Bezoek ons": "Visit us",
  "Op de": "At",
  "Posthumalaan": "Posthumalaan",
  "Op de Posthumalaan .": "At Posthumalaan.",
  "Onze thuisbasis ligt op het Kop van Zuid, op loopafstand van station Wilhelminaplein. Goed bereikbaar met OV, fiets en auto (betaald parkeren).": "Our home base is on Kop van Zuid, a short walk from Wilhelminaplein station. Easily accessible by public transport, bike and car (paid parking).",
  "Locatie Stichting Spraakuhloos op de kaart": "Location of Stichting Spraakuhloos on the map",
  "Volg": "Follow",
  "de stem": "the voice",
  "Volg de stem .": "Follow the voice.",
  "Op social media plaatsen we performances, behind-the-scenes en aankondigingen. Sluit aan waar jij thuis bent.": "On social media we post performances, behind-the-scenes and announcements. Join in where you feel at home.",
  "Facebook": "Facebook",
};

// Headings with <em> need element-level translation to preserve structure cleanly.
// Maps full Dutch innerHTML → English innerHTML.
const HEADINGS_NL_EN = {
  // index.html
  'Vier podia, <em>één missie</em>.':    'Four stages, <em>one mission</em>.',
  'Stemmen die <em>blijven hangen</em>.': 'Voices that <em>stay with you</em>.',
  'Vers van het <em>podium</em>.':        'Fresh from the <em>stage</em>.',
  'Hou de <em>woorden</em> dichtbij.':    'Keep the <em>words</em> close.',
  'Spraak<em>uhloos</em>.':               'Spraak<em>uhloos</em>.',
  // wat-we-doen
  'Wat <em>we doen</em>.':                'What <em>we do</em>.',
  'Tell ‘em <em>Festival</em>.':          'Tell ‘em <em>Festival</em>.',
  'Open <em>Mic</em>.':                   'Open <em>Mic</em>.',
  'Spraakuhloos <em>Onbeperkt</em>.':     'Spraakuhloos <em>Unlimited</em>.',
  'Media &amp; <em>verhalen</em>.':       'Media &amp; <em>stories</em>.',
  // over-ons
  'Over <em>ons</em>.':                   'About <em>us</em>.',
  'Tien jaar woord, <em>en we zijn nog niet klaar</em>.': 'Ten years of word, <em>and we’re not done yet</em>.',
  'De mensen <em>achter de mic</em>.':    'The people <em>behind the mic</em>.',
  'Wat ons <em>drijft</em>.':             'What <em>drives us</em>.',
  // agency
  'Boek een <em>spoken word</em> artiest.': 'Book a <em>spoken word</em> artist.',
  'Voor welke <em>gelegenheid</em>?':     'For which <em>occasion</em>?',
  'Vertel ons <em>over je event</em>.':   'Tell us <em>about your event</em>.',
  // steun-ons
  'Steun <em>ons</em>.':                  'Support <em>us</em>.',
  'Elke euro <em>geeft een stem</em>.':   'Every euro <em>gives a voice</em>.',
  'Kies een <em>bedrag</em>.':            'Choose an <em>amount</em>.',
  'Fiscaal <em>aftrekbaar</em>.':         'Tax <em>deductible</em>.',
  'Voor <em>bedrijven</em> en fondsen.':  'For <em>companies</em> and funds.',
  // merchandise
  'Draag <em>spoken word</em>.':          'Wear <em>spoken word</em>.',
  'Onze <em>collectie</em>.':             'Our <em>collection</em>.',
  'Verzending &amp; <em>retour</em>.':    'Shipping &amp; <em>returns</em>.',
  // nieuws
  'Tell ‘em <em>Festival 2026</em>.':     'Tell ‘em <em>Festival 2026</em>.',
  'Alle <em>updates</em>.':               'All <em>updates</em>.',
  // contact
  'Zeg <em>iets</em>.':                   'Say <em>something</em>.',
  'Direct in <em>gesprek</em>.':          'Directly in <em>conversation</em>.',
  'Op de <em>Posthumalaan</em>.':         'At <em>Posthumalaan</em>.',
  'Volg <em>de stem</em>.':               'Follow <em>the voice</em>.'
};

// Build reverse dictionaries for going back to NL
const EN_NL = {};
const HEADINGS_EN_NL = {};
for (const [nl, en] of Object.entries(NL_EN)) {
  if (!EN_NL[en]) EN_NL[en] = nl;  // keep first (longest) match
}
for (const [nl, en] of Object.entries(HEADINGS_NL_EN)) {
  HEADINGS_EN_NL[en] = nl;
}

function currentLang() {
  return localStorage.getItem('spraakuhloos.lang') || 'nl';
}

// Walk all text nodes, skipping scripts/styles/lang-switch
function walkTextNodes(root, callback) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => {
      let p = node.parentNode;
      while (p && p !== root) {
        if (!p.tagName) break;
        const tag = p.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') return NodeFilter.FILTER_REJECT;
        if (p.classList && p.classList.contains('lang-switch')) return NodeFilter.FILTER_REJECT;
        if (p.hasAttribute && p.hasAttribute('data-no-translate')) return NodeFilter.FILTER_REJECT;
        p = p.parentNode;
      }
      if (!node.textContent.trim()) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  let n;
  while ((n = walker.nextNode())) callback(n);
}

function normalize(s) {
  return s.replace(/\s+/g, ' ').trim();
}

function applyLang(lang) {
  const dict = (lang === 'en') ? NL_EN : EN_NL;
  const headingDict = (lang === 'en') ? HEADINGS_NL_EN : HEADINGS_EN_NL;

  // FIRST pass: handle headings with <em> as one block (preserves structure)
  const translated = new Set();
  document.querySelectorAll('h1, h2, h3, h4, p.footer-brand, p.newsletter__title').forEach(el => {
    if (!el.querySelector('em')) return;
    const html = el.innerHTML.replace(/\s+/g, ' ').trim();
    if (headingDict[html]) {
      el.innerHTML = headingDict[html];
      translated.add(el);
    }
  });

  // SECOND pass: text-node level translation for everything else
  walkTextNodes(document.body, (node) => {
    // Skip text nodes inside already-translated headings
    let p = node.parentNode;
    while (p) {
      if (translated.has(p)) return;
      p = p.parentNode;
    }
    const raw = node.textContent;
    const norm = normalize(raw);
    if (!norm) return;
    if (dict[norm]) {
      const leading = raw.match(/^\s*/)[0];
      const trailing = raw.match(/\s*$/)[0];
      node.textContent = leading + dict[norm] + trailing;
    }
  });

  // Translate placeholder attributes
  document.querySelectorAll('input[placeholder], textarea[placeholder]').forEach(el => {
    const ph = el.getAttribute('placeholder');
    if (ph && dict[ph]) el.setAttribute('placeholder', dict[ph]);
  });

  // Translate option text in selects
  document.querySelectorAll('option').forEach(opt => {
    const t = normalize(opt.textContent);
    if (t && dict[t]) opt.textContent = dict[t];
  });

  // Translate aria-label and title attributes
  document.querySelectorAll('[aria-label], [title]').forEach(el => {
    const al = el.getAttribute('aria-label');
    if (al && dict[al]) el.setAttribute('aria-label', dict[al]);
    const tt = el.getAttribute('title');
    if (tt && dict[tt]) el.setAttribute('title', dict[tt]);
  });

  // Translate img alt attributes
  document.querySelectorAll('img[alt]').forEach(el => {
    const a = el.getAttribute('alt');
    if (a && dict[a]) el.setAttribute('alt', dict[a]);
  });

  document.documentElement.lang = lang;
  document.querySelectorAll('.lang-switch button[data-lang]').forEach(btn => {
    btn.setAttribute('aria-pressed', btn.dataset.lang === lang ? 'true' : 'false');
  });
  localStorage.setItem('spraakuhloos.lang', lang);
}

// Wire up buttons
document.querySelectorAll('.lang-switch button[data-lang]').forEach(btn => {
  btn.addEventListener('click', () => applyLang(btn.dataset.lang));
});

// Apply stored language on load
if (currentLang() !== 'nl') applyLang(currentLang());
else {
  // Just sync button states
  document.querySelectorAll('.lang-switch button[data-lang]').forEach(btn => {
    btn.setAttribute('aria-pressed', btn.dataset.lang === 'nl' ? 'true' : 'false');
  });
}

/* =========================================================
   TOEGANKELIJKHEIDS-CHECKLIST — live uit Google Sheet
   ---------------------------------------------------------
   Bron: https://docs.google.com/spreadsheets/d/1J_1E2PofLQUvfSrWd3NdYcgEKBbu9kkkwJaf9jzse6c
   Wijzigingen in dat sheet verschijnen automatisch op de site.
   Cache via localStorage (5 min TTL) zodat herhaalbezoek snel is.
   Bij offline of fetch-fout: laatste cache als fallback.
   ========================================================= */
(function initChecklist() {
  const app = document.getElementById('checklist-app');
  if (!app) return;

  // --- Configuratie ---
  const SHEET_ID = '1J_1E2PofLQUvfSrWd3NdYcgEKBbu9kkkwJaf9jzse6c';
  const SHEET_URL = 'https://docs.google.com/spreadsheets/d/' + SHEET_ID + '/gviz/tq?tqx=out:json';
  const CACHE_KEY = 'spu.checklist.v1';
  const CACHE_TTL = 5 * 60 * 1000; // 5 minuten

  // --- DOM-referenties ---
  const $input      = document.getElementById('checklist-q');
  const $clear      = document.getElementById('checklist-clear');
  const $groups     = document.getElementById('checklist-groups');
  const $status     = document.getElementById('checklist-status');
  const $empty      = document.getElementById('checklist-empty');
  const $filtBox    = document.getElementById('checklist-filters');
  const $onlyIssues = document.getElementById('checklist-only-issues');

  // --- State ---
  let DATA = [];   // gevuld na fetch
  let state = {
    query: '',
    type: 'all',
    onlyIssues: false,
    // Tracks welke groep-categorieën handmatig door de gebruiker zijn opengeklapt
    manualOpen: new Set()
  };

  // --- Helpers ---
  const norm = s => (s || '').toString().toLowerCase().trim();

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => (
      { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]
    ));
  }

  function highlight(text, query) {
    if (!query) return esc(text);
    const safe = esc(text);
    const q = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return safe.replace(new RegExp('(' + q + ')', 'gi'), '<mark>$1</mark>');
  }

  // Normaliseer "Ja"/"Nee"/"n.v.t."/etc. naar interne status
  function normalizeStatus(raw) {
    const v = norm(raw);
    if (!v) return 'na';
    if (v === 'ja' || v === 'yes' || v === 'y' || v === 'true' || v === '1') return 'yes';
    if (v === 'nee' || v === 'no' || v === 'n' || v === 'false' || v === '0') return 'no';
    if (v.includes('aanvraag') || v === 'op aanvraag' || v === 'request') return 'request';
    if (v === 'n.v.t.' || v === 'nvt' || v === 'na' || v === 'n/a') return 'na';
    return 'unknown';
  }

  function statusLabel(val) {
    return ({ yes: 'Ja', no: 'Nee', request: 'Op aanvraag', na: 'n.v.t.', unknown: '?' })[val] || val;
  }

  function statusClass(val) {
    if (val === 'yes' || val === 'request') return 'checklist-yes';
    if (val === 'no') return 'checklist-no';
    if (val === 'na') return 'checklist-na';
    return 'checklist-unknown';
  }

  function typeClass(type) {
    const map = {
      Mobiliteit: 'mob', Visueel: 'vis', Auditief: 'aud',
      Prikkels: 'pri', Neurodiversiteit: 'pri', Algemeen: 'alg'
    };
    return 'checklist-type checklist-type--' + (map[type] || 'alg');
  }

  // --- gviz-respons parsen (data is al JSON-object via JSONP) ---
  function parseGvizData(json) {
    const cols = json.table.cols.map(c => c.label || c.id);
    // Mapping: zoek per kolom-LABEL welke index erin zit (case-insensitive contains)
    function findIdx(needle) {
      const i = cols.findIndex(c => norm(c).includes(norm(needle)));
      return i >= 0 ? i : null;
    }
    const idx = {
      voorziening: findIdx('Voorziening'),
      type:        findIdx('Type'),
      cafedox:     findIdx('Café Dox') !== null ? findIdx('Café Dox') : findIdx('Cafe Dox'),
      luxor:       findIdx('Luxor'),
      categorie:   findIdx('Categorie'),
      keywords:    findIdx('Zoekwoorden'),
      impact:      findIdx('Impactscore')
    };

    return json.table.rows
      .map(r => r.c)
      .filter(c => c && c[idx.voorziening] && c[idx.voorziening].v) // skip lege rijen
      .map(c => ({
        name:      String(c[idx.voorziening]?.v || '').trim(),
        type:      String(c[idx.type]?.v || 'Algemeen').trim(),
        cafedox:   normalizeStatus(c[idx.cafedox]?.v),
        luxor:     normalizeStatus(c[idx.luxor]?.v),
        category:  String(c[idx.categorie]?.v || '').trim(),
        keywords:  String(c[idx.keywords]?.v || '').trim(),
        impact:    c[idx.impact]?.v || 0
      }));
  }

  // --- Cache ---
  function readCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (!obj || !obj.data) return null;
      return obj; // { data, savedAt }
    } catch(e) { return null; }
  }
  function writeCache(data) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ data, savedAt: Date.now() }));
    } catch(e) { /* localStorage vol? niet kritiek */ }
  }

  // --- Network: gebruik <script>-tag (JSONP-style) want gviz heeft geen CORS ---
  function fetchSheet() {
    return new Promise((resolve, reject) => {
      // gviz roept window.google.visualization.Query.setResponse(...) aan.
      // We onderscheppen dat door een eigen setResponse te installeren.
      window.google = window.google || {};
      window.google.visualization = window.google.visualization || {};
      const prev = window.google.visualization.Query;
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error('Timeout bij ophalen sheet'));
      }, 15000);

      function cleanup() {
        clearTimeout(timer);
        window.google.visualization.Query = prev;
        if (script.parentNode) script.parentNode.removeChild(script);
      }

      window.google.visualization.Query = {
        setResponse: function(json) {
          cleanup();
          try {
            resolve(parseGvizData(json));
          } catch(err) { reject(err); }
        }
      };

      const script = document.createElement('script');
      // Cache-bust met timestamp zodat updates snel zichtbaar zijn
      script.src = SHEET_URL + '&_=' + Date.now();
      script.async = true;
      script.onerror = () => { cleanup(); reject(new Error('Script-laad-fout')); };
      document.head.appendChild(script);
    });
  }

  // --- UI rendering ---
  function buildChips() {
    // Unieke types in volgorde van voorkomen (met counts)
    const counts = {};
    DATA.forEach(d => { counts[d.type] = (counts[d.type] || 0) + 1; });
    const types = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);

    const html = [
      '<button type="button" class="checklist-chip is-active" data-type="all" aria-pressed="true">' +
        'Alle <span class="checklist-chip__count">(' + DATA.length + ')</span></button>'
    ].concat(types.map(t => (
      '<button type="button" class="checklist-chip" data-type="' + esc(t) + '" aria-pressed="false">' +
        esc(t) + ' <span class="checklist-chip__count">(' + counts[t] + ')</span></button>'
    ))).join('');

    $filtBox.innerHTML = html;

    // Wire chips
    $filtBox.querySelectorAll('.checklist-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const type = chip.dataset.type;
        state.type = type;
        $filtBox.querySelectorAll('.checklist-chip').forEach(c => {
          const isActive = c.dataset.type === type;
          c.classList.toggle('is-active', isActive);
          c.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        });
        update();
      });
    });
  }

  function isIssue(item) {
    return item.cafedox === 'no' || item.luxor === 'no';
  }

  function renderRow(item) {
    return ''
      + '<div class="checklist-row">'
      +   '<div class="checklist-row__name" data-label="Voorziening">'
      +     '<span>' + highlight(item.name, state.query) + '</span>'
      +   '</div>'
      +   '<div class="checklist-row__status" data-label="Café Dox">'
      +     '<span class="' + statusClass(item.cafedox) + '">' + esc(statusLabel(item.cafedox)) + '</span>'
      +   '</div>'
      +   '<div class="checklist-row__status" data-label="Luxor">'
      +     '<span class="' + statusClass(item.luxor) + '">' + esc(statusLabel(item.luxor)) + '</span>'
      +   '</div>'
      +   '<div class="checklist-row__type" data-label="Type">'
      +     '<span class="' + typeClass(item.type) + '">' + esc(item.type) + '</span>'
      +   '</div>'
      + '</div>';
  }

  function update() {
    const q = norm(state.query);
    const hasFilters = !!(state.query || state.type !== 'all' || state.onlyIssues);

    // 1) Filter alle items
    let items = DATA.filter(item => {
      if (state.type !== 'all' && item.type !== state.type) return false;
      if (state.onlyIssues && !isIssue(item)) return false;
      if (!q) return true;
      const haystack = [
        item.name, item.type, item.category, item.keywords,
        'café dox cafe dox openmic open mic',
        'luxor community sessies',
        statusLabel(item.cafedox), statusLabel(item.luxor)
      ].join(' ').toLowerCase();
      return haystack.includes(q);
    });

    // 2) Lege resultaat-staat
    if (items.length === 0) {
      $groups.innerHTML = '';
      $empty.hidden = false;
    } else {
      $empty.hidden = true;

      // 3) Groepeer per categorie — behoud volgorde van eerste voorkomen in DATA
      const groups = new Map();
      for (const it of items) {
        const cat = it.category || 'Overig';
        if (!groups.has(cat)) groups.set(cat, []);
        groups.get(cat).push(it);
      }

      // 4) Render groepen — elke open groep krijgt zijn eigen kolom-header
      const colHeader = ''
        + '<div class="checklist-row checklist-row--head" role="presentation" aria-hidden="true">'
        +   '<div>Voorziening</div>'
        +   '<div>Café Dox</div>'
        +   '<div>Luxor</div>'
        +   '<div>Type</div>'
        + '</div>';

      const html = Array.from(groups.entries()).map(([cat, list]) => {
        const issues = list.filter(isIssue).length;
        // Open de groep als:
        //   - er een filter actief is (zoek/type/knelpunten) → toon alle resultaten
        //   - of de gebruiker heeft hem handmatig opengeklapt
        const open = hasFilters || state.manualOpen.has(cat);
        return ''
          + '<details class="checklist-group" data-category="' + esc(cat) + '"' + (open ? ' open' : '') + '>'
          +   '<summary class="checklist-group__head">'
          +     '<span class="checklist-group__triangle" aria-hidden="true">▶</span>'
          +     '<span class="checklist-group__name">' + esc(cat) + '</span>'
          +     '<span class="checklist-group__count" title="Aantal voorzieningen">' + list.length + '</span>'
          +     (issues > 0
                  ? '<span class="checklist-group__warn" title="Aantal knelpunten">⚠ ' + issues + '</span>'
                  : '')
          +   '</summary>'
          +   '<div class="checklist-group__body">'
          +     colHeader
          +     list.map(renderRow).join('')
          +   '</div>'
          + '</details>';
      }).join('');

      $groups.innerHTML = html;

      // 5) Onthoud welke groepen de gebruiker handmatig openklapt of dichtklapt
      $groups.querySelectorAll('details.checklist-group').forEach(d => {
        d.addEventListener('toggle', () => {
          const cat = d.dataset.category;
          if (d.open) state.manualOpen.add(cat);
          else state.manualOpen.delete(cat);
        });
      });
    }

    // 6) Update status (live region — voor screen readers)
    const total = DATA.length;
    const $statusText = $status.querySelector('[data-status]');
    if (hasFilters) {
      const issuesNote = state.onlyIssues ? ' · knelpunten' : '';
      $statusText.textContent = items.length + ' van ' + total + ' voorzieningen' + issuesNote;
    } else {
      $statusText.textContent = total + ' voorzieningen totaal · tik op een groep om uit te klappen';
    }

    $clear.hidden = !state.query;
  }

  function setError(msg) {
    const $statusText = $status.querySelector('[data-status]');
    $statusText.textContent = msg;
    $status.classList.add('checklist-status--error');
  }

  // --- Events (search + sort) ---
  let debounceT;
  $input.addEventListener('input', () => {
    clearTimeout(debounceT);
    debounceT = setTimeout(() => {
      state.query = $input.value;
      update();
    }, 150);
  });
  $input.addEventListener('keydown', e => {
    if (e.key === 'Escape' && state.query) {
      e.preventDefault();
      $input.value = '';
      state.query = '';
      update();
    }
  });
  $clear.addEventListener('click', () => {
    $input.value = '';
    state.query = '';
    $input.focus();
    update();
  });
  // Knelpunten-toggle — toon alleen items waar minimaal één locatie 'Nee' heeft
  $onlyIssues.addEventListener('click', () => {
    state.onlyIssues = !state.onlyIssues;
    $onlyIssues.setAttribute('aria-pressed', state.onlyIssues ? 'true' : 'false');
    update();
  });

  // --- Init: probeer cache, fetch en revalidate ---
  async function init() {
    // 1) Toon cache direct als die er is (snel renderen)
    const cached = readCache();
    if (cached && Array.isArray(cached.data) && cached.data.length) {
      DATA = cached.data;
      buildChips();
      update();
    }

    // 2) Fetch verse data op de achtergrond
    try {
      const fresh = await fetchSheet();
      if (fresh.length === 0) throw new Error('Sheet leeg of niet leesbaar');
      DATA = fresh;
      writeCache(fresh);
      buildChips();
      // Filter resetten naar 'all' als de huidige type niet meer bestaat
      const types = new Set(DATA.map(d => d.type));
      if (state.type !== 'all' && !types.has(state.type)) state.type = 'all';
      update();
    } catch(err) {
      console.warn('[Checklist] live fetch faalde:', err);
      if (DATA.length === 0) {
        // Geen cache én geen live data → toon fout
        setError('Kon de toegankelijkheidsdata nu niet ophalen. Probeer het later opnieuw.');
      }
    }
  }

  init();
})();

/* =========================================================
   VOORLEESFUNCTIE — Web Speech API
   ---------------------------------------------------------
   Drijvende knop rechtsonder. Leest de pagina hardop in NL
   of EN op basis van de actieve taal (lang-switcher).
   ========================================================= */
(function initReadAloud() {
  if (!('speechSynthesis' in window)) return;        // Geen ondersteuning → niets doen
  if (document.getElementById('read-aloud-btn')) return; // Voorkom dubbele init

  // --- Knop in DOM injecteren ---
  const btn = document.createElement('button');
  btn.id = 'read-aloud-btn';
  btn.className = 'read-aloud-btn';
  btn.type = 'button';
  btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML =
    '<span class="read-aloud-btn__icon" aria-hidden="true">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' +
        '<path class="ra-mute" d="M11 5L6 9H2v6h4l5 4zM23 9l-6 6M17 9l6 6" style="display:none"/>' +
        '<path class="ra-play" d="M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 010 7M19 5a9 9 0 010 14"/>' +
      '</svg>' +
    '</span>' +
    '<span class="read-aloud-btn__label" data-i18n="readAloud.label">Voorlezen</span>';

  // Knop in de nav plaatsen, vlak vóór de NL/EN-switcher.
  // Valt terug op body als de nav ontbreekt.
  const langSwitch = document.querySelector('.lang-switch');
  if (langSwitch && langSwitch.parentNode) {
    langSwitch.parentNode.insertBefore(btn, langSwitch);
  } else {
    document.body.appendChild(btn);
  }

  // --- Talen ---
  const LABELS = {
    nl: { start: 'Voorlezen', stop: 'Stop voorlezen', aria: 'Pagina laten voorlezen', ariaStop: 'Stop voorlezen', langCode: 'nl' },
    en: { start: 'Read aloud', stop: 'Stop reading',  aria: 'Read this page aloud', ariaStop: 'Stop reading',  langCode: 'en' }
  };
  function currentLang() {
    const l = (document.documentElement.lang || 'nl').toLowerCase().slice(0,2);
    return LABELS[l] ? l : 'nl';
  }

  // --- Tekst van de zichtbare pagina-content extraheren ---
  function getReadableText() {
    const main = document.getElementById('main') || document.body;
    const clone = main.cloneNode(true);
    // Strip alles dat we NIET willen voorlezen
    const skip = clone.querySelectorAll([
      'script', 'style', 'noscript',
      '[hidden]', '[aria-hidden="true"]',
      '.sr-only', '.skip-link',
      '.site-header', '.site-footer',
      '.nav', '.nav-toggle', '.lang-switch',
      '.checklist-search', '.checklist-filters', '.checklist-toggle',
      '.checklist-search__clear',
      'button', 'input', 'select', 'textarea', 'iframe',
      '.tweaks-trigger', '.tweaks-panel', '#read-aloud-btn'
    ].join(','));
    skip.forEach(el => el.remove());

    let text = (clone.innerText || clone.textContent || '');
    // Normaliseer whitespace
    return text.replace(/\s+/g, ' ').replace(/\s+([.,;:!?])/g, '$1').trim();
  }

  // --- Splits in stukken van ~250 tekens (TTS-engines hebben limieten) ---
  function chunk(text, max = 240) {
    const out = [];
    const sentences = text.match(/[^.!?]+(?:[.!?]+|$)/g) || [text];
    let buf = '';
    for (const s of sentences) {
      if ((buf + s).length > max && buf) { out.push(buf.trim()); buf = s; }
      else { buf += s; }
    }
    if (buf.trim()) out.push(buf.trim());
    return out;
  }

  // --- Stem kiezen op basis van taal ---
  function pickVoice(langCode) {
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return null;
    // Bij voorkeur een Nederlandse/Engelse stem die als 'default' is gemarkeerd
    const matches = voices.filter(v => v.lang.toLowerCase().startsWith(langCode));
    if (matches.length === 0) return voices[0];
    return matches.find(v => v.default) || matches[0];
  }

  // --- State + acties ---
  let isReading = false;
  let queue = [];

  function setUI(reading) {
    const t = LABELS[currentLang()];
    isReading = reading;
    btn.setAttribute('aria-pressed', reading ? 'true' : 'false');
    btn.classList.toggle('is-reading', reading);
    btn.setAttribute('aria-label', reading ? t.ariaStop : t.aria);
    btn.querySelector('.read-aloud-btn__label').textContent = reading ? t.stop : t.start;
    // Wissel SVG-icon: speaker → mute
    btn.querySelector('.ra-play').style.display = reading ? 'none' : '';
    btn.querySelector('.ra-mute').style.display = reading ? '' : 'none';
  }

  function start() {
    const text = getReadableText();
    if (!text) return;
    const lang = currentLang();
    const voice = pickVoice(LABELS[lang].langCode);
    const targetLang = voice ? voice.lang : (lang === 'en' ? 'en-US' : 'nl-NL');

    window.speechSynthesis.cancel(); // wis eventuele eerdere queue
    queue = chunk(text).map(c => {
      const u = new SpeechSynthesisUtterance(c);
      if (voice) u.voice = voice;
      u.lang = targetLang;
      u.rate = 1.0;
      u.pitch = 1.0;
      return u;
    });

    // Wanneer de laatste uiting eindigt → UI terug naar idle
    if (queue.length) {
      queue[queue.length - 1].onend = () => setUI(false);
      // Bij fout ook UI resetten
      queue.forEach(u => { u.onerror = () => setUI(false); });
    }

    queue.forEach(u => window.speechSynthesis.speak(u));
    setUI(true);
  }

  function stop() {
    window.speechSynthesis.cancel();
    setUI(false);
  }

  btn.addEventListener('click', () => {
    if (isReading) stop();
    else start();
  });

  // Stop spreken bij paginanavigatie / tab sluiten
  window.addEventListener('beforeunload', stop);
  // Stop spreken als de tab verborgen wordt (background)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && isReading) stop();
  });

  // Bij taalwissel via NL/EN switcher: stop met spreken (volgende start gebruikt nieuwe taal)
  document.querySelectorAll('.lang-switch button[data-lang]').forEach(b => {
    b.addEventListener('click', () => { if (isReading) stop(); setUI(false); });
  });

  // Sommige browsers (Chrome) laden voices async — trigger een refresh
  if (typeof window.speechSynthesis.onvoiceschanged !== 'undefined') {
    window.speechSynthesis.onvoiceschanged = () => { /* voices geladen */ };
  }
  // Initial UI-labels in goede taal zetten
  setUI(false);
})();
