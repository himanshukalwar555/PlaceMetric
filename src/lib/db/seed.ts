import { sql } from "drizzle-orm";
import type { Database } from "./index";
import { jobs, placementDrives } from "./schema";

type NewJob = Omit<typeof jobs.$inferInsert, "postedAt">;

const day = 86_400_000;

/** Seeds demo job listings and placement drives the first time an empty database boots. */
export async function seedIfEmpty(db: Database) {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(jobs);
  if ((row?.n ?? 0) > 0) return;
  const now = Date.now();
  const listings: NewJob[] = [
    { title: "Software Engineer I (Backend)", company: "Ledgerline", location: "Bengaluru", type: "full_time", mode: "hybrid", salaryMinLpa: 12, salaryMaxLpa: 18, experienceMin: 0, skills: ["Java", "Spring Boot", "PostgreSQL", "REST APIs", "System Design"], description: "Build payment reconciliation services processing millions of transactions a day. You'll own APIs end to end, write tests, and take part in on-call." },
    { title: "Frontend Engineer", company: "Kitepath", location: "Remote (India)", type: "full_time", mode: "remote", salaryMinLpa: 10, salaryMaxLpa: 16, experienceMin: 1, skills: ["React", "TypeScript", "Next.js", "CSS", "Accessibility"], description: "Craft the learner experience for an ed-tech product used by 2M students. Strong eye for accessibility and performance." },
    { title: "Data Analyst Intern", company: "Greenmart Retail", location: "Pune", type: "internship", mode: "onsite", salaryMinLpa: 3, salaryMaxLpa: 4.2, experienceMin: 0, skills: ["SQL", "Excel", "Power BI", "Statistics"], description: "Six-month internship analysing store performance and building weekly dashboards for regional managers. PPO on performance." },
    { title: "Machine Learning Engineer", company: "Vaani AI", location: "Hyderabad", type: "full_time", mode: "hybrid", salaryMinLpa: 18, salaryMaxLpa: 30, experienceMin: 2, skills: ["Python", "PyTorch", "LLMs", "MLOps", "Docker"], description: "Fine-tune and serve speech and language models for Indian languages. Experience shipping models to production required." },
    { title: "Full-Stack Developer", company: "Tiffinbox", location: "Mumbai", type: "full_time", mode: "onsite", salaryMinLpa: 7, salaryMaxLpa: 11, experienceMin: 0, skills: ["React", "Node.js", "MongoDB", "REST APIs", "Git"], description: "Early team at a food-delivery startup. Ship features across our customer app, kitchen dashboard and APIs." },
    { title: "DevOps Engineer", company: "Cloudnine Systems", location: "Chennai", type: "full_time", mode: "hybrid", salaryMinLpa: 9, salaryMaxLpa: 15, experienceMin: 1, skills: ["AWS", "Kubernetes", "Terraform", "CI/CD", "Linux"], description: "Run and automate multi-account AWS infrastructure for enterprise clients. Strong Linux fundamentals expected." },
    { title: "Associate Product Manager", company: "Ledgerline", location: "Bengaluru", type: "full_time", mode: "hybrid", salaryMinLpa: 16, salaryMaxLpa: 22, experienceMin: 0, skills: ["Product Strategy", "Analytics", "SQL", "Stakeholder Management", "Communication"], description: "Two-year APM programme rotating across payments and lending. Engineering background preferred." },
    { title: "Flutter Developer Intern", company: "Mandi Connect", location: "Remote (India)", type: "internship", mode: "remote", salaryMinLpa: 2.4, salaryMaxLpa: 3.6, experienceMin: 0, skills: ["Flutter", "Android", "REST APIs", "Git"], description: "Help farmers get fair prices: build features for our offline-first Flutter app." },
    { title: "Data Scientist", company: "Healthpulse", location: "Gurugram", type: "full_time", mode: "hybrid", salaryMinLpa: 14, salaryMaxLpa: 24, experienceMin: 1, skills: ["Python", "Machine Learning", "Statistics", "SQL", "Pandas"], description: "Model patient risk and hospital operations data. Clear communication with clinicians is part of the job." },
    { title: "Product Designer", company: "Kitepath", location: "Bengaluru", type: "full_time", mode: "hybrid", salaryMinLpa: 9, salaryMaxLpa: 15, experienceMin: 1, skills: ["Figma", "User Research", "Design Systems", "Interaction Design"], description: "Own end-to-end design for our assessments product, from research through to shipped UI." },
  ];
  await db.insert(jobs).values(listings.map((j, i) => ({ ...j, postedAt: new Date(now - i * 2 * day) })));

  const year = new Date().getFullYear();
  const years = [year, year + 1];
  const cs = ["Computer Science", "Information Technology", "Data Science / AI", "MCA / BCA"];
  await db.insert(placementDrives).values([
    { company: "Ledgerline", role: "Software Engineer I", ctcLpa: 16, location: "Bengaluru", driveDate: new Date(now + 9 * day), registrationDeadline: new Date(now + 4 * day), minCgpa: 7.5, eligibleBranches: cs, graduationYears: years, rounds: ["Online coding test", "Technical interview ×2", "Hiring manager"], skills: ["Problem Solving", "Java", "SQL"], description: "Product engineering roles across payments infrastructure." },
    { company: "Cloudnine Systems", role: "Graduate Engineer Trainee", ctcLpa: 6.5, location: "Chennai / Pune", driveDate: new Date(now + 15 * day), registrationDeadline: new Date(now + 10 * day), minCgpa: 6.5, eligibleBranches: [...cs, "Electronics", "Electrical"], graduationYears: years, rounds: ["Aptitude test", "Technical interview", "HR"], skills: ["Linux", "Problem Solving", "Communication"], description: "Mass recruitment for cloud operations and support engineering." },
    { company: "Greenmart Retail", role: "Business Analyst", ctcLpa: 8, location: "Pune", driveDate: new Date(now + 21 * day), registrationDeadline: new Date(now + 14 * day), minCgpa: 7, eligibleBranches: [...cs, "Mechanical", "Civil", "Electronics", "Electrical", "MBA", "Other"], graduationYears: years, rounds: ["Case study", "SQL test", "Panel interview"], skills: ["SQL", "Excel", "Communication"], description: "Analytics roles supporting supply chain and category teams." },
    { company: "Vaani AI", role: "ML Engineer (New Grad)", ctcLpa: 22, location: "Hyderabad", driveDate: new Date(now + 6 * day), registrationDeadline: new Date(now + 2 * day), minCgpa: 8, eligibleBranches: ["Computer Science", "Data Science / AI", "Electronics"], graduationYears: years, rounds: ["ML take-home", "Research discussion", "Coding interview"], skills: ["Python", "Machine Learning", "Deep Learning"], description: "Join the speech research team building models for 22 Indian languages." },
    { company: "Tiffinbox", role: "Full-Stack Developer", ctcLpa: 9, location: "Mumbai", driveDate: new Date(now - 5 * day), registrationDeadline: new Date(now - 10 * day), minCgpa: 6, eligibleBranches: cs, graduationYears: years, rounds: ["Assignment", "Technical interview", "Founder chat"], skills: ["React", "Node.js"], description: "Past drive, kept for reference." },
  ]);
}
