/* eslint-disable no-console -- CLI: alleen tellingen en record-ID's, geen transcript-inhoud of PII */
/**
 * NAMETING na een compliance-batch (skill `compliance-run`). Read-only, EUR 0.
 *
 * Bron: skills/compliance-run/scripts/. Kopiëren naar wecall-app/scripts/ en vanuit de app-map draaien:
 *   npx tsx --tsconfig scripts/tsconfig.json scripts/_q-compliance-nameting.ts <ai_run_id>
 *
 * Controleert of alles uit de run in compliance.ai_evaluation staat op het regelboek van de run, met
 * VERWACHT_CRITERIA criteriumscores per gesprek, en geeft de cijfers voor het RUNS.md-blok.
 *
 * ALARMBEL (05-11-2026, na run 134): per criterium de verdeling van deze run (Correct, Incorrect, NvT, mens
 * nakijken = NvT + review) naast de vorige 3 weken (gespreksdatum vóór de eerste dag van de run, laatste oordeel
 * per record, elke regelboekversie). [LET OP] bij:
 *   - Correct 0 terwijl 20 of meer gesprekken beoordeeld zijn (C + I);
 *   - Incorrect boven 90% van de beoordeelde, bij 20 of meer, als dat de vorige 3 weken onder 80% lag of er geen
 *     vergelijking is (2.2 staat normaal al op 91 tot 94%; zonder deze uitzondering ging de bel elke week);
 *   - Incorrect of NvT (inclusief mens nakijken) meer dan 30 procentpunt verschoven, bij 20 of meer aan beide kanten.
 * In run 134 stond 3.21 op 112 van 113 Incorrect door een rekenfout (btw); dat had hier gestaan.
 * Bij een [LET OP] eerst uitzoeken, dan pas cijfers of berichten naar het team (skill, stap 9).
 */
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { RULEBOOK_VERSION, VERWACHT_CRITERIA } from "@/lib/compliance/compliance-scorer";

async function main() {
  const id = Number(process.argv[2]);
  if (!Number.isFinite(id) || id <= 0) throw new Error("geef het ai_run-id mee");
  await db.execute(sql`SET statement_timeout = '300s'`);
  const run = (await db.execute<{
    status: string | null; phase: string | null; n_items: number; n_ok: number | null; n_failed: number | null;
    cost_eur: string | null; gestart: string; klaar: string | null; duur_min: number | null; records: unknown; started_at: string;
    rulebook: string | null;
  }>(sql`
    SELECT status, phase, n_items, n_ok, n_failed, cost_eur::text, config->>'rulebook' AS rulebook,
      to_char(started_at AT TIME ZONE 'Europe/Amsterdam','DD-MM HH24:MI') AS gestart,
      to_char(finished_at AT TIME ZONE 'Europe/Amsterdam','DD-MM HH24:MI') AS klaar,
      round(duration_sec / 60.0)::int AS duur_min, config->'records' AS records, started_at::text AS started_at
    FROM app.ai_run WHERE id = ${id} AND kind = 'compliance'`)).rows[0];
  if (!run) throw new Error(`ai_run ${id} bestaat niet of is geen compliance-run`);
  const recs = Array.isArray(run.records) ? (run.records as unknown[]).map(Number).filter(Number.isFinite) : [];
  // Het regelboek van de run zelf (config.rulebook), zodat de nameting ook op een oudere run klopt.
  const versie = run.rulebook ?? RULEBOOK_VERSION;
  const kosten = run.cost_eur ? Number(run.cost_eur) : null;
  console.log(`\nai_run ${id} · ${run.status} (${run.phase ?? "-"}) · ${run.gestart} → ${run.klaar ?? "NIET AFGEROND"}` +
    (run.duur_min != null ? ` (${run.duur_min} min)` : "") +
    ` · ${run.n_ok ?? 0}/${run.n_items} ok, ${run.n_failed ?? 0} fout · EUR ${kosten?.toFixed(2) ?? "?"}` +
    (kosten && run.n_ok ? ` = EUR ${(kosten / run.n_ok).toFixed(3)}/gesprek` : ""));
  if (!recs.length) { console.log("  geen recordlijst in config; nameting per record niet mogelijk"); process.exit(0); }
  const lijst = sql.join(recs.map((r) => sql`${r}`), sql`, `);

  const ev = (await db.execute<{
    record: number; call_date: string | null; supplier: string | null; advisor: string | null;
    verdict: string | null; ernstig: boolean | null; n_crit: number; vers: boolean;
  }>(sql`
    SELECT ae.record::int AS record, ae.call_date::date::text AS call_date, ae.supplier, ae.advisor,
      ae.ai_gesprek_verdict AS verdict, ae.ai_ernstige_fout AS ernstig,
      (SELECT count(*)::int FROM compliance.ai_criterion_score cs WHERE cs.ai_evaluation_id = ae.id) AS n_crit,
      ae.created_at >= ${run.started_at}::timestamptz AS vers
    FROM compliance.ai_evaluation ae
    WHERE ae.source = 'ai_claude_v1' AND ae.rulebook_version = ${versie} AND ae.record IN (${lijst})`)).rows;

  const metOordeel = new Set(ev.map((e) => Number(e.record)));
  const ontbreekt = recs.filter((r) => !metOordeel.has(r));
  const crit = ev.reduce((s, e) => s + Number(e.n_crit), 0);
  const nietVolledig = ev.filter((e) => Number(e.n_crit) !== VERWACHT_CRITERIA);
  const tel = <K extends string>(f: (e: (typeof ev)[number]) => K) => {
    const m = new Map<K, number>();
    for (const e of ev) m.set(f(e), (m.get(f(e)) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" · ");
  };
  const ernstig = ev.filter((e) => e.ernstig).length;

  console.log(`\n  in ai_evaluation op ${versie}: ${ev.length} van ${recs.length} records` +
    (ontbreekt.length ? `  [STUK: ${ontbreekt.length} ontbreken: ${ontbreekt.slice(0, 15).map((r) => `#${r}`).join(" ")}]` : "  [OK]"));
  console.log(`  waarvan in deze run geschreven: ${ev.filter((e) => e.vers).length}`);
  console.log(`  criteriumscores: ${crit} (verwacht ${ev.length} x ${VERWACHT_CRITERIA} = ${ev.length * VERWACHT_CRITERIA})` +
    (nietVolledig.length ? `  [LET OP: ${nietVolledig.length} gesprekken niet ${VERWACHT_CRITERIA}]` : "  [OK]"));
  console.log(`  per gespreksdag: ${tel((e) => (e.call_date ?? "leeg") as string)}`);
  console.log(`  leverancier: ${tel((e) => (e.supplier ?? "LEEG") as string)}`);
  console.log(`  zonder adviseur: ${ev.filter((e) => !e.advisor).length}`);
  console.log(`  gespreksoordeel AI: ${tel((e) => (e.verdict ?? "leeg") as string)}`);
  console.log(`  ernstige fout: ${ernstig} van ${ev.length} (${ev.length ? Math.round((100 * ernstig) / ev.length) : 0}%)`);
  if (versie !== RULEBOOK_VERSION) console.log(`  (let op: deze run is van ${versie}, de code staat op ${RULEBOOK_VERSION}; het verwachte aantal criteria geldt voor ${RULEBOOK_VERSION})`);

  await alarmbel(lijst, versie, ev.map((e) => e.call_date).filter((d): d is string => Boolean(d)).sort()[0] ?? null);
  process.exit(0);
}

type Verdeling = { n: number; c: number; i: number; nvt: number; mn: number };

/** Per criterium deze run naast de vorige 3 weken, met [LET OP] bij een verdeling die op een fout wijst. */
async function alarmbel(lijst: ReturnType<typeof sql.join>, versie: string, eersteDag: string | null) {
  if (!eersteDag) { console.log("\n  alarmbel: geen gespreksdatum in de run, niet te vergelijken"); return; }
  const rijen = (await db.execute<{ deel: string; code: string; n: number; c: number; i: number; nvt: number; mn: number }>(sql`
    WITH run AS (
      SELECT ae.id FROM compliance.ai_evaluation ae
      WHERE ae.source = 'ai_claude_v1' AND ae.rulebook_version = ${versie} AND ae.record IN (${lijst})
    ), basis AS (
      SELECT DISTINCT ON (ae.record) ae.id FROM compliance.ai_evaluation ae
      WHERE ae.source = 'ai_claude_v1' AND ae.record NOT IN (${lijst})
        AND ae.call_date::date >= ${eersteDag}::date - 21 AND ae.call_date::date < ${eersteDag}::date
      ORDER BY ae.record, ae.created_at DESC
    ), alle AS (
      SELECT 'run' AS deel, cs.* FROM compliance.ai_criterion_score cs JOIN run ON run.id = cs.ai_evaluation_id
      UNION ALL
      SELECT 'basis' AS deel, cs.* FROM compliance.ai_criterion_score cs JOIN basis ON basis.id = cs.ai_evaluation_id
    )
    SELECT deel, code, count(*)::int AS n,
      count(*) FILTER (WHERE verdict = 'Correct')::int AS c,
      count(*) FILTER (WHERE verdict = 'Incorrect')::int AS i,
      count(*) FILTER (WHERE verdict = 'NietVanToepassing' AND NOT needs_human_review)::int AS nvt,
      count(*) FILTER (WHERE verdict = 'NietVanToepassing' AND needs_human_review)::int AS mn
    FROM alle GROUP BY deel, code`)).rows;
  const per = new Map<string, { run?: Verdeling; basis?: Verdeling }>();
  for (const r of rijen) {
    const v = per.get(r.code) ?? {};
    v[r.deel as "run" | "basis"] = { n: Number(r.n), c: Number(r.c), i: Number(r.i), nvt: Number(r.nvt), mn: Number(r.mn) };
    per.set(r.code, v);
  }
  const pct = (x: number, n: number) => (n ? Math.round((100 * x) / n) : 0);
  const fmt = (v?: Verdeling) => v ? `n ${String(v.n).padStart(4)} · C ${String(pct(v.c, v.n)).padStart(3)}% I ${String(pct(v.i, v.n)).padStart(3)}% NvT ${String(pct(v.nvt, v.n)).padStart(3)}% MN ${String(pct(v.mn, v.n)).padStart(3)}%` : "geen oordelen".padEnd(43);
  const codes = [...per.keys()].sort((a, b) => {
    const [a1, a2] = a.split(".").map(Number); const [b1, b2] = b.split(".").map(Number);
    return (a1! - b1!) || (a2! - b2!);
  });
  const van = new Date(`${eersteDag}T00:00:00Z`); van.setUTCDate(van.getUTCDate() - 21);
  console.log(`\n  ALARMBEL per criterium: deze run tegenover de vorige 3 weken (gesprekken ${van.toISOString().slice(0, 10)} t/m de dag vóór ${eersteDag})`);
  const alarm: string[] = [];
  for (const code of codes) {
    const { run, basis } = per.get(code)!;
    const redenen: string[] = [];
    if (run) {
      const beoordeeld = run.c + run.i;
      if (beoordeeld >= 20 && run.c === 0) redenen.push(`Correct 0 van ${beoordeeld} beoordeeld`);
      // Alleen als het nieuw is: 2.2 staat in elke v4.3-week al op 91 tot 94% (gemeten 05-11 over zes runs).
      const basisBeoordeeld = basis ? basis.c + basis.i : 0;
      const basisHoog = basisBeoordeeld >= 20 && basis!.i / basisBeoordeeld >= 0.8;
      if (beoordeeld >= 20 && run.i / beoordeeld > 0.9 && !basisHoog) redenen.push(`Incorrect ${pct(run.i, beoordeeld)}% van de beoordeelde${basisBeoordeeld >= 20 ? ` (vorige 3 wk ${pct(basis!.i, basisBeoordeeld)}%)` : ", geen vergelijking"}`);
      if (basis && run.n >= 20 && basis.n >= 20) {
        const dI = pct(run.i, run.n) - pct(basis.i, basis.n);
        const dN = pct(run.nvt + run.mn, run.n) - pct(basis.nvt + basis.mn, basis.n);
        if (Math.abs(dI) > 30) redenen.push(`Incorrect ${dI > 0 ? "+" : ""}${dI} pp`);
        if (Math.abs(dN) > 30) redenen.push(`NvT ${dN > 0 ? "+" : ""}${dN} pp`);
      }
    }
    if (redenen.length) alarm.push(`${code} (${redenen.join(", ")})`);
    console.log(`  ${code.padEnd(5)} run ${fmt(run)} | vorige 3 wk ${fmt(basis)}${redenen.length ? `  [LET OP: ${redenen.join("; ")}]` : ""}`);
  }
  console.log(alarm.length
    ? `\n  [LET OP] alarmbel bij ${alarm.length} criterium/criteria: ${alarm.join(" · ")}\n  Eerst uitzoeken (citaten, bijlage, code) voordat cijfers of berichten naar het team gaan.`
    : `\n  [OK] alarmbel: geen criterium met een verdeling die op een fout wijst`);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
