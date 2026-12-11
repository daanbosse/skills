// Neemt eerdere handscores over voor een nieuwe selectiemap (skill /leads-bradley, sinds 11-12-2026). EUR 0, geen database.
// Gebruik: node scores-overnemen.mjs <doelmap> <bronmap nieuwste> [<oudere bronmap> ...]
// Leest per bronmap scores.tsv + aanpassingen.tsv (tweede lezing), samen.tsv, alle-scores.tsv en scores-def.tsv.
// De eerste bron waarin een record staat, wint. Een record met "eruit" of in eruit*.tsv wordt X (eerder afgevallen).
// Schrijft <doelmap>/scores.tsv (alleen overgenomen kandidaten), <doelmap>/ongelezen.txt (nog te lezen) en vult
// <doelmap>/tweede-lezing.txt aan met wat in de bron al een tweede lezing had. Lees daarna de kaarten van
// ongelezen.txt en voeg hun scores toe aan scores.tsv. Lege productkolom: het AI-product uit kandidaten.tsv, met "(AI)".
import fs from "node:fs";
const [doel, ...bronnen] = process.argv.slice(2);
if (!doel || !bronnen.length) throw new Error("gebruik: node scores-overnemen.mjs <doelmap> <bronmap> [...]");
const lees = (p) => (fs.existsSync(p) ? fs.readFileSync(p, "utf8").split(/\r?\n/).filter((l) => l.trim()) : []);
const tsv = (p) => { const [h, ...rs] = lees(p); if (!h) return []; const k = h.split("\t").map((x) => x.trim().toLowerCase()); return rs.map((r) => Object.fromEntries(r.split("\t").map((v, i) => [k[i], (v ?? "").trim()]))); };
const kand = tsv(`${doel}/kandidaten.tsv`);
if (!kand.length) throw new Error(`${doel}/kandidaten.tsv ontbreekt of is leeg: eerst de kandidatenstap draaien`);
const gevonden = new Map();
const eruit = new Map();
const tweede = new Set(lees(`${doel}/tweede-lezing.txt`).map((x) => x.trim()));
for (const b of bronnen) {
  const naam = b.split(/[\\/]/).pop();
  const m = new Map();
  for (const f of ["scores-def.tsv", "alle-scores.tsv", "samen.tsv", "scores.tsv"]) for (const r of tsv(`${b}/${f}`)) if (/^\d+$/.test(r.record) && r.score !== "" && !Number.isNaN(Number(r.score.replace(",", ".")))) m.set(r.record, { ...r, bron: naam });
  for (const a of tsv(`${b}/aanpassingen.tsv`)) { const o = m.get(a.record); if (o) Object.assign(o, { score: a.score, vlag: a.vlag || o.vlag, reden: `${o.reden} || 2e lezing: ${a.reden}` }); }
  for (const r of tsv(`${b}/samen.tsv`)) if (r.eruit && !eruit.has(r.record)) eruit.set(r.record, `${naam}: ${r.eruit}`);
  for (const f of fs.existsSync(b) ? fs.readdirSync(b).filter((x) => /^eruit.*\.tsv$/.test(x)) : []) for (const l of lees(`${b}/${f}`)) { const [rec, ...rest] = l.split("\t"); if (/^\d+$/.test(rec) && !eruit.has(rec)) eruit.set(rec, `${naam}: ${rest.join(" ").slice(0, 80)}`); }
  for (const r of lees(`${b}/tweede-lezing.txt`)) if (m.has(r.trim())) m.get(r.trim()).tweede = true;
  for (const [rec, r] of m) if (!gevonden.has(rec)) gevonden.set(rec, r);
}
const uit = ["record\tscore\tvlag\tsoort\tproduct\treden"];
const ongelezen = [];
const extraTweede = [];
for (const k of kand) {
  const r = gevonden.get(k.record);
  if (!r) { ongelezen.push(k.record); continue; }
  const product = r.product || (k.product ? `${k.product} (AI)` : "");
  const vlag = eruit.has(k.record) ? "X" : r.vlag || "-";
  const reden = `[${r.bron}] ${eruit.has(k.record) ? `eerder afgevallen (${eruit.get(k.record)}) || ` : ""}${(r.reden ?? "").replace(/\t/g, " ")}`;
  uit.push([k.record, r.score.replace(",", "."), vlag, r.soort || "-", product, reden].join("\t"));
  if (r.tweede && !tweede.has(k.record)) extraTweede.push(k.record);
}
fs.writeFileSync(`${doel}/scores.tsv`, uit.join("\n") + "\n", "utf8");
fs.writeFileSync(`${doel}/ongelezen.txt`, ongelezen.join("\n") + (ongelezen.length ? "\n" : ""), "utf8");
if (extraTweede.length) fs.appendFileSync(`${doel}/tweede-lezing.txt`, extraTweede.join("\n") + "\n", "utf8");
console.log(`kandidaten ${kand.length}: overgenomen ${uit.length - 1} (waarvan eerder afgevallen ${kand.filter((k) => gevonden.has(k.record) && eruit.has(k.record)).length}, tweede lezing al gedaan ${extraTweede.length}), nog te lezen ${ongelezen.length} -> ${doel}/ongelezen.txt`);
