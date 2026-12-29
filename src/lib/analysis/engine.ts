/**
 * Deterministic career analysis engine.
 * - Runs standalone when no LLM key is configured (so the product always works).
 * - Supplies measured signals to the LLM so its scores stay grounded and consistent.
 */
import { refOf, type InterviewFeedback, type JobMatch, type ResumeAnalysis, type SkillGap } from "../ai/schemas";
import { clamp } from "../utils";
import { extractSkills, findRole, ROLES, SKILLS, type RoleProfile } from "./taxonomy";

const ACTION_VERBS = [
  "built", "led", "designed", "developed", "launched", "shipped", "created", "implemented", "improved",
  "reduced", "increased", "optimized", "automated", "architected", "delivered", "owned", "migrated",
  "scaled", "drove", "mentored", "analyzed", "streamlined", "negotiated", "established", "spearheaded",
  "engineered", "deployed", "refactored", "integrated", "accelerated", "achieved", "won", "managed",
];
const WEAK_PHRASES = ["responsible for", "worked on", "helped with", "assisted in", "involved in", "duties included", "tasked with"];
const SECTION_PATTERNS: Record<string, RegExp> = {
  summary: /\b(summary|profile|objective|about me)\b/i,
  experience: /\b(experience|employment|work history|internships?)\b/i,
  education: /\b(education|academics?|qualifications?)\b/i,
  skills: /\b(skills|technologies|tech stack|tools)\b/i,
  projects: /\b(projects?|portfolio)\b/i,
};

export type ResumeSignals = {
  wordCount: number;
  bullets: string[];
  quantifiedRatio: number;
  actionVerbRatio: number;
  weakPhrases: string[];
  sections: Record<string, boolean>;
  hasEmail: boolean;
  hasPhone: boolean;
  hasLinkedIn: boolean;
  hasPortfolio: boolean;
  firstPersonCount: number;
  skills: ReturnType<typeof extractSkills>;
};

const BULLET_MARK = /^\s*[•\-*–·▪●◦]\s+/;

export function splitBullets(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const marked = lines.filter((l) => BULLET_MARK.test(l));
  // Prefer explicitly bulleted lines; fall back to sentence-like lines for unformatted text.
  const source = marked.length >= 3 ? marked : lines;
  return source
    .map((l) => l.replace(BULLET_MARK, "").trim())
    .filter((l) => l.length >= 25 && l.split(/\s+/).length >= 5 && !/@|https?:\/\//.test(l));
}

/**
 * People paste up to 40,000 characters of anything here. Patterns that rescan the rest of the text from every
 * character take seconds on some of it, so each one below matches as little as it can (tests/engine.test.ts).
 */
export function measureResume(text: string): ResumeSignals {
  const bullets = splitBullets(text);
  const lower = text.toLowerCase();
  const quantified = bullets.filter((b) => /\d|%|\$|₹|\bx\b/i.test(b));
  const actioned = bullets.filter((b) => ACTION_VERBS.includes(b.split(/\s+/)[0]!.toLowerCase().replace(/[^a-z]/g, "")));
  return {
    wordCount: text.split(/\s+/).filter(Boolean).length,
    bullets,
    quantifiedRatio: bullets.length ? quantified.length / bullets.length : 0,
    actionVerbRatio: bullets.length ? actioned.length / bullets.length : 0,
    weakPhrases: WEAK_PHRASES.filter((p) => lower.includes(p)),
    sections: Object.fromEntries(Object.entries(SECTION_PATTERNS).map(([k, re]) => [k, re.test(text)])),
    hasEmail: /[\w.+-]@[\w-]+\.[\w.]/.test(text),
    hasPhone: /(\+?\d[\d\s().-]{8,}\d)/.test(text),
    hasLinkedIn: /linkedin\.com\//i.test(text),
    hasPortfolio: /(github\.com\/|behance\.net|dribbble\.com|https?:\/\/(?!(?:\w{1,9}\.)?linkedin\.))/i.test(text),
    firstPersonCount: (text.match(/\b(I|me|my)\b/g) ?? []).length,
    skills: extractSkills(text),
  };
}

function lengthScore(words: number) {
  if (words < 80) return 30;
  if (words < 150) return 62;
  if (words < 300) return 85;
  if (words <= 900) return 100;
  if (words <= 1300) return 75;
  return 50;
}

export function scoreSignals(s: ResumeSignals) {
  const sectionCount = Object.values(s.sections).filter(Boolean).length;
  const impact = clamp(25 + s.quantifiedRatio * 55 + s.actionVerbRatio * 30 - s.weakPhrases.length * 6);
  const clarity = clamp(lengthScore(s.wordCount) - Math.min(25, s.firstPersonCount * 3) - s.weakPhrases.length * 4);
  const structure = clamp(sectionCount * 18 + (s.bullets.length >= 6 ? 10 : 0));
  const keywords = clamp(20 + Math.min(s.skills.length, 16) * 5);
  const contact = clamp((s.hasEmail ? 40 : 0) + (s.hasPhone ? 20 : 0) + (s.hasLinkedIn ? 25 : 0) + (s.hasPortfolio ? 15 : 0));
  const ats = clamp(structure * 0.35 + keywords * 0.35 + contact * 0.15 + clarity * 0.15);
  const overall = clamp(impact * 0.3 + clarity * 0.15 + structure * 0.2 + keywords * 0.2 + contact * 0.15);
  return { impact, clarity, structure, keywords, contact, ats, overall };
}

const GERUND_VERB: Record<string, string> = { working: "Built", writing: "Wrote", building: "Built", developing: "Developed", creating: "Created", testing: "Tested", managing: "Managed", maintaining: "Maintained", designing: "Designed", handling: "Owned", supporting: "Supported" };

export function improveBullet(b: string): string {
  let core = b.replace(/\.$/, "").trim();
  for (const p of WEAK_PHRASES) core = core.replace(new RegExp(`^${p}\\s*`, "i"), "");
  let verb: string | undefined;
  const g = core.match(/^([a-z]+ing)\s+(?:on\s+|with\s+)?/i);
  if (g) {
    verb = GERUND_VERB[g[1]!.toLowerCase()];
    if (verb) core = core.slice(g[0].length);
  }
  const first = core.split(/\s+/)[0]!.toLowerCase();
  if (!verb && ACTION_VERBS.includes(first)) return `${core}, [result: e.g. cutting X by [N%] for [N] users]`;
  verb ??= /test/i.test(core) ? "Wrote" : /data|report|analy/i.test(core) ? "Analyzed" : /team|lead|mentor/i.test(core) ? "Led" : "Built";
  core = core.charAt(0).toLowerCase() + core.slice(1);
  return `${verb} ${core}, [result: e.g. cutting X by [N%] for [N] users]`;
}

function rankRoles(skillNames: Set<string>) {
  return ROLES.map((r) => {
    const req = [...r.critical, ...r.important];
    const hit = req.filter((s) => skillNames.has(s)).length;
    return { title: r.title, fit: clamp((hit / req.length) * 110) };
  })
    .sort((a, b) => b.fit - a.fit)
    .slice(0, 3);
}

export function analyzeResumeHeuristically(text: string): ResumeAnalysis {
  const s = measureResume(text);
  const sc = scoreSignals(s);
  const names = new Set(s.skills.map((k) => k.name));
  const improvements: ResumeAnalysis["improvements"] = [];

  if (s.quantifiedRatio < 0.4)
    improvements.push({
      issue: `Only ${Math.round(s.quantifiedRatio * 100)}% of your bullets include a number`,
      suggestion: "Add a measurable result to each bullet: time saved, revenue, users, latency, accuracy or team size.",
      priority: "high",
    });
  if (s.weakPhrases.length)
    improvements.push({
      issue: `Passive phrasing found: "${s.weakPhrases.join('", "')}"`,
      suggestion: "Start each bullet with a strong past-tense verb that names what you did (built, led, reduced).",
      priority: "high",
    });
  if (!s.hasLinkedIn)
    improvements.push({ issue: "No LinkedIn URL", suggestion: "Add your LinkedIn profile next to your email; recruiters check it first.", priority: "medium" });
  if (!s.hasPortfolio)
    improvements.push({ issue: "No portfolio or GitHub link", suggestion: "Link work people can open: a GitHub profile, live project, or case study.", priority: "medium" });
  for (const [sec, present] of Object.entries(s.sections))
    if (!present)
      improvements.push({ issue: `No "${sec}" section detected`, suggestion: `Add a clearly titled ${sec} heading so ATS parsers can map your content.`, priority: sec === "experience" || sec === "skills" ? "high" : "low" });
  if (s.wordCount > 1000)
    improvements.push({ issue: `${s.wordCount} words is long for most roles`, suggestion: "Trim to one page (about 450–800 words) unless you have 10+ years of experience.", priority: "medium" });
  if (s.firstPersonCount > 3)
    improvements.push({ issue: "Frequent first-person pronouns", suggestion: 'Drop "I" and "my"; resume bullets read better as implied first person.', priority: "low" });

  const strengths: string[] = [];
  if (s.skills.length >= 8) strengths.push(`Broad, keyword-rich skill set (${s.skills.length} recognised skills)`);
  if (s.quantifiedRatio >= 0.4) strengths.push("Bullets back up claims with numbers");
  if (s.actionVerbRatio >= 0.5) strengths.push("Most bullets open with strong action verbs");
  if (s.sections.projects) strengths.push("Includes projects that show hands-on work");
  if (s.hasLinkedIn && s.hasEmail) strengths.push("Complete contact details for recruiters");
  if (!strengths.length) strengths.push("A solid base to build on — the fixes below will lift your score quickly");

  const weak = s.bullets
    .filter((b) => !/\d/.test(b) || s.weakPhrases.some((p) => b.toLowerCase().includes(p)))
    .slice(0, 3);

  const tone = sc.overall >= 75 ? "Interview-ready with minor polish" : sc.overall >= 55 ? "Promising, but impact is under-sold" : "Needs restructuring before you apply";

  return {
    overallScore: sc.overall,
    atsScore: sc.ats,
    headline: tone,
    summary: `Your resume scores ${sc.overall}/100. ${sc.impact < 60 ? "The biggest lever is showing measurable impact in your bullets." : "Your bullets show impact well."} ${sc.keywords < 60 ? "Add more role-specific keywords so ATS filters surface you." : "Keyword coverage is healthy for ATS filters."}`,
    sections: [
      { name: "Impact", score: sc.impact, feedback: `${Math.round(s.quantifiedRatio * 100)}% of bullets are quantified; ${Math.round(s.actionVerbRatio * 100)}% open with an action verb.` },
      { name: "Clarity", score: sc.clarity, feedback: `${s.wordCount} words${s.wordCount < 150 ? " — on the brief side; add detail to projects and experience" : ""}. ${s.weakPhrases.length ? "Some passive phrasing to tighten." : "Language is direct."}` },
      { name: "Structure", score: sc.structure, feedback: `Found ${Object.entries(s.sections).filter(([, v]) => v).map(([k]) => k).join(", ") || "no standard sections"}.` },
      { name: "Keywords", score: sc.keywords, feedback: `${s.skills.length} recognised skills across ${new Set(s.skills.map((k) => k.category)).size} categories.` },
      { name: "Contact & links", score: sc.contact, feedback: [s.hasEmail && "email", s.hasPhone && "phone", s.hasLinkedIn && "LinkedIn", s.hasPortfolio && "portfolio"].filter(Boolean).join(", ") || "Missing contact details" },
    ],
    strengths: strengths.slice(0, 5),
    improvements: improvements.slice(0, 7),
    extractedSkills: s.skills.map((k) => ({ name: k.name, category: k.category })),
    bulletRewrites: weak.map((b) => ({ original: b, improved: improveBullet(b), why: "Leads with an action verb and makes room for a measurable outcome." })),
    suggestedRoles: rankRoles(names),
  };
}

export function resolveRole(targetRole: string): RoleProfile {
  return (
    findRole(targetRole) ?? {
      // Unknown role: build a generic profile from the most common technical skills.
      title: targetRole,
      aliases: [],
      critical: ["Communication", "Problem Solving", "Git"],
      important: ["SQL", "Python", "Collaboration", "Agile"],
      niceToHave: ["Leadership", "Analytics"],
      areas: [
        { area: "Core craft", skills: ["Problem Solving", "Python", "SQL"] },
        { area: "Delivery", skills: ["Git", "Agile"] },
        { area: "People", skills: ["Communication", "Collaboration", "Leadership"] },
      ],
    }
  );
}

/** The skills of the three phases of the roadmap: what is missing, or else what the role asks for, to go deeper. */
export function roadmapSkills(resumeText: string, targetRole: string) {
  const role = resolveRole(targetRole);
  const have = new Set(extractSkills(resumeText).map((s) => s.name));
  return [role.critical, role.important, role.niceToHave].map((skills) => {
    const missing = skills.filter((s) => !have.has(s));
    return missing.length ? missing : skills;
  });
}

type Teaches = { skills: string[] };
/** The first offered resource for each skill, one that is mainly about it if there is one. */
const citeFor = (skills: string[], offered: Teaches[]) =>
  skills.flatMap((skill) => {
    const main = offered.findIndex((r) => r.skills[0] === skill);
    const index = main >= 0 ? main : offered.findIndex((r) => r.skills.includes(skill));
    return index >= 0 ? [{ skill, ref: refOf(index) }] : [];
  });

/** `offered` are the resources that the roadmap may cite, as in the prompt. */
export function skillGapHeuristically(resumeText: string, targetRole: string, offered: Teaches[] = []): SkillGap {
  const role = resolveRole(targetRole);
  const have = new Set(extractSkills(resumeText).map((s) => s.name));
  const freq = (name: string) => {
    const sk = SKILLS.find((s) => s.name === name);
    const terms = [name, ...(sk?.aliases ?? [])].map((t) => t.toLowerCase());
    const lower = resumeText.toLowerCase();
    return terms.reduce((n, t) => n + lower.split(t).length - 1, 0);
  };
  const all = [
    ...role.critical.map((n) => ({ n, w: 3, imp: "critical" as const })),
    ...role.important.map((n) => ({ n, w: 2, imp: "important" as const })),
    ...role.niceToHave.map((n) => ({ n, w: 1, imp: "nice_to_have" as const })),
  ];
  const total = all.reduce((a, x) => a + x.w, 0);
  const got = all.filter((x) => have.has(x.n)).reduce((a, x) => a + x.w, 0);
  const readiness = clamp((got / total) * 100);

  const matched = all
    .filter((x) => have.has(x.n))
    .map((x) => ({ name: x.n, strength: freq(x.n) >= 3 ? ("strong" as const) : freq(x.n) === 2 ? ("working" as const) : ("basic" as const) }));
  const missing = all
    .filter((x) => !have.has(x.n))
    .map((x) => ({
      name: x.n,
      importance: x.imp,
      reason:
        x.imp === "critical"
          ? `Screened for in most ${role.title} job posts.`
          : x.imp === "important"
            ? `Common in mid-level ${role.title} interviews.`
            : "Differentiates you from other candidates.",
    }));

  const radar = role.areas.map((a) => ({
    area: a.area,
    required: clamp(70 + a.skills.filter((s) => role.critical.includes(s)).length * 8),
    current: clamp((a.skills.filter((s) => have.has(s)).length / Math.min(a.skills.length, 3)) * 85),
  }));

  const critical = missing.filter((m) => m.importance === "critical").map((m) => m.name);
  const [first, important, nice] = roadmapSkills(resumeText, targetRole) as [string[], string[], string[]];

  const phase = (title: string, skills: string[], weeks: number, project: string) => ({
    title,
    weeks,
    goals: skills.slice(0, 4).map((s) => `Get to working proficiency in ${s}`),
    project,
    resources: [...new Set(citeFor(skills.slice(0, 4), offered).map((c) => c.ref))],
  });

  const roadmap = [
    critical.length
      ? phase("Close the screening gaps", critical, Math.min(8, 2 + critical.length * 2), `A small ${role.title.toLowerCase()} project that uses ${critical.slice(0, 2).join(" and ")} end to end.`)
      : phase("Deepen your strongest skills", first, 3, `Rebuild a past project with production-quality tests and documentation.`),
    phase("Build interview depth", important, 4, `Ship a portfolio piece featuring ${important.slice(0, 2).join(" + ")} and write up the trade-offs.`),
    phase("Stand out", nice, 3, `Contribute to an open-source project or publish a technical case study.`),
  ];

  return {
    targetRole: role.title,
    readiness,
    summary: `You cover ${matched.length} of ${all.length} skills employers look for in a ${role.title}. ${critical.length ? `Start with ${critical.slice(0, 3).join(", ")} — they're screened for first.` : "You have every critical skill; focus on depth and proof."}`,
    matchedSkills: matched,
    missingSkills: missing,
    radar,
    roadmap,
  };
}

const STOP = new Set("the and for with you our are will that this from have your who all can job role team work able ability strong experience years year plus using use etc including within across about more must should".split(" "));

/** The skills that a job description names, by whether the resume has them. */
export function compareSkills(resumeText: string, jd: string) {
  const jdSkills = extractSkills(jd).map((s) => s.name);
  const resumeSkills = new Set(extractSkills(resumeText).map((s) => s.name));
  return { jdSkills, matched: jdSkills.filter((s) => resumeSkills.has(s)), missing: jdSkills.filter((s) => !resumeSkills.has(s)) };
}

/** `offered` are the resources that it may cite, as in the prompt. */
export function jobMatchHeuristically(resumeText: string, jd: string, offered: Teaches[] = []): JobMatch {
  const { jdSkills, matched, missing } = compareSkills(resumeText, jd);
  const cited = citeFor(missing, offered);

  // Secondary signal: overlap of meaningful words (catches domain terms outside the taxonomy).
  const words = (t: string) => new Set((t.toLowerCase().match(/[a-z][a-z+#.-]{3,}/g) ?? []).filter((w) => !STOP.has(w)));
  const jdWords = words(jd);
  const rWords = words(resumeText);
  const overlap = [...jdWords].filter((w) => rWords.has(w)).length / Math.max(1, jdWords.size);

  const yearsReq = Number(jd.match(/(?<!\d)(\d{1,2})\+?\s*(?:years|yrs)/i)?.[1] ?? 0);
  const skillRatio = jdSkills.length ? matched.length / jdSkills.length : overlap;
  const matchScore = clamp(skillRatio * 75 + overlap * 40);
  const verdict = matchScore >= 80 ? "strong_match" : matchScore >= 60 ? "good_match" : matchScore >= 40 ? "stretch" : "poor_match";

  const firstLine = jd.split(/\n/).map((l) => l.trim()).find((l) => l.length > 3 && l.length < 90) ?? "This role";
  const titleMatch = jd.match(/(?:job title|position|role)\s*[:\-]\s*(.+)/i)?.[1]?.trim();
  const companyMatch =
    jd.match(/^[ \t\u00a0]*(?:[Cc]ompany|[Ee]mployer|[Oo]rgani[sz]ation)\s*[:\-][ \t]*([A-Z][\w&.]+(?:[ \t][A-Z][\w&.]+)?)/m)?.[1] ??
    jd.match(/\b(?:[Aa]bout|[Aa]t|[Jj]oin)[ \t]+([A-Z][\w&.]+(?:[ \t][A-Z][\w&.]+)?)/)?.[1] ??
    null;
  const jobTitle = (titleMatch ?? firstLine).slice(0, 120);

  return {
    jobTitle,
    company: companyMatch,
    matchScore,
    verdict,
    summary: `You match ${matched.length} of ${jdSkills.length || "the"} skills this posting asks for${yearsReq ? ` and it asks for ${yearsReq}+ years of experience` : ""}. ${missing.length ? `Address ${missing.slice(0, 3).join(", ")} in your resume or cover letter before applying.` : "Your skills line up with every requirement we detected."}`,
    matchedKeywords: matched,
    missingKeywords: missing,
    strengths: matched.slice(0, 4).map((s) => `Your ${s} experience matches a listed requirement`),
    gaps: missing.slice(0, 4).map((s) => `${s} is requested but not visible on your resume`),
    tailoringTips: [
      ...missing.slice(0, 3).map((s) => `If you've used ${s}, add it to a bullet with the outcome — not just the skills list.`),
      `Mirror the posting's wording for the job title in your summary line.`,
      `Move your most relevant project to the top of the experience section.`,
    ],
    coverLetterOpener: `I'm applying for the ${jobTitle} role because it sits where my experience is strongest: ${matched.slice(0, 3).join(", ") || "building and shipping real projects"}. In my recent work I [one concrete result with a number], and I'd like to bring that same focus to your team.`,
    resources: cited
      .filter((c, i) => cited.findIndex((d) => d.ref === c.ref) === i)
      .slice(0, 4)
      .map(({ ref, skill }) => ({ resource: ref, why: `Teaches ${skill}, which the posting asks for.` })),
  };
}

// ── Interview ───────────────────────────────────────────
export const QUESTION_BANK: Record<"behavioral" | "technical" | "system_design", string[]> = {
  behavioral: [
    "Tell me about a project you're proud of. What was your specific contribution?",
    "Describe a time you disagreed with a teammate. How did you resolve it?",
    "Tell me about a deadline you were at risk of missing. What did you do?",
    "Give an example of feedback that changed how you work.",
    "Describe a situation where you had to learn something quickly to deliver.",
  ],
  technical: [
    "Walk me through how you'd debug a feature that works locally but fails in production.",
    "Explain a technical trade-off you made recently and what you'd do differently.",
    "How do you decide what to test, and at which level?",
    "Describe how you would make a slow page or endpoint fast. Where do you start?",
    "What happens, step by step, when a user submits a form in an app you've built?",
  ],
  system_design: [
    "Design a URL shortener that handles 10,000 writes per second. Start with the API.",
    "How would you design the notifications system for a job platform like this one?",
    "Your database is the bottleneck. Walk me through your options.",
    "How would you make this service resilient to a regional cloud outage?",
    "Design rate limiting for a public API used by thousands of clients.",
  ],
};

export function nextMockQuestion(mode: keyof typeof QUESTION_BANK, asked: number) {
  const bank = QUESTION_BANK[mode];
  return bank[asked % bank.length]!;
}

export function scoreAnswer(answer: string) {
  const words = answer.split(/\s+/).filter(Boolean).length;
  const hasNumbers = /\d/.test(answer);
  const star = ["situation", "task", "action", "result", "because", "so that", "as a result", "learned"].filter((k) => answer.toLowerCase().includes(k)).length;
  const length = words < 25 ? 1 : words < 60 ? 2 : words < 220 ? 3 : 2;
  return Math.max(1, Math.min(5, length + (hasNumbers ? 1 : 0) + (star >= 2 ? 1 : 0)));
}

export function mockCoaching(answer: string) {
  const rating = scoreAnswer(answer);
  return rating >= 4
      ? "Good — that answer has a clear structure and a concrete outcome."
      : rating === 3
        ? "Decent answer. To make it land harder, finish with the measurable result and what you learned."
        : "Let's tighten that. Try the STAR shape: the situation, your task, the actions *you* took, and the result with a number.";
}

export const mockInterviewReply = (mode: keyof typeof QUESTION_BANK, answer: string, asked: number) => `${mockCoaching(answer)}\n\nNext question: ${nextMockQuestion(mode, asked)}`;

export function interviewFeedbackHeuristically(messages: { role: "user" | "assistant"; content: string }[]): InterviewFeedback {
  const pairs: { question: string; answer: string }[] = [];
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i]!;
    const next = messages[i + 1];
    if (m.role === "assistant" && next?.role === "user") {
      const q = m.content.split("Next question:").pop()!.trim();
      pairs.push({ question: q, answer: next.content });
    }
  }
  const reviews = pairs.map((p) => {
    const rating = scoreAnswer(p.answer);
    return {
      question: p.question.slice(0, 200),
      rating,
      note: rating >= 4 ? "Clear and specific." : /\d/.test(p.answer) ? "Add more structure: situation → action → result." : "Include a concrete, measurable outcome.",
    };
  });
  const avg = reviews.length ? reviews.reduce((a, r) => a + r.rating, 0) / reviews.length : 0;
  return {
    score: clamp(avg * 20),
    summary: reviews.length
      ? `You answered ${reviews.length} question${reviews.length > 1 ? "s" : ""} with an average rating of ${avg.toFixed(1)}/5.`
      : "Answer at least one question to get feedback.",
    strengths: reviews.some((r) => r.rating >= 4) ? ["Some answers had strong structure and specifics"] : ["You engaged with every question asked"],
    improvements: [
      "End each answer with the result, ideally as a number",
      "Say what *you* did, not just what the team did",
      "Keep answers to about 1–2 minutes when spoken (120–250 words)",
    ],
    answerReviews: reviews,
  };
}
