import type { EvalQuery } from "./search-eval-inputs";

/**
 * New searches for choosing the weights of the hybrid search and for trying rewritten queries, apart from the 100 of
 * `search-eval-inputs.ts`, which are never tuned on.
 *
 * These 30 were written by the owner of the project without looking at the knowledge base, in the words that people really
 * use. The answers were written from the titles and texts of the entries before any of the searches had been run, and
 * committed first. Never change one because of a result. They belong to the half that is held back: weights are chosen on
 * other queries and only checked here, because these are the closest to real searches.
 *
 * A question counts only if the search with that role can find it. An empty list means that nothing we have answers the
 * query, so the best result is none: these are left out of recall and show where "nothing relevant" has to begin.
 */
const words = (s: string) => s.split(" ").filter(Boolean);
const resource = (query: string, ids: string, role?: string): EvalQuery => ({ query, relevant: words(ids).map((id) => `res-${id}`), group: "resources", kinds: ["resource"], role });
const question = (role: string, query: string, ids: string): EvalQuery => ({ query, relevant: words(ids).map((id) => `q-${id}`), group: "interview questions", kinds: ["question"], role });
const guide = (query: string, ids: string, role?: string): EvalQuery => ({ query, relevant: words(ids).map((id) => `guide-${id}`), group: "role guides", kinds: ["guide"], role });
const anything = (query: string, ids: string, role?: string): EvalQuery => ({ query, relevant: words(ids), group: "everything", role });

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
