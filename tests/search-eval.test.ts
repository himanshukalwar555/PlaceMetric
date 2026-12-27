import { expect, it } from "vitest";
import { loadKnowledge } from "@/lib/knowledge/load";
import { toRows } from "@/lib/knowledge/sync";
import { EVAL_QUERIES } from "../scripts/search-eval-inputs";

it("the 100 labelled searches have answers that exist and that their filters let through", () => {
  const { items, chunks } = toRows(loadKnowledge().knowledge);
  const kindOf = new Map(items.map((i) => [i.id, i.kind]));
  expect(EVAL_QUERIES).toHaveLength(100);
  expect(new Set(EVAL_QUERIES.map((q) => q.query)).size).toBe(100);
  for (const { query, relevant, kinds, role } of EVAL_QUERIES) {
    expect(new Set(relevant).size, query).toBe(relevant.length);
    for (const id of relevant) {
      const chunk = chunks.find((c) => c.id === id);
      expect(chunk, `${query}: ${id}`).toBeDefined();
      if (kinds) expect(kinds, `${query}: ${id}`).toContain(kindOf.get(chunk!.itemId));
      if (role && chunk!.roles) expect(chunk!.roles, `${query}: ${id}`).toContain(role);
    }
  }
});
