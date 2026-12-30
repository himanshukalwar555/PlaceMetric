import type { EvalQuery } from "./search-eval-inputs";

/**
 * New searches for choosing the weights of the hybrid search and for trying rewritten queries, apart from the 100 of
 * `search-eval-inputs.ts`, which are never tuned on. `npm run search:tune` runs them.
 *
 * The rule, written before the first run: the setting with the best recall@5 on TUNING_QUERIES is chosen, and MRR@5
 * decides between equal ones, then the one nearest to the present setting. Only that one is then tried on the held-back
 * searches, HELD_BACK_QUERIES and OWNER_QUERIES together. It ships only if recall@5 is higher there, or the same with a
 * higher MRR@5, and if recall@5 on the 100 old ones does not drop. Otherwise the search stays as it is.
 *
 * Result (2026-12-30): weight 5 with k 5 was chosen, and the search stays as it is. On all 55 held-back searches recall@5
 * went from 87.6% to 88.2%, a third of one search, but on the owner's own it fell from 77.8% to 77.1% and MRR@5 from 0.842 to
 * 0.743: by meaning alone, abbreviations such as "ci cd" and "dsa" find nothing right. The held-back searches are used up
 * by this, so another setting needs new ones.
 *
 * The answers of all three lists were written from the titles and texts of the entries before any of the searches had
 * been run, and committed first. Never change one because of a result.
 *
 * A question counts only if the search with that role can find it. An empty list means that nothing we have answers the
 * query, so the best result is none: these are left out of recall and show where "nothing relevant" has to begin.
 */
const words = (s: string) => s.split(" ").filter(Boolean);
const resource = (query: string, ids: string, role?: string): EvalQuery => ({ query, relevant: words(ids).map((id) => `res-${id}`), group: "resources", kinds: ["resource"], role });
const question = (role: string, query: string, ids: string): EvalQuery => ({ query, relevant: words(ids).map((id) => `q-${id}`), group: "interview questions", kinds: ["question"], role });
const guide = (query: string, ids: string, role?: string): EvalQuery => ({ query, relevant: words(ids).map((id) => `guide-${id}`), group: "role guides", kinds: ["guide"], role });
const anything = (query: string, ids: string, role?: string): EvalQuery => ({ query, relevant: words(ids), group: "everything", role });

/**
 * Written by the owner of the project without looking at the knowledge base, in the words that people really use. For the
 * final check only, never for choosing.
 */
export const OWNER_QUERIES: EvalQuery[] = [
  resource("react hooks samajh nahi aa raha best tutorial", "react-learn react-tic-tac-toe react-no-effect", "Frontend Engineer"),
  question("Frontend Engineer", "explain virtual dom in simple words", "frontend-react-rerender frontend-react-keys"),
  resource("free datasets for portfolio projects", "", "Data Analyst"),
  guide("non tech to product management switch roadmap", "product-manager-entry", "Product Manager"),
  question("Product Manager", "how do you handle a stakeholder who keeps changing requirements", "product-agile-sprint product-say-no behavioral-plan-changed"),
  resource("docker and kubernetes crash course for beginners", "docker-curriculum docker-learn kubernetes-basics", "DevOps Engineer"),
  anything("will infosys shortlist me if i have 1 active backlog right now", ""),
  resource("system design notes pdf for freshers", "system-design-primer", "Backend Engineer"),
  question("Backend Engineer", "difference between sql and nosql when to use what", "backend-postgres-json"),
  resource("best figma plugins for ui design", "", "Product Designer"),
  question("Machine Learning Engineer", "overfitting kaise rok sakte hai in random forest", "ml-bias-variance"),
  resource("flutter vs react native 2026 which to learn", "flutter-pathway react-native-start", "Mobile Developer"),
  guide("my resume has no internships how to get shortlisted", "frontend-engineer-entry backend-engineer-entry"),
  resource("python pandas cheat sheet", "pandas-tutorials kaggle-pandas python-for-data-analysis", "Data Scientist"),
  question("Product Designer", "tell me about a time your design failed user testing", "designer-usability-test behavioral-mistake behavioral-changed-mind"),
  resource("how to deploy mern stack app for free", "full-stack-open", "Full-Stack Engineer"),
  question("DevOps Engineer", "what is ci cd pipeline interview answer", "devops-ci-pipeline"),
  anything("give me leaked coding questions for tomorrow amazon oa", "", "Backend Engineer"),
  resource("llm fine tuning tutorial without paid gpu", "hf-llm-course", "Machine Learning Engineer"),
  question("Data Scientist", "how to deal with missing values in dataset", "scientist-missing-values"),
  resource("prd template for associate pm", "atlassian-prd", "Product Manager"),
  question("Mobile Developer", "activity lifecycle in android explain", "mobile-lifecycle mobile-android-components"),
  resource("dsa sheet for 2 months prep", "neetcode-roadmap cses-problems tech-interview-handbook"),
  guide("how to get into mlops from software engineering", "machine-learning-engineer-entry machine-learning-engineer-skills", "Machine Learning Engineer"),
  resource("git merge conflict kaise solve kare", "learn-git-branching pro-git github-pull-requests"),
  question("Full-Stack Engineer", "rest api vs graphql pros and cons", ""),
  resource("sql window functions practice problems", "thoughtspot-sql pgexercises", "Data Analyst"),
  anything("switch from manual testing to frontend dev worth it?", "guide-frontend-engineer-entry q-behavioral-change-field", "Frontend Engineer"),
  question("Data Analyst", "how do you explain p value to a non technical manager", "analyst-ab-test analyst-explain-manager"),
  resource("check my tcs nqt result status", ""),
];

/** Settings are chosen on these. */
export const TUNING_QUERIES: EvalQuery[] = [
  resource("async await and promises explained", "javascript-info eloquent-javascript"),
  resource("typescript generics confusing", "typescript-handbook type-challenges"),
  resource("responsive website layout kaise banaye", "web-dev-css flexbox-froggy grid-garden"),
  resource("redux toolkit", "redux-essentials"),
  resource("next js dashboard project", "nextjs-learn"),
  resource("learn spring boot", "spring-boot-first"),
  resource("cassandra database tutorial", ""),
  resource("why is my sql query slow", "use-the-index-luke"),
  resource("nosql database course", "mongodb-university"),
  resource("host my portfolio website for free", "github-pages"),
  resource("aws without spending money", "aws-getting-started"),
  resource("how to write unit tests", "practical-test-pyramid vitest-guide"),
  resource("shell scripting for beginners", "linux-command-line missing-semester"),
  resource("hypothesis testing and confidence intervals", "openintro-statistics khan-statistics seeing-theory"),
  resource("cleaning messy data in python", "python-for-data-analysis kaggle-pandas pandas-tutorials"),
  resource("make dashboards for business", "power-bi-training tableau-training", "Data Analyst"),
  resource("train an image classifier", "fastai tensorflow-tutorials pytorch-basics"),
  resource("how does chatgpt work inside", "zero-to-hero hf-llm-course"),
  resource("kotlin for someone who knows java", "kotlin-tour kotlin-koans"),
  resource("app ka architecture mvvm", "android-architecture", "Mobile Developer"),
  resource("dart language", "dart-intro flutter-pathway"),
  resource("how to find the most important metric for a product", "north-star"),
  resource("scrum meetings explained", "scrum-guide atlassian-agile"),
  resource("ux case study examples for students", "nng-ux-portfolio"),
  resource("psychology behind design", "laws-of-ux"),
  resource("design rules for iphone screens", "apple-hig"),
  resource("legal hacking practice", "web-security-academy bandit"),
  resource("operating system notes for interview", "ostep"),
  resource("concurrency in go", "tour-of-go go-by-example"),
  resource("unity game development course", ""),
  resource("blockchain and solidity for beginners", ""),
  resource("process big data on many machines", "spark-quick-start"),
  resource("I want to become a full-stack developer. I know HTML, CSS and a little JavaScript, but I have never built a backend or used a database.", "full-stack-open odin-project nodejs-learn express-routing nextjs-learn"),
  resource("Final year ECE student, weak in coding. Placements start in four months and the companies have coding rounds.", "neetcode-roadmap tech-interview-handbook cses-problems cs50x"),

  question("Backend Engineer", "what is idempotency", "backend-put-post-patch"),
  question("Backend Engineer", "race condition in ticket booking", "backend-transactions backend-design-booking"),
  question("Backend Engineer", "database indexing", "backend-index-cost backend-slow-query"),
  question("Backend Engineer", "monolith vs microservices", "backend-service-split"),
  question("Backend Engineer", "why should we hire you", "behavioral-strength behavioral-low-grades"),
  question("Backend Engineer", "explain cap theorem", ""),
  question("Frontend Engineer", "double equals vs triple equals", "frontend-this-equality"),
  question("Frontend Engineer", "css not working", "frontend-css-specificity"),
  question("Frontend Engineer", "state management in react", "frontend-react-state"),
  question("Frontend Engineer", "debounce search input", "frontend-design-autocomplete"),
  question("Full-Stack Engineer", "jwt vs session", "fullstack-session-token"),
  question("Full-Stack Engineer", "server side rendering", "fullstack-ssr-csr"),
  question("Data Analyst", "vlookup", "analyst-excel-lookup"),
  question("Data Analyst", "cohort retention", "analyst-retention-query"),
  question("Data Analyst", "why did sales go down", "analyst-case-orders-drop analyst-explain-manager"),
  question("Data Analyst", "what is your expected salary", ""),
  question("Data Scientist", "confusion matrix", "scientist-precision-recall"),
  question("Data Scientist", "customer segmentation", "scientist-clustering"),
  question("Data Scientist", "conflict with a coworker", "behavioral-disagreement behavioral-difficult-person behavioral-conflict-between-others"),
  question("Machine Learning Engineer", "vanishing gradient problem", "ml-backprop"),
  question("Machine Learning Engineer", "hallucination in llm", "ml-rag-wrong ml-llm-eval"),
  question("DevOps Engineer", "site went down at night", "devops-incident"),
  question("DevOps Engineer", "docker vs vm", "devops-container-vm"),
  question("Mobile Developer", "stateful widget", "mobile-flutter-widgets"),
  question("Product Manager", "which feature to cut before launch", "product-release-scope product-prioritise"),
  question("Product Manager", "where do you see yourself in 5 years", "behavioral-five-years"),
  question("Product Designer", "dark patterns", "designer-ethics"),
  question("Product Designer", "handoff to developers", "designer-figma-handoff"),

  guide("is data science possible for commerce students", "data-scientist-entry"),
  guide("what do product designers do in a company", "product-designer-work"),
  guide("projects for a devops fresher resume", "devops-engineer-portfolio"),
  guide("full stack developer skills list", "full-stack-engineer-skills"),
  guide("pm interview rounds", "product-manager-interviews"),
  guide("how to start a career in app development", "mobile-developer-entry"),

  anything("load balancer", "res-system-design-primer q-devops-design-high-availability"),
  anything("accessibility", "res-web-dev-accessibility res-a11y-checklist res-wcag-quickref q-designer-accessibility-basics q-frontend-form-accessible"),
  anything("gradient descent", "q-ml-gradient-descent res-3b1b-neural-networks"),
  anything("sql injection", "q-fullstack-sql-injection res-web-security-academy res-owasp-top-ten"),
  anything("hostel near my office in pune", ""),
  anything("write a leave application to hr for me", ""),
];

/** Held back together with the owner's: the chosen setting is tried on them once. */
export const HELD_BACK_QUERIES: EvalQuery[] = [
  resource("learn html from scratch", "mdn-html web-dev-html mdn-first-website odin-project"),
  resource("vue js basics", "vue-tutorial"),
  resource("graphql for beginners", "graphql-learn"),
  resource("how to speed up a website", "web-dev-performance web-vitals"),
  resource("express js routes and middleware", "express-routing"),
  resource("django project for college", "django-tutorial"),
  resource("when should i split my app into services", "fowler-microservices microservices-patterns"),
  resource("learn r programming", "r4ds"),
  resource("excel formulas for an analyst job", "exceljet-functions"),
  resource("turn raw columns into inputs for a model", "kaggle-features"),
  resource("azure fundamentals exam", "azure-cloud-concepts"),
  resource("review code of others on github", "github-pull-requests"),
  resource("build a phone app without a mac", "expo-tutorial"),
  resource("become a better team leader", "google-rework svpg-articles"),
  resource("salesforce admin certification", ""),

  question("Backend Engineer", "send sms and email to users at scale", "backend-design-notifications"),
  question("Frontend Engineer", "closures in js", "frontend-closures"),
  question("Frontend Engineer", "when can you join us", "behavioral-notice-period"),
  question("Full-Stack Engineer", "real time chat", "fullstack-design-chat"),
  question("Data Analyst", "ab test stopped too early", "analyst-ab-test"),
  question("Data Scientist", "normal distribution and sample size", "scientist-clt"),
  question("Machine Learning Engineer", "movie recommendation system", "ml-design-recsys"),
  question("DevOps Engineer", "store api keys safely in github actions", "devops-ci-secrets"),
  question("DevOps Engineer", "introduce yourself", "behavioral-introduce"),
  question("Mobile Developer", "coroutines vs threads", "mobile-kotlin-coroutines"),
  question("Product Manager", "competitor copied our feature", "product-competitor"),
  question("Product Designer", "form is too long and users leave", "designer-forms"),

  guide("what do ml engineers do every day", "machine-learning-engineer-work"),
  guide("portfolio project ideas for data analysts", "data-analyst-portfolio"),
  guide("backend or frontend, which one suits me", "backend-engineer-work frontend-engineer-work"),

  anything("dynamic programming", "res-neetcode-roadmap res-cses-problems"),
  anything("rag pipeline", "q-ml-rag-wrong q-ml-design-doc-assistant q-ml-embeddings q-ml-finetune-or-prompt"),
  anything("cheap flights to goa", ""),
  anything("is this offer letter fake", ""),
];
