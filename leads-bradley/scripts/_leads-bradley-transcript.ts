/* eslint-disable no-console -- CLI van de skill /leads-bradley: schrijft fragmenten naar C:/tmp, print alleen tellingen */
/**
 * Tweede lezing in het transcript (skill /leads-bradley; afgeleid van _dinand-wachtrij-transcript-2710.ts). Per
 * record de klantbeurten over bezit, plannen, offertes, installateurs, eigendom, verhuizen en bellen, met de
 * adviseursbeurt ervoor. Plus de adviseursbeurten waarin de LEV-adviseur zelf negatief over een batterij of
 * warmtepomp praat (besmette lead). Leest alleen, EUR 0.
 *
 *   npx tsx --tsconfig scripts/tsconfig.json scripts/_leads-bradley-transcript.ts --map <map> <lijst>
 *
 * Uitvoer: <map>/transcript-NN.md (bevat gesprekstekst, blijft in C:/tmp en gaat weg met --opruimen). De records
 * komen erbij in <map>/tweede-lezing.txt; --voorstel en --kies van _leads-bradley.ts eisen dat elke gekozen lead
 * daarin staat.
 */
import "dotenv/config";
import fs from "node:fs";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";

(async () => {
  const i = process.argv.indexOf("--map");
  const map = i >= 0 ? process.argv[i + 1] : null;
  const lijstPad = process.argv.slice(2).find((a, j, all) => !a.startsWith("--") && all[j - 1] !== "--map");
  if (!map || !lijstPad) throw new Error("Gebruik: --map <map> <lijst met records>");
  const recs = [...new Set(fs.readFileSync(lijstPad, "utf8").split(/\s+/).filter((x) => /^\d+$/.test(x)).map(Number))];
  if (!recs.length) throw new Error(`${lijstPad} bevat geen records`);
  const r = await db.execute<{ record: string; tekst: string }>(sql`
    SELECT t.record_id::text AS record, string_agg(coalesce(t.text_stripped, ''), E'\n' ORDER BY l.contact_datetime, t.hid) AS tekst
    FROM corpus.transcript t
    JOIN corpus.leg l ON l.record_id = t.record_id AND l.hid = t.hid
    WHERE t.record_id = ANY(${sql.raw(`ARRAY[${recs.join(",")}]::int[]`)})
      AND l.contact_datetime >= now() - interval '70 days'
    GROUP BY t.record_id`);
  const KEY = /(batterij|accu|thuisbatt|zonnepane|panelen|warmtepomp|warmtepont|kozijn|ramen|dakkapel|offerte|besteld|bestel|geplaatst|plaatsen|installat|installeur|installateur|aangeschaft|gekocht|koop|huur|woningbouw|verkop|verhuiz|eigen huis|monteur|zelf (aan|op)|stekker|plug|telefo|bellen|bedrijf|airco|laadpaal|auto|isol|tocht|koud)/i;
  const ADV = /(batterij|accu|thuisbatt|warmtepomp)/i;
  const ADV_NEG = /(afrade|niet doen|zou ik niet|weggegooid|niet rendabel|geen zin|niet interessant|nog niet|wacht|te duur|niet waard|onzin|flauwekul|niet aan beginnen|afwachten)/i;
  const uit: string[] = [];
  for (const id of recs) {
    const rij = r.rows.find((x) => Number(x.record) === id);
    uit.push(`## #${id}`);
    if (!rij) { uit.push("(geen transcript in de laatste 70 dagen)\n"); continue; }
    // corpus.transcript is per woordgroep geknipt: opeenvolgende regels van dezelfde spreker samenvoegen.
    const beurten: { wie: string; tekst: string }[] = [];
    for (const regel of rij.tekst.split(/\r?\n/)) {
      const m = regel.match(/^\s*(?:\[[^\]]*\]\s*)?(KLANT|ADVISEUR|SPREKER)\s*(?:\([^)]*\))?\s*:?\s*(.*)$/);
      if (!m) continue;
      const laatste = beurten[beurten.length - 1];
      if (laatste && laatste.wie === m[1]) laatste.tekst += " " + m[2];
      else beurten.push({ wie: m[1], tekst: m[2] });
    }
    let n = 0;
    beurten.forEach((b, j) => {
      if (b.wie !== "KLANT" || !KEY.test(b.tekst) || n >= 14) return;
      const vraag = beurten[j - 1]?.wie === "ADVISEUR" ? beurten[j - 1].tekst.slice(-160) : "";
      uit.push(`- A: …${vraag}\n  K: ${b.tekst.slice(0, 420)}`);
      n++;
    });
    if (!n) uit.push("(geen klantbeurt met een trefwoord)");
    let a = 0;
    beurten.forEach((b) => {
      if (b.wie !== "ADVISEUR" || !ADV.test(b.tekst) || !ADV_NEG.test(b.tekst) || a >= 4) return;
      const k = b.tekst.search(ADV);
      uit.push(`- ADVISEUR over batterij/wp (mogelijk besmet): …${b.tekst.slice(Math.max(0, k - 200), k + 260)}`);
      a++;
    });
    uit.push("");
  }
  fs.mkdirSync(map, { recursive: true });
  const nr = fs.readdirSync(map).filter((f) => /^transcript-\d+\.md$/.test(f)).length + 1;
  const uitPad = `${map}/transcript-${String(nr).padStart(2, "0")}.md`;
  fs.writeFileSync(uitPad, uit.join("\n"), "utf8");
  fs.appendFileSync(`${map}/tweede-lezing.txt`, recs.join("\n") + "\n", "utf8");
  console.log(`${recs.length} records, ${r.rows.length} met transcript -> ${uitPad} (records bijgeschreven in tweede-lezing.txt)`);
  process.exit(0);
})().catch((e) => {
  console.error("✗", e?.message ?? e);
  process.exit(1);
});
