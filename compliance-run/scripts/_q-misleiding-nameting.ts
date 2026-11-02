/* eslint-disable no-console -- CLI */
/**
 * Nameting van de zoekstap misleiding-v2 na een weekrun (skill compliance-run, stap 9). Read-only, EUR 0.
 *
 *   npx tsx --tsconfig scripts/tsconfig.json scripts/_q-misleiding-nameting.ts [ai_run_id]
 *   npx tsx --tsconfig scripts/tsconfig.json scripts/_q-misleiding-nameting.ts [ai_run_id] --valideer [--goed 10]
 *
 * Zonder id: de laatste run met kind 'misleiding'. Telt wat de run opleverde en zet elke afwijking
 * op [LET OP]. Met --valideer (alleen zolang "leveranciers noemen" in validatie staat): elke
 * uitspraak met uitkomst "fout" met de twee regels ervoor en erna uit het transcript, plus een
 * steekproef van gesprekken met oordeel "goed" met alle regels van de adviseur waarin een
 * leverancier of een algemene claim staat. Die lees je na tegen het besluit (#261, punt 5 van
 * data-project/sessions/2026-11-02-compliance-besluiten.md) en de precisie gaat naar Javi.
 * Let op: --valideer toont transcripttekst (klantgegevens); niet in een bestand of commit zetten.
 */
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { MISLEIDING_VERSIE } from "@/lib/compliance/misleiding-regels";
import { bevatToegestaneNaam, isAlgemeneClaim } from "@/lib/compliance/leveranciers-noemen";

const VALIDEER = process.argv.includes("--valideer");
const iGoed = process.argv.indexOf("--goed");
const N_GOED = iGoed > 0 ? Number(process.argv[iGoed + 1]) || 10 : 10;
const idArg = process.argv.slice(2).find((a, i, all) => /^\d+$/.test(a) && all[i - 1] !== "--goed");

type Seg = { sec: number; speaker: string; text: string };
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

async function main() {
  const run = (await db.execute<{ id: string; status: string; n_items: number; n_ok: number; n_failed: number; cost_eur: string; tokens_in: string; tokens_out: string; config: { versie?: string; effort?: string; records?: number[] }; started_at: string; finished_at: string | null }>(sql`
    SELECT id::text, status, n_items, n_ok, n_failed, cost_eur::text, tokens_in::text, tokens_out::text, config, started_at::text, finished_at::text
    FROM app.ai_run WHERE kind = 'misleiding' ${idArg ? sql`AND id = ${Number(idArg)}` : sql``}
    ORDER BY started_at DESC LIMIT 1`)).rows[0];
  if (!run) { console.log("Geen misleiding-run gevonden."); process.exit(0); }
  const recs = (run.config?.records ?? []).map(Number);
  const versie = run.config?.versie ?? MISLEIDING_VERSIE;
  const letop: string[] = [];
  console.log(`ai_run ${run.id} · ${versie} · effort ${run.config?.effort ?? "?"} · ${run.status} · ${run.started_at.slice(0, 16)} → ${run.finished_at?.slice(11, 16) ?? "?"}`);
  console.log(`  ${run.n_ok}/${run.n_items} gelukt, ${run.n_failed} mislukt · EUR ${Number(run.cost_eur).toFixed(2)} (EUR ${(Number(run.cost_eur) / Math.max(1, run.n_ok)).toFixed(3)} per gesprek) · uitvoer ${Math.round(Number(run.tokens_out) / Math.max(1, run.n_ok))} tokens per gesprek`);
  if (run.status !== "done") letop.push(`run staat op ${run.status}`);
  if (run.n_failed > 0) letop.push(`${run.n_failed} gesprekken mislukt: uitzoeken in het log (afgekeurd, onleesbare JSON of al afgetekend)`);
  if (!recs.length) { console.log("Geen records in de run-config."); process.exit(0); }
  const inRun = sql.join(recs.map((r) => sql`${r}`), sql`, `);

  const d = (await db.execute<{ n: number; bev: number }>(sql`
    SELECT count(*)::int n, coalesce(sum(bevindingen), 0)::int bev FROM compliance.ai_misleiding_doorzocht WHERE versie = ${versie} AND record IN (${inRun})`)).rows[0]!;
  console.log(`\nDoorzocht: ${d.n} van ${recs.length} · ${d.bev} bevindingen (${(d.bev / Math.max(1, d.n)).toFixed(2)} per gesprek)`);
  if (d.n !== run.n_ok) letop.push(`doorzocht ${d.n} ≠ gelukt ${run.n_ok}`);

  const soort = (await db.execute<{ onderwerp: string; soort: string; n: number }>(sql`
    SELECT onderwerp, soort, count(*)::int n FROM compliance.ai_misleiding WHERE versie = ${versie} AND record IN (${inRun}) GROUP BY 1, 2 ORDER BY 3 DESC`)).rows;
  console.log("Per soort (aantoonbaar onjuist / nog controleren):");
  const perOnderwerp = new Map<string, { a: number; c: number }>();
  for (const r of soort) { const x = perOnderwerp.get(r.onderwerp) ?? { a: 0, c: 0 }; if (r.soort === "aantoonbaar_onjuist") x.a += r.n; else x.c += r.n; perOnderwerp.set(r.onderwerp, x); }
  for (const [o, x] of perOnderwerp) console.log(`  ${o.padEnd(22)} ${String(x.a).padStart(4)} / ${String(x.c).padStart(4)}`);
  const herst = (await db.execute<{ hersteld: string | null; n: number; moment: number }>(sql`
    SELECT hersteld, count(*)::int n, count(herstel)::int moment FROM compliance.ai_misleiding WHERE versie = ${versie} AND record IN (${inRun}) GROUP BY 1 ORDER BY 1`)).rows;
  console.log(`Hersteld vóór akkoord: ${herst.map((r) => `${r.hersteld ?? "leeg"} ${r.n}`).join(" · ")}`);
  for (const r of herst) {
    if (r.hersteld === null) letop.push(`${r.n} bevindingen zonder 'hersteld' onder ${versie}`);
    if (r.hersteld === "ja" && r.moment !== r.n) letop.push(`${r.n - r.moment} keer hersteld = ja zonder moment`);
  }
  const ook = (await db.execute<{ code: string; n: number }>(sql`
    SELECT x AS code, count(*)::int n FROM compliance.ai_misleiding, jsonb_array_elements_text(ook_regelpunten) x
    WHERE versie = ${versie} AND record IN (${inRun}) GROUP BY 1 ORDER BY 2 DESC`)).rows;
  console.log(`Valt ook onder: ${ook.length ? ook.map((r) => `${r.code} ${r.n}`).join(" · ") : "geen"}`);

  const lev = (await db.execute<{ oordeel: string; n: number }>(sql`
    SELECT oordeel, count(*)::int n FROM compliance.ai_leveranciers_noemen WHERE versie = ${versie} AND record IN (${inRun}) GROUP BY 1 ORDER BY 1`)).rows;
  const levTot = lev.reduce((s, r) => s + r.n, 0);
  console.log(`\nLeveranciers noemen (IN VALIDATIE): ${lev.map((r) => `${r.oordeel} ${r.n} (${Math.round((100 * r.n) / Math.max(1, levTot))}%)`).join(" · ")}`);
  if (levTot !== d.n) letop.push(`leveranciersoordelen ${levTot} ≠ doorzocht ${d.n}`);
  const per = (await db.execute<{ claim: string; uitkomst: string; leverancier: string | null; n: number }>(sql`
    SELECT u->>'claim' claim, u->>'uitkomst' uitkomst, u->>'leverancier' leverancier, count(*)::int n
    FROM compliance.ai_leveranciers_noemen, jsonb_array_elements(uitspraken) u
    WHERE versie = ${versie} AND record IN (${inRun}) GROUP BY 1, 2, 3 ORDER BY 4 DESC`)).rows;
  console.log("Uitspraken per soort en uitkomst:");
  for (const r of per) console.log(`  ${(r.claim + (r.leverancier ? ` (${r.leverancier})` : "")).padEnd(48)} ${r.uitkomst.padEnd(12)} ${r.n}`);
  const redenen = (await db.execute<{ reden: string; n: number }>(sql`
    SELECT u->>'reden' reden, count(*)::int n FROM compliance.ai_leveranciers_noemen, jsonb_array_elements(uitspraken) u
    WHERE versie = ${versie} AND record IN (${inRun}) AND u->>'uitkomst' = 'onduidelijk' GROUP BY 1 ORDER BY 2 DESC LIMIT 8`)).rows;
  if (redenen.length) console.log(`Waarom onduidelijk: ${redenen.map((r) => `${r.reden} (${r.n})`).join(" · ")}`);

  console.log(letop.length ? `\n[LET OP]\n${letop.map((l) => `  - ${l}`).join("\n")}` : "\n✓ Geen afwijkingen in de tellingen.");

  if (VALIDEER) {
    const segsVan = async (r: number): Promise<Seg[]> =>
      (await db.execute<{ segments: Seg[] }>(sql`SELECT segments FROM compliance.transcript WHERE record = ${r} LIMIT 1`)).rows[0]?.segments ?? [];
    const fouten = (await db.execute<{ record: string; u: { claim: string; leverancier: string | null; reden: string; quote: string; segment: number; sec: number } }>(sql`
      SELECT l.record::text, u FROM compliance.ai_leveranciers_noemen l, jsonb_array_elements(l.uitspraken) u
      WHERE l.versie = ${versie} AND l.record IN (${inRun}) AND u->>'uitkomst' = 'fout' ORDER BY l.record`)).rows;
    console.log(`\n══ VALIDATIE: elke "fout" (${fouten.length}) ══ per regel: terecht / onterecht / twijfel`);
    let nr = 0;
    for (const f of fouten) {
      const segs = await segsVan(Number(f.record));
      console.log(`\n[${++nr}] #${f.record} · ${f.u.claim}${f.u.leverancier ? ` (${f.u.leverancier})` : ""} · ${f.u.reden} · ${mmss(f.u.sec)}`);
      for (let j = Math.max(0, f.u.segment - 2); j <= Math.min(segs.length - 1, f.u.segment + 2); j++) {
        console.log(`  ${j === f.u.segment ? "→" : " "} ${segs[j]!.speaker.padEnd(8)} ${segs[j]!.text}`);
      }
    }
    const goed = (await db.execute<{ record: string }>(sql`
      SELECT record::text FROM compliance.ai_leveranciers_noemen WHERE versie = ${versie} AND record IN (${inRun}) AND oordeel = 'goed'
      ORDER BY md5(record::text) LIMIT ${N_GOED}`)).rows.map((r) => Number(r.record));
    console.log(`\n══ VALIDATIE: steekproef "goed" (${goed.length}) ══ alle adviseursregels met een leveranciersnaam of een algemene claim; zoek wat gemist is`);
    for (const r of goed) {
      const segs = await segsVan(r);
      const regels = segs.map((s, j) => ({ s, j })).filter(({ s }) => s.speaker !== "KLANT" && (isAlgemeneClaim(s.text) || bevatToegestaneNaam(s.text) || /\b(essent|vattenfal|nuon|energie ?direct|oxxio|vandebron|zonneplan|innova|mega|delta|frank|tibber|budget|leverancier)/i.test(s.text)));
      console.log(`\n#${r} · ${regels.length} regels`);
      for (const { s, j } of regels.slice(0, 15)) console.log(`  [${j}] ${mmss(s.sec)} ${s.text}`);
      if (regels.length > 15) console.log(`  … nog ${regels.length - 15}`);
    }
  }
  process.exit(0);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
