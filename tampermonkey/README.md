# Grillplatser.nu · Wikidata ↔ OSM Audit 0.1.3 (beta)

[Issue #5](https://github.com/salgo60/svenska-grillplatser/issues/5) · [Granskningsmönstret för naturreservat #191](https://github.com/salgo60/Naturreservat-Sverige/issues/191)

## Installera

1. Öppna `grillplatser-audit.user.js` i Tampermonkey (öppna Raw i GitHub eller kopiera scriptet till ett nytt userscript och spara).
2. Öppna [Akalla gård grillplats väster](https://grillplatser.nu/Grillplats/Visa/Akalla-gard-grillplats-vaster).
3. Tryck **Granska grillplats · 0.1.3**. Första trycket hämtar data. Använd **Hämta / uppdatera** för nya försök eller ändrad radie (100, 250, 500 eller 1000 m).
4. Kontrollera identiteten, inte bara den närmaste markören. Den [andra grillplatsen](https://grillplatser.nu/Grillplats/Visa/Akalla-gard-1) har ett eget ID och ligger enligt sidan cirka 0,1 km bort. Klicka på kartlagren för att slå på/av källor.

## Identifiering och karta

**0.1.3** skiljer mellan inget värde, okänt värde och saknad uppgift för P11693, P10689 och P402 i WDQS. OSM Notes från `prov:wasDerivedFrom/pr:P854` på uttalanden med bästa rang visas som separata källor. Exempel [Slite Lillungsrev](https://grillplatser.nu/Grillplats/Visa/Slite-Lillungsrev) · [Q129652935](https://www.wikidata.org/wiki/Q129652935) · [Note 4398703](https://www.openstreetmap.org/note/4398703).

Öppna **Visa anropslogg (UTC)** under Grillplatsens identitet. Loggen rensas vid ny kontroll. OSM och Overpass får högst ett extra försök efter två sekunder vid nätverksfel eller HTTP 408/502/503/504 utan Retry-After. Ingen automatisk upprepning vid 429 eller klienttimeout.

**0.1.2:** exakt Wikidata-QID är klickbart direkt i sammanfattningen. Wikidatas eventuella OSM-referenser (P11693 node, P10689 way, P402 relation) visas som direktlänkar märkta `ej verifierat` och räknas inte som verifierade OSM-träffar. En separat WD/OSM-söklänk till OWL Places tagged API finns även när dessa egenskaper saknas. Närliggande Wikidata-objekt visas i sin egen rad och får inte sammanblandas med vald grillplats.

- **Grillplatser.nu:** koordinatlänken på detaljsidan. Värdet för Akalla väster har kontrollerats på den verkliga sidan: `59.411757, 17.913068`. Scriptet läser dessutom upp till tre andra poster från närhetslistan inom vald radie (inklusive tolerans på 50 m för avrundade avstånd). Varje post behåller eget ID.
- **Wikidata:** exakta P14728-värden och närliggande P14728-objekt, koordinater via P625. Om ingen exakt träff finns kan det fortfarande finnas ett olänkat Wikidata-objekt. Förväntat testobjekt [Q121296284](https://www.wikidata.org/wiki/Q121296284).
- **OSM:** exakt `ref:grillplatser.nu` eller exakt QID från Wikidata, annars endast kandidater via taggar och geografi. Annat ID visas separat. Förväntat testobjekt [node/3438823713](https://www.openstreetmap.org/node/3438823713). OSM ways/relations har ungefärlig bbox-mittpunkt i kandidatlistan. Sedan 0.1.1: lokal Overpass-sökning via GET; vid fel eller utebliven exakt träff görs ett begränsat direktuppslag i OSM Map API (`/api/0.6/map.json`, högst 500 m). Global ID-sökning sker separat vid behov, så lokal data inte försvinner på grund av timeout. Om Overpass lokal har misslyckats görs ingen omedelbar global förfrågan. Tekniska källor, fel och begränsningar visas under OSM-rutan. Exakt lokal träff betyder inte att en global dubblettsökning körts.
- **Ytor:** valda kategorier från Overpass – närliggande ytor och `is_in` för innehållande ytor. Polygonskal och hål hanteras, ofullständiga geometrier visas som osäkra. Vägar visas som separat kontextlager. Officiella länkar till Skyddad natur som redan finns på grillsidan visas också. Ingen automatisk kontroll av barriärer, gångväg eller officiella föreskrifter.
- **OSM Notes:** öppna/stängda inom cirkulär radie, med avstånd, kommentar, datum och direktlänk. Vid API-gränsen 100 notiser flaggas att resultatet kan vara ofullständigt.
- Ingen automatisk publicering, import eller uppdatering av data. API-fel skiljs från noll träffar. Kartan kan visa överlägg även om OSM:s bakgrundsplattor blockeras. Hämtningen går till grillplatser.nu, Wikidata Query Service, Overpass, OSM Notes API och OSM:s kartplattor. Ingen insamling av användarens GPS eller kontouppgifter.

## Testprotokoll

- `node --check grillplatser-audit.user.js`: godkänt.
- `node --test grillplatser-audit.test.cjs`: 30/30 logiktester godkända (lokala fixtures). Inklusive Akalla-ID:n, koordinater, konflikter, dubblettvärden, geometri med hål och ofullständiga multipolygoner, Notes-radie, separata API-fel samt 8 regressioner för direktuppslag och fallback (inklusive `ref:grillplatser.nu` utan Wikidata-taggen) samt 2 nya tester för klickbara WD/OSM-länkar.
- `node grillplatser-audit.ui.test.cjs`: förberett integrerat Playwright-test med syntetiska API-svar. **Inte genomfört** här eftersom Chromium inte är installerad på testmaskinen. Kräver Playwright och en fungerande Chromium-installation (`npx playwright install chromium` eller `CHROMIUM_PATH=/path/to/chromium`).
- Detaljsidan för Akalla väster och dess synliga koordinater/närliggande grillplats verifierade. Live-svar från WDQS, Overpass och Notes samt installation i riktig Tampermonkey är fortfarande oprövade. Ingen av de syntetiska kartpositionerna eller anteckningarna är live-observationer.

## Kända avgränsningar

Ingen automatisk sammanfogning, även om två kandidater har exakt samma position. Nära på kartan är inte samma fysiska objekt. Kartan är felsökningshjälp; ett matchande ID kan också vara felaktigt. Det finns ingen automatisk uppdaterings-URL innan betan granskats. Webbsidans DOM och Overpass tillgänglighet kan kräva justering efter fälttestet.
