/* eslint-disable no-console -- selectie-CLI van de skill /leads-bradley; print alleen tellingen en recordnummers. Kaarten met dossiertekst gaan naar C:/tmp, nooit naar de repo of de console. */
/**
 * Wekelijkse selectie van de beste klantanalyse-leads voor Bradley (skill /leads-bradley, sinds 02-11-2026).
 * Javi: "iedere week na de klantanalyse de minimaal 50 aller aller beste ... met een maximum van 75 ... echt
 * inhoudelijk de beste leads". Afgeleid van _selectie-0211.ts (zelfde poorten), met de bron en de map als
 * argument en de keuzeregel in code in plaats van met de hand.
 *
 * De skill kopieert dit bestand naar wecall-app/scripts/ (tsx vindt drizzle en @/ alleen vanuit de app-map).
 * Draaien vanuit wecall-app:
 *
 *   1. Kandidaten (EUR 0, schrijft niets in de database):
 *        npx tsx --tsconfig scripts/tsconfig.json scripts/_leads-bradley.ts --bron C:/tmp/wecall-klantanalyse-<DDMM> --map C:/tmp/wecall-leads-bradley-<DDMM> [--pool 30d]
 *      Harde poorten, daarna per kandidaat een kaart: lees-NN.md (leesversie, porties van 25) en kandidaten.md
 *      (volledig). Plus kandidaten.txt en kandidaten.tsv (zonder namen).
 *   2. Voorstel (EUR 0): --voorstel --map <map>
 *      Leest scores.tsv (eerste lezing, elke kandidaat) en aanpassingen.tsv (tweede lezing in het transcript),
 *      past de keuzeregel toe en schrijft keuze.txt, keuze-met-redenen.tsv en twijfel.tsv. Stopt als er een
 *      kandidaat niet gelezen is, of als een gekozen lead nog geen tweede lezing had (die staan dan in te-lezen.txt).
 *   3. Zetten: --kies --map <map> [--bestand <lijst>] [--run]
 *      Zet precies die records op 'geselecteerd' met setLeadStatus, net als de knop in de UI. GEEN toewijzing,
 *      GEEN Steam. Omkeerbaar: elke transitie staat in compliance.lead_pipeline.history.
 *   4. Opruimen: --opruimen --map <map>   (verwijdert de .md-bestanden met gesprekstekst; tsv/txt blijven)
 *
 * Poorten: in de bron (of --pool 30d: alle LEV-sale/geen interesse <= 30 dagen) · fase nieuw · niet toegewezen,
 * gepland of dubbel · werkgebied: < 120 km, of verder met passende batterij/panelen (25-11-2026; alleen poort, nooit
 * score) · LEV-contract niet geannuleerd · geen opt-out ·
 * geen huurder volgens de klant · AI-oordeel niet "nee" (tenzij eigen koopwens of zelf bezig) · geen rode vlag
 * in de controle · geen actief belverbod · één dossier per klant · doorzetpoort. Bezit batterij/warmtepomp:
 * alleen gemarkeerd, per product beoordelen.
 *
 * Keuzeregel (voorstel): vlag X valt af, BESMET en CONCURRENT gaan naar twijfel.tsv (Javi beslist). Alles met
 * score >= 3,5 gaat mee, tot 75. Minder dan 50: aanvullen met de sterkste 3'en (eigen wens voor zorg) tot 50.
 * Nooit aanvullen onder de 3. Passen niet alle leads met de grensscore erin (bij het aanvullen of bij het maximum),
 * dan beslist grens-rangorde.txt (op inhoud gerangschikt, beste eerst), geen mechanische tiebreak.
 * Afstand speelt nergens mee.
 */
import fs from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { ensureConfigLoaded } from "@/lib/config-cache";
import { getGeanalyseerdeLeads, type GeanalyseerdeLead } from "@/lib/compliance/ventasol-leads";
import { setLeadStatus } from "@/lib/compliance/lead-pipeline";
import { getLeadProfiel } from "@/lib/compliance/lead-profiel";
import { heeftActiefVentasolTrajectBatch } from "@/lib/compliance/actief-traject";

const arg = (naam: string): string | null => {
  const i = process.argv.indexOf(naam);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : null;
};
const vlag = (naam: string) => process.argv.includes(naam);
const RUN = vlag("--run");
const MAP = arg("--map");
const BRON = arg("--bron");
const POOL_30D = arg("--pool") === "30d";
// Javi 11-12-2026: "zoveel mogelijk goede leads". Uitkomstmeting (102-klantanalyse-leads-a-tot-z.md, sectie 7): binnen de
// Dinand-lading van 29-09 deden sale-leads met batterij die de AI later "nee" gaf het even goed als de rest (41% afspraak,
// 29% offerte, n=34). Met deze vlag mogen AI-"nee" sale-gesprekken met thuisbatterij als beste product door poort 8,
// alleen voor de ronde van Dinand. Ze krijgen groep N op de kaart en in kandidaten.tsv, zodat de uitkomst apart te meten is.
const NEE_SALE_BATTERIJ = vlag("--nee-sale-batterij");
// Maximale gespreksleeftijd in dagen bij --pool (standaard 30). Bij Dinand zakt het offertepercentage na ~21 dagen in.
const MAX_DAGEN = Number(arg("--dagen") ?? 30);
if (!Number.isInteger(MAX_DAGEN) || MAX_DAGEN < 1 || MAX_DAGEN > 30) throw new Error(`--dagen moet een heel getal van 1 tot 30 zijn (kreeg ${arg("--dagen")})`);
const JAVI = "fcfb2940-05be-4fad-a2d1-5811bb4bcd1e";
// Standaard 50 tot 75. `--max N` alleen als Javi zelf een ander aantal vraagt (24-11-2026: "nu wil ik alleen de 20
// allerbeste"): dan is N het maximum én het doel, en beslist de grensrangorde de laatste plekken.
// Verdeling sinds de battleweek van 14-12-2026 (Javi 11-12: "voor bradley zoveel mogelijk goede leads en dinand ook").
// --verdeling bradley: alle sale-leads met batterij en score 3+, geen minimum. --verdeling dinand: de rest op rang, tot 150.
const VERDELING = arg("--verdeling");
if (VERDELING && !["bradley", "dinand"].includes(VERDELING)) throw new Error(`--verdeling moet bradley of dinand zijn (kreeg ${VERDELING})`);
const MAX_GRENS = VERDELING === "dinand" ? 150 : 75;
const MAX = Number(arg("--max") ?? MAX_GRENS);
if (!Number.isInteger(MAX) || MAX < 1 || MAX > MAX_GRENS) throw new Error(`--max moet een heel getal van 1 tot ${MAX_GRENS} zijn (kreeg ${arg("--max")})`);
const MIN = VERDELING ? 1 : Math.min(50, MAX);
// Alleen sale-gesprekken als kandidaat: de snelle eerste ronde voor Bradley (Javi 11-12).
const ALLEEN_SALE = vlag("--alleen-sale");

type Bev = {
  categorie?: string; label?: string; quote?: string; zekerheid?: number; product?: string | null;
  richting?: string; koopwens?: boolean; speaker?: string;
};

let groepN: (l: GeanalyseerdeLead) => boolean = () => false;
const DAGEN = (d: string | null) => (d ? Math.floor((Date.now() - new Date(d).getTime()) / 864e5) : null);
const lijst = (sqlIds: number[]) => sql`ARRAY[${sql.join(sqlIds.map((r) => sql`${r}::int`), sql`, `)}]`;
const leesRecords = (p: string) => [...new Set(fs.readFileSync(p, "utf8").split(/\s+/).filter((x) => /^\d+$/.test(x)).map(Number))];
const bestaat = (p: string) => fs.existsSync(p);

// ── Werkgebied per product (Javi 25-11-2026) ──────────────────────────────────────────────────────
// "thuisbatterijen en zonnepanelen mogen letterlijk in hele nederland geplaatst worden ... voor warmtepompen is het
// ongeveer 120km". Hemelsbreed vanaf Zoeterwoude, zelfde maat als werkgebied-niveau.ts in de app (daar staat dezelfde
// regel als leadInWerkgebied; hier bewust een eigen kopie, want dit script draait ook op een werkmap die achterloopt).
// Kozijnen houden de 120 km (de adviseur schouwt ter plekke). Afstand blijft alleen een poort: nooit score of reden.
const WP_KOZIJN_KM = 120;
const OVERAL_IN_NL = ["thuisbatterij", "zonnepanelen"];
const binnen120 = (l: GeanalyseerdeLead) => { const km = l.scores?.werkgebied?.afstandKm; return km != null && km < WP_KOZIJN_KM; };
const batterijOfPanelenPast = (l: GeanalyseerdeLead) =>
  (l.scores?.productScores ?? []).some((p) => OVERAL_IN_NL.includes(p.product) && (p.verdict === "geschikt" || p.verdict === "mogelijk"));
/** Een score-regel buiten 120 km mag alleen over batterij of panelen gaan. */
const ALLEEN_OVERAL = /batterij|accu|panel/i;

// ── Bezit: zelfde patronen als _selectie-300-geselecteerd-2809.ts ─────────────────────────────────
const BAT = "(thuisbatterij|thuisaccu|huisbatterij|batterij|accu)";
const WP = "(warmtepomp)";
const bezitPatronen = (p: string): RegExp[] => [
  new RegExp(`(bezit|beschikt over|heeft al|hebben al|heeft recent|heeft een|al een|reeds een)\\s*[^.]{0,30}${p}\\b`, "i"),
  new RegExp(`${p}[^.]{0,45}(aangeschaft|gekocht|besteld|geïnstalleerd|geinstalleerd|al geplaatst|wordt geplaatst|wordt geleverd|te installeren|aan het installeren|gepland)`, "i"),
  new RegExp(`(plaatst|plaatsen|krijgt|krijgen|komt er|komt nog|aanstaande)\\s*[^.]{0,30}${p}\\b`, "i"),
];
const ORIENT = /(overweegt|overweg|overwoog|overwogen|oriënt|orient|informeren|informeer|nadenken|denkt na|interesse|van plan|zou willen|kan zijn dat|onderzoek|kijken (voor|naar)|speelt met)/i;
const NIET_BEZIT = /(geen (thuis)?(batterij|accu|warmtepomp)|zonder (thuis)?(batterij|accu|warmtepomp)|script|scriptmatch|hard-?data|score)/i;
function bezitInBevindingen(bev: Bev[], p: string): boolean {
  const woord = new RegExp(p, "i");
  const pats = bezitPatronen(p);
  return bev.some((b) => {
    const t = `${b.label ?? ""} ${b.quote ?? ""}`;
    if (!woord.test(t)) return false;
    if (ORIENT.test(b.label ?? "") || NIET_BEZIT.test(b.label ?? "")) return false;
    return pats.some((r) => r.test(t));
  });
}
const TR_BEZIT = (p: string): RegExp[] => [
  new RegExp(`\\b(hebben|heb|heeft|hadden|had)\\s+(nu\\s+|ook\\s+)?al\\s+(een\\s+|de\\s+)?(thuis)?${p}`, "i"),
  new RegExp(`${p}[^.?!]{0,40}\\b(wordt|word|komt|is)\\b[^.?!]{0,25}\\b(geleverd|geplaatst|geïnstalleerd|geinstalleerd|besteld|gekocht|aangeschaft)`, "i"),
  new RegExp(`\\b(besteld|gekocht|aangeschaft|laten plaatsen|laten installeren)\\b[^.?!]{0,25}${p}`, "i"),
  new RegExp(`${p}[^.?!]{0,25}\\bal\\b[^.?!]{0,15}\\b(besteld|gekocht|aangeschaft|geplaatst|geleverd|geïnstalleerd|geinstalleerd|liggen|staan|hangen)`, "i"),
];
// corpus.transcript is per woordgroep geknipt: eerst de klantbeurten samenvoegen, dan pas matchen.
function klantBeurten(tekst: string): string[] {
  const beurten: string[] = [];
  let huidig: string[] | null = null;
  for (const regel of tekst.split(/\r?\n/)) {
    const m = regel.match(/^\s*(?:\[[^\]]*\]\s*)?(KLANT|ADVISEUR|SPREKER)\s*(?:\([^)]*\))?\s*:?\s*(.*)$/);
    if (!m) continue;
    if (m[1] === "KLANT") (huidig ??= []).push(m[2]);
    else if (huidig) { beurten.push(huidig.join(" ")); huidig = null; }
  }
  if (huidig) beurten.push(huidig.join(" "));
  return beurten;
}

/** Rode vlag uit de controle (regel 7): kwetsbaar, bewind, niet meer bellen. */
const RODE_VLAG = /rode vlag/i;

function tekstVan(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string") return v.trim();
  if (Array.isArray(v)) return v.map((x) => (typeof x === "string" ? `- ${x}` : `- ${JSON.stringify(x)}`)).join("\n");
  return JSON.stringify(v);
}

// ── 1. Kandidaten ─────────────────────────────────────────────────────────────────────────────────
async function selecteer(map: string): Promise<void> {
  if (!BRON && !POOL_30D) throw new Error("Geef --bron <runmap van de klantanalyse> (of --pool 30d)");
  await ensureConfigLoaded();
  const bron = new Set<number>();
  if (BRON) {
    for (const f of ["sales-records.txt", "gi-paren.txt"]) {
      if (!bestaat(`${BRON}/${f}`)) throw new Error(`${BRON}/${f} ontbreekt: is dit de runmap van de klantanalyse?`);
    }
    fs.readFileSync(`${BRON}/sales-records.txt`, "utf8").split(/\s+/).filter(Boolean).forEach((r) => bron.add(Number(r)));
    fs.readFileSync(`${BRON}/gi-paren.txt`, "utf8").split(/\s+/).filter(Boolean).forEach((p) => bron.add(Number(p.split(":")[0])));
  }
  const trap: Array<{ stap: string; over: number }> = [];
  const houd = (stap: string, over: number) => trap.push({ stap, over });
  const alle = await getGeanalyseerdeLeads();
  let s: GeanalyseerdeLead[];
  if (POOL_30D) {
    s = alle.filter((l) => l.herkomst === "lev-sale" || l.herkomst === "lev-geen-interesse");
    houd("alle LEV-sale / geen interesse in de leadlijst", s.length);
    s = s.filter((l) => { const d = DAGEN(l.gesprekDatum); return d != null && d <= MAX_DAGEN; });
    houd(`gesprek <= ${MAX_DAGEN} dagen`, s.length);
  } else {
    houd(`bron ${path.basename(BRON!)}`, bron.size);
    s = alle.filter((l) => bron.has(l.record));
    houd("in de leadlijst", s.length);
    // Minder dan 90% terug = de batch is nog niet geoogst of de nameting is niet gedaan.
    if (s.length < bron.size * 0.9) {
      console.table(trap);
      throw new Error(`Maar ${s.length} van de ${bron.size} bronrecords staan in de leadlijst. Is de klantanalyse klaar en nagemeten?`);
    }
  }
  if (ALLEEN_SALE) {
    s = s.filter((l) => l.herkomst === "lev-sale");
    houd("alleen sale-gesprekken (--alleen-sale)", s.length);
  }
  s = s.filter((l) => l.pipelineStatus === "nieuw");
  houd("fase nieuw", s.length);
  s = s.filter((l) => !l.assignee && !l.geplandVoor && !l.dubbelBij);
  houd("niet toegewezen / gepland / dubbel", s.length);
  s = s.filter((l) => binnen120(l) || batterijOfPanelenPast(l));
  houd("werkgebied: < 120 km, of verder met passende batterij/panelen (alleen poort)", s.length);
  s = s.filter((l) => l.levContract !== "geannuleerd");
  houd("LEV-contract niet geannuleerd", s.length);
  s = s.filter((l) => l.scores?.optOut !== true);
  houd("geen opt-out", s.length);
  // Alleen een huurder volgens de klant zelf. "waarschijnlijk-huurder" is een registergok (BAG/CBS) die bij
  // meting 75% fout zat: die blijft erin, met een vlag op de kaart.
  s = s.filter((l) => l.scores?.eigendom !== "huurder");
  houd("geen huurder (volgens de klant zelf)", s.length);
  const ids = s.map((l) => l.record);
  const kk = await db.execute<{
    record: string; p9: string | null; verbod: boolean;
    bevindingen: { verankerd?: Bev[] } | null; dossier: Record<string, unknown> | null;
  }>(sql`
    SELECT d.record::text AS record, k.p9,
           EXISTS (SELECT 1 FROM compliance.bel_verbod v WHERE v.phone9 = k.p9 AND v.released_at IS NULL) AS verbod,
           d.bevindingen, d.dossier
    FROM compliance.klant_dossier d
    LEFT JOIN LATERAL (
      SELECT l.klant_key AS p9 FROM corpus.leg l
      WHERE l.record_id = d.record AND length(coalesce(l.klant_key, '')) = 9
      ORDER BY l.contact_datetime DESC NULLS LAST LIMIT 1) k ON TRUE
    WHERE d.record = ANY(${lijst(ids)})`);
  const info = new Map(kk.rows.map((r) => [Number(r.record), {
    p9: r.p9, verbod: r.verbod,
    bev: Array.isArray(r.bevindingen?.verankerd) ? r.bevindingen!.verankerd! : [],
    dossier: r.dossier ?? {},
  }]));

  // "nee" valt af, BEHALVE als de klant zelf om een product vroeg (koopsignaal) of volgens de doorzetcheck
  // zelf met een product bezig is (nu of later). Die komen met een vlag op de kaart en worden extra kritisch gelezen.
  const zelfBezig = (l: GeanalyseerdeLead) => {
    const dz = info.get(l.record)?.dossier?.doorzet as { producten?: { zelf?: string }[] } | undefined;
    return (dz?.producten ?? []).some((p) => p.zelf === "nu" || p.zelf === "later");
  };
  // Groep N (alleen met --nee-sale-batterij): AI "nee" zonder eigen wens, sale-gesprek, thuisbatterij als beste product.
  groepN = (l: GeanalyseerdeLead) => NEE_SALE_BATTERIJ && l.scores?.leadVerdict === "nee" && !l.koopsignaal && !zelfBezig(l)
    && l.herkomst === "lev-sale" && /batterij/i.test(l.scores?.verkoopkans?.besteProduct ?? "");
  s = s.filter((l) => l.scores?.leadVerdict !== "nee" || l.koopsignaal || zelfBezig(l) || groepN(l));
  houd(`AI-oordeel niet 'nee' (of nee met eigen koopwens / zelf bezig${NEE_SALE_BATTERIJ ? " / sale met batterij, groep N" : ""})`, s.length);
  s = s.filter((l) => {
    const c = info.get(l.record)?.dossier?.controle as { fouten?: string[] } | undefined;
    return !(c?.fouten ?? []).some((r) => RODE_VLAG.test(r));
  });
  houd("geen rode vlag (kwetsbaar / niet bellen)", s.length);
  s = s.filter((l) => !info.get(l.record)?.verbod);
  houd("geen actief belverbod", s.length);

  const perKlant = new Map<string, GeanalyseerdeLead>();
  for (const l of s) {
    const p9 = info.get(l.record)?.p9;
    if (!p9) continue;
    const al = perKlant.get(p9);
    if (!al || (l.gesprekDatum ?? "") > (al.gesprekDatum ?? "")) perKlant.set(p9, l);
  }
  const zonderNummer = s.filter((l) => !info.get(l.record)?.p9).length;
  s = [...perKlant.values()];
  houd(`één dossier per klant (${zonderNummer} zonder bruikbaar nummer eruit)`, s.length);

  // Bezit is geen poort (alle producten): een waarschuwing op de kaart, per product beoordelen.
  const bev = (l: GeanalyseerdeLead) => info.get(l.record)?.bev ?? [];
  const bevBat = new Set(s.filter((l) => bezitInBevindingen(bev(l), BAT)).map((l) => l.record));
  const bevWp = new Set(s.filter((l) => bezitInBevindingen(bev(l), WP)).map((l) => l.record));
  const tr = await db.execute<{ record: string; tekst: string }>(sql`
    SELECT t.record_id::text AS record, string_agg(coalesce(t.text_stripped, ''), E'\n') AS tekst
    FROM corpus.transcript t
    JOIN corpus.leg l ON l.record_id = t.record_id AND l.hid = t.hid
    WHERE t.record_id = ANY(${lijst(s.map((l) => l.record))})
      AND l.contact_datetime >= now() - interval '60 days'
    GROUP BY t.record_id`);
  const trBat = new Set<number>();
  const trWp = new Set<number>();
  for (const r of tr.rows) {
    const klant = klantBeurten(r.tekst);
    if (klant.some((b) => TR_BEZIT(BAT).some((p) => p.test(b)))) trBat.add(Number(r.record));
    if (klant.some((b) => TR_BEZIT(WP).some((p) => p.test(b)))) trWp.add(Number(r.record));
  }
  houd(`bezit gemarkeerd, niet weggefilterd: batterij ${new Set([...bevBat, ...trBat]).size}, warmtepomp ${new Set([...bevWp, ...trWp]).size}`, s.length);

  const profielen = new Map<number, { telefoon: string | null; email: string | null }>();
  for (const l of s) {
    const p = await getLeadProfiel(l.record);
    profielen.set(l.record, { telefoon: p?.telefoon ?? null, email: p?.email ?? null });
  }
  const poort = await heeftActiefVentasolTrajectBatch(
    s.map((l) => ({ key: l.record, telefoon: profielen.get(l.record)?.telefoon ?? null, email: profielen.get(l.record)?.email ?? null })),
  );
  s = s.filter((l) => { const c = poort.get(l.record); return c?.bruikbaar && !c.actief; });
  houd("doorzetpoort (geen lopend Ventasol-traject, bruikbaar nummer)", s.length);
  console.table(trap);
  // Wat er al op Geselecteerd staat komt in dezelfde tab als deze keuze (02-11-2026: Javi zag 151 en wist niet waarvan).
  const gesel = await db.execute<{ n: number; toegewezen: number }>(sql`
    SELECT count(*)::int AS n,
           count(*) FILTER (WHERE EXISTS (SELECT 1 FROM compliance.lead_assignment a WHERE a.record = p.record AND a.released_at IS NULL))::int AS toegewezen
    FROM compliance.lead_pipeline p WHERE p.status = 'geselecteerd'`);
  console.log(`Nu al op 'geselecteerd': ${gesel.rows[0].n} (waarvan toegewezen ${gesel.rows[0].toegewezen})`);

  // Leesvolgorde: ja, twijfel, nee-met-eigen-wens; daarbinnen sales voor geen interesse. Zegt niets over de keuze.
  const orde = (l: GeanalyseerdeLead) => (l.scores?.leadVerdict === "ja" ? 0 : l.scores?.leadVerdict === "twijfel" ? 1 : 2) * 2 + (l.herkomst === "lev-sale" ? 0 : 1);
  s.sort((a, b) => orde(a) - orde(b) || a.record - b.record);

  type Rij = Record<string, unknown>;
  const rijen = (v: unknown): Rij[] => (Array.isArray(v) ? (v as Rij[]) : []);
  const str = (v: unknown) => (v == null ? "" : String(v));
  const kaarten = s.map((l, i) => {
    const d = info.get(l.record)!.dossier as Record<string, unknown>;
    const c = d.controle as { ok?: boolean; fouten?: string[] } | undefined;
    const doorzet = d.doorzet as { producten?: Rij[]; aanleiding?: unknown } | undefined;
    const doorzetRegels = rijen(doorzet?.producten)
      .filter((p) => str(p.bezit) !== "geen" || str(p.zelf) !== "geen")
      .map((p) => `${str(p.product)}: bezit ${str(p.bezit)}, zelf ${str(p.zelf)}${p.zelfQuote ? ` ("${str(p.zelfQuote)}")` : ""}${p.bezitQuote ? ` [bezit: "${str(p.bezitQuote)}"]` : ""}`);
    const waarsch = [
      bevBat.has(l.record) || trBat.has(l.record) ? `⚠ BATTERIJ in bezit/gepland (${[bevBat.has(l.record) ? "analyse" : "", trBat.has(l.record) ? "transcript" : ""].filter(Boolean).join("+")})` : "",
      bevWp.has(l.record) || trWp.has(l.record) ? `⚠ WARMTEPOMP in bezit/gepland (${[bevWp.has(l.record) ? "analyse" : "", trWp.has(l.record) ? "transcript" : ""].filter(Boolean).join("+")})` : "",
      POOL_30D && BRON && !bron.has(l.record) ? "uit een eerdere week" : "",
      // Geen km op de kaart (alleen poort), wel wat er buiten 120 km nog mag.
      !binnen120(l) ? "BUITEN 120 KM: alleen batterij of panelen (geen warmtepomp, geen kozijnen)" : "",
    ].filter(Boolean);
    // Bewust geen afstand op de kaart: die is alleen een poort (Javi 07-08 en 02-11-2026).
    const kop = `## ${i + 1}. #${l.record} · ${l.herkomst} · oordeel ${l.scores?.leadVerdict ?? "?"}${l.scores?.leadVerdict === "nee" ? (groepN(l) ? " (AI NEE, sale met batterij: GROEP N, alleen voor Dinand)" : " (AI NEE, wel eigen wens of zelf bezig)") : ""} · gesprek ${DAGEN(l.gesprekDatum)} dgn · contract ${l.levContract ?? "geen"}${l.scores?.eigendom === "waarschijnlijk-huurder" ? " · eigendom waarschijnlijk-huurder (REGISTERGOK, telt niet)" : ""}${waarsch.length ? ` · ${waarsch.join(" · ")}` : ""}`;
    const situatie = rijen(d.situatie);
    const volledig = [
      kop,
      `Situatie: ${situatie.map((p) => `${str(p.punt)} [${str(p.bron)}]`).join(" | ") || tekstVan(d.situatie)}`,
      `Klant zei: ${rijen(d.klantZei).map((q) => `"${str(q.quote)}"`).join(" · ") || tekstVan(d.klantZei)}`,
      `Afweging: ${rijen(d.afweging).map((a) => `${str(a.product)}=${str(a.oordeel)} (${str(a.reden)})`).join(" | ") || tekstVan(d.afweging)}`,
      rijen(d.zorgen).length ? `Zorgen: ${rijen(d.zorgen).map((z) => str(z.zorg)).join(" | ")}` : "",
      doorzetRegels.length || doorzet?.aanleiding ? `Doorzet: ${doorzetRegels.join(" | ")}${doorzet?.aanleiding ? ` · aanleiding: ${JSON.stringify(doorzet.aanleiding)}` : ""}` : "",
      `Samenvatting: ${tekstVan(d.samenvatting)}`,
      `Voorstel: ${rijen(d.pitch).map((p) => `${str(p.product)} (${str(p.aanleiding)})`).join(", ") || "geen"}`,
      `Controle: ${c?.ok === false ? `AFGEKEURD: ${(c.fouten ?? []).join(" | ")}` : "ok"}`,
    ].filter(Boolean).join("\n");
    // Leesversie (02-11-2026: 600k naar 380k tekens): alleen situatiepunten uit het gesprek, doorzetregels met
    // een bezit of eigen plan, geen afweging per product. De volledige kaart staat in kandidaten.md.
    const sitGesprek = situatie
      .filter((p) => /^(gesprek|beide)$/.test(str(p.bron)))
      .map((p) => str(p.punt)).join(" | ");
    const dzKort = doorzetRegels.filter((x) => !/bezit (onbekend|geen), zelf geen$/.test(x)).join(" | ");
    const lees = [
      kop,
      `KZ: ${rijen(d.klantZei).map((q) => `"${str(q.quote)}"`).join(" · ") || tekstVan(d.klantZei)}`,
      sitGesprek ? `SIT: ${sitGesprek}` : "",
      dzKort ? `DZ: ${dzKort}` : "",
      `SAM: ${tekstVan(d.samenvatting)}`,
      `VS: ${rijen(d.pitch).map((p) => `${str(p.product)} (${str(p.aanleiding)})`).join(", ") || "geen"}${c?.ok === false ? ` · CTL: AFGEKEURD: ${(c.fouten ?? []).join(" | ")}` : ""}`,
    ].filter(Boolean).join("\n");
    return { volledig, lees };
  });
  fs.mkdirSync(map, { recursive: true });
  for (const f of fs.readdirSync(map)) if (/^lees-\d+\.md$/.test(f)) fs.unlinkSync(`${map}/${f}`);
  fs.writeFileSync(`${map}/kandidaten.md`, kaarten.map((k) => k.volledig).join("\n\n"), "utf8");
  for (let p = 0; p * 25 < kaarten.length; p++) {
    fs.writeFileSync(`${map}/lees-${String(p + 1).padStart(2, "0")}.md`, kaarten.slice(p * 25, p * 25 + 25).map((k) => k.lees).join("\n\n"), "utf8");
  }
  fs.writeFileSync(`${map}/kandidaten.txt`, s.map((l) => l.record).join("\n"), "utf8");
  // Voor het voorstel: wie buiten 120 km ligt, mag alleen met batterij of panelen mee (werkgebied per product, 25-11-2026).
  fs.writeFileSync(`${map}/buiten120.txt`, s.filter((l) => !binnen120(l)).map((l) => l.record).join("\n") + "\n", "utf8");
  console.log(`buiten 120 km (alleen batterij/panelen): ${s.filter((l) => !binnen120(l)).length} van ${s.length}`);
  fs.writeFileSync(`${map}/kandidaten.tsv`, ["record\therkomst\toordeel\tdagen\tgroep\tproduct", ...s.map((l) =>
    `${l.record}\t${l.herkomst === "lev-sale" ? "sale" : "GI"}\t${l.scores?.leadVerdict ?? "?"}\t${DAGEN(l.gesprekDatum) ?? ""}\t${groepN(l) ? "N" : ""}\t${l.scores?.verkoopkans?.besteProduct ?? ""}`)].join("\n"), "utf8");
  if (NEE_SALE_BATTERIJ) console.log(`groep N (AI nee, sale met batterij): ${s.filter(groepN).length}`);
  const tel = (f: (l: GeanalyseerdeLead) => string) => {
    const m: Record<string, number> = {};
    for (const l of s) m[f(l)] = (m[f(l)] ?? 0) + 1;
    return m;
  };
  console.log(`\n${s.length} kandidaten -> ${map}/lees-01.md t/m lees-${String(Math.ceil(s.length / 25)).padStart(2, "0")}.md`);
  console.log("per oordeel:", tel((l) => l.scores?.leadVerdict ?? "?"));
  console.log("per herkomst:", tel((l) => l.herkomst));
  console.log(`leesversie ${kaarten.reduce((n, k) => n + k.lees.length, 0)} tekens, volledig ${kaarten.reduce((n, k) => n + k.volledig.length, 0)}`);
  console.log("\nNiets geschreven in de database.");
}

// ── 2. Voorstel ───────────────────────────────────────────────────────────────────────────────────
type Score = { record: number; score: number; vlag: string; soort: string; product: string; reden: string };

/** TSV met kopregel; kolommen op naam, zodat de volgorde niet uitmaakt. Score mag met komma. */
function leesTsv(p: string, verplicht: string[]): Record<string, string>[] {
  const regels = fs.readFileSync(p, "utf8").split(/\r?\n/).filter((r) => r.trim());
  const kop = regels[0].split("\t").map((k) => k.trim().toLowerCase());
  const mist = verplicht.filter((k) => !kop.includes(k));
  if (mist.length) throw new Error(`${path.basename(p)}: kolom(men) ${mist.join(", ")} ontbreken in de kopregel (${kop.join(", ")})`);
  return regels.slice(1).map((r) => {
    const v = r.split("\t");
    return Object.fromEntries(kop.map((k, i) => [k, (v[i] ?? "").trim()]));
  });
}

function voorstel(map: string): void {
  for (const f of ["kandidaten.txt", "kandidaten.tsv", "scores.tsv"]) {
    if (!bestaat(`${map}/${f}`)) throw new Error(`${map}/${f} ontbreekt${f === "scores.tsv" ? ": eerst alle kaarten lezen en scoren" : ": eerst de kandidatenstap draaien"}`);
  }
  const kandidaten = leesRecords(`${map}/kandidaten.txt`);
  const kandSet = new Set(kandidaten);
  const meta = new Map(leesTsv(`${map}/kandidaten.tsv`, ["record", "herkomst", "dagen"]).map((r) => [Number(r.record), r]));
  const scores = new Map<number, Score>();
  for (const r of leesTsv(`${map}/scores.tsv`, ["record", "score", "soort", "product", "reden"])) {
    const score = Number(r.score.replace(",", "."));
    if (!/^\d+$/.test(r.record) || Number.isNaN(score)) throw new Error(`scores.tsv: onleesbare regel voor ${r.record}`);
    scores.set(Number(r.record), { record: Number(r.record), score, vlag: r.vlag || "-", soort: r.soort || "-", product: r.product, reden: r.reden });
  }
  // Tweede lezing: overschrijft score en vlag, de reden komt erachter.
  if (bestaat(`${map}/aanpassingen.tsv`)) {
    for (const r of leesTsv(`${map}/aanpassingen.tsv`, ["record", "score", "reden"])) {
      const s = scores.get(Number(r.record));
      if (!s) throw new Error(`aanpassingen.tsv: #${r.record} heeft geen eerste lezing in scores.tsv`);
      s.score = Number(r.score.replace(",", "."));
      if (r.vlag) s.vlag = r.vlag;
      if (r.soort) s.soort = r.soort;
      s.reden = `${s.reden} || 2e lezing: ${r.reden}`;
    }
  }
  // Werkgebied per product (25-11-2026): buiten 120 km telt alleen een score voor batterij of panelen. Een regel
  // voor warmtepomp of kozijnen daar valt af als X. Ontbreekt buiten120.txt (kandidatenstap van voor 25-11), dan
  // geldt de oude poort van 115 km nog voor die map en is er niets te controleren.
  if (bestaat(`${map}/buiten120.txt`)) {
    const ver = new Set(leesRecords(`${map}/buiten120.txt`));
    let weg = 0;
    for (const s of scores.values()) {
      if (ver.has(s.record) && s.vlag !== "X" && !ALLEEN_OVERAL.test(s.product)) {
        s.vlag = "X"; s.reden = `${s.reden} || buiten 120 km en geen batterij/panelen`; weg++;
      }
    }
    if (weg) console.log(`Werkgebied: ${weg} lead(s) buiten 120 km zonder batterij/panelen in de productkolom, als X gemarkeerd.`);
  }
  const nietGelezen = kandidaten.filter((r) => !scores.has(r));
  if (nietGelezen.length) {
    throw new Error(`Gestopt: ${nietGelezen.length} kandidaten hebben nog geen score in scores.tsv (eerste: ${nietGelezen.slice(0, 10).join(", ")}). Elke kaart wordt gelezen.`);
  }
  const buiten = [...scores.keys()].filter((r) => !kandSet.has(r));
  if (buiten.length) console.log(`Let op: ${buiten.length} scores horen niet (meer) bij een kandidaat en tellen niet mee.`);

  const volgorde = (a: Score, b: Score) => b.score - a.score || a.record - b.record;
  const alle = kandidaten.map((r) => scores.get(r)!);
  if (VERDELING) return voorstelVerdeling(map, alle, meta);
  const twijfel = alle.filter((s) => (s.vlag === "BESMET" || s.vlag === "CONCURRENT") && s.score >= 3).sort(volgorde);
  const schoon = alle.filter((s) => s.vlag === "-" || s.vlag === "").sort(volgorde);
  const sterk = schoon.filter((s) => s.score >= 3.5);

  // De grens wordt op inhoud beslist, niet met een mechanische tiebreak. Test op 02-11-2026: met "eigen wens
  // voor zorg" als tiebreak week de aanvulling met 3'en 9 van de 14 keer af van de handkeuze (die sterke
  // cijfers boven een vage wens zette). Passen niet alle leads met de grensscore erin, dan moet er een
  // rangorde liggen: grens-rangorde.txt, beste eerst, gemaakt door die leads naast elkaar te lezen.
  let vast: Score[];
  let grens: Score[];
  let plekken: number;
  if (sterk.length > MAX) {
    const b = sterk[MAX - 1].score;
    vast = sterk.filter((s) => s.score > b);
    grens = sterk.filter((s) => s.score === b);
    plekken = MAX - vast.length;
  } else {
    vast = sterk;
    grens = sterk.length < MIN ? schoon.filter((s) => s.score === 3) : [];
    plekken = Math.min(MIN - sterk.length, grens.length);
  }
  let keuze = [...vast];
  if (plekken > 0 && grens.length > plekken) {
    const rangPad = `${map}/grens-rangorde.txt`;
    const inGrens = new Map(grens.map((s) => [s.record, s]));
    const rang = bestaat(rangPad) ? leesRecords(rangPad).filter((r) => inGrens.has(r)) : [];
    if (rang.length < plekken) {
      fs.writeFileSync(`${map}/grens.tsv`, ["record\tscore\tsoort\tproduct\therkomst\treden",
        ...grens.map((s) => [s.record, s.score, s.soort, s.product, meta.get(s.record)?.herkomst ?? "", s.reden].join("\t"))].join("\n"), "utf8");
      console.log(`Grens: ${grens.length} leads met score ${grens[0].score} voor ${plekken} plekken -> ${map}/grens.tsv`);
      console.log(`Lees ze naast elkaar en zet in grens-rangorde.txt minstens ${plekken} records, beste eerst${rang.length ? ` (er staan er nu ${rang.length} uit deze groep in)` : ""}. Draai daarna --voorstel opnieuw.`);
      process.exitCode = 2;
      return;
    }
    keuze = [...keuze, ...rang.slice(0, plekken).map((r) => inGrens.get(r)!)];
  } else if (plekken > 0) {
    keuze = [...keuze, ...grens];
  }
  const ondergrens = keuze.length ? Math.min(...keuze.map((s) => s.score)) : null;
  const gelijkErbuiten = ondergrens == null ? 0 : schoon.filter((s) => s.score === ondergrens && !keuze.includes(s)).length;

  // Elke lead die meegaat moet ook in het transcript gelezen zijn.
  const tweede = bestaat(`${map}/tweede-lezing.txt`) ? new Set(leesRecords(`${map}/tweede-lezing.txt`)) : new Set<number>();
  const teLezen = [...keuze, ...twijfel].filter((s) => !tweede.has(s.record)).map((s) => s.record);
  if (teLezen.length) {
    fs.writeFileSync(`${map}/te-lezen.txt`, teLezen.join("\n"), "utf8");
    console.log(`Nog geen tweede lezing: ${teLezen.length} leads -> ${map}/te-lezen.txt`);
    console.log("Draai de transcriptlezing op die lijst, verwerk de uitkomst in aanpassingen.tsv en draai --voorstel opnieuw.");
    process.exitCode = 2;
    return;
  }

  const kop = "record\tscore\tvlag\tsoort\tproduct\therkomst\tdagen\treden";
  const regel = (s: Score) => [s.record, s.score, s.vlag, s.soort, s.product, meta.get(s.record)?.herkomst ?? "", meta.get(s.record)?.dagen ?? "", s.reden].join("\t");
  fs.writeFileSync(`${map}/keuze.txt`, keuze.map((s) => s.record).join("\n"), "utf8");
  fs.writeFileSync(`${map}/keuze-met-redenen.tsv`, [kop, ...keuze.map(regel)].join("\n"), "utf8");
  fs.writeFileSync(`${map}/twijfel.tsv`, [kop, ...twijfel.map(regel)].join("\n"), "utf8");

  const tel = (lijstje: Score[], f: (s: Score) => string[]) => {
    const m: Record<string, number> = {};
    for (const s of lijstje) for (const k of f(s)) m[k] = (m[k] ?? 0) + 1;
    return m;
  };
  console.log(`Kandidaten ${kandidaten.length}, allemaal gelezen. Score >= 3,5 zonder vlag: ${sterk.length}${sterk.length > MAX ? ` (${sterk.length - MAX} boven het maximum van ${MAX})` : ""}.`);
  console.log(`KEUZE ${keuze.length}${keuze.length < MIN ? ` · MINDER DAN ${MIN}: niet aangevuld onder de 3` : ""} · laagste score ${ondergrens}${gelijkErbuiten ? ` (${gelijkErbuiten} met dezelfde score net buiten de keuze)` : ""}`);
  console.log("per score:", tel(keuze, (s) => [String(s.score)]));
  console.log("per soort (W eigen wens/plan, Z zorg/economie):", tel(keuze, (s) => [s.soort]));
  console.log("per herkomst:", tel(keuze, (s) => [meta.get(s.record)?.herkomst ?? "?"]));
  const PRODUCT: Record<string, string> = { wp: "warmtepomp", accu: "batterij", thuisbatterij: "batterij", zonnepanelen: "panelen", kozijn: "kozijnen" };
  console.log("per product:", tel(keuze, (s) => s.product.split(/[+,/]/).map((p) => p.trim().toLowerCase()).filter(Boolean).map((p) => PRODUCT[p] ?? p)));
  console.log(`twijfel (BESMET/CONCURRENT, score >= 3, Javi beslist): ${twijfel.length} -> ${map}/twijfel.tsv`);
  console.log(`vlag X (heeft of krijgt het product): ${alle.filter((s) => s.vlag === "X").length}`);
  console.log(`-> ${map}/keuze.txt en keuze-met-redenen.tsv. Niets geschreven in de database.`);
}

// Verdeling (Javi 11-12-2026), gemeten in 102-klantanalyse-leads-a-tot-z.md (secties 2 en 7):
// - Bradley: sale-gesprek, batterij in de productkolom, score 3+ (sale-batterij 3+: 29% offerte; geen interesse bij
//   Bradley sinds november 3%, warmtepomp direct 10%).
// - Dinand, op rang: 1 sale met warmtepomp 2,5+ of sale-batterij 3+ (33% en 32% afspraak) · 2 geen interesse 3+ met
//   batterij/warmtepomp (15% offerte) en sale-batterij 2,5 (24% afspraak, 11% offerte) · 3 geen interesse 2,5 met
//   batterij/warmtepomp (21% / 8%), sale met batterij of warmtepomp 2 (17% / 10%). Niet: geen interesse onder 2,5
//   (3% offerte), alleen panelen (2%) of kozijnen, gesprek ouder dan 21 dagen (22-30 dagen: 5% offerte).
// Groep N (AI nee, sale met batterij) wordt gewoon gescoord en valt zo in een rang; de N-kolom houdt hem meetbaar.
const PROD_BW = /batterij|accu|warmtepomp|\bwp\b/i;
function rangDinand(s: Score, herkomst: string, dagen: number | null): number | null {
  if (dagen != null && dagen > 21) return null;
  if (!PROD_BW.test(s.product)) return null;
  const sale = herkomst === "sale";
  const bat = /batterij|accu/i.test(s.product);
  if (sale && ((!bat && s.score >= 2.5) || (bat && s.score >= 3))) return 1;
  if ((!sale && s.score >= 3) || (sale && s.score >= 2.5)) return 2;
  if ((!sale && s.score >= 2.5) || (sale && s.score >= 2)) return 3;
  return null;
}
function voorstelVerdeling(map: string, alle: Score[], meta: Map<number, Record<string, string>>): void {
  const groepVan = new Map(leesTsv(`${map}/kandidaten.tsv`, ["record"]).map((r) => [Number(r.record), r.groep ?? ""]));
  const schoon = alle.filter((s) => s.vlag === "-" || s.vlag === "");
  const twijfel = alle.filter((s) => (s.vlag === "BESMET" || s.vlag === "CONCURRENT") && s.score >= 2.5);
  const herk = (s: Score) => meta.get(s.record)?.herkomst ?? "";
  const dagen = (s: Score) => (meta.get(s.record)?.dagen ? Number(meta.get(s.record)!.dagen) : null);
  // Wat al bij Bradley gekozen is (zelfde dag, andere map), gaat niet nog eens naar Dinand.
  const alBradley = new Set(arg("--bradley-keuze") ? leesRecords(arg("--bradley-keuze")!) : []);
  let keuze: (Score & { rang: number })[];
  if (VERDELING === "bradley") {
    keuze = schoon.filter((s) => herk(s) === "sale" && /batterij|accu/i.test(s.product) && s.score >= 3)
      .sort((a, b) => b.score - a.score || a.record - b.record).map((s) => ({ ...s, rang: 0 }));
  } else {
    keuze = schoon.filter((s) => !alBradley.has(s.record))
      .map((s) => ({ ...s, rang: rangDinand(s, herk(s), dagen(s)) ?? 0 }))
      .filter((s) => s.rang > 0)
      .sort((a, b) => a.rang - b.rang || b.score - a.score || (herk(a) === "sale" ? 0 : 1) - (herk(b) === "sale" ? 0 : 1) || (dagen(a) ?? 99) - (dagen(b) ?? 99));
  }
  const teVeel = keuze.length > MAX ? keuze.slice(MAX) : [];
  keuze = keuze.slice(0, MAX);
  const tweede = bestaat(`${map}/tweede-lezing.txt`) ? new Set(leesRecords(`${map}/tweede-lezing.txt`)) : new Set<number>();
  const teLezen = [...keuze, ...twijfel].filter((s) => !tweede.has(s.record)).map((s) => s.record);
  if (teLezen.length) {
    fs.writeFileSync(`${map}/te-lezen.txt`, teLezen.join("\n"), "utf8");
    console.log(`Nog geen tweede lezing: ${teLezen.length} leads -> ${map}/te-lezen.txt (Bradley: transcriptlezing; Dinand: de blokkadescan _dinand-scan.ts). Daarna --voorstel opnieuw.`);
    process.exitCode = 2;
    return;
  }
  const kop = "record\tscore\tvlag\tsoort\tproduct\therkomst\tdagen\trang\tgroep\treden";
  const regel = (s: Score & { rang?: number }) => [s.record, s.score, s.vlag, s.soort, s.product, herk(s), meta.get(s.record)?.dagen ?? "", s.rang ?? "", groepVan.get(s.record) ?? "", s.reden].join("\t");
  fs.writeFileSync(`${map}/keuze.txt`, keuze.map((s) => s.record).join("\n"), "utf8");
  fs.writeFileSync(`${map}/keuze-met-redenen.tsv`, [kop, ...keuze.map(regel)].join("\n"), "utf8");
  fs.writeFileSync(`${map}/twijfel.tsv`, [kop, ...twijfel.map(regel)].join("\n"), "utf8");
  if (teVeel.length) fs.writeFileSync(`${map}/reserve.tsv`, [kop, ...teVeel.map(regel)].join("\n"), "utf8");
  const tel = (f: (s: Score & { rang: number }) => string) => keuze.reduce<Record<string, number>>((m, s) => ((m[f(s)] = (m[f(s)] ?? 0) + 1), m), {});
  console.log(`VERDELING ${VERDELING}: keuze ${keuze.length}${teVeel.length ? ` (+${teVeel.length} boven het maximum ${MAX} -> reserve.tsv)` : ""}, twijfel ${twijfel.length}`);
  console.log("per rang:", tel((s) => String(s.rang)), "per herkomst:", tel((s) => herk(s)), "per score:", tel((s) => String(s.score)));
  console.log("per product:", tel((s) => (/batterij|accu/i.test(s.product) ? "batterij" : /warmtepomp|\bwp\b/i.test(s.product) ? "warmtepomp" : "overig")), "groep N:", keuze.filter((s) => groepVan.get(s.record) === "N").length);
  console.log(`-> ${map}/keuze.txt en keuze-met-redenen.tsv. Niets geschreven in de database.`);
}

// ── 3. Zetten ─────────────────────────────────────────────────────────────────────────────────────
async function zetKeuze(map: string): Promise<void> {
  const bestand = arg("--bestand") ?? `${map}/keuze.txt`;
  const recs = leesRecords(bestand);
  if (recs.length > MAX) throw new Error(`Gestopt: ${recs.length} records, het maximum is ${MAX}. Meer alleen als Javi dat zelf zegt (--bestand met een eigen lijst blijft aan ${MAX} gebonden).`);
  if (recs.length < MIN) console.log(`Let op: ${recs.length} records, minder dan ${MIN}. Alleen doorgaan als Javi dat weet.`);
  const kandidaten = new Set(leesRecords(`${map}/kandidaten.txt`));
  const buiten = recs.filter((r) => !kandidaten.has(r));
  if (buiten.length) throw new Error(`Gestopt: ${buiten.length} records staan niet in de kandidatenlijst (${buiten.join(", ")})`);
  const tweede = bestaat(`${map}/tweede-lezing.txt`) ? new Set(leesRecords(`${map}/tweede-lezing.txt`)) : new Set<number>();
  const ongelezen = recs.filter((r) => !tweede.has(r));
  if (ongelezen.length) throw new Error(`Gestopt: ${ongelezen.length} records zonder tweede lezing in het transcript (${ongelezen.slice(0, 10).join(", ")})`);
  console.log(`Keuze: ${recs.length} records, allemaal kandidaat en in het transcript gelezen.`);

  // Laatste controle vlak voor het schrijven: nog 'nieuw', geen toewijzing, en geen belverbod dat er sinds de
  // selectie bij kwam (op 02-11-2026 kwamen er binnen een week 2 bij).
  const nu = await db.execute<{ record: string; fase: string; toegewezen: boolean; verbod: boolean }>(sql`
    SELECT d.record::text AS record, coalesce(p.status, 'nieuw') AS fase,
           EXISTS (SELECT 1 FROM compliance.lead_assignment a WHERE a.record = d.record AND a.released_at IS NULL) AS toegewezen,
           EXISTS (SELECT 1 FROM corpus.leg l JOIN compliance.bel_verbod v ON v.phone9 = l.klant_key AND v.released_at IS NULL
                   WHERE l.record_id = d.record) AS verbod
    FROM compliance.klant_dossier d LEFT JOIN compliance.lead_pipeline p ON p.record = d.record
    WHERE d.record = ANY(${lijst(recs)})`);
  const fout = nu.rows.filter((r) => r.fase !== "nieuw" || r.toegewezen || r.verbod);
  if (nu.rows.length !== recs.length || fout.length) {
    for (const r of fout) console.log(`  #${r.record}: fase ${r.fase}${r.toegewezen ? ", toegewezen" : ""}${r.verbod ? ", BELVERBOD" : ""}`);
    throw new Error(`Gestopt, niets geschreven: ${recs.length - nu.rows.length} niet gevonden, ${fout.length} niet meer 'nieuw', toegewezen of met belverbod. Haal ze uit de lijst.`);
  }
  const voor = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM compliance.lead_pipeline WHERE status = 'geselecteerd'`);
  console.log(`Nu al op 'geselecteerd' (van eerder): ${voor.rows[0].n}`);
  if (!RUN) { console.log("DRY RUN: alles klopt, niets geschreven. Draai met --run om de fase te zetten."); return; }
  const n = await setLeadStatus(recs, "geselecteerd", JAVI);
  console.log(`Geschreven: ${n} leads naar 'geselecteerd'.`);
  const na = await db.execute<{ fase: string; n: number; toegewezen: number }>(sql`
    SELECT coalesce(p.status, 'nieuw') AS fase, count(*)::int AS n,
           count(*) FILTER (WHERE EXISTS (SELECT 1 FROM compliance.lead_assignment a WHERE a.record = d.record AND a.released_at IS NULL))::int AS toegewezen
    FROM compliance.klant_dossier d LEFT JOIN compliance.lead_pipeline p ON p.record = d.record
    WHERE d.record = ANY(${lijst(recs)})
    GROUP BY 1`);
  console.log("Controle na:", JSON.stringify(na.rows));
  const totaal = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM compliance.lead_pipeline WHERE status = 'geselecteerd'`);
  console.log(`Totaal op 'geselecteerd' nu: ${totaal.rows[0].n}`);
}

// ── 4. Opruimen ───────────────────────────────────────────────────────────────────────────────────
function opruimen(map: string): void {
  const weg = fs.readdirSync(map).filter((f) => f.endsWith(".md"));
  for (const f of weg) fs.unlinkSync(`${map}/${f}`);
  console.log(`${weg.length} bestanden met gesprekstekst verwijderd uit ${map}. Over: ${fs.readdirSync(map).join(", ")}`);
}

async function main(): Promise<void> {
  if (!MAP) throw new Error("Geef --map <map>, bijvoorbeeld C:/tmp/wecall-leads-bradley-<DDMM>");
  if (vlag("--voorstel")) return voorstel(MAP);
  if (vlag("--kies")) return zetKeuze(MAP);
  if (vlag("--opruimen")) return opruimen(MAP);
  return selecteer(MAP);
}

main()
  .then(() => process.exit(process.exitCode ?? 0))
  .catch((e) => {
    console.error("✗", e?.cause?.message ?? e?.message ?? e);
    process.exit(1);
  });
