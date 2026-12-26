import { sql } from "drizzle-orm";
import type { Database } from "./index";
import { dedupeKey } from "../jobs/dedupe";
import { jobs } from "./schema";

type DemoJob = Omit<typeof jobs.$inferInsert, "source" | "sourceId" | "dedupeKey" | "publisher" | "postedAt"> & { city: NonNullable<typeof jobs.$inferInsert.city> };

const day = 86_400_000;

/**
 * Seeds demo job listings into an empty local PGlite database. Called only for PGlite
 * (see db/index.ts): real job data in Neon comes from the licensed job APIs.
 */
export async function seedIfEmpty(db: Database) {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(jobs);
  if ((row?.n ?? 0) > 0) return;
  const now = Date.now();
  const listings: DemoJob[] = [
    { title: "Software Engineer I (Backend)", company: "Ledgerline", role: "Backend Engineer", city: "Bengaluru", location: "Bengaluru", type: "full_time", mode: "hybrid", salaryMinLpa: 12, salaryMaxLpa: 18, experienceMin: 0, skills: ["Java", "Spring Boot", "PostgreSQL", "REST APIs", "System Design"], description: "Build payment reconciliation services processing millions of transactions a day. You'll own APIs end to end, write tests, and take part in on-call." },
    { title: "Frontend Engineer", company: "Kitepath", role: "Frontend Engineer", city: "Remote", location: "Remote (India)", type: "full_time", mode: "remote", salaryMinLpa: 10, salaryMaxLpa: 16, experienceMin: 1, skills: ["React", "TypeScript", "Next.js", "CSS", "Accessibility"], description: "Craft the learner experience for an ed-tech product used by 2M students. Strong eye for accessibility and performance." },
    { title: "Data Analyst Intern", company: "Greenmart Retail", role: "Data Analyst", city: "Pune", location: "Pune", type: "internship", mode: "onsite", salaryMinLpa: 3, salaryMaxLpa: 4.2, experienceMin: 0, skills: ["SQL", "Excel", "Power BI", "Statistics"], description: "Six-month internship analysing store performance and building weekly dashboards for regional managers. PPO on performance." },
    { title: "Machine Learning Engineer", company: "Vaani AI", role: "Machine Learning Engineer", city: "Hyderabad", location: "Hyderabad", type: "full_time", mode: "hybrid", salaryMinLpa: 18, salaryMaxLpa: 30, experienceMin: 2, skills: ["Python", "PyTorch", "LLMs", "MLOps", "Docker"], description: "Fine-tune and serve speech and language models for Indian languages. Experience shipping models to production required." },
    { title: "Full-Stack Developer", company: "Tiffinbox", role: "Full-Stack Engineer", city: "Mumbai", location: "Mumbai", type: "full_time", mode: "onsite", salaryMinLpa: 7, salaryMaxLpa: 11, experienceMin: 0, skills: ["React", "Node.js", "MongoDB", "REST APIs", "Git"], description: "Early team at a food-delivery startup. Ship features across our customer app, kitchen dashboard and APIs." },
    { title: "DevOps Engineer", company: "Cloudnine Systems", role: "DevOps Engineer", city: "Chennai", location: "Chennai", type: "full_time", mode: "hybrid", salaryMinLpa: 9, salaryMaxLpa: 15, experienceMin: 1, skills: ["AWS", "Kubernetes", "Terraform", "CI/CD", "Linux"], description: "Run and automate multi-account AWS infrastructure for enterprise clients. Strong Linux fundamentals expected." },
    { title: "Associate Product Manager", company: "Ledgerline", role: "Product Manager", city: "Bengaluru", location: "Bengaluru", type: "full_time", mode: "hybrid", salaryMinLpa: 16, salaryMaxLpa: 22, experienceMin: 0, skills: ["Product Strategy", "Analytics", "SQL", "Stakeholder Management", "Communication"], description: "Two-year APM programme rotating across payments and lending. Engineering background preferred." },
    { title: "Flutter Developer Intern", company: "Mandi Connect", role: "Mobile Developer", city: "Remote", location: "Remote (India)", type: "internship", mode: "remote", salaryMinLpa: 2.4, salaryMaxLpa: 3.6, experienceMin: 0, skills: ["Flutter", "Android", "REST APIs", "Git"], description: "Help farmers get fair prices: build features for our offline-first Flutter app." },
    { title: "Data Scientist", company: "Healthpulse", role: "Data Scientist", city: "Delhi NCR", location: "Gurugram", type: "full_time", mode: "hybrid", salaryMinLpa: 14, salaryMaxLpa: 24, experienceMin: 1, skills: ["Python", "Machine Learning", "Statistics", "SQL", "Pandas"], description: "Model patient risk and hospital operations data. Clear communication with clinicians is part of the job." },
    { title: "Product Designer", company: "Kitepath", role: "Product Designer", city: "Bengaluru", location: "Bengaluru", type: "full_time", mode: "hybrid", salaryMinLpa: 9, salaryMaxLpa: 15, experienceMin: 1, skills: ["Figma", "User Research", "Design Systems", "Interaction Design"], description: "Own end-to-end design for our assessments product, from research through to shipped UI." },
  ];
  await db.insert(jobs).values(
    listings.map((j, i) => ({ ...j, source: "demo" as const, sourceId: `demo-${i + 1}`, dedupeKey: dedupeKey(j), publisher: j.company, postedAt: new Date(now - i * 2 * day) })),
  );
}
