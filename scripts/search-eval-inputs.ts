import type { KnowledgeKind } from "../src/lib/knowledge/search";

/**
 * 100 invented searches of the knowledge base with their right answers, for `npm run search:eval`.
 *
 * The answers were written from the lists of titles before any of these searches had been run, and committed first.
 * Never change one because of a result, and never tune the search until these numbers look good: write new queries for that.
 * An answer may change only when an entry of the knowledge base is added, removed or rewritten.
 */
export type EvalQuery = { query: string; relevant: string[]; group: string; kinds?: KnowledgeKind[]; role?: string };

const words = (s: string) => s.split(" ");
const resource = (query: string, ids: string): EvalQuery => ({ query, relevant: words(ids).map((id) => `res-${id}`), group: "resources", kinds: ["resource"] });
const question = (role: string, query: string, ids: string): EvalQuery => ({ query, relevant: words(ids).map((id) => `q-${id}`), group: "interview questions", kinds: ["question"], role });
const guide = (query: string, id: string): EvalQuery => ({ query, relevant: [`guide-${id}`], group: "role guides", kinds: ["guide"] });
const anything = (query: string, ids: string): EvalQuery => ({ query, relevant: words(ids), group: "everything" });

export const EVAL_QUERIES: EvalQuery[] = [
  // Learning Path: resources
  resource("start with SQL, I know nothing yet and want exercises", "sqlbolt pgexercises"),
  resource("read a query plan", "use-the-index-luke"),
  resource("practise terminal commands by playing a game", "bandit"),
  resource("branches and merging shown as pictures", "learn-git-branching"),
  resource("free Python course for complete beginners", "cs50p python-tutorial"),
  resource("Java from zero", "mooc-java"),
  resource("golang basics", "tour-of-go go-by-example"),
  resource("how do containers work, first steps", "docker-learn docker-curriculum"),
  resource("make my Docker images smaller", "docker-best-practices"),
  resource("k8s for beginners", "kubernetes-basics"),
  resource("set up a cluster by hand to understand every part", "kubernetes-hard-way"),
  resource("run my tests automatically on every push", "github-actions-quickstart fowler-ci"),
  resource("describe cloud servers in code files", "terraform-aws"),
  resource("dashboards and alerts for servers", "grafana-fundamentals prometheus-overview observability-primer"),
  resource("learn Rust", "rust-book"),
  resource("C++ for competitive programming", "cses-problems learn-cpp"),
  resource("data structures and algorithms practice for placements", "neetcode-roadmap cses-problems visualgo tech-interview-handbook"),
  resource("see sorting algorithms as animations", "visualgo"),
  resource("centre things on a page with CSS", "flexbox-froggy grid-garden web-dev-css mdn-css-basics"),
  resource("make my website usable for blind people", "web-dev-accessibility a11y-checklist wcag-quickref"),
  resource("core web vitals", "web-vitals web-dev-performance"),
  resource("when not to use useEffect", "react-no-effect"),
  resource("first React project step by step", "react-tic-tac-toe react-learn"),
  resource("test React components", "react-testing-library vitest-guide"),
  resource("browser tests that click through the app", "playwright-intro"),
  resource("hard TypeScript puzzles", "type-challenges"),
  resource("build an API with Python", "fastapi-tutorial"),
  resource("common security holes in web apps", "owasp-top-ten web-security-academy owasp-rest-security"),
  resource("how big systems are designed, for interviews", "system-design-primer"),
  resource("message queue for events between services", "kafka-intro"),
  resource("statistics with pictures I can play with", "seeing-theory"),
  resource("free statistics textbook", "openintro-statistics islp"),
  resource("choose the right chart", "data-to-viz wilke-dataviz"),
  resource("pivot tables", "excel-pivottable"),
  resource("neural networks explained visually", "3b1b-neural-networks"),
  resource("write a small language model from scratch", "zero-to-hero"),
  resource("put a machine learning model into production", "made-with-ml mlops-zoomcamp rules-of-ml"),
  resource("better prompts for AI chatbots", "prompting-guide"),
  resource("make an iPhone app", "swiftui-tutorials 100-days-swiftui swift-book"),
  resource("Android app banana seekhna hai", "android-basics-compose"),
  resource("one codebase for Android and iPhone", "flutter-pathway react-native-start expo-tutorial"),
  resource("which features to build first", "rice nng-prioritization-methods"),
  resource("write a PRD", "atlassian-prd"),
  resource("who has a say in my project and how to keep them happy", "mindtools-stakeholders stakeholder-analysis stakeholder-interviews"),
  resource("talk to users without leading them", "nng-user-interviews gov-uk-user-research"),
  resource("reusable buttons and components for a design team", "atomic-design design-systems-blog figma-learn"),
  resource("sketch screens before designing", "balsamiq-academy figma-wireframing"),
  resource("schedule data jobs every night", "airflow-101"),
  resource("write clearer documents", "google-technical-writing"),
  resource("Machne lerning course free", "ml-crash-course kaggle-intro-ml sklearn-mooc"),

  // Mock Interview: questions for one role, the shared and behavioural ones included
  question("Backend Engineer", "what if a payment request is sent twice", "backend-put-post-patch"),
  question("Backend Engineer", "huge lists split into pages", "backend-pagination"),
  question("Backend Engineer", "caching", "backend-redis-cache"),
  question("Backend Engineer", "threads and locks", "cs-process-thread cs-deadlock"),
  question("Backend Engineer", "OOP", "cs-oop-basics cs-interface-abstract"),
  question("Backend Engineer", "one client uses the API far too much", "backend-design-rate-limit"),
  question("Backend Engineer", "undo a release that broke the site", "backend-git-undo"),
  question("Backend Engineer", "group project where somebody did not work", "behavioral-lazy-teammate"),
  question("Frontend Engineer", "promises and async order", "frontend-event-loop frontend-async-errors"),
  question("Frontend Engineer", "page loads slowly on mobile", "frontend-slow-page"),
  question("Frontend Engineer", "React hooks", "frontend-react-effect"),
  question("Frontend Engineer", "translating a website into other languages", "frontend-design-i18n"),
  question("Frontend Engineer", "giving feedback on a colleague's code", "frontend-code-review behavioral-give-feedback"),
  question("Full-Stack Engineer", "stop users from seeing other people's data", "fullstack-own-data fullstack-design-roles"),
  question("Full-Stack Engineer", "too many database queries", "fullstack-n-plus-one"),
  question("Full-Stack Engineer", "login and cookies", "fullstack-session-token"),
  question("Data Analyst", "estimate a number without data", "analyst-guesstimate-tea analyst-guesstimate-autos"),
  question("Data Analyst", "numbers doubled after combining tables", "analyst-join-duplicates"),
  question("Data Analyst", "average or median", "analyst-mean-median"),
  question("Data Analyst", "explaining results to people who are not technical", "analyst-explain-manager behavioral-explain-simple"),
  question("Data Analyst", "tell about a failure", "behavioral-mistake behavioral-failure-big behavioral-missed-deadline"),
  question("Data Analyst", "career break", "behavioral-gap-resume"),
  question("Data Scientist", "model is too good to be true", "scientist-leakage scientist-overfitting"),
  question("Data Scientist", "rare events like fraud", "scientist-imbalance scientist-precision-recall scientist-bayes"),
  question("Data Scientist", "experiments with two versions of a product", "scientist-ab-design scientist-p-value scientist-design-pricing-test"),
  question("Machine Learning Engineer", "chatbot over company files gives wrong answers", "ml-rag-wrong ml-design-doc-assistant ml-embeddings"),
  question("Machine Learning Engineer", "model gets worse over time", "ml-mlops-drift"),
  question("Machine Learning Engineer", "GPU sits idle", "ml-pytorch-slow"),
  question("DevOps Engineer", "containers that keep restarting", "devops-k8s-crashloop devops-k8s-probes"),
  question("DevOps Engineer", "release without downtime", "devops-deploy-strategies"),
  question("Mobile Developer", "app must work without internet", "mobile-offline-api mobile-design-news-app"),
  question("Mobile Developer", "scrolling is not smooth", "mobile-flutter-jank mobile-rn-list"),
  question("Mobile Developer", "memory leaks on iPhone", "mobile-swift-arc"),
  question("Product Manager", "saying no to a powerful person", "product-say-no"),
  question("Product Manager", "market sizing", "product-estimate-riders product-estimate-storage"),
  question("Product Designer", "show my portfolio", "designer-case-study designer-portfolio-choice"),
  question("Product Designer", "test a prototype with users", "designer-usability-test"),

  // Role guides
  guide("how do I become a data analyst without experience", "data-analyst-entry"),
  guide("what does a DevOps engineer do all day", "devops-engineer-work"),
  guide("what projects should a backend developer show", "backend-engineer-portfolio"),
  guide("interview rounds for frontend jobs", "frontend-engineer-interviews"),
  guide("do I need a degree to be a designer", "product-designer-entry"),
  guide("move from engineering to product management", "product-manager-entry"),
  guide("which skills for machine learning jobs", "machine-learning-engineer-skills"),
  guide("portfolio for app developers", "mobile-developer-portfolio"),

  // No filter
  anything("deadlock", "q-cs-deadlock res-ostep"),
  anything("Kubernetes pod crash", "q-devops-k8s-crashloop"),
  anything("data scientist or data analyst, what is the difference", "guide-data-scientist-work guide-data-analyst-work"),
  anything("merge conflict", "q-backend-git-conflict res-learn-git-branching res-pro-git"),
  anything("WCAG", "res-wcag-quickref res-a11y-checklist res-web-dev-accessibility"),
];
