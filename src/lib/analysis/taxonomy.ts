/**
 * Skills taxonomy and role profiles. Used for deterministic skill extraction,
 * ATS keyword checks, and to ground LLM outputs in a consistent vocabulary.
 */

import { mentionsC } from "./language-c";

export type SkillCategory =
  | "Languages"
  | "Frontend"
  | "Backend"
  | "Data & ML"
  | "Cloud & DevOps"
  | "Databases"
  | "Mobile"
  | "Design"
  | "Product & Business"
  | "Testing & Quality"
  | "Soft skills";

export type Skill = { name: string; category: SkillCategory; aliases?: string[] };

export const SKILLS: Skill[] = [
  // Languages
  { name: "JavaScript", category: "Languages", aliases: ["js", "es6", "ecmascript"] },
  { name: "TypeScript", category: "Languages", aliases: ["ts"] },
  { name: "Python", category: "Languages" },
  { name: "Java", category: "Languages" },
  { name: "Go", category: "Languages", aliases: ["golang"] },
  { name: "Rust", category: "Languages" },
  { name: "C", category: "Languages", aliases: ["c language", "c programming"] },
  { name: "C++", category: "Languages", aliases: ["cpp"] },
  { name: "C#", category: "Languages", aliases: ["csharp", ".net", "dotnet"] },
  { name: "Kotlin", category: "Languages" },
  { name: "Swift", category: "Languages" },
  { name: "SQL", category: "Languages" },
  { name: "R", category: "Languages" },
  { name: "Scala", category: "Languages" },
  { name: "PHP", category: "Languages" },
  // Frontend
  { name: "React", category: "Frontend", aliases: ["react.js", "reactjs"] },
  { name: "Next.js", category: "Frontend", aliases: ["nextjs"] },
  { name: "Vue", category: "Frontend", aliases: ["vue.js", "vuejs"] },
  { name: "Angular", category: "Frontend" },
  { name: "HTML", category: "Frontend", aliases: ["html5"] },
  { name: "CSS", category: "Frontend", aliases: ["css3", "sass", "scss"] },
  { name: "Tailwind CSS", category: "Frontend", aliases: ["tailwind"] },
  { name: "Redux", category: "Frontend" },
  { name: "Accessibility", category: "Frontend", aliases: ["a11y", "wcag"] },
  { name: "Web Performance", category: "Frontend", aliases: ["core web vitals", "lighthouse"] },
  // Backend
  { name: "Node.js", category: "Backend", aliases: ["nodejs", "node"] },
  { name: "Express", category: "Backend", aliases: ["express.js"] },
  { name: "NestJS", category: "Backend" },
  { name: "Django", category: "Backend" },
  { name: "FastAPI", category: "Backend" },
  { name: "Flask", category: "Backend" },
  { name: "Spring Boot", category: "Backend", aliases: ["spring"] },
  { name: "REST APIs", category: "Backend", aliases: ["rest", "restful", "rest api"] },
  { name: "GraphQL", category: "Backend" },
  { name: "Microservices", category: "Backend", aliases: ["microservice"] },
  { name: "System Design", category: "Backend", aliases: ["distributed systems", "scalability"] },
  { name: "Kafka", category: "Backend", aliases: ["apache kafka"] },
  { name: "gRPC", category: "Backend" },
  // Databases
  { name: "PostgreSQL", category: "Databases", aliases: ["postgres"] },
  { name: "MySQL", category: "Databases" },
  { name: "MongoDB", category: "Databases", aliases: ["mongo"] },
  { name: "Redis", category: "Databases" },
  { name: "Elasticsearch", category: "Databases" },
  { name: "DynamoDB", category: "Databases" },
  // Cloud & DevOps
  { name: "AWS", category: "Cloud & DevOps", aliases: ["amazon web services", "ec2", "s3", "lambda"] },
  { name: "Azure", category: "Cloud & DevOps" },
  { name: "GCP", category: "Cloud & DevOps", aliases: ["google cloud"] },
  { name: "Docker", category: "Cloud & DevOps", aliases: ["containers"] },
  { name: "Kubernetes", category: "Cloud & DevOps", aliases: ["k8s"] },
  { name: "Terraform", category: "Cloud & DevOps", aliases: ["infrastructure as code", "iac"] },
  { name: "CI/CD", category: "Cloud & DevOps", aliases: ["github actions", "jenkins", "gitlab ci", "continuous integration"] },
  { name: "Linux", category: "Cloud & DevOps" },
  { name: "Operating Systems", category: "Cloud & DevOps", aliases: ["operating system concepts"] },
  { name: "Observability", category: "Cloud & DevOps", aliases: ["prometheus", "grafana", "datadog", "monitoring"] },
  { name: "Git", category: "Cloud & DevOps", aliases: ["github", "gitlab"] },
  // Data & ML
  { name: "Machine Learning", category: "Data & ML", aliases: ["ml"] },
  { name: "Deep Learning", category: "Data & ML", aliases: ["neural networks"] },
  { name: "PyTorch", category: "Data & ML" },
  { name: "TensorFlow", category: "Data & ML", aliases: ["keras"] },
  { name: "scikit-learn", category: "Data & ML", aliases: ["sklearn"] },
  { name: "Pandas", category: "Data & ML" },
  { name: "NumPy", category: "Data & ML" },
  { name: "Statistics", category: "Data & ML", aliases: ["hypothesis testing", "a/b testing", "statistical"] },
  { name: "Data Visualization", category: "Data & ML", aliases: ["matplotlib", "seaborn", "plotly"] },
  { name: "Power BI", category: "Data & ML", aliases: ["powerbi"] },
  { name: "Tableau", category: "Data & ML" },
  { name: "Excel", category: "Data & ML", aliases: ["spreadsheets"] },
  { name: "Spark", category: "Data & ML", aliases: ["pyspark", "apache spark"] },
  { name: "Airflow", category: "Data & ML" },
  { name: "LLMs", category: "Data & ML", aliases: ["large language models", "generative ai", "genai", "prompt engineering", "rag"] },
  { name: "NLP", category: "Data & ML", aliases: ["natural language processing"] },
  { name: "MLOps", category: "Data & ML", aliases: ["mlflow", "model deployment"] },
  // Mobile
  { name: "React Native", category: "Mobile" },
  { name: "Flutter", category: "Mobile", aliases: ["dart"] },
  { name: "Android", category: "Mobile" },
  { name: "iOS", category: "Mobile" },
  // Design
  { name: "Figma", category: "Design" },
  { name: "User Research", category: "Design", aliases: ["usability testing", "user interviews"] },
  { name: "Wireframing", category: "Design", aliases: ["prototyping", "wireframes"] },
  { name: "Design Systems", category: "Design", aliases: ["design system"] },
  { name: "Interaction Design", category: "Design", aliases: ["ux design", "ui design", "ui/ux"] },
  // Product & Business
  { name: "Product Strategy", category: "Product & Business", aliases: ["product roadmap", "roadmapping"] },
  { name: "Agile", category: "Product & Business", aliases: ["scrum", "kanban", "sprint"] },
  { name: "Stakeholder Management", category: "Product & Business", aliases: ["stakeholders"] },
  { name: "Analytics", category: "Product & Business", aliases: ["google analytics", "mixpanel", "amplitude", "kpis", "metrics"] },
  { name: "Requirements Gathering", category: "Product & Business", aliases: ["prd", "user stories", "requirements"] },
  // Testing
  { name: "Unit Testing", category: "Testing & Quality", aliases: ["jest", "vitest", "pytest", "junit", "tdd"] },
  { name: "End-to-end Testing", category: "Testing & Quality", aliases: ["cypress", "playwright", "selenium", "e2e"] },
  { name: "Security", category: "Testing & Quality", aliases: ["owasp", "authentication", "oauth"] },
  // Soft skills
  { name: "Leadership", category: "Soft skills", aliases: ["led a team", "mentored", "mentoring"] },
  { name: "Communication", category: "Soft skills", aliases: ["presented", "presentation"] },
  { name: "Collaboration", category: "Soft skills", aliases: ["cross-functional", "teamwork"] },
  { name: "Problem Solving", category: "Soft skills", aliases: ["data structures", "algorithms", "dsa"] },
];

export type RoleProfile = {
  title: string;
  aliases: string[];
  critical: string[];
  important: string[];
  niceToHave: string[];
  areas: { area: string; skills: string[] }[];
};

export const ROLES: RoleProfile[] = [
  {
    title: "Frontend Engineer",
    aliases: ["frontend developer", "front end", "ui engineer", "react developer"],
    critical: ["JavaScript", "TypeScript", "React", "HTML", "CSS"],
    important: ["Next.js", "Web Performance", "Accessibility", "Unit Testing", "Git", "REST APIs"],
    niceToHave: ["Tailwind CSS", "Redux", "End-to-end Testing", "Design Systems", "GraphQL", "CI/CD"],
    areas: [
      { area: "Core web", skills: ["JavaScript", "HTML", "CSS", "TypeScript"] },
      { area: "Frameworks", skills: ["React", "Next.js", "Redux", "Vue", "Angular"] },
      { area: "Quality", skills: ["Unit Testing", "End-to-end Testing", "Accessibility"] },
      { area: "Performance", skills: ["Web Performance", "Next.js"] },
      { area: "Integration", skills: ["REST APIs", "GraphQL", "Git", "CI/CD"] },
    ],
  },
  {
    title: "Backend Engineer",
    aliases: ["backend developer", "back end", "server engineer", "api developer", "software engineer", "sde"],
    critical: ["REST APIs", "SQL", "PostgreSQL", "System Design", "Git"],
    important: ["Node.js", "Python", "Java", "Go", "Docker", "Redis", "Unit Testing", "Microservices"],
    niceToHave: ["Kafka", "Kubernetes", "AWS", "GraphQL", "Observability", "Security", "gRPC"],
    areas: [
      { area: "Languages", skills: ["Node.js", "Python", "Java", "Go", "TypeScript"] },
      { area: "APIs", skills: ["REST APIs", "GraphQL", "gRPC"] },
      { area: "Data", skills: ["SQL", "PostgreSQL", "Redis", "MongoDB"] },
      { area: "Architecture", skills: ["System Design", "Microservices", "Kafka"] },
      { area: "Operations", skills: ["Docker", "Kubernetes", "AWS", "Observability"] },
      { area: "Quality", skills: ["Unit Testing", "Security"] },
    ],
  },
  {
    title: "Full-Stack Engineer",
    aliases: ["full stack", "fullstack", "mern", "web developer"],
    critical: ["JavaScript", "TypeScript", "React", "Node.js", "SQL"],
    important: ["Next.js", "REST APIs", "PostgreSQL", "Git", "Docker", "Unit Testing"],
    niceToHave: ["AWS", "GraphQL", "Redis", "CI/CD", "Tailwind CSS", "MongoDB"],
    areas: [
      { area: "Frontend", skills: ["React", "Next.js", "HTML", "CSS", "TypeScript"] },
      { area: "Backend", skills: ["Node.js", "REST APIs", "GraphQL", "Express"] },
      { area: "Data", skills: ["SQL", "PostgreSQL", "MongoDB", "Redis"] },
      { area: "Delivery", skills: ["Docker", "CI/CD", "AWS", "Git"] },
      { area: "Quality", skills: ["Unit Testing", "End-to-end Testing"] },
    ],
  },
  {
    title: "Data Scientist",
    aliases: ["data science", "applied scientist"],
    critical: ["Python", "Statistics", "Machine Learning", "SQL", "Pandas"],
    important: ["scikit-learn", "Data Visualization", "NumPy", "Deep Learning", "Communication"],
    niceToHave: ["PyTorch", "TensorFlow", "Spark", "MLOps", "LLMs", "NLP"],
    areas: [
      { area: "Programming", skills: ["Python", "SQL", "R"] },
      { area: "Statistics", skills: ["Statistics"] },
      { area: "Modelling", skills: ["Machine Learning", "scikit-learn", "Deep Learning", "PyTorch", "TensorFlow"] },
      { area: "Data wrangling", skills: ["Pandas", "NumPy", "Spark"] },
      { area: "Storytelling", skills: ["Data Visualization", "Communication"] },
    ],
  },
  {
    title: "Data Analyst",
    aliases: ["business analyst", "analytics", "bi analyst"],
    critical: ["SQL", "Excel", "Data Visualization", "Statistics"],
    important: ["Python", "Power BI", "Tableau", "Pandas", "Communication"],
    niceToHave: ["Analytics", "Stakeholder Management", "R", "Airflow"],
    areas: [
      { area: "Querying", skills: ["SQL"] },
      { area: "Spreadsheets", skills: ["Excel"] },
      { area: "BI tools", skills: ["Power BI", "Tableau", "Data Visualization"] },
      { area: "Analysis", skills: ["Statistics", "Python", "Pandas"] },
      { area: "Business", skills: ["Communication", "Stakeholder Management", "Analytics"] },
    ],
  },
  {
    title: "Machine Learning Engineer",
    aliases: ["ml engineer", "ai engineer", "mle", "llm engineer"],
    critical: ["Python", "Machine Learning", "Deep Learning", "PyTorch", "MLOps"],
    important: ["LLMs", "Docker", "SQL", "NumPy", "System Design", "AWS"],
    niceToHave: ["TensorFlow", "Kubernetes", "Spark", "NLP", "Airflow", "Observability"],
    areas: [
      { area: "Foundations", skills: ["Python", "Machine Learning", "Statistics", "NumPy"] },
      { area: "Deep learning", skills: ["Deep Learning", "PyTorch", "TensorFlow"] },
      { area: "GenAI", skills: ["LLMs", "NLP"] },
      { area: "Production", skills: ["MLOps", "Docker", "Kubernetes", "AWS"] },
      { area: "Systems", skills: ["System Design", "Spark", "Airflow"] },
    ],
  },
  {
    title: "DevOps Engineer",
    aliases: ["sre", "site reliability", "platform engineer", "cloud engineer", "infrastructure engineer"],
    critical: ["Linux", "Docker", "Kubernetes", "CI/CD", "AWS"],
    important: ["Terraform", "Observability", "Git", "Python", "Security"],
    niceToHave: ["Azure", "GCP", "Go", "Kafka", "System Design"],
    areas: [
      { area: "Systems", skills: ["Linux", "Python", "Go"] },
      { area: "Containers", skills: ["Docker", "Kubernetes"] },
      { area: "Cloud", skills: ["AWS", "Azure", "GCP", "Terraform"] },
      { area: "Delivery", skills: ["CI/CD", "Git"] },
      { area: "Reliability", skills: ["Observability", "Security", "System Design"] },
    ],
  },
  {
    title: "Product Manager",
    aliases: ["product owner", "pm", "apm", "associate product manager"],
    critical: ["Product Strategy", "Requirements Gathering", "Stakeholder Management", "Analytics", "Communication"],
    important: ["Agile", "User Research", "SQL", "Leadership"],
    niceToHave: ["Figma", "Wireframing", "Statistics", "LLMs"],
    areas: [
      { area: "Strategy", skills: ["Product Strategy"] },
      { area: "Discovery", skills: ["User Research", "Requirements Gathering", "Wireframing"] },
      { area: "Execution", skills: ["Agile", "Stakeholder Management"] },
      { area: "Data", skills: ["Analytics", "SQL", "Statistics"] },
      { area: "Leadership", skills: ["Leadership", "Communication"] },
    ],
  },
  {
    title: "Product Designer",
    aliases: ["ui/ux designer", "ux designer", "ui designer", "interaction designer"],
    critical: ["Figma", "Interaction Design", "User Research", "Wireframing"],
    important: ["Design Systems", "Accessibility", "Communication", "Collaboration"],
    niceToHave: ["HTML", "CSS", "Analytics", "Product Strategy"],
    areas: [
      { area: "Craft", skills: ["Figma", "Interaction Design"] },
      { area: "Research", skills: ["User Research"] },
      { area: "Systems", skills: ["Design Systems", "Accessibility"] },
      { area: "Process", skills: ["Wireframing", "Collaboration"] },
      { area: "Business", skills: ["Product Strategy", "Analytics", "Communication"] },
    ],
  },
  {
    title: "Mobile Developer",
    aliases: ["android developer", "ios developer", "flutter developer", "app developer"],
    critical: ["React Native", "Flutter", "Android", "iOS", "Git"],
    important: ["Kotlin", "Swift", "TypeScript", "REST APIs", "Unit Testing"],
    niceToHave: ["CI/CD", "Web Performance", "GraphQL", "Accessibility"],
    areas: [
      { area: "Cross-platform", skills: ["React Native", "Flutter"] },
      { area: "Native", skills: ["Android", "iOS", "Kotlin", "Swift"] },
      { area: "Integration", skills: ["REST APIs", "GraphQL"] },
      { area: "Quality", skills: ["Unit Testing", "Accessibility"] },
      { area: "Delivery", skills: ["Git", "CI/CD"] },
    ],
  },
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Builds a matcher that respects word-ish boundaries even for tokens like "C++" or ".NET". */
function matcher(term: string) {
  return new RegExp(`(?<![a-z0-9])${escape(term.toLowerCase())}(?![a-z0-9+#])`, "i");
}

const COMPILED = SKILLS.map((s) => ({
  skill: s,
  patterns: [s.name, ...(s.aliases ?? [])]
    // Single letters ("R", "Go") are only trusted in their exact casing to avoid false positives.
    .map((t) => (t.length <= 2 ? new RegExp(`(?<![A-Za-z0-9])${escape(t)}(?![A-Za-z0-9+#])`) : matcher(t))),
}));

export function extractSkills(text: string): Skill[] {
  return COMPILED.filter(({ skill, patterns }) => (skill.name === "C" ? mentionsC(text) : patterns.some((p) => p.test(text)))).map(({ skill }) => skill);
}

/** The role that a title names, such as Backend Engineer for "Senior backend developer". */
export function namedRole(query: string): RoleProfile | undefined {
  const q = query.toLowerCase().trim();
  return ROLES.find((r) => r.title.toLowerCase() === q) ?? ROLES.find((r) => r.aliases.some((a) => q.includes(a)) || q.includes(r.title.toLowerCase()));
}

/** Also the first role that shares any word, so "Game Developer" gives Mobile Developer. */
export function findRole(query: string): RoleProfile | undefined {
  const q = query.toLowerCase().trim();
  return namedRole(query) ?? ROLES.find((r) => r.title.toLowerCase().split(" ").some((w) => w.length > 3 && q.includes(w)));
}
