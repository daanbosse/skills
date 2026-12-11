---
name: compliance-run
description: Zet de wekelijkse LEV-compliance-batch van A tot Z klaar om te starten. Alle salesgesprekken sinds de vorige run die nog nooit beoordeeld zijn, op het beste regelboek van dat moment, via de Batch-API, met elke telling gecontroleerd en verklaard, en daarna in hetzelfde startbestand de zoekstap misleiding-v2 (alle misleidingen per gesprek en het oordeel "leveranciers noemen"). Start pas na een expliciete go van Javi en bewaakt de run daarna tot en met de nameting. Trigger bij "/compliance-run", "compliance run", "zet de compliance klaar", "compliance-batch van deze week", "de maandagruns, begin met compliance" of vergelijkbaar.
---

# Compliance-run (wekelijks, LEV)

Doel: Javi zegt "compliance run" en krijgt één go-verzoek waarin alles al is uitgezocht. Welke
gesprekken, welk regelboek, wat er niet meegaat en waarom, wat het kost, en dat de code en de data
kloppen. Na zijn go start de run en wordt hij bewaakt tot de cijfers in de database zijn nagemeten.

**Standaard is dit elke maandag:** de saledagen van vorige week, plus nakomers van eerdere weken.

## Harde regels

- **Geen geld zonder go.** Alles tot en met stap 7 is alleen lezen en kost EUR 0. De go moet van
  Javi zelf komen, in deze chat, op het genoemde bedrag. Een go van vorige week geldt niet.
- **Altijd batch** (Batch-API, -50%). Nooit live.
- **Alleen nooit beoordeelde gesprekken.** Geen `--herscore`: fixes alleen vooruit. Een oordeel op een
  oudere regelboekversie blijft staan.
- **De zoekstap misleiding-v2 hoort erbij** (besluit Javi 02-11-2026, vervangt "hoeft niet" van 08-10; sinds 03-11 met
  deel C "verduurzaming afgeraden", de tabel staat al op productie):
  `scripts/misleiding-extractie.ts` draait na de scorer in hetzelfde startbestand, onder dezelfde go,
  met een eigen `--max-eur`. Hij doorzoekt alleen gesprekken die vanaf 03-11-2026 zijn beoordeeld
  (`ZOEKSTAP_VANAF`, niets terugwerkend) en raakt de score niet. Faalt de scorer, dan slaat het
  startbestand de zoekstap over; de volgende week pakt hij die gesprekken alsnog mee.
- **"Leveranciers noemen" is sinds 02-11 vrijgegeven** (`LEVERANCIERS_NOEMEN_VRIJGEGEVEN = true` in
  `src/lib/compliance/leveranciers-noemen.ts`, `b80d9b9128`, na een validatie op 100 gesprekken): het team ziet de
  uitkomst op de pagina Misleidingen zodra de zoekstap klaar is. Daarom na elke run meteen de precisie meten (stap 9,
  doel minstens 9 van de 10 "fout" terecht). Zakt die eronder: direct aan Javi, met het voorstel om het blok weer dicht
  te zetten. (Tot 05-11 stond hier ten onrechte "in validatie".)
- **"Verduurzaming afgeraden" is sinds 06-11 ook vrijgegeven** (`VERDUURZAMING_VRIJGEGEVEN = true`, `4a6f981766`: alleen de
  nagelezen terechte uitspraken). Na elke run de "afgeraden"-gevallen nalezen en de precisie aan Javi (run 150: 6 van 10
  terecht, 4 twijfel, 0 onterecht). (Tot 23-11 stond hier ten onrechte "in validatie".)
- **Niets aan de werkmap doen:** niet pullen, stashen of resetten. Andere chats werken in dezelfde map.
- **Loopt de werkmap achter op origin, draai dan vanuit een schone checkout** (zie "Schone checkout" hieronder).
  Run 134 (05-11): de werkmap miste werk van Daan in `src/db/schema/index.ts` en `steam-payload.ts`, de code-check
  gaf `NIET STARTEN`, en de run draaide vanuit `C:\wt-compliance-0511`.
- **Een weekrun neemt alle saledagen mee** (Javi 05-11: "alle gesprekken van ma di wo toch?"). Is de laatste dag nog
  niet klaar met transcriberen: eerst voorrang geven en de brug draaien (stap 3), niet de dag laten liggen.
- **Bij een `[LET OP]` van de alarmbel (stap 9) gaan er geen cijfers of berichten naar het team** tot het is uitgezocht.
- **RUNS.md meteen bijwerken:** blok bij het klaarzetten, elk BATCH-ID zodra het in het log staat.
- **Valt het proces weg nadat er een BATCH-ID is: nooit opnieuw starten.** Er is al betaald. Hervatten
  met `--hervat-ronde1` (RUNS.md run 103) of de resultaten ophalen.
- **Een telling die niet klopt, wordt verklaard voordat je om een go vraagt.** Niet afronden, niet
  "ongeveer". Twee scripts die verschillend tellen = uitzoeken welke gesprekken het verschil zijn.

## Vaste paden

Alle paden relatief aan `C:\Users\javim\Desktop\Executive_assistant`.

| Wat | Pad |
|---|---|
| Repo (gedeeld met Daan) | `projects/ventasol/ventasol` |
| App, hier draai je alle `npx tsx` | `projects/ventasol/ventasol/data-project/wecall-app` |
| Meetscripts van deze skill | `skills/compliance-run/scripts/` |
| Runlogboek | `projects/ventasol/ventasol/data-project/RUNS.md` (nooit volledig lezen, ~90k tokens) |
| Startbestand en log | `C:\tmp\wecall-compliance-<DDMM>\run-<versie>.cmd` en `.log` |
| Regelboek in de code | `src/lib/compliance/rulebook-changes.ts` (`HUIDIG_REGELBOEK`) |

De drie `_q-`-scripts horen bij deze skill. tsx vindt `drizzle-orm` en de `@/`-paden alleen vanuit de
app-map, dus kopieer ze eerst:
`cp skills/compliance-run/scripts/_q-*.ts projects/ventasol/ventasol/data-project/wecall-app/scripts/`
(of naar `C:/wt-compliance-<DDMM>/data-project/wecall-app/scripts/` als je vanuit een schone checkout draait).

### Schone checkout (als de werkmap afwijkt van origin)

```bash
git -C projects/ventasol/ventasol fetch -q origin
git -C projects/ventasol/ventasol worktree add --detach /c/wt-compliance-<DDMM> origin/main
cmd //c mklink /J "C:\\wt-compliance-<DDMM>\\data-project\\wecall-app\\node_modules" "C:\\Users\\javim\\Desktop\\Executive_assistant\\projects\\ventasol\\ventasol\\data-project\\wecall-app\\node_modules"
cp projects/ventasol/ventasol/data-project/.env /c/wt-compliance-<DDMM>/data-project/.env
```

(`mklink` werkt alleen via PowerShell of `cmd /c` zonder Git-Bash-padvertaling; lukt het in Bash niet, gebruik PowerShell.)
Alles in stap 1 tot en met 9 draait dan vanuit `C:\wt-compliance-<DDMM>\data-project\wecall-app`, ook het startbestand
(`cd /d`). De code-check krijgt het pad mee: `bash skills/compliance-run/scripts/code-check.sh --repo C:/wt-compliance-<DDMM>`.
**Opruimen pas na de nameting**, in deze volgorde (nooit verwijderen terwijl de koppeling er nog in zit, anders gaat
`node_modules` van de werkmap mee): `cmd /c rmdir "C:\wt-compliance-<DDMM>\data-project\wecall-app\node_modules"`, dan
`.env` weg, dan `git -C projects/ventasol/ventasol worktree remove --force /c/wt-compliance-<DDMM>`.

## Stap 0: database bereikbaar

Luistert `localhost:55432` niet, draai dan `.\projects\ventasol\scripts\start-dev.ps1` (PowerShell,
timeout 300000). Dat opent de tunnel naar core. Core onbereikbaar: stoppen en het Javi vragen.

## Stap 1: meten (één bericht, parallel, alles EUR 0)

1. **Code en regelboek:** `bash skills/compliance-run/scripts/code-check.sh` (vanuit een schone checkout:
   `... code-check.sh --repo C:/wt-compliance-<DDMM>`). Geeft de werkmap `NIET STARTEN` omdat hij achterloopt op
   origin (niet omdat er eigen code in de keten zit): schone checkout maken en de check daarop herhalen.
2. **Voormeting:** vanuit de app-map
   `npx tsx --tsconfig scripts/tsconfig.json scripts/_q-compliance-voormeting.ts`
   Standaardvenster: de laatste 35 saledagen tot en met gisteren. Alleen met reden afwijken (`--van`/`--tot`).
3. **Open batches bij Anthropic:** `npx tsx --tsconfig scripts/tsconfig.json scripts/_check-batches.ts`
   (een crash met `Assertion failed ... async.c` aan het eind is ruis van Node op Windows).
4. **Wat RUNS.md zegt:** Grep in RUNS.md op `^### [0-9]+\..*COMPLIANCE` (eerste 6 treffers) voor de
   vorige runs en hun nummers, en op `KLAARGEZET|WACHT OP GO` om te zien of een andere chat al iets
   heeft klaargezet.
5. **Feitenlijst bij 2.2 (regelboek v5, Kayra 04-11-2026):** loop de stand na van elke maatregel in de
   "Feitenlijst bij prijsuitspraken" in §3 bij 2.2 van `wecall-ai/99-regelboek-v5.md` (nu de
   bijmengverplichting, Eerste Kamer dossier 36.947, en de saldering). Veranderd sinds de datum in de
   kop van de lijst (bijvoorbeeld de Eerste Kamer heeft gestemd of er is een ingangsdatum)? Dan de lijst
   bijwerken met de nieuwe datum, de pin in `scripts/regression/regelboek-v5.test.ts` mee, een regel in
   §10, en voorleggen voordat de run start: de scorer beoordeelt prijsuitspraken tegen deze lijst.

## Stap 2: beoordelen (wat elk signaal betekent)

| Signaal | Betekenis | Doen |
|---|---|---|
| code-check `NIET STARTEN` | De keten draait andere code of een ander regelboek dan origin/main | Stoppen. Melden welke bestanden het zijn. Niet zelf pullen |
| code-check `[LET OP]` regelboekdocument noemt een hogere versie | Een nieuwe versie is beschreven maar niet geactiveerd | Melden en vragen. Nooit zelf activeren. Geeft Javi de go om een klaargezette versie bij deze run aan te zetten: als eerste stap, vóór de go-vraag voor het geld, in een schone checkout. De versie achteraan `VERSIE_VOLGORDE`, de migratie van die versie (DRY, daarna `--run` als aparte opdracht), pushen en de deploy afwachten, preflight met het nieuwe aantal criteria, en de mini-proef (stap 4b). Raakt de migratie bestaande data (bij v5 de vraagtekst van 3.18), noem dat bij de go. Zo ging v5 op 05-11-2026 (`a1ea71c9b1`, `apply-regelboek-v5.ts`; uitleg in `data-project/sessions/2026-11-03-regelboek-v5.md`) |
| Voormeting §2: open compliance-run | Er loopt al iets, of er is iets blijven hangen. Mogelijk al betaald | Stoppen. Met `_check-batches.ts` en het BATCH-ID uit RUNS.md uitzoeken. Nooit eromheen |
| Voormeting §2: open run van een andere soort (bijv. `klant`) | Raakt deze run niet, maar er is misschien al betaald | Eén regel in het go-verzoek |
| §3 TE SCOREN per dag | Dit gaat mee | Controleren: vallen de dagen na de vorige run (§2 saledagen)? Staan er oudere dagen bij, dan zijn dat nakomers. Apart benoemen |
| §3 `ouder` | Oordeel op een oudere versie | Gaat niet mee. Alleen het aantal noemen |
| §3b tweede sale op een record met een oud oordeel | Compliance werkt per record. De nieuwe sale wordt nooit gescoord, en `--herscore` helpt niet (het transcript in de compliance-laag is nog dat van de eerste sale) | Aantal melden als structureel gat. Besluit van Javi, niet zelf oplossen |
| §4 `geen salesgesprek` | Werving of geen interesse in de compliance-laag. Verklaart waarom de preflight hoger telt | Niets, alleen als verklaring gebruiken |
| §4 `salesgesprek ZONDER transcript` of `buiten het venster` | Een echte sale die stil buiten de run valt | Uitzoeken voor de go (transcriptiewachtrij, venster) |
| §5 nakomers die "NU al gescoord worden met een onvolledig gesprek" | Een leg wacht nog op audio of transcript, maar het gesprek gaat wel mee | Groter dan 0: `--tot` terugzetten tot voor die dag, of een dag wachten. Voorleggen |
| §6 nooit beoordeeld vóór het venster | Oude achterstand (juni-juli is bekend: ~1.000 van voor de volledige dekking) | Eén regel. Nooit stil meenemen; dat is een eigen go met een eigen bedrag |

## Stap 3: DRY van het echte script (EUR 0)

Vanuit de app-map, met het venster uit de voormeting (de laatste regel van §7 geeft het commando):
`npx tsx --tsconfig scripts/tsconfig.json scripts/corpus-compliance-run.ts --van <VAN> --tot <TOT>`

- **`KLAAR OM TE SCOREN` moet gelijk zijn aan TE SCOREN uit de voormeting.** Anders eerst verklaren.
- `STAP 1 brug` of `STAP 2 registreer` groter dan 0: de nachttaak `Wecall-Compliance-Brug` liep
  achter. Eerst gratis bijwerken met hetzelfde commando plus `--run` (zonder `--score`), dan de DRY opnieuw.
- **De laatste saledag is 's ochtends nog niet klaar.** Vast patroon (gemeten 05-11): om 03:15, als de nachtelijke brug
  draait, is pas ongeveer de helft van gisteren getranscribeerd; de rest volgt in de ochtend, tot ongeveer 10 à 14 uur. De
  transcriptie loopt overdag gewoon door (05-11 09:09: 139 per halfuur); eerst meten, niet aannemen dat hij stilligt.
  Mist de voormeting (§5) nog wervingslegs van de laatste dag: geef die legs voorrang (`priority = -1` in `corpus.leg`,
  met een snapshot van de oude prioriteit; voorbeeld `scripts/_prio-woensdag-0511.ts`, met `--terug --run` om het terug
  te zetten), wacht tot ze getranscribeerd en gestript zijn, draai dan de brug (`--run` zonder `--score`) en daarna
  voormeting, DRY en preflight opnieuw. Run 134: 20 legs om 09:10 op voorrang, om 09:46 klaar. Een dag laten liggen alleen
  als Javi dat kiest.
- Zet in de DRY geen `--max-eur`: de auto-mode-classifier weigerde de DRY met die vlag op 19-10, zonder vlag ging hij door.
- Raming en band staan onder `raming:`.

**Zoekstap (EUR 0):** de te scoren gesprekken hebben nog geen oordeel, dus de raming per gesprek komt
uit een steekproef van recente gesprekken (alleen DRY; met `--run` weigert het script dit):
`npx tsx --tsconfig scripts/tsconfig.json scripts/misleiding-extractie.ts --steekproef 40`
Neem `Raming per gesprek` en de band over. Het script rekent met de gemeten uitvoer van de vorige echte run.
Ter referentie run 134 (05-11, 215 gesprekken): raming EUR 8,17, werkelijk EUR 9,92 (EUR 0,046 per gesprek, 21% boven
de raming), 8 minuten, uitvoer 5.146 tokens per gesprek.
Controleer ook dat de gewone DRY zonder vlaggen `Gesprekken geselecteerd: 0` geeft (of alleen
gesprekken die een vorige week zijn blijven liggen: benoemen).

## Stap 4: voorcontrole (EUR 0)

`npx tsx --tsconfig scripts/tsconfig.json scripts/_q-preflight-compliance-batch.ts <VAN> <TOT+1 dag>`
(de tweede datum is exclusief). Moet eindigen op `ALLE CONTROLES GROEN`. De preflight telt de hele
compliance-laag, dus ook de niet-sales uit §4. Het verschil moet precies het aantal `geen salesgesprek` zijn.
Zijn raming (EUR 0,45 per gesprek) is verouderd; gebruik die van de DRY.

## Stap 4b: mini-proef (kost geld, eigen go)

**Wanneer:** bij elke nieuwe regelboekversie, en bij elk nieuw soort verzoek in de batch (zoals het uitleesverzoek van
3.21 in v5). Niet bij een gewone weekrun op een bekend regelboek.

**Waarom:** run 134 (05-11) liep twee keer stuk op iets wat 5 gesprekken ook hadden laten zien: de Batch-API weigerde het
nieuwe 3.21-verzoek (custom_id met een dubbele punt), en daarna stond 3.21 bij 112 van 113 gesprekken onterecht op fout
(het offertebedrag in Salesdock is zonder btw). Het eerste vangt `runBatch` nu zelf af (custom_id's worden vóór het
indienen getoetst); het tweede alleen door naar echte uitkomsten te kijken.

**Hoe:** 5 gesprekken uit het venster (verschillende dagen, leveranciers en adviseurs; bij een nieuw criterium vooral
gesprekken waar het geldt), via het echte script met `--records <r1,r2,...> --run --score --max-eur <M>`, zonder zoekstap
tenzij die ook nieuw is. Eerst een DRY met dezelfde `--records`. Kosten: ongeveer 5 x het bedrag per gesprek plus wat
duurder door weinig cache (reken op EUR 2 à 3). **Go van Javi met het bedrag**, net als de grote run. Daarna per gesprek
de nieuwe criteria nalezen (citaat, bijlage, oordeel); de alarmbel werkt pas bij 20 of meer. Klopt het niet: niet aan de
grote run beginnen. De 5 gesprekken zijn daarna gescoord en gaan niet nog eens mee.

## Stap 5: kosten

- **Raming:** uit de DRY (gebaseerd op de laatste batches).
- **Verwacht:** aantal x het hoogste bedrag per gesprek van de laatste drie runs (voormeting §2).
  Ter referentie: EUR 0,288 tot 0,329 per gesprek in oktober 2026 (v4.3); EUR 0,324 bij de eerste v5-run (run 134,
  215 gesprekken, raming 84,56, werkelijk 69,61).
- **`--max-eur`:** de hoogste van de bovenkant van de band en het verwachte bedrag, naar boven
  afgerond op tientallen. Het script toetst dit plafond op de raming vóór het indienen.
  Het is een vangnet, geen hard plafond op de werkelijke uitgave.
- **Kleine batches zijn per gesprek duurder** (minder cache): run 121 (226) kostte EUR 0,359 per gesprek, 19% boven de raming
  en EUR 1,08 boven de go van max EUR 80. Onder ~250 gesprekken: reken met de hoogste prijs per gesprek plus 10%, en zeg in
  het go-verzoek dat de werkelijke uitgave boven de raming kan komen.
- **Zoekstap:** raming = TE SCOREN x de raming per gesprek uit de steekproef. `--max-eur` van de zoekstap = TE SCOREN x de
  bovenkant per gesprek plus 20% (de gesprekken van deze week zijn langer of korter dan de steekproef), naar boven
  afgerond op vijftallen, minimaal 5. Het script toetst dit plafond op zijn eigen raming
  (bovenkant zonder cache) vóór het indienen en weigert anders; dan niets aan het plafond doen zonder Javi.

## Stap 6: klaarzetten

**Runnummer:** het hoogste `### N.` in RUNS.md lokaal en op origin
(`git -C projects/ventasol/ventasol show origin/main:data-project/RUNS.md`) plus 1.

**Startbestand** `C:\tmp\wecall-compliance-<DDMM>\run-<versie>.cmd`:

```bat
@echo off
rem Compliance-batch <versie> (RUNS.md run <N>): alles sinds run <vorige>.
rem Te scoren (DRY <datum>): <aantal> nooit beoordeelde LEV-salesgesprekken, saledagen <per dag>.
rem Materiaalpoort houdt <x> tegen. <y> met een oordeel op een oudere versie bewust NIET (geen --herscore).
rem Daarna de zoekstap misleiding-v2 over alles wat vanaf 03-11-2026 is beoordeeld en nog niet doorzocht (raming EUR <z>).
rem KOST TOKENS (scorer raming EUR <r>, band <a>-<b>; zoekstap max EUR <Z>): alleen starten met een go van Javi.
rem Alleen een regel "BATCH-ID: msgbatch_..." in het log betekent betaald.
rem start /b: dit proces en zijn kinderen negeren Ctrl+C (run 103, poging 1). < NUL: "Terminate batch job (Y/N)?" blijft niet hangen.
rem negeer-ctrl-c.cjs: elk node-proces negeert Ctrl+C/Ctrl+Break en schrijft ze in signalen.log (run 121).
rem Vanuit een schone checkout: cd /d C:\wt-compliance-<DDMM>\data-project\wecall-app
cd /d C:\Users\javim\Desktop\Executive_assistant\projects\ventasol\ventasol\data-project\wecall-app
set NODE_OPTIONS=--require C:\tmp\wecall-compliance-<DDMM>\negeer-ctrl-c.cjs
set LOG=C:\tmp\wecall-compliance-<DDMM>\run-<versie>.log
set ZOEK=overgeslagen
echo gestart %DATE% %TIME% > %LOG%
start "" /b /wait cmd /c "npx tsx --tsconfig scripts/tsconfig.json scripts/corpus-compliance-run.ts --van <VAN> --tot <TOT> --run --score --max-eur <M> < NUL >> %LOG% 2>&1"
set SCORER=%ERRORLEVEL%
echo scorer klaar %DATE% %TIME% (exit %SCORER%) >> %LOG%
if not "%SCORER%"=="0" goto einde
echo zoekstap gestart %DATE% %TIME% >> %LOG%
start "" /b /wait cmd /c "npx tsx --tsconfig scripts/tsconfig.json scripts/misleiding-extractie.ts --run --max-eur <Z> < NUL >> %LOG% 2>&1"
set ZOEK=%ERRORLEVEL%
:einde
echo klaar %DATE% %TIME% (scorer exit %SCORER%, zoekstap exit %ZOEK%) >> %LOG%
```

De zoekstap krijgt bewust geen `--van`/`--tot`: hij neemt alles wat vanaf 03-11-2026 is beoordeeld en nog niet doorzocht,
dus precies deze run plus wat een eerdere week liet liggen. Faalt de scorer (exit niet 0), dan draait de zoekstap niet.

Kopieer `negeer-ctrl-c.cjs` uit `C:\tmp\wecall-compliance-2110\` naar de nieuwe map en pas daarin het pad van `signalen.log` aan.

**Taakplanner-taak** (eenmalig registreren, geen trigger; starten pas na de go):

```powershell
$act = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -Command "cmd /c ''C:\tmp\wecall-compliance-<DDMM>\run-<versie>.cmd < NUL''"'
$set = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 6) -MultipleInstances IgnoreNew
$prin = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName 'Wecall-Compliance-<N>' -Action $act -Settings $set -Principal $prin -Force
```

**RUNS.md-blok** direct onder de inleiding van `## Nu actief` (boven het eerste `### `-blok). Windows-paden in dat blok:
controleer na het schrijven of er geen tab of regelovergang in staat (`grep -nP '\t' RUNS.md`). In run 134 werden
`C:\tmp\...\run-v5.cmd` zo `C:<tab>mp...` en een afgebroken regel (`\t` en `\r` als stuurteken gelezen).

```
### <N>. COMPLIANCE-BATCH <versie> + ZOEKSTAP misleiding-v2 · SALEDAGEN <eerste> t/m <laatste> (LEV) · ⏳ KLAARGEZET <datum>, WACHT OP GO JAVI · werk-PC · raming EUR <r> (band <a>-<b>) + zoekstap EUR <z>

- **Wat:** <aantal> nooit beoordeelde salesgesprekken (<per dag>). Regelboek <versie>. Materiaalpoort houdt <x> tegen.
  <y> met een ouder oordeel bewust niet. Daarna de zoekstap misleiding-v2 (max EUR <Z>) over alles wat vanaf 03-11-2026 is
  beoordeeld en nog niet doorzocht; raakt de score niet. "Verduurzaming afgeraden" in validatie.
- **Voorcontrole <datum> (EUR 0):** code-check OK · voormeting · DRY · preflight ALLE CONTROLES GROEN · geen open batch.
  <elke verklaarde afwijking in één zin>
- **Startbestand:** `C:\tmp\wecall-compliance-<DDMM>\run-<versie>.cmd`. **Log:** `...\run-<versie>.log`.
- **Valt het proces weg na een BATCH-ID:** niet opnieuw starten, hervatten met `--hervat-ronde1` (zie run 103).
- **⚠️ Onbetrouwbaar zolang dit loopt:** compliance-dekking en -scores van <eerste> t/m <laatste>, en de
  weekgemiddelden per adviseur en leverancier; de oordelen komen pas na ronde 4 in `compliance.ai_evaluation`. De
  misleidingen en "leveranciers noemen" van deze gesprekken pas na de zoekstap (laatste regel van het log).
- **Meet zelf:** `scripts/_check-batches.ts` en `app.ai_run` (phase, progress; kind `compliance` en daarna `misleiding`).
```

## Stap 7: go-verzoek aan Javi

Kort en volledig. Volgorde:
1. **Wat:** aantal, saledagen met aantal per dag, regelboek, batch. Daarna de zoekstap over dezelfde gesprekken.
2. **Wat niet meegaat en waarom:** poort (aantal en belangrijkste reden), ouder oordeel,
   tweede sales (§3b), oude achterstand (§6).
3. **Gecontroleerd:** in één regel per controle, met de uitkomst. Noem elke verklaarde afwijking.
4. **Kosten:** tabel met per regel scorer en zoekstap: raming, verwacht, `--max-eur`; en de doorlooptijd (scorer 30 tot
   50 minuten, zoekstap daarna ongeveer 10 minuten; run 134: 33 en 8 minuten voor 215 gesprekken).
5. Sluit af met: *"Geef je een go voor de compliance-run, max EUR <M>, plus de zoekstap max EUR <Z>?"*

## Stap 8: na de go starten en bewaken

1. Status in het RUNS.md-blok: `GESTART <datum tijd> · go Javi <datum> ("<zijn woorden>", max EUR <M> + zoekstap <Z>)`.
2. **Starten via de Taakplanner** (PowerShell): `Start-ScheduledTask -TaskName 'Wecall-Compliance-<N>'`.
   **Niet via WMI** (`Win32_Process.Create`): zo'n run zit in de job van de wmiprvse-host en sterft mee als die host stopt.
   Run 121 viel daardoor drie keer om binnen 1 tot 3 minuten (`^C` in het log of stil, `signalen.log` leeg), vóór het indienen.
   De Taakplanner-start overleefde de hele run (126 min). Na afloop: `Unregister-ScheduledTask -TaskName 'Wecall-Compliance-<N>' -Confirm:$false`.
   Weigert de classifier dit, geef Javi dan precies deze commando's om zelf te draaien.
   Ligt de go van een vorige dag: eerst opnieuw de DRY. Op 22-10 stopte `--tot` van gisteren op de bewaker (een record kreeg
   een nieuwe sale) en schoof het venster een dag op, met een hoger bedrag en dus een nieuwe go.
3. **Bewaken** met Monitor (max 30 min, daarna opnieuw instellen):
   `tail -n +1 -F <log> | grep -a -E --line-buffered "BATCH-ID|✗|GEWEIGERD|faalde|[Ee]rror|\^C|^klaar |^scorer klaar|^zoekstap gestart|✓ klaar|gescoord|doorzocht|batch-runner starten"`
   Filter niet los op "klaar": de pollregels bevatten "N klaar".
   Bij het opnieuw instellen eerst het log nalopen (`grep -a -E "BATCH-ID|gescoord|doorzocht|^scorer klaar|^klaar" <log>`): wat in het
   gat tussen twee monitors verscheen, meldt de nieuwe niet (19-10: ronde 4 en "klaar" vielen in dat gat).
4. **Elk BATCH-ID meteen in RUNS.md** (ronde 1 neutraal, 2 aanklager, 3 rechter, 4 synthese, en daarna de zoekstap), met het
   ai_run-id (staat in voormeting §2 of `app.ai_run`; de zoekstap heeft een eigen ai_run met kind `misleiding`).
   Valt de zoekstap om na zijn BATCH-ID: niet opnieuw starten met iets anders. Hetzelfde commando opnieuw
   (`misleiding-extractie.ts --run --max-eur <Z>`) volgt de bestaande batch via het schijfgeheugen in `C:\tmp\wecall-misleiding\`.
   "Batch ingestuurd, wachten op Anthropic" in het log is nog niet betaald, alleen een BATCH-ID-regel wel.
5. Fout, `^C` of `GEWEIGERD`: niet opnieuw starten. Eerst `_check-batches.ts`, dan melden.
   **Mislukt vóór het indienen** (geen BATCH-ID in het log, bijvoorbeeld `Batch NIET ingediend: ... ongeldige custom_id`
   of `Batch create 400`): de runner sluit zijn eigen ai_run dan af als error, EUR 0, met de reden in de notitie
   (sinds 05-11; poging 1 van run 134, ai_run 499, moest nog met de hand). Het log zegt `afgesloten als error (EUR 0)`.
   Hij sluit alleen als zeker is dat er niets staat: de fout kwam vóór de regel `indienen: ...`, of de API weigerde met
   een 4xx of 529. Zegt het log `blijft OPEN`, dan staat er al een batch of is het onzeker (geen antwoord, een andere
   5xx, een antwoord zonder batch-ID, schijfgeheugen niet te schrijven): eerst `_check-batches.ts`, hervatten, nooit
   opnieuw indienen. Een 5xx bij het indienen wordt sinds 05-11 ook niet meer automatisch herhaald (kans op een tweede rekening).
   Een fout custom_id wordt sinds 05-11 vóór het indienen gevonden (`runBatch` toetst elk verzoek op het patroon van de
   Batch-API en op dubbele id's, `src/lib/compliance/batch-indienen.ts`); er gaat dan niets de deur uit.

## Stap 9: klaar en nameten

1. Log eindigt op `klaar ... (scorer exit 0, zoekstap exit 0)`. Dan vanuit de app-map:
   `npx tsx --tsconfig scripts/tsconfig.json scripts/_q-compliance-nameting.ts <ai_run_id>`
   Moet geven: alle records in `ai_evaluation` op het regelboek van de run, criteriumscores = n x 33 (v5,
   `VERWACHT_CRITERIA`), geen lege adviseurs. Elke `[STUK]` of `[LET OP]` uitzoeken en melden.
   **Alarmbel (onderaan de nameting, sinds 05-11):** per criterium de verdeling van deze run (C, I, NvT, MN) naast de
   vorige 3 weken. `[LET OP]` bij Correct 0 van 20 of meer beoordeeld, bij Incorrect boven 90% van de beoordeelde
   terwijl het de vorige 3 weken onder 80% lag (of er geen vergelijking is), en bij een verschuiving van Incorrect of NvT
   van meer dan 30 procentpunt. **Bij een `[LET OP]`: eerst uitzoeken** (citaten, bijlage, de code van dat criterium),
   pas daarna cijfers aan Javi of een bericht aan het team. Getoetst 05-11 op acht runs: 0 valse alarmen; de 3.21-stand
   van run 134 vóór de btw-fix (1 Correct, 112 Incorrect) had alarm gegeven. Na een nieuwe regelboekversie de tabel
   per criterium ook aan Javi (bij v5: 4.1 35 naar 19% fout, 3.1 62 naar 71%, 3.3 8 naar 22%).
   **Mens nakijken bestaat in de database niet als verdict.** Het is `NietVanToepassing` plus `needs_human_review = true`
   (de nameting toont het als MN). Sinds 05-11 weigert de database elke andere waarde
   (`ai_criterion_score_verdict_check`). Herstel of herberekening altijd via de echte codepaden (`finalizeAll`,
   `toetsAlsOordeel`), nooit met de hand een verdict-tekst: de tussenstap van 05-11 schreef 113 keer 'MensNakijken' weg.
   **3.21 (verbruik en maandbedrag in de voicelog tegen de offerte):** elke "afwijkend" nalezen tegen het transcript en
   de Salesdock-offerte (de bijlage bij 3.21 in het gespreksdossier: voicelog tegenover offerte, getal naast getal), en
   de mens-nakijken-redenen tellen (niet genoemd, onverstaanbaar, geen offerte, teruglevering). Let op de btw: Salesdock
   (`estimated_cost`) staat zonder btw; bij een huishouden vergelijkt de toets met x 1,21, bij een bedrijf niet. Heeft de
   offerte teruglevering, dan is een verschil in maand- of jaarbedrag "niet vast te stellen" (nakijken), geen fout; het
   verbruik blijft hard (`verbruik-toets.ts`, fix `da85cf20bd`). Run 134 na de fix: Correct 30, Incorrect 14, nakijken
   69. Alleen aantallen en recordnummers in RUNS.md.
   **Verduurzaming afgeraden (deel C van de zoekstap, sinds 03-11-2026, niet in de score):** de runregel "Verduurzaming
   afgeraden" geeft afgeraden / niet / onduidelijk. Na de eerste run elke "afgeraden" nalezen tegen het transcript
   (`compliance.ai_verduurzaming_afraden`); de precisie gaat naar Javi. Pas na zijn akkoord `VERDUURZAMING_VRIJGEGEVEN`
   op true (`src/lib/compliance/verduurzaming-afraden.ts`). Tot dan ziet alleen een admin de pagina met inhoud.
   Daarna de zoekstap: `npx tsx --tsconfig scripts/tsconfig.json scripts/_q-misleiding-nameting.ts <ai_run_id zoekstap>`
   Moet geven: doorzocht = gelukt, leveranciersoordelen = doorzocht, geen "hersteld = ja" zonder moment. Elke `[LET OP]` uitzoeken.
   Zoekstap overgeslagen of exit niet 0: melden, niet zelf opnieuw starten zonder go.
   **Precisie "leveranciers noemen" (na elke run, het blok is vrijgegeven):** dezelfde nameting met `--valideer` (elke
   "fout" en 10 gesprekken met "goed", met het transcript ernaast). Lees de "fout"-gevallen na tegen punt 5 van
   `data-project/sessions/2026-11-02-compliance-besluiten.md` (terecht / onterecht / twijfel) en zoek in de "goed"-steekproef
   naar gemiste fouten. Rapporteer aan Javi: precisie (terecht van alle "fout"), gemiste fouten in de steekproef, en de
   onterechte met hun oorzaak. Doel: minstens 9 van de 10 terecht; lager = melden met het voorstel het blok dicht te zetten.
   Geen transcripttekst in RUNS.md of een commit: alleen aantallen en recordnummers.
2. **RUNS.md-blok bijwerken** naar de vorm van run 110: kop `✅ ... KLAAR <datum tijd>, <n>/<n>, werkelijk
   EUR <x> (raming <r>)`, en een regel **Uitkomst** met exit, ai_run-id, EUR per gesprek, doorlooptijd,
   verdeling per gespreksdag, leveranciers, gespreksoordeel AI en ernstige fouten (met het percentage
   van de vorige run ernaast). Vermeld: alles nog AI-oordeel, niet afgetekend. Een regel **Zoekstap** met ai_run-id,
   werkelijk EUR (per gesprek), bevindingen per gesprek, hersteld ja/nee/onduidelijk en leveranciers goed/fout/onduidelijk.
3. Melden aan Javi: in vijf regels de uitkomst en wat er nu betrouwbaar is.

## Wat deze skill NIET doet

- Geen klantanalyse. Dat is een eigen run met een eigen go.
- Geen herscore en geen oude achterstand, tenzij Javi daar los om vraagt. Ook de zoekstap nooit terugwerkend
  (`--steekproef` is alleen voor de raming en weigert met `--run`).
- Geen toewijzing aan beoordelaars (Kayra en Talar). Dat is een aparte stap.
- Niet committen of pushen. De `_q-`-kopieën in `wecall-app/scripts/` blijven untracked, zoals alle `_`-scripts.
  (Uitzondering: het RUNS.md-blok en, na een fix, de fix zelf; altijd via een schone checkout tegen origin.)

## Herkomst

Opgebouwd op 19-10-2026 uit run 117 en de vorige runs 95, 103 en 110. Lessen die erin zitten:
- 19-10: preflight telde 489 en het script 470. De 19 waren geen sales (§4 legt dat nu vanzelf uit).
- 19-10: met een venster van 21 dagen vielen 12 nooit beoordeelde nakomers van 23 t/m 25-09 buiten de
  run. Daarom is het standaardvenster 35 dagen.
- 19-10: 34 tweede sales op een record met een oud oordeel in 35 dagen, nooit gescoord (§3b).
- 08-10 (run 103): Ctrl+C van buitenaf brak de eerste poging af. Daarom `start /b` via WMI.
- 30-09: de geboekte kosten tot 28-09 lagen 1,5x te hoog. Ramingen vanaf oktober zijn betrouwbaar.
- 21/22-10 (run 121): drie WMI-starts stierven mee met de wmiprvse-host; vanaf nu de Taakplanner. Een brug die achterloopt
  (gesprekken van gisteren nog niet overgezet) laat de DRY te laag tellen: eerst `--run` zonder `--score`, dan opnieuw tellen.
- 27-10 (run 126): de bewaker kijkt naar de LAATSTE sale-leg per record. Een record dat in het venster al beoordeeld is en na
  `--tot` een nieuwe sale kreeg, laat de DRY stoppen. Staat er vóór de eerste te scoren dag 0 open (§3 en §6 poort-ja), zet dan
  `--van` op die dag: zelfde aantal, geen stop. Maandag zelf is 's ochtends nog in transcriptie: `--tot` = de vrijdag ervoor.
- 27-10: §5 telt ook wervingslegs NA de sale. De keten neemt werving alleen mee tussen eerste sale min 30 dagen en laatste sale
  (`trajectCte`), dus zo'n leg is een vals signaal. Altijd de datum van de ontbrekende leg naast die van de sale leggen.
- 27-10: de classifier weigerde ook `Register-ScheduledTask` (Unauthorized Persistence). Geef Javi dan registratie en start in
  één PowerShell-blok, te plakken in een eigen venster na zijn go (de `!` in Antigravity werkt niet).
- 29-10 (run 127): §5 groepeert op de saledag van het record, niet op de datum van de ontbrekende leg; leg ze per record naast
  elkaar. `--tot` gisteren gaf 4 echte nakomers (werving van dezelfde dag nog in transcriptie), `--tot` een dag terug liet de
  bewaker stoppen op 5 records met een tweede voicelog de dag erna. Uitweg: `--records` met precies de doelrecords van het
  venster (de query van `selectRecords()`), gecontroleerd met een DRY-toets via het startbestand zelf (zonder `--run --score`).
  De preflight telt die grensrecords niet (laatste gespreksdatum valt buiten zijn venster); de nameting zet ze op de dag van
  de tweede leg. Registreren van de Taakplanner-taak werkte deze keer wel. Doorlooptijd 27 min voor 201 gesprekken.
- 02-11 (besluiten Javi, punt 1 en 5): de zoekstap misleiding-v2 is vast onderdeel, na de scorer in hetzelfde startbestand.
  Alleen nieuwe analyses (vanaf 03-11), Batch-API, Sonnet 5, effort low, instructie en voicelogtekst in de cache. Raming
  02-11 uit 60 gesprekken: EUR 0,026 per gesprek (uitvoer nog aangenomen). Eerste echte run: run 134 op 05-11
  (EUR 0,046 per gesprek gemeten).
- 05-11 (run 134, eerste run op v5, 215 gesprekken, EUR 79,53): drie dingen gingen mis, alle drie hersteld.
  (1) De zoekstap en de preflight kozen alleen oordelen op `v4%`, dus na de run 0 gesprekken; nu `VERSIES_VANAF_V4` in
  `rulebook-changes.ts` met een test die `LIKE 'v4%'` verbiedt (`a5490cdb19`). (2) Poging 1 werd bij het indienen
  geweigerd: het custom_id van het 3.21-verzoek had een dubbele punt (`da59615ae9`). Niets betaald, maar ai_run 499 bleef
  open staan en sloot de 215 records uit; met de hand afgesloten. (3) 3.21 stond bij 112 van 113 onterecht op fout: het
  offertebedrag zonder btw tegen het gesproken bedrag met btw (`da85cf20bd`). Maatregelen daarna: custom_id-toets vóór het
  indienen en een mislukte run die zichzelf afsluit (`batch-indienen.ts`), een database-slot op het verdict, de alarmbel
  in de nameting, de mini-proef (stap 4b), en deze skill draait vanuit een schone checkout als de werkmap achterloopt.
  Woensdag ging mee na voorrang voor 20 wervingslegs (stap 3).
