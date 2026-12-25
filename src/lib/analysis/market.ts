/**
 * Indicative market data (India, CTC in LPA). Used to ground AI output and in offline mode.
 * Values are deliberately broad ranges; refresh from your own placement data in production.
 */
import { QUIZ_QUESTIONS } from "../ai/schemas";
import { shuffle } from "./quiz";
import type { CareerInsights, ProjectIdea, QuizDraft } from "../ai/schemas";
import { clamp } from "../utils";
import type { Subject } from "./subjects";
import { extractSkills, ROLES, SKILLS } from "./taxonomy";

export const MARKET: Record<string, { demand: CareerInsights["paths"][number]["demand"]; salary: { entry: number; mid: number; senior: number }; outlook: string }> = {
  "Frontend Engineer": { demand: "high", salary: { entry: 5, mid: 14, senior: 30 }, outlook: "Steady demand; teams favour TypeScript, React and performance skills." },
  "Backend Engineer": { demand: "very_high", salary: { entry: 6, mid: 16, senior: 35 }, outlook: "Consistently the largest share of engineering openings." },
  "Full-Stack Engineer": { demand: "very_high", salary: { entry: 5.5, mid: 15, senior: 32 }, outlook: "Startups hire full-stack first; strong for early-career candidates." },
  "Data Scientist": { demand: "high", salary: { entry: 7, mid: 18, senior: 38 }, outlook: "Shifting toward applied ML and GenAI; statistics depth matters." },
  "Data Analyst": { demand: "high", salary: { entry: 4.5, mid: 10, senior: 20 }, outlook: "Broad demand across industries; SQL and BI tools are the entry ticket." },
  "Machine Learning Engineer": { demand: "very_high", salary: { entry: 9, mid: 22, senior: 45 }, outlook: "Fastest-growing path, driven by LLM products and MLOps." },
  "DevOps Engineer": { demand: "high", salary: { entry: 6, mid: 16, senior: 34 }, outlook: "Cloud and platform roles keep growing with Kubernetes adoption." },
  "Product Manager": { demand: "moderate", salary: { entry: 10, mid: 24, senior: 45 }, outlook: "Competitive entry; APM programs and technical background help." },
  "Product Designer": { demand: "moderate", salary: { entry: 5, mid: 14, senior: 28 }, outlook: "Portfolio quality decides offers more than credentials." },
  "Mobile Developer": { demand: "moderate", salary: { entry: 5, mid: 13, senior: 28 }, outlook: "Cross-platform (Flutter, React Native) leads new openings." },
};

export const TRENDING: { name: string; momentum: "rising" | "steady" | "cooling" }[] = [
  { name: "LLMs", momentum: "rising" },
  { name: "TypeScript", momentum: "rising" },
  { name: "Kubernetes", momentum: "rising" },
  { name: "MLOps", momentum: "rising" },
  { name: "Python", momentum: "steady" },
  { name: "SQL", momentum: "steady" },
  { name: "System Design", momentum: "steady" },
  { name: "Angular", momentum: "cooling" },
];

export function careerInsightsHeuristically(resumeText: string, targetRole?: string | null): CareerInsights {
  const have = new Set(extractSkills(resumeText).map((s) => s.name));
  const ranked = ROLES.map((r) => {
    const req = [...r.critical, ...r.important];
    const fit = clamp((req.filter((s) => have.has(s)).length / req.length) * 110 + (targetRole && r.title.toLowerCase().includes(targetRole.toLowerCase().split(" ")[0] ?? "~") ? 10 : 0));
    return { r, fit };
  }).sort((a, b) => b.fit - a.fit);

  const paths = ranked.slice(0, 3).map(({ r, fit }) => {
    const m = MARKET[r.title]!;
    const matched = r.critical.filter((s) => have.has(s));
    return {
      title: r.title,
      fit,
      demand: m.demand,
      salaryRangeLpa: m.salary,
      growthOutlook: m.outlook,
      why: matched.length ? `You already have ${matched.slice(0, 3).join(", ")}, which employers screen for first.` : `Closest match to your current skills; the core skills are learnable in a few months.`,
      nextSkills: [...r.critical, ...r.important].filter((s) => !have.has(s)).slice(0, 4),
    };
  });

  const position = clamp(paths.reduce((a, p) => a + p.fit, 0) / Math.max(1, paths.length));
  return {
    summary: have.size
      ? `Your strongest fit is ${paths[0]!.title} (${paths[0]!.fit}% skill match). ${paths[0]!.nextSkills.length ? `Adding ${paths[0]!.nextSkills.slice(0, 2).join(" and ")} would make you competitive for most openings.` : "You cover the core skills; focus on proof through projects."}`
      : "Upload your resume so we can map your skills to career paths and salary ranges.",
    marketPosition: position,
    paths,
    trendingSkills: TRENDING.map((t) => ({ ...t, haveIt: have.has(t.name) })),
    actions: [
      { title: "Fix your resume's weakest section", detail: "Raise your score before you apply anywhere.", href: "/resume" },
      { title: `Close gaps for ${paths[0]!.title}`, detail: "See exactly which skills you're missing.", href: "/skills" },
      { title: "Prove a skill", detail: "Take an assessment and earn a certificate.", href: "/assessments" },
      { title: "Practise interviews", detail: "Rehearse with an AI interviewer.", href: "/interview" },
    ],
  };
}

// ── Assessment bank (offline mode) ──────────────────────
// `answer` is the index of the right option as written here. arrangeQuiz() gives the options the order people see.
// Length must not give the right option away: over a test it should be the longest, the second longest, the third and the
// shortest about equally often. tests/assessments.test.ts checks this.
type Q = [question: string, options: [string, string, string, string], answer: number, explanation: string];

const BANK: Record<string, Q[]> = {
  JavaScript: [
    ["What does `typeof null` return?", ["'null'", "'object'", "'undefined'", "'number'"], 1, "A long-standing quirk: null is reported as 'object'."],
    ["Which keyword declares a block-scoped variable that can be reassigned?", ["var", "const", "let", "static"], 2, "`let` is block-scoped and reassignable; `const` cannot be reassigned."],
    ["What is the result of `[1, 2, 3].map(n => n * 2)`?", ["[2, 4, 6]", "[1, 2, 3]", "12", "undefined"], 0, "map returns a new array with each element transformed."],
    ["When does a Promise's `.then` callback run?", ["Synchronously", "As a microtask after the current script", "After all timers", "Only on reload"], 1, "Promise callbacks are queued as microtasks."],
    ["What does `===` check that `==` does not?", ["The value only, after converting both to strings", "Type and value without coercion", "Whether both refer to the same object in memory", "Whether both variables were declared with const"], 1, "Strict equality does not coerce types."],
    ["Which method stops an event from reaching parent elements?", ["preventDefault()", "stopPropagation()", "removeEventListener()", "halt()"], 1, "stopPropagation stops bubbling; preventDefault stops the default action."],
    ["What is a closure?", ["An object whose properties can no longer be added, changed or removed", "A function plus the variables in scope where it was created", "A Promise whose callbacks can no longer be called or cancelled", "A module export"], 1, "Closures retain access to their lexical scope."],
    ["What does `Array.prototype.reduce` return?", ["Always an array", "A single accumulated value", "A boolean", "A Promise"], 1, "reduce folds an array into one value of any type."],
  ],
  Python: [
    ["What is the output of `len({1, 1, 2})`?", ["3", "2", "1", "Error"], 1, "Sets drop duplicates, leaving {1, 2}."],
    ["Which of these is immutable?", ["list", "bytearray", "tuple", "set"], 2, "Tuples cannot be changed after creation."],
    ["What does `[x*x for x in range(3)]` produce?", ["[0, 1, 4]", "[0, 1, 4, 9]", "[0, 1, 2]", "9"], 0, "range(3) is 0, 1, 2; squared gives 0, 1, 4."],
    ["What does the `with` statement guarantee?", ["Faster code", "Cleanup via the context manager's __exit__", "Thread safety", "Type checking"], 1, "Context managers run cleanup even if an exception occurs."],
    ["Why is a mutable default argument like `def f(a=[])` risky?", ["It's a syntax error", "The same list is shared across calls", "The list is copied in full every time the function runs", "The argument becomes read-only inside the function"], 1, "Defaults are evaluated once at definition time."],
    ["What does `yield` make a function?", ["Asynchronous", "A generator", "A class method", "A recursive function"], 1, "Functions with yield return generator iterators."],
    ["Which structure gives average O(1) lookups by key?", ["list", "tuple", "dict", "str"], 2, "dicts are hash tables."],
    ["What does `*args` collect?", ["Keyword arguments", "Extra positional arguments as a tuple", "Only integers", "Global variables"], 1, "*args packs extra positional arguments into a tuple."],
  ],
  SQL: [
    ["Which clause filters rows after aggregation?", ["WHERE", "HAVING", "ORDER BY", "LIMIT"], 1, "HAVING filters groups; WHERE filters rows before grouping."],
    ["Which join returns all rows from the left table?", ["INNER JOIN", "LEFT JOIN", "CROSS JOIN", "SELF JOIN"], 1, "LEFT JOIN keeps unmatched left rows with NULLs."],
    ["What does `COUNT(column)` ignore?", ["Duplicates", "NULL values", "Zeros", "Nothing"], 1, "COUNT(col) skips NULLs; COUNT(*) counts all rows."],
    ["What is an index mainly used for?", ["Enforcing the type of each column", "Speeding up lookups", "Restoring data after a crash", "Encrypting stored values"], 1, "Indexes trade write cost and storage for faster reads."],
    ["Which keyword removes duplicate rows from results?", ["DIFFERENT", "DISTINCT", "GROUP", "DEDUPE"], 1, "SELECT DISTINCT removes duplicates."],
    ["What does a PRIMARY KEY guarantee?", ["Fast inserts", "Unique, non-null identity per row", "Rows physically stored in order of insertion", "A reference to a row in another table"], 1, "Primary keys are unique and NOT NULL."],
    ["Which window function numbers rows within a partition?", ["RANK_ALL()", "ROW_NUMBER()", "COUNT()", "NTH()"], 1, "ROW_NUMBER() OVER (PARTITION BY …) numbers rows."],
    ["What does a transaction's 'A' in ACID stand for?", ["Availability", "Atomicity", "Accuracy", "Aggregation"], 1, "Atomicity: all of a transaction applies, or none does."],
  ],
  React: [
    ["What triggers a component to re-render?", ["Any change to a local variable", "A state or prop change", "Only a page reload", "CSS changes"], 1, "React re-renders when state, props or context change."],
    ["Why do list items need a `key`?", ["So CSS can style each of the items separately", "So React can match items between renders", "So search engines can index each of the items", "So items are sorted automatically on the screen"], 1, "Keys give elements stable identity during reconciliation."],
    ["When does `useEffect(fn, [])` run?", ["Every render", "After the first render only", "Before render", "Never"], 1, "An empty dependency array runs the effect once after mount."],
    ["Which hook memoizes a computed value?", ["useRef", "useMemo", "useState", "useId"], 1, "useMemo caches a value until dependencies change."],
    ["What is 'lifting state up'?", ["Copying state into every component that needs it", "Moving state to the closest common parent", "Keeping all state in one global variable per page", "Using refs"], 1, "Shared state lives in the nearest common ancestor."],
    ["What does `useRef` NOT do when its `.current` changes?", ["Persist across renders", "Trigger a re-render", "Hold DOM nodes", "Store mutable values"], 1, "Mutating a ref doesn't re-render."],
    ["What is a controlled input?", ["An input with a ref", "An input whose value is driven by React state", "A disabled input", "An uncontrolled form"], 1, "Controlled inputs read value from state and update via onChange."],
    ["Server Components in React can…", ["Keep state between renders with useState", "Fetch data directly on the server", "Respond to clicks with an onClick handler", "Read the size of the browser window"], 1, "Server Components run on the server and can't use client-only hooks."],
  ],
  "Problem Solving": [
    ["Time complexity of binary search on a sorted array?", ["O(n)", "O(log n)", "O(n log n)", "O(1)"], 1, "Each step halves the search space."],
    ["Which structure is LIFO?", ["Queue", "Stack", "Heap", "Hash table"], 1, "Stacks are last-in, first-out."],
    ["Best average-case complexity of comparison sorts?", ["O(n)", "O(n log n)", "O(n²)", "O(log n)"], 1, "Comparison sorts are bounded below by n log n."],
    ["Which traversal uses a queue?", ["DFS", "BFS", "In-order", "Post-order"], 1, "Breadth-first search explores level by level with a queue."],
    ["A hash map lookup is, on average…", ["O(1)", "O(log n)", "O(n)", "O(n²)"], 0, "Average constant time, worst case O(n) with collisions."],
    ["Dynamic programming relies on…", ["Random choices", "Overlapping subproblems and optimal substructure", "Sorting first", "Recursion only"], 1, "DP reuses solutions to overlapping subproblems."],
    ["Which detects a cycle in a linked list in O(1) space?", ["Hash set of visited nodes", "Fast and slow pointers", "Sorting the nodes by value", "Recursion"], 1, "Floyd's tortoise and hare."],
    ["Space complexity of recursive DFS on a tree of height h?", ["O(1)", "O(h)", "O(n²)", "O(log h)"], 1, "The call stack grows with the depth."],
  ],
  Git: [
    ["Which command creates a new branch and switches to it?", ["git branch --delete", "git switch -c", "git merge", "git fetch"], 1, "`git switch -c name` (or `checkout -b`)."],
    ["What does `git fetch` do?", ["Downloads remote changes and merges them into your branch", "Downloads remote changes without merging", "Deletes local branches that no longer exist on the remote", "Uploads local commits that the remote does not have yet"], 1, "fetch updates remote-tracking branches only."],
    ["How do you undo the last commit but keep the changes staged?", ["git reset --soft HEAD~1", "git reset --hard HEAD~1", "git revert", "git clean"], 0, "--soft moves HEAD and keeps the index."],
    ["What does `git rebase` do?", ["Deletes the commits that are already on the base", "Replays commits onto another base", "Creates a tag", "Combines two branches with a merge commit"], 1, "Rebase rewrites commits on top of a new base."],
    ["Which file lists paths Git should not track?", [".gitconfig", ".gitignore", ".gitkeep", ".gitattributes"], 1, ".gitignore lists untracked patterns."],
    ["What is a safe way to undo a pushed commit?", ["git reset --hard HEAD~1", "git revert <sha>", "Delete the repo", "git push --force origin main"], 1, "revert adds a new commit that undoes changes without rewriting history."],
  ],
  "Machine Learning": [
    ["Overfitting means a model…", ["Performs equally well on training data and unseen data", "Fits training data but generalises poorly", "Is too simple to capture the pattern in the data", "Has too little data"], 1, "Overfit models memorise noise."],
    ["Which metric suits imbalanced classification?", ["Accuracy", "F1 score", "Mean squared error", "R² (coefficient of determination)"], 1, "F1 balances precision and recall."],
    ["What is the purpose of a validation set?", ["Training", "Tuning hyperparameters on unseen data", "Final reporting only", "Data cleaning"], 1, "Validation guides model selection; the test set is for final evaluation."],
    ["Regularisation (L1/L2) helps by…", ["Speeding training", "Penalising large weights to reduce overfitting", "Adding synthetic training data to balance the classes", "Removing features randomly"], 1, "Penalties discourage complex models."],
    ["k-means is a … algorithm", ["Supervised classification", "Unsupervised clustering", "Reinforcement", "Regression"], 1, "k-means groups unlabeled data."],
    ["Gradient descent updates weights in the direction of…", ["The steepest increase in the loss", "The negative gradient", "A randomly chosen weight", "The previous weight update"], 1, "Moving against the gradient reduces loss."],
  ],
};

/** The subjects with an offline bank. */
export const ASSESSMENT_SKILLS = Object.keys(BANK);

const bankOf = (subject: string) => ASSESSMENT_SKILLS.find((k) => k.toLowerCase() === subject.toLowerCase());

/** Questions about this subject, or null when there is no bank for it: never questions about something else. */
export function quizHeuristically(subject: string, count = QUIZ_QUESTIONS): QuizDraft[] | null {
  const bank = bankOf(subject);
  if (!bank) return null;
  return shuffle(BANK[bank]!)
    .slice(0, count)
    .map(([question, options, answer, explanation]) => ({ question, correct: options[answer]!, wrong: options.filter((_, i) => i !== answer), explanation }));
}

/** Every subject of the taxonomy. One without a bank has a test only while a model can write its questions. */
export function assessmentSubjects(aiLive: boolean): Subject[] {
  return SKILLS.map(({ name, category, aliases = [] }) => {
    const bank = bankOf(name);
    const test = aiLive
      ? { questions: QUIZ_QUESTIONS, mixedLevel: false }
      : bank ? { questions: Math.min(BANK[bank]!.length, QUIZ_QUESTIONS), mixedLevel: true } : null;
    return { name, category, aliases, test };
  });
}

export type QuestionSource = "bank" | "ai" | "general";

/**
 * Where the questions of a stored assessment came from. "general": until 2026-12-25 a subject without a bank got
 * general questions under its name. Those attempts are still stored, and must never earn a certificate.
 */
export function questionSource({ skill, provider }: { skill: string; provider: string }): QuestionSource {
  if (provider !== "offline") return "ai";
  return bankOf(skill) ? "bank" : "general";
}

/** Saved as the level of a test from a bank, which is one set for everyone. */
export const MIXED_LEVEL = "mixed";

type StoredTest = { skill: string; provider: string; level: string };

/** The level the questions were written for, or null: only a model writes for one. Older bank tests were saved with a level all the same. */
export const testLevel = (test: StoredTest) =>
  questionSource(test) === "ai" && test.level !== MIXED_LEVEL ? test.level.charAt(0).toUpperCase() + test.level.slice(1) : null;

/** What a certificate says was tested. */
export function certificateTitle(test: StoredTest) {
  const level = testLevel(test);
  return level ? `${test.skill} — ${level}` : test.skill;
}

// ── Ideas (offline mode) ────────────────────────────────
const IDEA_TEMPLATES: (Omit<ProjectIdea, "difficulty" | "weeks"> & { tags: string[] })[] = [
  { tags: ["React", "Node.js", "PostgreSQL", "TypeScript"], title: "Campus resource exchange", pitch: "A marketplace where students lend and swap books, calculators and lab gear.", stack: ["Next.js", "TypeScript", "PostgreSQL", "Tailwind CSS"], features: ["Listings with photos and condition", "Borrow requests with return dates", "Ratings for lenders", "Email reminders"], skillsProven: ["Full-stack CRUD", "Auth", "Relational modelling"], resumeBullet: "Built a peer-to-peer lending platform used by [N] students, cutting textbook spend by [X%]." },
  { tags: ["Python", "Machine Learning", "Pandas", "Statistics"], title: "Placement outcome predictor", pitch: "Predicts a student's placement likelihood from academics and skills, and explains why.", stack: ["Python", "scikit-learn", "FastAPI", "Streamlit"], features: ["Model trained on public placement data", "SHAP explanations per prediction", "What-if sliders", "API endpoint"], skillsProven: ["Feature engineering", "Model explainability", "Deployment"], resumeBullet: "Trained an explainable placement model reaching [X%] F1, served through a FastAPI endpoint." },
  { tags: ["LLMs", "Python", "NLP"], title: "Lecture notes copilot", pitch: "Turns lecture recordings into searchable notes and practice questions.", stack: ["Python", "Whisper", "LLM API", "pgvector"], features: ["Audio transcription", "Chunked semantic search", "Auto-generated quizzes", "Citations to timestamps"], skillsProven: ["RAG", "Embeddings", "Prompt design"], resumeBullet: "Shipped a RAG notes assistant over [N] hours of lectures with timestamped citations." },
  { tags: ["SQL", "Power BI", "Excel", "Data Visualization"], title: "City air-quality dashboard", pitch: "Tracks pollution trends by neighbourhood and flags unhealthy days.", stack: ["SQL", "Power BI", "Python"], features: ["Daily data ingest", "Neighbourhood comparisons", "Seasonal trend analysis", "Alert thresholds"], skillsProven: ["Data cleaning", "Dashboard design", "Storytelling"], resumeBullet: "Built an air-quality dashboard over [N]M readings surfacing [X] seasonal pollution hotspots." },
  { tags: ["Docker", "Kubernetes", "CI/CD", "AWS"], title: "One-click preview environments", pitch: "Spins up a live preview for every pull request and tears it down on merge.", stack: ["GitHub Actions", "Docker", "Kubernetes", "Terraform"], features: ["Per-PR namespaces", "Auto-generated URLs", "Cost-capped cleanup", "Status checks"], skillsProven: ["IaC", "Pipelines", "Container orchestration"], resumeBullet: "Automated per-PR preview environments, cutting review turnaround by [X%]." },
  { tags: ["Flutter", "React Native", "Android", "iOS"], title: "Offline-first attendance app", pitch: "Lets class reps mark attendance without signal and syncs later.", stack: ["Flutter", "SQLite", "Firebase"], features: ["QR check-in", "Offline queue with conflict resolution", "Per-subject summaries", "Low-attendance alerts"], skillsProven: ["Mobile state", "Sync", "Offline storage"], resumeBullet: "Built an offline-first attendance app adopted by [N] classes with zero data loss on sync." },
  { tags: ["Figma", "User Research", "Interaction Design"], title: "Hostel complaint flow redesign", pitch: "A researched redesign of how students report and track hostel issues.", stack: ["Figma", "Maze", "Notion"], features: ["5 user interviews", "Journey map", "Clickable prototype", "Usability test with metrics"], skillsProven: ["Research", "Prototyping", "Usability testing"], resumeBullet: "Redesigned a complaint flow, raising task success from [X%] to [Y%] in usability tests." },
  { tags: ["Java", "Spring Boot", "System Design", "Redis", "Kafka"], title: "Rate-limited ticket booking API", pitch: "A concert booking service that never double-sells a seat under load.", stack: ["Spring Boot", "PostgreSQL", "Redis", "Kafka"], features: ["Seat holds with expiry", "Idempotent payments", "Load test at 1k RPS", "Event-driven notifications"], skillsProven: ["Concurrency", "Caching", "Event streaming"], resumeBullet: "Designed a booking API sustaining [N] RPS with zero double-bookings under load tests." },
];

export function ideasHeuristically(resumeText: string, interest: string, difficulty: ProjectIdea["difficulty"]): ProjectIdea[] {
  const have = new Set(extractSkills(`${resumeText}\n${interest}`).map((s) => s.name));
  const words = interest.toLowerCase();
  const weeks = difficulty === "beginner" ? 2 : difficulty === "intermediate" ? 4 : 8;
  return IDEA_TEMPLATES.map((t) => ({ t, s: t.tags.filter((x) => have.has(x)).length * 2 + (words && (t.title + t.pitch).toLowerCase().split(/\W+/).some((w) => w.length > 3 && words.includes(w)) ? 3 : 0) + Math.random() }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 3)
    .map(({ t }) => {
      const { tags: _tags, ...rest } = t;
      void _tags;
      return { ...rest, difficulty, weeks };
    });
}
