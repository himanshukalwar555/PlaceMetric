import { expect, it } from "vitest";
import { loadKnowledge } from "@/lib/knowledge/load";
import { toRows } from "@/lib/knowledge/sync";
import { EVAL_QUERIES } from "../scripts/search-eval-inputs";
import { OWNER_QUERIES } from "../scripts/search-tuning-inputs";

it("the labelled searches have answers that exist and that their filters let through", () => {
  const { items, chunks } = toRows(loadKnowledge().knowledge);
  const kindOf = new Map(items.map((i) => [i.id, i.kind]));
  const all = [...EVAL_QUERIES, ...OWNER_QUERIES];
  expect([EVAL_QUERIES.length, OWNER_QUERIES.length]).toEqual([100, 30]);
  expect(EVAL_QUERIES.every((q) => q.relevant.length)).toBe(true);
  expect(new Set(all.map((q) => q.query)).size).toBe(all.length);
  for (const { query, relevant, kinds, role } of all) {
    expect(new Set(relevant).size, query).toBe(relevant.length);
    for (const id of relevant) {
      const chunk = chunks.find((c) => c.id === id);
      expect(chunk, `${query}: ${id}`).toBeDefined();
      if (kinds) expect(kinds, `${query}: ${id}`).toContain(kindOf.get(chunk!.itemId));
      if (role && chunk!.roles) expect(chunk!.roles, `${query}: ${id}`).toContain(role);
    }
  }
});
