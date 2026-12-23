# Grillplatser.nu · Wikidata ↔ OSM Audit 0.1.6 (beta)

[Issue #5](https://github.com/salgo60/svenska-grillplatser/issues/5) · [Granskningsmönstret för naturreservat #191](https://github.com/salgo60/Naturreservat-Sverige/issues/191)

## Installera

1. Öppna `grillplatser-audit.user.js` i Tampermonkey (öppna Raw i GitHub eller kopiera scriptet till ett nytt userscript och spara).
2. Öppna [Akalla gård grillplats väster](https://grillplatser.nu/Grillplats/Visa/Akalla-gard-grillplats-vaster).
3. Tryck **Granska grillplats · 0.1.6**. Första trycket hämtar data. Använd **Hämta / uppdatera** för nya försök eller ändrad radie (100, 250, 500 eller 1000 m).
4. Kontrollera identiteten, inte bara den närmaste markören. Den [andra grillplatsen](https://grillplatser.nu/Grillplats/Visa/Akalla-gard-1) har ett eget ID och ligger enligt sidan cirka 0,1 km bort. Klicka på kartlagren för att slå på/av källor.

## 0.1.6 · Wikimedia Commons och QuickStatements

Ge Tampermonkey läsåtkomst till www.wikidata.org och commons.wikimedia.org. Öppna [Jägarkullens vedförråd](https://grillplatser.nu/Grillplats/Visa/Jagarkullen-vedforrad) och granska sektionen **Wikimedia Commons**. Förväntat resultat för Q142903059 är en rad för M199933162 med P18 och P180, cirka 4,7 m från kameran, utan nytt förslag för samma koppling.

Varje exakt P14728-träff får en egen lista med upp till 10 bilder från P18, 20 sökträffar på P180 och 20 filer direkt i den första P373-kategorin. Sökindex kan släpa efter. Kontrollera motivet visuellt före export. Ett API-fel kan ge en ofullständig lista.

- Markera granskade bilder och kopiera QuickStatements V1 till **Wikimedia Commons** för P180 eller **Wikidata** för P18.
- Skriptet publicerar inga ändringar. Det kontrollerar länkar, inte om två foton är identiska.

Se [#5](https://github.com/salgo60/svenska-grillplatser/issues/5#issuecomment-8001833618), [#13](https://github.com/salgo60/svenska-grillplatser/issues/13) och [#14](https://github.com/salgo60/svenska-grillplatser/issues/14).

## Identifiering och karta

## 0.1.4 · [Roadmap #8](https://github.com/salgo60/svenska-grillplatser/issues/8)

**Testa rundtur** under Grillplatsens identitet följer P14728 → QID → P11693/P10689/P402. Ett knapptryck hämtar just det objektet direkt från OSM och jämför `ref:grillplatser.nu` och `wikidata` med startpunkten. Två korrekta returlänkar bekräftar ID-kedjan. Kontrollera fortfarande platsen i fält. Om båda sidor anger SweTrails-ID jämförs även P12428 med `ref:swetrails`. Inga ändringar skickas.

Under kartan finns tre avstängda lager. De följer vald radie vid **Hämta / uppdatera** och påverkar inte antalet exakta grillplatsträffar.

- Wikidata söker med P625 och utvalda P31 även utanför projektet. Lägerplats med skydd märks separat.
- OSM visar `lean_to`, `picnic_shelter` och `weather_shelter`.
- [SweTrails](https://github.com/swetrails/swetrails-documentation#crawlers-and-api-users) hämtar den publika listan med `language=sv`, 100 poster i taget. Första gången ca 86 anrop vid 8 573 poster. Avmarkera för att stoppa. Tampermonkey behöver åtkomst till swetrails.com samt GM_getValue och GM_setValue för sju dagars lokal cache. Endast ID, rubrik, position, länk och relevanta typer sparas. `Firepit` betyder eldstad och garanterar ingen grill. [Herrenäs](https://swetrails.com/sv/map/poi/Herren%C3%A4s_Vindskydd) har både ShelterWind och Firepit. Testa vid 59.1159, 12.18625. Bara identiska SweTrails-ID:n ger märkning om gemensamt ID.

<details><summary>P6104 = Q119998612 · inventering 2026-12-23</summary>

[Kör P31-frågan](https://query.wikidata.org/#SELECT%20%3Ftype%20(COUNT(DISTINCT%20%3Fitem)%20AS%20%3Fcount)%20WHERE%20%7B%20%3Fitem%20wdt%3AP6104%20wd%3AQ119998612%20.%20OPTIONAL%20%7B%20%3Fitem%20wdt%3AP31%20%3Ftype%20%7D%20%7D%20GROUP%20BY%20%3Ftype%20ORDER%20BY%20DESC(%3Fcount)). 24 klasser, 0 utan P31. Antal per klass kan överlappa. Flera klasser beskriver annat än vindskydd.

```text
Q832778 66
Q182676 25
Q96650551 14
Q96620652 14
Q1797440 13
Q96357537 11
Q96391237 8
Q72697041 5
Q27108230 5
Q96650754 4
Q96399447 4
Q17087359 3
Q107338616 2
Q567998 2
Q96357520 2
Q1546788 2
Q4830453 1
Q96310233 1
Q60456301 1
Q96323701 1
Q1406318 1
Q1378975 1
Q43501 1
Q99192940 1
```

</details>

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

- `node grillplatser-audit.mock.cjs` kör ett simulerat paneltest med val och avmarkering av P180 samt kartlagren. Godkänt lokalt. Liveprov av Commons i Tampermonkey återstår.

- `node --check grillplatser-audit.user.js`: godkänt.
- `node --test grillplatser-audit.test.cjs commons.test.cjs`: 48/48 logiktester godkända (lokala fixtures). Inklusive Akalla-ID:n, koordinater, konflikter, dubblettvärden, geometri med hål och ofullständiga multipolygoner, Notes-radie, separata API-fel samt 8 regressioner för direktuppslag och fallback (inklusive `ref:grillplatser.nu` utan Wikidata-taggen) samt 2 nya tester för klickbara WD/OSM-länkar.
- `node grillplatser-audit.ui.test.cjs`: förberett integrerat Playwright-test med syntetiska API-svar. Chrome kunde inte starta i testmiljön. Kräver Playwright och en fungerande Chromium-installation (`npx playwright install chromium` eller `CHROMIUM_PATH=/path/to/chromium`).
- Detaljsidan för Akalla väster och dess synliga koordinater/närliggande grillplats verifierade. Live-svar från WDQS, Overpass och Notes samt installation i riktig Tampermonkey är fortfarande oprövade. Ingen av de syntetiska kartpositionerna eller anteckningarna är live-observationer.

## Kända avgränsningar

Ingen automatisk sammanfogning, även om två kandidater har exakt samma position. Nära på kartan är inte samma fysiska objekt. Kartan är felsökningshjälp; ett matchande ID kan också vara felaktigt. Det finns ingen automatisk uppdaterings-URL innan betan granskats. Webbsidans DOM och Overpass tillgänglighet kan kräva justering efter fälttestet.
