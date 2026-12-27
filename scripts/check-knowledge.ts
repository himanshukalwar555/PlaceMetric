/**
 * npm run knowledge:check: checks the files in /knowledge, and that every link still works.
 *
 *   npm run knowledge:check                 one request per link; looks only at the status and the final address
 *   npm run knowledge:check -- --offline    the files only, as the tests do
 *   npm run knowledge:check -- --review     also writes everything to .data/knowledge-review.md, for reading
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { loadKnowledge, type Knowledge } from "../src/lib/knowledge/load";

type Link = { id: string; url: string };

/** Some sites refuse scripts (401, 403, 429) although the page is there: a person has to look at those. */
async function checkLink({ url }: Link): Promise<{ status: "PASS" | "WARN" | "FAIL"; note: string }> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; link-check)", "accept-language": "en" }, signal: AbortSignal.timeout(15_000) });
      await res.body?.cancel();
      const moved = res.redirected && res.url.replace(/\/$/, "") !== url.replace(/\/$/, "") ? `, now at ${res.url}` : "";
      if (res.ok) return { status: moved ? "WARN" : "PASS", note: `${res.status}${moved}` };
      return { status: [401, 403, 429].includes(res.status) ? "WARN" : "FAIL", note: `${res.status}${res.status === 404 ? "" : ", open it by hand"}${moved}` };
    } catch (err) {
      if (attempt === 2) return { status: "FAIL", note: `no answer (${(err as { cause?: { code?: string } }).cause?.code ?? (err as Error).name})` };
    }
  }
}

const groupOf = ({ roles }: Knowledge["questions"][number]) => (roles === "all" ? "every role (behavioural)" : roles.length > 1 ? "computer science basics, for several roles" : roles[0]!);

function review({ guides, resources, questions }: Knowledge) {
  const list = (items: string[]) => items.map((x) => `- ${x}`).join("\n");
  return [
    "# Knowledge base",
    ...guides.map((g) => `# Guide: ${g.role}\n\n${g.sections.map((s) => `## ${s.title}\n\n${s.text}`).join("\n\n")}`),
    `# Resources (${resources.length})`,
    ...resources.map((r) => `**[${r.title}](${r.url})** by ${r.by}  \n${r.kind}, ${r.cost === "part" ? "partly free" : r.cost}, ${r.level}, ${r.skills.join(", ")}  \n${r.summary}`),
    ...[...new Set(questions.map(groupOf))].map((group) => {
      const own = questions.filter((q) => groupOf(q) === group);
      return `# Questions: ${group} (${own.length})\n\n${own.map((q, i) => `### ${i + 1}. ${q.question}\n\n${q.mode.replace("_", " ")}, ${q.level}, ${q.skills.join(", ")}${q.roles !== "all" && q.roles.length > 1 ? `  \nFor: ${q.roles.join(", ")}` : ""}\n\n**A strong answer**\n${list(q.strong)}\n\n**Common mistakes**\n${list(q.mistakes)}\n\n**Follow-up:** ${q.followUp}`).join("\n\n")}`;
    }),
  ].join("\n\n");
}

async function main() {
  const args = process.argv.slice(2);
  const { knowledge, problems } = loadKnowledge();
  const { resources, questions, guides } = knowledge;
  console.log(`${resources.length} resources, ${questions.length} questions, ${guides.length} role guides`);
  for (const p of problems) console.log(`FAIL  ${p}`);
  if (args.includes("--review")) {
    mkdirSync(".data", { recursive: true });
    writeFileSync(".data/knowledge-review.md", `${review(knowledge)}\n`);
    console.log("Written to .data/knowledge-review.md");
  }
  let failed = problems.length;
  if (!args.includes("--offline")) {
    const queue: Link[] = [...resources];
    const worker = async () => {
      for (let link = queue.shift(); link; link = queue.shift()) {
        const { status, note } = await checkLink(link);
        if (status === "FAIL") failed++;
        if (status !== "PASS") console.log(`${status}  ${link.id}: ${link.url}: ${note}`);
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    console.log(`${resources.length} links checked.`);
  }
  console.log(failed ? `${failed} failed.` : "All fine.");
  process.exitCode = failed ? 1 : 0;
}

void main();
