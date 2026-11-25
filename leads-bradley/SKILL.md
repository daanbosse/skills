---
name: leads-bradley
description: Kiest elke week na de klantanalyse de inhoudelijk beste leads voor Bradley (minimaal 50, maximaal 75) en zet ze op de fase Geselecteerd, zodat Javi ze zelf naar Bradley doorzet. Harde poorten in code, daarna elke kandidaat zelf lezen en scoren op wat de klant zei en zijn situatie, een tweede lezing in het transcript voor alles wat meegaat, en een vaste keuzeregel. Nooit toewijzen, nooit naar Steam, EUR 0. Trigger bij "/leads-bradley", "leads voor bradley", "selecteer de beste leads voor bradley", "zet de beste leads op geselecteerd", "de wekelijkse leadselectie", "net als vorige keren de beste leads zoeken" of vergelijkbaar, meestal direct na /klantanalyse-run.
---

# Leads voor Bradley (wekelijks, na de klantanalyse)

Javi (02-11-2026): *"iedere week na de klantanalyse de minimaal 50 aller aller beste ... met een maximum van 75.
Echt inhoudelijk de beste leads."* En eerder: *"zet ze niet blind door op de scores, maar lees echt de samenvatting
en de beoordeling van de klant. De hele situatie van de klant en wat de klant zelf wil en zegt en vindt is super
relevant."*

Uitkomst: 50 tot 75 leads op **Geselecteerd** in de leadlijst. Javi kijkt ze daar na en zet ze zelf door naar
Bradley. Twijfelgevallen gaan apart naar Javi; hij beslist.

## Harde regels

- **Alleen de fase Geselecteerd.** Nooit toewijzen, nooit naar Steam, ook niet als Javi "doorzetten" zegt. Alleen
  toewijzen als hij in dat bericht zelf een adviseur noemt.
- **Minimaal 50, maximaal 75.** Het script weigert meer dan 75. Nooit aanvullen met leads onder de 3. Haalt de week
  geen 50: melden en `--pool 30d` voorstellen, niet zelf doen. Vraagt Javi zelf een ander aantal (24-11: "nu wil ik
  alleen de 20 allerbeste"), geef dan `--max N` mee aan `--voorstel` én `--kies`: N is dan het doel en het maximum, en de
  grensrangorde beslist de laatste plekken. Lees en score de hele week toch volledig.
- **Elke kandidaat zelf lezen**, in deze chat en met één schaal. Geen lezers in subagents: de schaal moet over de hele
  week gelijk zijn.
- **Niet sorteren op AI-oordeel, verkoopkans, leadscore of ster.** Gemeten op 185 doorgezette leads (07-08-2026): alle
  groepen 23 tot 28% offerte. Dat is ruis.
- **Afstand is alleen een poort, per product (sinds 25-11-2026).** Javi: *"thuisbatterijen en zonnepanelen mogen
  letterlijk in hele nederland geplaatst worden ... voor warmtepompen is het ongeveer 120km"*. Dus: thuisbatterij en
  zonnepanelen overal, warmtepomp en kozijnen tot 120 km hemelsbreed. Een lead verder dan 120 km komt alleen door als
  batterij of panelen passen; de kaart zegt dan "BUITEN 120 KM: alleen batterij of panelen", en zo'n lead score je
  alleen op batterij of panelen. Het voorstel zet een lead buiten 120 km zonder batterij of panelen in de productkolom
  automatisch op X. Nooit in een score, een reden of een rangorde (Javi 07-08 en 02-11-2026: *"met afstand hoef je geen
  rekening te houden in scores"*). De kaart toont bewust geen km.
- **Belverbod (`compliance.bel_verbod`) is heilig.** De poort zit in de selectie en wordt vlak voor het zetten opnieuw
  getoetst.
- **Gesprekstekst blijft in `C:/tmp`** en gaat aan het eind weg (`--opruimen`). Transcripten zijn niet PII-vrij. In de
  tsv-bestanden en redenen staan geen namen, adressen, telefoonnummers of km.
- **EUR 0.** Geen betaalde calls. Niet committen of pushen.

## Vaste paden

Alle paden relatief aan `C:\Users\javim\Desktop\Executive_assistant`.

| Wat | Pad |
|---|---|
| App, hier draai je alle `npx tsx` | `projects/ventasol/ventasol/data-project/wecall-app` (hierna `<app>`) |
| Scripts van deze skill | `skills/leads-bradley/scripts/` |
| Bron: runmap van de klantanalyse | `C:/tmp/wecall-klantanalyse-<DDMM>` (met `sales-records.txt` en `gi-paren.txt`) |
| Werkmap van deze selectie | `C:/tmp/wecall-leads-bradley-<DDMM>` (hierna `<map>`, DDMM = vandaag) |
| Weekhistorie | `skills/leads-bradley/HISTORIE.md` |

## Stap 0: voorwaarden

1. Database: luistert `localhost:55432` niet, dan `.\projects\ventasol\scripts\start-dev.ps1` (PowerShell, timeout 300000).
2. **De klantanalyse van deze week is klaar en nagemeten.** Grep in `projects/ventasol/ventasol/data-project/RUNS.md`
   op `^### [0-9]+\..*KLANTANALYSE` (eerste treffer). De kop moet `✅ ... KLAAR` zijn. De `-Map` in dat blok is de
   bron. Loopt hij nog: stoppen en melden. Het script stopt ook zelf als minder dan 90% van de bron in de leadlijst staat.
3. Scripts naar de app kopiëren (tsx vindt drizzle en `@/` alleen vanuit de app-map):
   `cp skills/leads-bradley/scripts/_leads-bradley*.ts <app>/scripts/`

## Stap 1: kandidaten (EUR 0, schrijft niets in de database)

Vanuit `<app>`:
`npx tsx --tsconfig scripts/tsconfig.json scripts/_leads-bradley.ts --bron C:/tmp/wecall-klantanalyse-<DDMM> --map <map>`

Duurt ongeveer 20 seconden. Poorten, in deze volgorde:

1. in de bron
2. fase nieuw
3. niet toegewezen, gepland of dubbel
4. werkgebied: binnen 120 km, of verder als batterij of panelen passen (heel Nederland, sinds 25-11-2026)
5. LEV-contract niet geannuleerd
6. geen opt-out
7. geen huurder volgens de klant (de registergok telt niet)
8. AI-oordeel niet "nee", behalve als de klant zelf een product noemde of er zelf mee bezig is
9. geen rode vlag in de controle
10. geen belverbod
11. één dossier per klant
12. doorzetpoort: geen lopend Ventasol-traject en een bruikbaar nummer

Bezit van een batterij of warmtepomp is geen poort maar een ⚠ op de kaart.

Uitvoer in `<map>`:
- `lees-01.md` en verder, in porties van 25. Dit is de leesversie: wat de klant zei, de situatie uit het gesprek, de doorzetcheck, de samenvatting en het voorstel.
- `kandidaten.md` met de volledige kaarten.
- `kandidaten.txt` en `kandidaten.tsv`.

Het script meldt ook wat er al op Geselecteerd staat. Staat daar al iets, noem dat dan in de terugkoppeling, want het
komt in dezelfde tab.

Ijkpunt: RUNS 130 (984 analyses) gaf 238 kandidaten. Grootste afvallers waren AI-"nee" (403) en meer dan 115 km (259).
Sinds 25-11-2026 valt die tweede poort grotendeels weg: buiten 120 km gaan alleen leads zonder passende batterij of
panelen eruit. Het script schrijft `buiten120.txt` en meldt hoeveel kandidaten buiten 120 km liggen.

## Stap 2: elke kaart lezen en scoren

Lees `lees-NN.md` één voor één. Twijfel je over een kaart, kijk dan in `kandidaten.md` naar de afweging per product.
**Schrijf na elk deel meteen de scores weg** in `<map>/scores.tsv`. Raakt de context vol, dan gaat er zo niets verloren.

```
record	score	vlag	soort	product	reden
4036576	4.5	-	W	warmtepomp+batterij	zelf bezig meer op stroom te verwarmen, ketel 20 jr, tochtig herenhuis, 12.000 kWh, 6.000 terug, EV
```

**Lees eerst `KZ` (wat de klant zei) en `SIT` (wat uit het gesprek komt).** `SAM` en `VS` zijn de interpretatie
van de AI. De vraag per lead: *wat zegt de klant, en waarom zou hij dit product nodig hebben?* Weeg die twee samen:
de uitspraak en het aantoonbare probleem eronder.

| Score | Wanneer |
|---|---|
| **5** | Wil nu zelf een product en is concreet: offertes opgevraagd, installateurs over de vloer gehad, vroeg zelf om terugbellen. Met aanleiding, zonder rem |
| **4,5** | Duidelijke eigen wens of plan ("daar ben ik mee bezig", binnen een jaar) plus sterke aanleiding: groot terugleveroverschot, hoog gasverbruik, EV of warmtepomp op komst, verbouwing |
| **4** | Eigen wens of plan met een minder sterke aanleiding, of een sterke aanleiding met een kleine rem (partner moet mee, budget) |
| **3,5** | Begon zelf over terugleverkosten, saldering of de energierekening, of toont eigen interesse zonder plan, en de cijfers dragen het product |
| **3** | Sterke zorg of economie zonder eigen wens: hoge teruglevering (rond 4.000 kWh of meer), hoog verbruik, EV, slechte isolatie. Stond open |
| **2,5** | Als 3, maar wantrouwig, boos, verward of zakelijk, of een tussenpersoon of de kinderen beslissen |
| **2** | Geen eigen signaal, alleen productfit. Of wil echt wachten, of heeft een laag verbruik |
| **0 tot 1,5** | Blokkade: heeft of krijgt het product en er past niets anders; huurder volgens de klant; verkoopt of verhuist; wil niets via de telefoon; installeert zelf of wil een stekkerbatterij |

**Soort:** `W` als de klant zelf een wens of plan noemde, `Z` als zorg of economie de grond is maar de klant geen wens
noemde, anders `-`.

**Vlag:**

| Vlag | Wanneer | Gevolg |
|---|---|---|
| `X` | Heeft of krijgt het product waarvoor gebeld wordt en geen ander product past | valt af |
| `BESMET` | De LEV-adviseur raadde het product in het gesprek zelf af | naar twijfel |
| `CONCURRENT` | Koopt via een concurrent, collectieve inkoop of een kennis in de branche (bijvoorbeeld Zonneplan, een bevriende vertegenwoordiger) | naar twijfel |
| `-` | Geen van deze | normaal meewegen |

Beoordelingsregels die uit eerdere weken komen:

- **Per product beoordelen.** Wie al een batterij heeft kan een lead voor een warmtepomp of kozijnen zijn. Zonnepanelen
  hebben is juist de aanleiding voor een batterij en nooit een `X`.
- Staat er in de samenvatting "geen enkel eigen verduurzamingssignaal" en leunt de score op profiel en data, dan is
  het hoogstens een 2,5. Met echt sterke cijfers wordt het een 3.
- Een "nee" van de AI met eigen wens op de kaart: extra kritisch lezen. De AI-"nee" klopt meestal.
- Opmerkingen over het energiecontract ("gaat niet overstappen", "contract tot 2028") zijn geen blokkade voor een
  verduurzamingsafspraak.
- Een huurder volgens het register (`REGISTERGOK`) telt niet, want dat zat bij meting 75% fout. Alleen wat de klant zelf zegt telt.
- Een hoge leeftijd is op zich geen blokkade. Een tussenpersoon of een verwarde klant wel (2,5).
- **Reden:** één regel met wat de klant wil, de aanleiding en de rem. Geen namen, adressen of km.

## Stap 3: tweede lezing in het transcript

Voor elke lead die meegaat, of die op de grens kan vallen. Dat is in de praktijk alles met 3,5 of hoger zonder `X`,
plus de 3'en uit de grensrangorde (stap 4). Het voorstel weigert zolang een gekozen lead deze lezing niet had, en zet
de ontbrekende in `te-lezen.txt`.

`npx tsx --tsconfig scripts/tsconfig.json scripts/_leads-bradley-transcript.ts --map <map> <lijst>`

Het schrijft `transcript-NN.md` en zet de records in `tweede-lezing.txt`. Lees de klantbeurten en de regels
"ADVISEUR over batterij/wp". Wat de tweede lezing in eerdere weken boven water haalde:

| Gevonden | Effect |
|---|---|
| "ik krijg batterijen bij mij" (de AI las "zelf nu") | `X` |
| "wij hebben zo'n thuisbatterij" | `X` |
| LEV-adviseur: "in uw geval zou ik het helemaal niet doen", "een accu zou ik nu niet meer nemen" | `BESMET` |
| koopt via een bevriende vertegenwoordiger, panelen via Zonneplan, man werkt zelf in de zonnepanelen | `CONCURRENT` of omlaag |
| installeert zelf, wil een stekkerbatterij | omlaag |
| "we laten het even zo", geïrriteerd over telemarketing, klaar met bellen | omlaag |
| verkoopt de woning, verhuist binnenkort, "ik ben de samenhuurder" | omlaag of eruit |
| "offertes opgevraagd" ging over een energiecontract | omlaag |
| rijksmonument, wil "niets via de telefoon kopen" | omlaag |
| de AI las "al geregeld", maar de klant verzamelde nog offertes | omhoog |

Leg elke wijziging vast in `<map>/aanpassingen.tsv`. Alleen de leads waar iets verandert; ongewijzigde leads staan
al in `tweede-lezing.txt`.

```
record	score	vlag	reden
4145710	3.5	BESMET	LEV-adviseur raadde batterij sterk af; klant twijfelt nog, al weken bezig
```

## Stap 4: voorstel (EUR 0)

`npx tsx --tsconfig scripts/tsconfig.json scripts/_leads-bradley.ts --voorstel --map <map>`

Het script past deze keuzeregel toe:

- `X` valt af. `BESMET` en `CONCURRENT` met een score van 3 of hoger gaan naar `twijfel.tsv`.
- Alles met 3,5 of hoger gaat mee, tot 75.
- Zijn dat er minder dan 50, dan vult het aan met 3'en tot 50. Nooit lager dan 3.
- **De grens wordt op inhoud beslist.** Passen niet alle leads met de grensscore erin, dan schrijft het `grens.tsv` en
  stopt het. Lees die leads dan naast elkaar en zet de beste eerst in `<map>/grens-rangorde.txt`. Sterke cijfers met
  een concrete aanleiding gaan boven een vage wens, en wie meer kans op een offerte geeft gaat voor. Daarna draai je
  het voorstel opnieuw.

Herhaal het voorstel tot het zonder melding eindigt. Een tweede lezing kan een score verlagen, en dan schuift de grens.

Het script schrijft `keuze.txt`, `keuze-met-redenen.tsv` en `twijfel.tsv`. Het print de verdeling naar score, soort,
herkomst en product, en hoeveel leads met dezelfde score net buiten de keuze vielen.

Ijking (02-11-2026, scores van RUNS 130): de leads met 3,5 of hoger kwamen 36 op 36 overeen met de handkeuze. Met
"eigen wens voor zorg" als tiebreak week de aanvulling 9 van de 14 keer af. Met de grensrangorde kwam alles 50 op 50
overeen.

## Stap 5: zetten

1. Droog: `npx tsx --tsconfig scripts/tsconfig.json scripts/_leads-bradley.ts --kies --map <map>`. Het script toetst:
   - hooguit 75 records
   - allemaal kandidaat en in het transcript gelezen
   - nog op 'nieuw' en niet toegewezen
   - **opnieuw geen belverbod** (op 02-11 kwamen er binnen een week 2 bij)

   Faalt er een, haal die dan uit `keuze.txt`. Vul aan uit de grensrangorde als je onder de 50 zakt.
2. Echt: dezelfde regel met `--run`. Dat is `setLeadStatus(..., 'geselecteerd')`, hetzelfde als de knop in de UI.
   Daarna moet de controle geven: alles op `geselecteerd`, 0 toegewezen.
3. Javi neemt twijfelgevallen mee: zet ze in een eigen lijst en gebruik `--kies --map <map> --bestand <lijst> --run`.
   Boven de 75 alleen als Javi dat zelf zegt.

Terugdraaien: dezelfde records met `setLeadStatus` terug naar 'nieuw'. Elke overgang staat in `compliance.lead_pipeline.history`.

## Stap 6: afronden

1. `npx tsx --tsconfig scripts/tsconfig.json scripts/_leads-bradley.ts --opruimen --map <map>` haalt alle `.md`
   (kaarten en transcriptfragmenten) weg. `scores.tsv` en de lijsten blijven staan. Een ronde voor Dinand hergebruikt
   die scores.
2. Eén regel in `skills/leads-bradley/HISTORIE.md`, en een nieuwe les alleen als die er echt is.
3. Melden aan Javi. Kort en in één beeld:
   - Eerste regel: *"<n> leads staan op Geselecteerd voor Bradley, 0 toegewezen, niets naar Steam."* Noem ook wat er
     al op Geselecteerd stond.
   - Een tabel met eigen wens/plan tegen zorg/economie, sales tegen geen interesse, en de producten.
   - Wat de tweede lezing eruit haalde: 2 tot 4 voorbeelden, zonder namen.
   - Twijfelgevallen: één regel per lead met record en waarom het twijfel is. Vraag of hij ze meeneemt; op 26-10 nam
     hij er 3 van de 4 mee.
   - Minder dan 50? Zeg waarom, en dat `--pool 30d` (leads van eerdere weken binnen 30 dagen) kan aanvullen.

## Wat deze skill NIET doet

- Niet toewijzen aan Bradley of een andere adviseur, niet naar Steam. Dat doet Javi.
- Geen ronde voor Dinand of leadgen1. Die vraagt Javi apart, met eigen aantallen.
- Geen klantanalyse draaien, dat is `/klantanalyse-run`, en geen prompt- of scorewijzigingen.
- Niet committen of pushen.

## Herkomst

Opgebouwd op 02-11-2026 uit de handselecties van 12-10 (40), 19-10 (45), 26-10 (43 plus 3 twijfelgevallen) en
02-11 (50). De poorten komen uit `_selectie-0211.ts`, de tweede lezing uit `_dinand-wachtrij-transcript-2710.ts`, de
leesversie uit de compacte kaarten van 02-11 (600k naar 380k tekens). Wat per week opviel staat in `HISTORIE.md`.
