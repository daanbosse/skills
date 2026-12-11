/* eslint-disable no-console -- blokkadescan voor de ronde van Dinand (skill /leads-bradley, sinds 07-12-2026). Read-only, EUR 0. */
// Gebruik vanuit <app>: npx tsx --tsconfig scripts/tsconfig.json scripts/_dinand-scan.ts <map> <lijst met records> (meestal <map>/te-lezen.txt).
// Scant het HELE transcript (geen limiet op klantbeurten) op blokkades en negatieve adviseursbeurten.
// Schrijft alleen treffers (met wat context) naar <map>/scan.md en zet de records in <map>/tweede-lezing.txt. EUR 0.
import "dotenv/config";
import fs from "node:fs";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";

(async () => {
  const [map, lijstPad] = process.argv.slice(2);
  const recs = [...new Set(fs.readFileSync(lijstPad, "utf8").split(/\s+/).filter((x) => /^\d+$/.test(x)).map(Number))];
  const r = await db.execute<{ record: string; tekst: string }>(sql`
    SELECT t.record_id::text AS record, string_agg(coalesce(t.text_stripped, ''), E'\n' ORDER BY l.contact_datetime, t.hid) AS tekst
    FROM corpus.transcript t
    JOIN corpus.leg l ON l.record_id = t.record_id AND l.hid = t.hid
    WHERE t.record_id = ANY(${sql.raw(`ARRAY[${recs.join(",")}]::int[]`)})
      AND l.contact_datetime >= now() - interval '70 days'
    GROUP BY t.record_id`);
  const BLOK = /(huurder|huurhuis|huurwoning|\bik huur\b|we huren|wij huren|woningcorporatie|woningbouw|corporatie|verhuiz|emigr|te koop|huis verkop|zonneplan|stekker|plug.?in|zelf (installeren|aanleggen|leggen|plaatsen|aansluiten)|installeer .{0,20}zelf|elektricien|installateur|niet (meer )?(ge)?bell|bel (me|mij) niet|mag niet bellen|geen behoefte|recht van verzet|bel-me-niet|belverbod|ik heb (al )?(een )?(thuis)?(batterij|accu)|we hebben (al )?(een )?(thuis)?(batterij|accu)|batterij .{0,15}besteld|schulden|bewind|overleden|dementie|ziekenhuis)/i;
  const ADV = /(batterij|accu|thuisbatt|warmtepomp)/i;
  const ADV_NEG = /(afrade|niet doen|zou ik niet|zou ik er niet|niet rendabel|geen zin|niet interessant|te duur|echt duur|dure investering|flinke investering|lang terugverdien|terugverdien|niet uithalen|niet waard|onzin|zonde|niet aan beginnen|afwachten|stekkerbatterij|plug.?in)/i;
  const uit: string[] = [];
  let metTreffer = 0;
  for (const id of recs) {
    const rij = r.rows.find((x) => Number(x.record) === id);
    if (!rij) { uit.push(`## #${id}\n(geen transcript in de laatste 70 dagen)\n`); continue; }
    const beurten: { wie: string; tekst: string }[] = [];
    for (const regel of rij.tekst.split(/\r?\n/)) {
      const m = regel.match(/^\s*(?:\[[^\]]*\]\s*)?(KLANT|ADVISEUR|SPREKER)\s*(?:\([^)]*\))?\s*:?\s*(.*)$/);
      if (!m) continue;
      const laatste = beurten[beurten.length - 1];
      if (laatste && laatste.wie === m[1]) laatste.tekst += " " + m[2];
      else beurten.push({ wie: m[1], tekst: m[2] });
    }
    const hits: string[] = [];
    beurten.forEach((b) => {
      if (hits.length >= 8) return;
      if (b.wie === "KLANT") {
        const re = new RegExp(BLOK.source, "gi");
        let m: RegExpExecArray | null;
        let n = 0;
        while ((m = re.exec(b.tekst)) && n < 2) {
          hits.push(`  K: …${b.tekst.slice(Math.max(0, m.index - 130), m.index + 130)}…`);
          n++;
        }
      } else if (b.wie === "ADVISEUR" && ADV.test(b.tekst) && ADV_NEG.test(b.tekst)) {
        const k = b.tekst.search(ADV_NEG);
        hits.push(`  A-neg: …${b.tekst.slice(Math.max(0, k - 160), k + 120)}…`);
      }
    });
    if (hits.length) {
      metTreffer++;
      uit.push(`## #${id}`, ...hits, "");
    }
  }
  fs.writeFileSync(`${map}/scan.md`, uit.join("\n"), "utf8");
  fs.appendFileSync(`${map}/tweede-lezing.txt`, recs.join("\n") + "\n", "utf8");
  console.log(`${recs.length} records, ${r.rows.length} met transcript, ${metTreffer} met treffer -> ${map}/scan.md`);
  process.exit(0);
})().catch((e) => {
  console.error("✗", e?.message ?? e);
  process.exit(1);
});
