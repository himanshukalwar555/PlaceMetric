/**
 * Links that lead to the person: LinkedIn, GitHub, coding and social profiles, portfolios and personal sites.
 * As in contacts.ts, every quantifier is bounded and every pattern is anchored to the start of a token.
 */
import { SKILLS } from "../../analysis/taxonomy";
import { EMAILS } from "./contacts";
import { PLACEHOLDER } from "./placeholders";
import { NOT_NAMES } from "./words";

const PATH = String.raw`[^\s|,;<>()\[\]{}"'•·]{0,200}`;

// ── LinkedIn and GitHub ─────────────────────────────────
const LINKEDIN = new RegExp(String.raw`(?<![\w.@-])(?:https?:\/\/)?(?:[\w-]{1,20}\.){0,2}(?:linkedin\.com|lnkd\.in)\/(?:(?:in|pub)\/\s?)?${PATH}`, "giu");
const GITHUB = new RegExp(String.raw`(?<![\w.@-])(?:(?:https?:\/\/)?(?:[\w-]{1,20}\.){0,2}github(?:usercontent)?\.com\/\s?|git@github\.com:)${PATH}`, "giu");
const GITHUB_PAGES = new RegExp(String.raw`(?<![\w.@-])(?:https?:\/\/)?[\w-]{1,39}\.github\.io(?:\/${PATH})?`, "giu");
/** Narrow columns wrap links before the username or at a hyphen in it; join them so the tail isn't left behind. A slash after the username ends the link. */
const WRAPPED_LINK = /((?:[Ll]inked[Ii]n\.com\/(?:in\/)?|[Gg]it[Hh]ub\.com\/|(?:[Ll]eet[Cc]ode|[Kk]aggle|[Hh]acker[Rr]ank)\.com\/(?:u\/|profile\/)?|https?:\/\/)(?:[^\s|,;]{0,200}[-_])?)\n(?=[a-z0-9])/gu;
const joinLinks = (text: string) => text.replace(WRAPPED_LINK, "$1");
/** A LinkedIn path on its own, as shown next to an icon: "in/priya-sharma-1234", or "in/priyasharma" with nothing around it. */
const BARE_LINKEDIN = /(?<![\p{L}\p{N}/._-])in\/(?=[\w%-]{0,60}[-\d])[\w%-]{5,100}|(?<=(?:^|[|•·\n])[^\p{L}\p{N}|•·\n]{0,3})in\/[\w%-]{4,100}(?=\s{0,2}(?:$|[|•·\n]))/gu;
/** "LinkedIn: priya-sharma", "GitHub/priyas". The handle, and what follows it, are checked by isHandle. */
const LABELLED_HANDLE = /(?<![\p{L}\p{N}./@-])(linkedin|github)((?:\s(?:id|handle|profile|username|url))?\s{0,2}[:/–-]\s{0,2}(?:in\/)?@?)([\w-]{3,60})(?![\w./-]|:\/\/)(?=(.{0,8}))/giu;

const SKILL_WORDS = new Set(SKILLS.flatMap((s) => [s.name, ...(s.aliases ?? [])]).map((s) => s.toLowerCase()));

/**
 * Handles carry a digit, hyphen or underscore, or are one lower-case word: not "GitHub: Actions", "GitHub/GitLab" or
 * "GitHub: built a CLI". A second site may follow: "GitHub: psdev and LinkedIn: ...".
 */
function isHandle(separator: string, handle: string, after: string) {
  if (SKILL_WORDS.has(handle.toLowerCase())) return false;
  if (/[\d_-]/.test(handle)) return true;
  return handle === handle.toLowerCase() && !/[–-]/.test(separator) && !/^ +(?!and \p{Lu})\p{Ll}/u.test(after);
}

// ── Other profiles and personal sites ───────────────────
/** Any address written in full: a portfolio, a live demo and a certificate all lead to the person. */
const FULL_URL = new RegExp(String.raw`(?<![\p{L}\p{N}@])(?:https?:\/\/|www\.)${PATH}`, "giu");
/** Sites where a page belongs to one person, however they are capitalised ("LeetCode.com/u/priya98"), and link shorteners. */
const PROFILE_LINK = new RegExp(
  String.raw`(?<![\w.@/-])(?:[\w-]{1,40}\.){0,3}(?:leetcode|hackerrank|hackerearth|codechef|codeforces|topcoder|atcoder|spoj|codewars|geeksforgeeks|interviewbit|codingninjas|kaggle|huggingface|gitlab|bitbucket|stackoverflow|medium|hashnode|dev|behance|dribbble|codepen|replit|devpost|devfolio|unstop|credly|topmate|linktr|about|twitter|x|instagram|facebook|fb|youtube|t|wa|quora|reddit|researchgate|orcid|tryhackme|hackthebox|peerlist|wellfound|notion|youtu|bit|tinyurl|cutt|rebrand|goo|forms)\.(?:com|org|net|io|co|in|ee|me|dev|to|so|be|ly|gl|gle)\/${PATH}`,
  "giu",
);
/** A name in front of a host that gives people one: "priyasharma.vercel.app", "priya.medium.com". */
const HOSTED_SITE = new RegExp(
  String.raw`(?<![\w.@/-])(?:[\w-]{1,63}\.){1,3}(?:(?:vercel|netlify|web|streamlit|replit|framer)\.app|(?:pages|hashnode)\.dev|(?:gitlab|itch|webflow)\.io|notion\.site|framer\.website|carrd\.co|repl\.co|surge\.sh|behance\.net|blogspot\.in|(?:medium|substack|wordpress|wixsite|weebly|tumblr|blogspot|onrender|herokuapp|firebaseapp)\.com)(?![\w-])(?:\/${PATH})?`,
  "giu",
);

const TLD = "(?:com|org|net|in|co|io|dev|me|app|tech|xyz|site|online|info|page|blog|codes|space|live|website|ai|design|studio|link|bio|cloud|engineer|us|uk|ca|eu)";
/** An address without https:// or www. Its name has three characters or more: "b.tech/m.tech" is a pair of degrees. */
const site = (character: string) => String.raw`(?:[${character}]{1,63}\.){0,3}[${character}]{3,63}\.(?:(?:co|ac|org|net|edu|gov)\.)?${TLD}(?![\p{L}\p{N}@_-]|\.\p{L})`;
/** In running text only lower case is an address: "Booking.com" is an employer. */
const SITE = site("a-z0-9-");
const TOKEN = String.raw`(?<![\p{L}\p{N}@._/-])`;
const SITE_WITH_PATH = new RegExp(String.raw`${TOKEN}${SITE}\/${PATH}`, "gu");
const LABELLED_SITE = new RegExp(
  String.raw`(?<!\p{L})((?:portfolio|(?:personal\s)?web\s?(?:site|page)|personal\s(?:site|page)|home\s?page|blog)(?:\s(?:link|url|address))?(?:\s{0,2}[:(–-]\s{0,2}|\s))(${site(String.raw`\w-`)}(?:\/${PATH})?)`,
  "giu",
);
const SITE_ON_ITS_OWN = new RegExp(String.raw`^([^\p{L}\p{N}\n[]{0,4})${SITE}(?=[^\p{L}\p{N}\n]{0,3}$)`, "gmu");
/** Technologies and courses that are written like an address. */
const NOT_SITES = /^(?:(?:asp|vb|ado|ml|diagrams)\.net|(?:socket|draw|keras)\.io|(?:deeplearning|fast|open)\.ai)(?:\/|$)/i;

/** "LeetCode: priya98", "HackerRank (@priya_98)", "Twitter - @priya". Checked by isProfileHandle. */
const PROFILE_HANDLE = new RegExp(
  String.raw`(?<![\p{L}\p{N}./@-])(leet\s?code|hacker\s?rank|hacker\s?earth|code\s?chef|code\s?forces|top\s?coder|at\s?coder|spoj|code\s?wars|geeks\s?for\s?geeks|gfg|interview\s?bit|coding\s?ninjas|code\s?360|kaggle|hugging\s?face|git\s?lab|bit\s?bucket|stack\s?overflow|behance|dribbble|code\s?pen|hashnode|devpost|try\s?hack\s?me|hack\s?the\s?box|twitter|instagram|facebook|telegram|skype|discord)((?:\s(?:id|handle|profile|username|account))?\s{0,2}[:(/–-]\s{0,2}(?:live:)?@?)([\w.-]{3,40}(?:#\d{4})?)(?![\w/-]|:\/\/)(?=(.{0,8}))`,
  "giu",
);
/** What people write about a site instead of a handle: "LeetCode: 500+ solved", "Codeforces: specialist", "LeetCode: blind75". */
const NOT_HANDLES = new Set(
  `solved solving solver rated rating ranked rank top over about around nearly more than global highest max maximum min current badge badges star stars active daily days level completed participated participant
  contributor contest contests problem problems question questions streak easy medium hard expert master grandmaster candidate specialist pupil newbie knight guardian novice beginner basic intermediate advanced
  gold silver bronze platinum blind neetcode striver grind div profile username notebook notebooks dataset datasets competition competitions kernels solution solutions practice arrays strings trees graphs marketing ads reels
  leetcode hackerrank hackerearth codechef codeforces geeksforgeeks gfg kaggle github gitlab bitbucket linkedin`.split(/\s+/),
);

/** A handle here carries a digit or underscore, or an @ in front, or is a lower-case word with nothing after it. College roll numbers may start with digits: "21bcs045". */
function isProfileHandle(separator: string, handle: string, after: string) {
  const word = handle.toLowerCase().replace(/[\d._-]+$/, "");
  if (!word || NOT_HANDLES.has(word) || SKILL_WORDS.has(word) || NOT_NAMES.has(word) || /^\d(?!\d[a-z]{2,4}\d)/i.test(handle)) return false;
  if (separator.endsWith("@") || /[\d_]/.test(handle)) return true;
  return handle === handle.toLowerCase() && /^\s{0,2}(?:$|[|•·)/]|,?\s{0,2}\p{Lu}|and \p{Lu})/u.test(after);
}

export function redactLinks(text: string) {
  const unlessTechnology = (address: string) => (NOT_SITES.test(address) ? address : PLACEHOLDER.link);
  return joinLinks(text)
    .replace(LINKEDIN, PLACEHOLDER.linkedin)
    .replace(GITHUB, PLACEHOLDER.github)
    .replace(GITHUB_PAGES, PLACEHOLDER.github)
    .replace(FULL_URL, PLACEHOLDER.link)
    .replace(PROFILE_LINK, PLACEHOLDER.link)
    .replace(HOSTED_SITE, PLACEHOLDER.link)
    .replace(SITE_WITH_PATH, unlessTechnology)
    // Without a colon only lower case is an address: "Wrote a blog ASP.NET developers read".
    .replace(LABELLED_SITE, (all, label: string, address: string) => (NOT_SITES.test(address) || (/\p{L}\s$/u.test(label) && /\p{Lu}/u.test(address)) ? all : label + PLACEHOLDER.link))
    .replace(SITE_ON_ITS_OWN, (all, before: string) => before + unlessTechnology(all.slice(before.length)))
    .replace(BARE_LINKEDIN, PLACEHOLDER.linkedin)
    .replace(LABELLED_HANDLE, (all, name: string, separator: string, handle: string, after: string) =>
      isHandle(separator, handle, after) ? `${name}${separator}${name.toLowerCase() === "github" ? PLACEHOLDER.github : PLACEHOLDER.linkedin}` : all,
    )
    .replace(PROFILE_HANDLE, (all, name: string, separator: string, handle: string, after: string) => (isProfileHandle(separator, handle, after) ? `${name}${separator}${PLACEHOLDER.link}` : all));
}

const CONTACT_LINE = /^.*\[(?:EMAIL|PHONE|LINKEDIN_URL|GITHUB_URL|LINK|DATE_OF_BIRTH|ID_NUMBER)\].*$/gm;
const SITE_IN_CONTACT_LINE = new RegExp(String.raw`(?<=^|[|•·,;\]]\s{0,3})${SITE}(?=\s{0,3}(?:$|[|•·,;[]))|${TOKEN}${SITE}(?=\s{1,3}\[(?:EMAIL|PHONE|LINKEDIN_URL|GITHUB_URL|LINK)\])`, "gu");

/** "psdev.in | [EMAIL]": on a line of contact details, a bare address is the person's own site. Runs after the other details are gone. */
export const redactSitesInContactLines = (text: string) =>
  text.replace(CONTACT_LINE, (line) => line.replace(SITE_IN_CONTACT_LINE, (address) => (NOT_SITES.test(address) ? address : PLACEHOLDER.link)));

const PROFILE_USERNAME =
  /(?:leetcode\.com\/(?:u\/)?|hackerrank\.com\/(?:profile\/)?|hackerearth\.com\/@|codechef\.com\/users\/|codeforces\.com\/profile\/|geeksforgeeks\.org\/(?:user|profile)\/|kaggle\.com\/|gitlab\.com\/|medium\.com\/@|dev\.to\/|twitter\.com\/|instagram\.com\/)([\w-]{3,40})/gi;
/** The first part of a path on those sites that is not a username. */
const SITE_PAGES = /^(?:problems?|problemset|contests?|competitions?|datasets?|code|learn|certificates?|courses?|explore|discuss(?:ions)?|studyplan|tags?|skills|search|models)$/i;

/**
 * The usernames in the person's email addresses and profile links. They come from the patterns that remove those
 * details, so the word in "GitHub: built a CLI", "Recall@10" or "Speaker @ PyCon" is not one.
 */
export function usernames(original: string): string[] {
  const text = joinLinks(original);
  const emails = EMAILS.flatMap((pattern) => [...text.matchAll(pattern)]).map((m) => m[0].split(/[\s@[({]/)[0]!);
  const links = [...text.matchAll(/(?:linkedin\.com\/in|github\.com)\/([\w-]{3,64})/gi)].map((m) => m[1]!);
  const paths = [...text.matchAll(BARE_LINKEDIN)].map((m) => m[0].slice("in/".length));
  const labelled = [...text.matchAll(LABELLED_HANDLE)].filter((m) => isHandle(m[2]!, m[3]!, m[4]!)).map((m) => m[3]!);
  const profiles = [...text.matchAll(PROFILE_USERNAME)].map((m) => m[1]!).filter((u) => !SITE_PAGES.test(u));
  const handles = [...text.matchAll(PROFILE_HANDLE)].filter((m) => isProfileHandle(m[2]!, m[3]!, m[4]!)).map((m) => m[3]!);
  return [...new Set([...emails, ...links, ...paths, ...labelled, ...profiles, ...handles])].filter((u) => u.length >= 3);
}
