/**
 * npm run search:eval: how often the search of the knowledge base finds the right answers of search-eval-inputs.ts, by
 * keyword, by vector and with both. About half a minute.
 *
 * Reads DATABASE_URL_DIRECT in a read-only session, so the tables must hold the present files (npm run knowledge:sync),
 * and embeds 100 short invented queries. Writes to .data/search-eval. With --check, as in CI, it fails when the hybrid
 * search finds clearly less than evals/baselines.json says.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { searchKeywords, searchKnowledge, searchVectors } from "../src/lib/knowledge/search";
import baselines from "../evals/baselines.json";
import { addToRunReport } from "./eval-checks";
import { EVAL_QUERIES, type EvalQuery } from "./search-eval-inputs";
import { mean, percent, recall, reciprocal, stop, table, withSearch } from "./search-metrics";

const WAYS = ["keyword", "vector", "hybrid"] as const;
type Way = (typeof WAYS)[number];
type Row = EvalQuery & { found: Record<Way, string[]> };

function report(rows: Row[]) {
  const groups = [...new Set(rows.map((r) => r.group))];
  const score = (way: Way, list: Row[]) => mean(list.map((r) => recall(r.found[way], r, 5)));
  const against = (other: Way) => {
    const diff = rows.map((r) => recall(r.found.hybrid, r, 5) - recall(r.found[other], r, 5));
    return `Hybrid against ${other}, recall@5: better for ${diff.filter((d) => d > 0).length} queries, worse for ${diff.filter((d) => d < 0).length}, the same for ${diff.filter((d) => d === 0).length}`;
  };
  return [
    table(WAYS.map((way) => ({ search: way, "recall@5": percent(score(way, rows)), "recall@1": percent(mean(rows.map((r) => recall(r.found[way], r, 1)))), "MRR@5": mean(rows.map((r) => reciprocal(r.found[way], r))).toFixed(3), "nothing right in 5": rows.filter((r) => !reciprocal(r.found[way], r)).length }))),
    table(groups.map((g) => {
      const list = rows.filter((r) => r.group === g);
      return { "recall@5 for": `${g} (${list.length})`, ...Object.fromEntries(WAYS.map((way) => [way, percent(score(way, list))])) };
    })),
    `${against("keyword")}\n${against("vector")}`,
    `Not all found in the first 5 by hybrid\n${rows.filter((r) => recall(r.found.hybrid, r, 5) < 1).map((r) => `- "${r.query}": missing ${r.relevant.filter((id) => !r.found.hybrid.slice(0, 5).includes(id)).join(", ")}; found ${r.found.hybrid.slice(0, 5).join(", ")} (keyword ${percent(recall(r.found.keyword, r, 5))}, vector ${percent(recall(r.found.vector, r, 5))})`).join("\n")}`,
  ].join("\n\n");
}

/** Two queries of 100. The vectors come from a service, and its answers may move a little. */
const MARGIN = 0.02;

async function main() {
  await withSearch(async ({ db, embedder, model, chunks, each }) => {
    const ids = (hits: { id: string }[]) => hits.map((h) => h.id);
    const rows: Row[] = await each(EVAL_QUERIES, async (q, vector) => ({
      ...q,
      found: {
        keyword: ids(await searchKeywords(db, q)),
        vector: ids(await searchVectors(db, vector, model, q)),
        // The function that the app calls, with the same vector.
        hybrid: ids((await searchKnowledge(db, { ...embedder, query: async () => vector }, q)).hits),
      },
    }));
    const text = `${EVAL_QUERIES.length} queries on ${chunks} texts, ${model}\n\n${report(rows)}`;
    console.log(text);
    const out = join(".data", "search-eval");
    mkdirSync(out, { recursive: true });
    const file = join(out, `results-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.md`);
    writeFileSync(file, `${text}\n`);
    console.log(`\nWritten to ${file}`);
    await addToRunReport(`### Search of the knowledge base\n\n${text}`);
    const hybrid = mean(rows.map((r) => recall(r.found.hybrid, r, 5)));
    if (process.argv.includes("--check") && hybrid < baselines.hybridRecallAt5 - MARGIN) {
      throw new Error(`The hybrid search has a recall@5 of ${percent(hybrid)}, and its baseline is ${percent(baselines.hybridRecallAt5)}.`);
    }
  });
}

main().then(() => process.exit(0), stop);
