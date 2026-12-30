/**
 * npm run search:tune: chooses the weights of the hybrid search on TUNING_QUERIES of search-tuning-inputs.ts, whose
 * header has the rule. `-- --final <weight> <k>` tries one setting against the present one on the searches that were held
 * back and on the 100 of search-eval-inputs.ts: only for the setting that was chosen, and only once.
 *
 * Read-only on Neon, and about a minute.
 */
import { fuse, RRF_K, searchKeywords, searchVectors, VECTOR_WEIGHT } from "../src/lib/knowledge/search";
import { EVAL_QUERIES, type EvalQuery } from "./search-eval-inputs";
import { mean, percent, recall, reciprocal, stop, table, withSearch } from "./search-metrics";
import { HELD_BACK_QUERIES, OWNER_QUERIES, TUNING_QUERIES } from "./search-tuning-inputs";

type Setting = { weight: number; k: number };
type Row = EvalQuery & { keywords: { id: string }[]; vectors: { id: string; distance: number }[] };

const PRESENT: Setting = { weight: VECTOR_WEIGHT, k: RRF_K };
const WEIGHTS = [0.5, 1, 1.5, 2, 3, 5];
const KS = [60, 20, 5];

const answered = (rows: Row[]) => rows.filter((r) => r.relevant.length);
const foundBy = (row: Row, setting: Setting) => fuse<{ id: string }>(row.vectors, row.keywords, setting).slice(0, 5).map((h) => h.id);
const score = (rows: Row[], found: (row: Row) => string[]) => ({
  "recall@5": percent(mean(answered(rows).map((r) => recall(found(r), r, 5)))),
  "recall@1": percent(mean(answered(rows).map((r) => recall(found(r), r, 1)))),
  "MRR@5": mean(answered(rows).map((r) => reciprocal(found(r), r))).toFixed(3),
  "nothing right in 5": answered(rows).filter((r) => !reciprocal(found(r), r)).length,
});
const alone = (rows: Row[]) => [
  { search: "keyword alone", ...score(rows, (r) => r.keywords.map((h) => h.id)) },
  { search: "vector alone", ...score(rows, (r) => r.vectors.map((h) => h.id)) },
];

/** The distance of the nearest text, for searches with an answer and for those without one. */
function nearest(rows: Row[]) {
  const sorted = (list: Row[]) => list.map((r) => r.vectors[0]!.distance).sort((a, b) => a - b).map((d) => d.toFixed(2)).join(" ");
  return `Distance of the nearest text\nwith an answer: ${sorted(answered(rows))}\nwithout one:    ${sorted(rows.filter((r) => !r.relevant.length))}`;
}

async function main() {
  const at = process.argv.indexOf("--final");
  const chosen = at < 0 ? null : { weight: Number(process.argv[at + 1]), k: Number(process.argv[at + 2]) };
  if (chosen && !(chosen.weight > 0 && chosen.k > 0)) throw new Error("Use --final <weight> <k>");

  await withSearch(async ({ db, model, each }) => {
    const run = (queries: EvalQuery[]) => each(queries, async (q, vector): Promise<Row> => ({ ...q, keywords: await searchKeywords(db, q), vectors: await searchVectors(db, vector, model, q) }));
    if (!chosen) {
      const rows = await run(TUNING_QUERIES);
      const settings = KS.flatMap((k) => WEIGHTS.map((weight) => ({ weight, k })));
      console.log(`${answered(rows).length} searches with an answer\n\n${table([...alone(rows), ...settings.map((s) => ({ search: `weight ${s.weight}, k ${s.k}`, ...score(rows, (r) => foundBy(r, s)) }))])}\n\n${nearest(rows)}`);
      return;
    }
    const heldBack = await run(HELD_BACK_QUERIES);
    const owner = await run(OWNER_QUERIES);
    const old = await run(EVAL_QUERIES);
    for (const [name, rows] of [["Held back, all", [...heldBack, ...owner]], ["Held back, by the owner", owner], ["Held back, the others", heldBack], ["The 100 old ones", old]] as const) {
      const compared = answered([...rows]).map((r) => ({ r, before: recall(foundBy(r, PRESENT), r, 5), after: recall(foundBy(r, chosen), r, 5) }));
      const changed = compared.filter((c) => c.before !== c.after);
      console.log(`## ${name} (${compared.length})\n\n${table([...alone([...rows]), { search: "present", ...score([...rows], (r) => foundBy(r, PRESENT)) }, { search: `weight ${chosen.weight}, k ${chosen.k}`, ...score([...rows], (r) => foundBy(r, chosen)) }])}\n${changed.map((c) => `- ${c.after > c.before ? "better" : "worse"}: "${c.r.query}" ${percent(c.before)} to ${percent(c.after)}`).join("\n")}\n`);
    }
    console.log(nearest([...heldBack, ...owner]));
    console.log(`\nNothing right in the first 5 with the new setting:\n${answered([...heldBack, ...owner]).filter((r) => !reciprocal(foundBy(r, chosen), r)).map((r) => `- ${r.query}: ${foundBy(r, chosen).join(", ")}`).join("\n")}`);
  });
}

main().then(() => process.exit(0), stop);
