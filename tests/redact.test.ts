import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PROMPTS } from "@/lib/ai/prompts";
import { redact, redactText } from "@/lib/ai/redact";

const NAME = "Priya Sharma";
const clean = (text: string, name = NAME) => redactText(text, name).text;
const fixture = (file: string) => readFileSync(path.join(import.meta.dirname, "fixtures", file), "utf8");

/** Fails with the redacted text if any of the details is still in it. */
function expectGone(text: string, details: string[], name = NAME) {
  const out = clean(text, name);
  expect(details.filter((d) => out.toLowerCase().includes(d.toLowerCase())), out).toEqual([]);
}
/** A text, and what must be gone from it. */
type Removed = [text: string, details: string[]];

describe("emails", () => {
  it.each<Removed>([
    ["Email:priya.sharma@example.com", ["priya", "example.com"]],
    ["Priya<priya+jobs@mail.example.co.in>", ["priya", "example"]],
    ["firstname.lastname @gmail.com | x", ["gmail", "lastname"]],
    ["firstname.lastname@ gmail.com", ["gmail", "lastname"]],
    ["firstname.lastname@outlook.\ncom", ["outlook", "lastname"]],
    ["21bcs045 @ college.ac.in | leetcode.com/21bcs045", ["21bcs045", "college.ac.in"]],
    ["rk.verma1999 @college.ac.in", ["rk.verma", "college.ac.in"]],
    ["ps1999 [at] example [dot] com", ["ps1999", "example"]],
    ["ps1999(at)example.com", ["ps1999"]],
    ["9876543210ps@gmail.com", ["98765", "gmail"]],
    ["contact ps_99@example.comPhone", ["ps_99"]],
  ])("removes %j", expectGone);
});

describe("phone numbers", () => {
  it.each([
    "+91 98765 43210", "+91-9876543210", "+919876543210", "91 9876543210", "0091 98765 43210", "098765 43210", "98765-43210", "9876543210",
    "(+91) 98765 43210", "(+91)9876543210", "+91 (0) 98765 43210", "987 654 3210", "9876 543 210", "+91.98765.43210", "+91 98 76 54 32 10",
    "+91\u201398765\u201343210", "\u202A+91 98765 43210\u202C", "98765\u00A043210", "987654 3210", "98 7654 3210",
    "022-23456789", "022 2345 6789", "+91 22 2345 6789", "0120-4567890", "(080) 2345 6789", "040-23456789",
    "+1 (415) 555-2671", "+1-415-555-2671", "+44 20 7946 0958", "+971 50 123 4567", "+65 6123 4567", "(415) 555-2671", "415-555-2671", "415.555.2671", "001 415 555 2671", "+4915112345678",
  ])("removes %j", (number) => {
    for (const text of [`Phone: ${number}`, `${number} | Pune`, `Priya Sharma ${number} Summary`]) expectGone(text, [number, number.slice(-4)]);
  });

  it.each<Removed>([
    ["Mob: 98 76 54 32 10", ["98 76"]],
    ["Ph: 2345 6789", ["2345 6789"]],
    ["Mobile No.9876543210", ["98765"]],
    ["Mob9876543210", ["98765"]],
    ["9876543210,9123456789", ["98765", "91234"]],
    ["9876543210/9123456789", ["98765", "91234"]],
    ["98765 43210 / 91234 56789", ["98765", "91234", "56789"]],
    ["+91 98765 43210 91234 56789", ["98765", "91234", "56789"]],
    ["9876543200", ["98765"]],
    ["call me on 9876543210.", ["98765"]],
  ])("removes %j", expectGone);
});

describe("LinkedIn and GitHub", () => {
  it.each<Removed>([
    ["linkedin.com/in/priyasharma", ["linkedin.com", "priyasharma"]],
    ["https://www.linkedin.com/in/priya-sharma-1a2b/", ["priya-"]],
    ["in.linkedin.com/in/ps99", ["ps99"]],
    ["LinkedIn.com/in/PS-99", ["PS-99"]],
    ["linkedin.com/in/ ps-99", ["ps-99"]],
    ["linkedin.com/in/some-\nbody-1234", ["some", "body-1234"]],
    ["lnkd.in/abCd12", ["abCd12"]],
    ["LinkedIn: ps-99", ["ps-99"]],
    ["LinkedIn/ps-99", ["ps-99"]],
    ["in/ps-99", ["ps-99"]],
    ["https://github.com/psdev/repo", ["psdev"]],
    ["github.com/psdev", ["psdev"]],
    ["GitHub: psdev", ["psdev"]],
    ["GitHub: @psdev | x", ["psdev"]],
    ["GitHub – ps_dev", ["ps_dev"]],
    ["GitHub: psdev and LinkedIn: ps-99", ["psdev", "ps-99"]],
    ["psdev.github.io/portfolio", ["psdev"]],
    ["git@github.com:psdev/x.git", ["psdev"]],
    ["raw.githubusercontent.com/psdev/x", ["psdev"]],
    ["LinkedIn : linkedin.com/in/ps-99 GitHub : github.com/psdev Skills", ["ps-99", "psdev"]],
  ])("removes %j", expectGone);

  it("removes a username they reuse elsewhere, and nothing else there", () => {
    expect(clean("GitHub: https://github.com/psdev | Published as psdev on npm")).toBe("GitHub: [GITHUB_URL] | Published as [CANDIDATE_3] on npm");
  });

  it("does not run a finished link into the next line", () => {
    expect(clean("linkedin.com/in/ps-99/\npriya sharma\ndata analyst")).toBe("[LINKEDIN_URL]\n[CANDIDATE]\ndata analyst");
  });

  // Any word there was taken for a username and then removed from the whole resume.
  it.each([
    "GitHub: built a CLI for logs. Also built a parser",
    "LinkedIn: grew followers by 40%, then grew the newsletter",
    "Improved Recall@10 and NDCG@10. Recall on rare queries doubled",
    "Speaker @ PyCon India, speaker at two meetups",
    "Rendered 1080p @ 60fps with 1080p textures",
    "Worked in/around Bengaluru, around 3 teams",
  ])("does not take an ordinary word for a username: %j", (text) => {
    expect(clean(`Summary\n${text}`)).toBe(`Summary\n${text}`);
  });
});

describe("addresses", () => {
  it.each<Removed>([
    ["Flat No. 302, Sai Residency, 5th Cross, HSR Layout, Bengaluru - 560102", ["302", "Residency", "Cross", "HSR", "560102"]],
    ["12/A, MG Road, Near City Mall, Pune 411001", ["12/A", "MG", "Mall", "411001"]],
    ["H.No. 4-5-123, Gandhi Nagar, Hyderabad, Telangana - 500080", ["4-5", "Gandhi", "500080"]],
    ["Address: 45, Shanti Colony, Anna Nagar West, Chennai – 600 040, Tamil Nadu, India", ["45", "Shanti", "Anna", "600 040"]],
    ["#23, 2nd Main Road, Koramangala 4th Block, Bangalore-560034", ["23", "2nd", "Koramangala", "560034"]],
    ["B-204, Green Park Extension, New Delhi 110016", ["204", "Green", "110016"]],
    ["S/O Ramesh Kumar, Village Rampur, Post Office Barauni, District Begusarai, Bihar - 851112", ["Rampur", "Barauni", "Begusarai", "851112"]],
    ["Sector 62, Noida, UP 201301", ["62", "201301"]],
    ["Plot 7, Phase II, Electronic City, Bengaluru, Karnataka 560100", ["Plot", "Electronic", "560100"]],
    ["221B Baker Street, London NW1 6XE", ["221B", "Baker"]],
    ["1600 Amphitheatre Parkway, Mountain View, CA 94043", ["1600", "Amphitheatre", "94043"]],
    ["12 Rose Drive, Austin, TX 78701", ["Rose", "78701"]],
    ["Permanent Address:\n12, Nehru Street,\nT. Nagar,\nChennai - 600017\nPhone: 1", ["Nehru", "T. Nagar", "600017"]],
    ["Andheri East, Mumbai 400069", ["400069"]],
    ["Pune, Maharashtra 411038", ["411038"]],
    ["Begusarai - 851112", ["851112"]],
    ["Rampur, 244901", ["244901"]],
    ["PIN: 560 102", ["560 102"]],
    ["Pincode 560102", ["560102"]],
    ["Priya Sharma 12, 3rd Cross, Indiranagar, Bengaluru 560038 ps@example.com +91 98765 43210 Summary Final-year student", ["3rd", "Indiranagar", "560038"]],
    ["ADDRESS: 14/2, GANDHI ROAD, COIMBATORE - 641001", ["14/2", "GANDHI", "641001"]],
    ["14/2, GANDHI ROAD, COIMBATORE - 641001", ["14/2", "GANDHI", "641001"]],
    ["House No 12, Ward 5, Rampur Colony, Patna 800001", ["12", "Rampur", "800001"]],
    ["Room No. 12, Boys Hostel, VIT Vellore", ["12", "Boys"]],
    ["Tower B, 3rd Floor, Prestige Tech Park, Outer Ring Road, Bengaluru", ["Tower", "Prestige", "Outer"]],
    ["Vill. Rampur, P.O. Barauni, Dist. Begusarai, Bihar 851112", ["Rampur", "Barauni", "Begusarai"]],
    ["45 MG Road", ["45", "MG"]],
    ["#45, 1st A Cross, JP Nagar 7th Phase, Bengaluru", ["45", "Cross", "JP"]],
  ])("removes %j", expectGone);

  it.each<Removed>([
    ["flat no 302, sai residency, hsr layout, bangalore 560102", ["302", "residency", "hsr", "560102"]],
    ["i live at 12 nehru street chennai 600017", ["12", "nehru", "600017"]],
    ["priya sharma, 12 nehru street, chennai 600017, 9876543210, ps99@example.com", ["priya", "12", "nehru", "600017"]],
    ["pune 411001 github.com/psdev", ["411001"]],
  ])("removes one typed without capitals: %j", expectGone);

  // A lower-case word after six digits normally marks a count ("560001 users"), so the PIN code used to stay.
  it.each([
    ["12, MG Road, Kolkata 700001 leetcode.com/ps99", "[ADDRESS] [LINK]"],
    ["Pune, Maharashtra 411038 https://www.kaggle.com/ps99", "[ADDRESS] [LINK]"],
    ["Pune 411001 medium.com/@ps99", "[ADDRESS] [LINK]"],
    ["Pune 411001 portfolio: ps99.dev", "[ADDRESS] portfolio: [LINK]"],
    ["Flat 4, HSR Layout, Bengaluru 560102 and I enjoy backend work", "[ADDRESS] and I enjoy backend work"],
    [`Address: 12, Nehru Street, Chennai 600017 final-year student ${"who builds backend services ".repeat(6)}`, `Address: [ADDRESS] final-year student ${"who builds backend services ".repeat(6)}`],
  ])("removes the PIN code whatever follows it: %j", (text, expected) => {
    expect(clean(text)).toBe(expected);
  });
});

describe("names", () => {
  it.each<Removed>([
    ["PRIYA SHARMA", ["PRIYA", "SHARMA"]],
    ["Sharma, Priya", ["Priya", "Sharma"]],
    ["Priya K. Sharma", ["Priya", "Sharma"]],
    // "C" is also a skill, which must not keep an initial from being part of a name.
    ["Priya C. Sharma", ["Priya", "Sharma"]],
    ["C. Priya Sharma", ["Priya", "Sharma"]],
    ["priya_sharma", ["priya", "sharma"]],
    ["https://priyasharma.dev", ["priya"]],
    ["PRIYA\nSHARMA\nBackend Developer", ["PRIYA", "SHARMA"]],
    ["Hi, I'm Priya and I like Java", ["Priya"]],
    ["hi i am priya from pune", ["priya"]],
    ["Priya's work", ["Priya"]],
    ["leetcode.com/priya98", ["priya"]],
    ["Dr. A. Sharma", ["Sharma"]],
  ])("removes %j", expectGone);

  it.each<[string, string, string]>([
    ["is only a first name", "Kiran", "Kiran Patel | Backend Developer\nkiran.patel@example.com"],
    ["is a nickname", "Study Account", "Kiran Patel | Backend Developer\nkiran.patel@example.com"],
    ["is a username", "kiran98", "KIRAN PATEL\nBackend Developer"],
    ["is a nickname and the resume has no capitals", "Study Account", "kiran patel - backend developer\nkiran.patel98@example.com"],
    ["is a nickname and the resume is Markdown", "Study Account", "# **Kiran Patel**\n**Email:** kiran.patel@example.com"],
    ["is a nickname and the name is labelled in Markdown", "Study Account", "## Details\n- **Name:** Kiran Patel\n- __Phone:__ 98765 43210"],
    ["is a nickname and the name is in HTML", "Study Account", '<div align="center">\n<h1>Kiran Patel</h1>\n</div>\nkiran.patel@example.com'],
    ["is a nickname and the name is decorated", "Study Account", "★ Kiran Patel ★\nkiran.patel@example.com"],
  ])("finds the name in the resume when the account name %s", (_, account, resume) => {
    expectGone(`${resume}\nKiran built APIs. Ask Patel.`, ["Kiran", "Patel"], account);
  });

  it("finds a name that nothing confirms below the contact details", () => {
    expectGone("CONTACT\n98765 43210\nkp99@example.com\nlinkedin.com/in/kp99\ngithub.com/kp99\n12, MG Road, Pune 411001\nKIRAN PATEL\nBackend Developer", ["Kiran", "Patel"], "Study Account");
  });

  it("ends the name at a symbol", () => {
    expect(redactText("Kiran Patel ◆ Acme Robotics\nkiran.patel@example.com", "Kiran").names.display).toBe("Kiran Patel");
  });

  // The email shares a word with a project title, which was then taken for the person's name.
  it("does not take a project title for the name", () => {
    const { text, names } = redactText("Kiran Patel | Backend Developer\ncooldude@example.com\nProjects\nCool Dashboard\nReact, Node.js", "Kiran");
    expect(text).toBe("[CANDIDATE] | Backend Developer\n[EMAIL]\nProjects\nCool Dashboard\nReact, Node.js");
    expect(names.display).toBe("Kiran Patel");
  });
});

describe("text that is not a personal detail", () => {
  it.each([
    // numbers
    "Processed 1,200,000 events a day", "Served 500000 users and 250000 rows", "Trained on 100000 images", "Reduced 12000 ms to 900 ms", "60000-80000 records", "7000000000 parameters", "Contact 1000000 customers",
    "mobile 10,000,000 downloads", "₹12,00,000 saved", "Rs. 1200000 budget", "$1.5M revenue", "99.99% uptime", "192.168.100.200", "IP Address: 10.0.0.1", "ISBN 978-3-16-148410-0", "arXiv 2301.12345", "doi 10.1145/3292500.3330701",
    "Deployed in Pune, 500000 users", "Served Bengaluru, 125500 users a day", "Deployed in Pune, 411500 requests/day at peak", "JEE Main AIR 12543", "C++ 11/14/17/20", "O(n log n)", "1:1 mentoring", "24x7 support",
    // dates
    "2019 - 2023", "2021–2025", "06/2023 - 08/2025", "01-06-2023 to 31-12-2023", "85 2019 2021", "Class XII 92 2019 2021", "Java 8+ 2019 2023", "Contact: 2019 - 2023", "VIT Vellore, 2022 - 2026", "Microsoft Word 2019, Excel 2021",
    // words that also appear in addresses
    "Phase 2 of the claims pipeline", "Led Phase 1 of the migration, Bengaluru", "Stage 2 of the pipeline", "Road Lane Detection using OpenCV, Pune", "Smart Road Lane Detection, India", "Swift, Auto Layout, Core Data",
    "HTML, CSS Grid Layout, Flexbox", "House Price Prediction, 2023", "Tower of Hanoi", "Unit Testing, Block Storage", "Cross-Platform App", "Public Sector Bank, Mumbai", "Real Estate, Mumbai", "Chrome Extension, Bengaluru", "Ant Colony Optimization",
    "St. Joseph's College, Bengaluru", "St. Xavier's College, Mumbai", "Near Real-Time Analytics, India", "Post Graduate Diploma, Pune", "Google Drive, Slack", "Automated 3 Google Drive, Slack and Jira workflows", "Room for improvement", "Flat 20% off",
    "District Topper, Bihar", "Winter Park of ideas", "Wall-clock time", "Main Project: Billing", "To address: the main bottleneck", "2nd Runner-up, Smart India Hackathon", "10 Days of Statistics", "S.No. 1 Java", "Mandal",
    // a city on its own
    "IIT Gandhinagar, Gujarat", "Hyderabad, Telangana", "Bengaluru, India", "Backend Engineer, Acme Corp, Bengaluru",
    // words next to an @ or a site name
    "GitHub: Actions", "Git, GitHub/GitLab, Jira", "GitHub Actions CI/CD", "LinkedIn/GitHub", "GitHub - Docker", "GitHub: built a CLI for logs", "in/out latency", "Backend Intern @ Booking.com", "SDE Intern @ Amazon", "Research Intern @ college.ac.in",
    "Follow @AcmeCareers on Instagram",
  ])("keeps %j", (text) => {
    for (const resume of [`Summary\n${text}\nSkills`, `Experience Backend Intern, Acme. ${text} Projects`]) expect(clean(resume)).toBe(resume);
  });
});

describe("whole resumes, as extracted from PDFs", () => {
  const RESUMES: [layout: string, account: string][] = [["header", "Ananya Iyer"], ["sidebar", "rohan98"], ["traditional", "Irfan Khan"], ["fresher", "Rohit Verma"], ["labels-above", "Meera Nair"], ["biodata", "Imran Shaikh"]];

  it.each(RESUMES)("%s layout", (layout, account) => {
    expect(clean(fixture(`resume-${layout}.txt`), account)).toBe(fixture(`resume-${layout}.redacted.txt`));
  });

  it.each(RESUMES)("%s layout: redacting twice changes nothing more", (layout, account) => {
    const once = clean(fixture(`resume-${layout}.txt`), account);
    expect(clean(once, account)).toBe(once);
  });

  // Browsers send pasted form text with \r\n; design tools separate lines with U+2028.
  it.each(["\r\n", "\r", "\u2028"])("reads %j as a line break", (lineBreak) => {
    const withBreaks = (text: string) => text.replaceAll("\n", lineBreak);
    expect(clean(withBreaks("linkedin.com/in/some-\nbody-1234\ngithub.com/\npsdev99\nSkills: Java"))).toBe("[LINKEDIN_URL]\n[GITHUB_URL]\nSkills: Java");
    for (const [layout, account] of RESUMES) expect(clean(withBreaks(fixture(`resume-${layout}.txt`)), account)).toBe(fixture(`resume-${layout}.redacted.txt`));
  });

  it("counts what it removed, by kind", () => {
    expect(redactText(fixture("resume-header.txt"), "Ananya Iyer").counts).toEqual({ name: 2, email: 1, phone: 1, address: 2, linkedin: 1, github: 2, link: 0, birthDate: 0, relative: 0, idNumber: 0, personal: 0 });
    // What is in the personal sections is not counted again by kind.
    expect(redactText(fixture("resume-fresher.txt"), "Rohit Verma").counts).toMatchObject({ name: 1, email: 1, phone: 1, link: 3, birthDate: 0, relative: 0, idNumber: 0, personal: 3 });
    const line = "DOB: 12/03/2004 | S/O Ramesh Kumar | PAN: ABCPV1234K | psdev.vercel.app | Built APIs";
    expect(redactText(line, NAME).counts).toMatchObject({ link: 1, birthDate: 1, relative: 1, idNumber: 1 });
  });
});

describe("putting the name back", () => {
  const resumeText = "PRIYA SHARMA\npriya.sharma@example.com\nPriya's API served 500000 users. Reviewed by Dr. Sharma.";
  const prompt = (name = NAME) => redact(PROMPTS.ideas, { resumeText, interest: "", difficulty: "beginner" }, { name });

  it("restores the exact name, wherever it is in the output", () => {
    const output = { headline: "[CANDIDATE] is ready", ideas: [{ title: "[CANDIDATE_1]'s API" }, { title: "Ask Dr. [CANDIDATE_2]" }], score: 80, company: null };
    expect(prompt().restore(output)).toEqual({ headline: "Priya Sharma is ready", ideas: [{ title: "Priya's API" }, { title: "Ask Dr. Sharma" }], score: 80, company: null });
  });

  it("restores the text it was given", () => {
    const text = "Priya Sharma leads. Priya's API, reviewed by Dr. Sharma.";
    const { system, messages, restore } = redact(PROMPTS.interviewTurn, { role: "Backend Engineer", mode: "technical", history: [{ role: "user", content: text }] }, { name: NAME });
    expect(messages.at(-1)!.content).toBe("[CANDIDATE] leads. [CANDIDATE_1]'s API, reviewed by Dr. [CANDIDATE_2].");
    expect(system).toContain("[CANDIDATE] stands for the candidate's name");
    expect(restore(messages.at(-1)!.content)).toBe(text);
  });

  it("leaves other brackets and placeholders the model made up alone", () => {
    const output = "Cut latency by [X%] for [N] users. [EMAIL] [CANDIDATE_42]";
    expect(prompt().restore(output)).toBe(output);
  });

  it("restores streamed text the same way, however it is split", () => {
    const reply = "Good, [CANDIDATE]. Cut it by [X%], [CANDIDATE_1]! arr[0] [CANDIDATE_2][CANDIDATE] [CAND";
    const expected = "Good, Priya Sharma. Cut it by [X%], Priya! arr[0] SharmaPriya Sharma [CAND";
    const built = prompt();
    const stream = (chunks: string[]) => {
      const { push, flush } = built.restoreStream();
      return chunks.map(push).join("") + flush();
    };
    for (let i = 0; i <= reply.length; i++) for (let j = i; j <= reply.length; j++) expect(stream([reply.slice(0, i), reply.slice(i, j), reply.slice(j)])).toBe(expected);
    expect(stream([...reply])).toBe(expected);
  });

  it("holds back only an unfinished placeholder while streaming", () => {
    const { push } = prompt().restoreStream();
    expect([push("Hello "), push("arr[index of the item"), push("] and ["), push("CANDIDATE_1"), push("] too")]).toEqual(["Hello ", "arr[index of the item", "] and ", "", "Priya too"]);
  });
});

describe("limits", () => {
  it("cuts text to length after its details are gone, so half an email never gets through", () => {
    const LIMIT = 6_000; // of the ideas prompt
    for (const detail of ["ps1999@example.com", "+91 98765 43210", "Flat No. 302, HSR Layout, Bengaluru - 560102", "Priya Sharma"]) {
      for (const inside of [3, Math.floor(detail.length / 2), detail.length - 1]) {
        const resumeText = `${"word ".repeat(LIMIT / 5).slice(0, LIMIT - inside - 1)} ${detail} and more text`;
        const sent = redact(PROMPTS.ideas, { resumeText, interest: "", difficulty: "beginner" }, { name: NAME }).messages[0]!.content;
        for (const piece of ["ps1", "+91", "Fla", "Pri", "302"]) expect(sent).not.toContain(piece);
      }
    }
  });

  it("numbers no more names than it can put back", () => {
    const letters = "abcdefghij";
    const resumeText = Array.from({ length: 300 }, (_, i) => `Name: K${letters[Math.floor(i / 100)]}${letters[Math.floor(i / 10) % 10]}${letters[i % 10]}la`).join("\n");
    const { messages, restore } = redact(PROMPTS.ideas, { resumeText, interest: "", difficulty: "beginner" }, { name: NAME });
    expect(messages[0]!.content).toContain("[CANDIDATE_40]");
    expect(restore(messages[0]!.content)).not.toContain("[CANDIDATE");
  });

  // These took seconds, or built a pattern too large to run.
  const distinct = (format: (word: string) => string) => {
    let out = "";
    for (let i = 0; out.length < 40_000; i++) out += format(`k${i.toString(36).replace(/\d/g, (d) => "qrstuvwxyz"[Number(d)]!)}bz`);
    return out;
  };
  it.each<[string, string]>([
    ...["a", "A", "9", "-", " ", "\n", "@", "[", "’", "a.", "9 ", "A-", "Aaaa ", "a@a.", "Address- ", "address: a,\n", "Flat No. 1, ", "Pune 411001 a", "PRIYASHARMA", "\u0316\u0301", "\uFB01",
      "• ", "• a\n", "I\n", "Gender\n", "Name\nGender\n", "PERSONAL DETAILS\nGender: Male\n", "I hereby declare ", "Father's Name\n", "Father's Name: Aaaa ", "DOB: ", "Roll No: a1 ", "1234 ", "LeetCode: aaa1 ", "a.com "].map((s): [string, string] => [`${JSON.stringify(s)} repeated`, s.repeat(40_000 / s.length)]),
    ["thousands of emails", distinct((w) => `${w}@x.co `)],
    ["thousands of names", distinct((w) => `. myself ${w} `)],
    ["thousands of links", distinct((w) => `github.com/${w}\n`)],
  ])("handles 40,000 hostile characters in time: %s", (_, text) => {
    const started = performance.now();
    clean(text);
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});

describe("random resumes", () => {
  let state = 20_261_225;
  const random = () => (state = (state * 1_664_525 + 1_013_904_223) % 2 ** 32) / 2 ** 32;
  const pick = <T,>(list: T[]) => list[Math.floor(random() * list.length)]!;
  const digits = (n: number) => Array.from({ length: n }, () => Math.floor(random() * 10)).join("");

  it("leak nothing and lose nothing", () => {
    for (let i = 0; i < 250; i++) {
      const [first, last] = [pick(["Aarav", "Karthik", "Ananya", "Fatima", "Harpreet", "Vishwanathan", "Zoya"]), pick(["Sharma", "Iyer", "Deshmukh", "Khan", "D'Souza", "Krishnamurthy", "Rao"])];
      const user = pick([`${first}.${last}`, `${first}${last}`, `${first[0]}${last}`, `${first}_${last}`]).toLowerCase().replace("'", "") + pick(["", digits(2), digits(4)]);
      const [city, pin] = pick([["Bengaluru", "560102"], ["New Delhi", "110016"], ["Chennai, Tamil Nadu", "600045"], ["Kolkata", "700001"]] as const);
      const house = pick(["Flat No. 302", "H.No. 4-5-123", "B-204", "#23", "12/A", "Plot 7"]);
      const street = pick(["MG Road", "Gandhi Nagar", "5th Cross, HSR Layout", "Shanti Colony", "Koramangala 4th Block", "Sector 21"]);
      const mobile = `9${digits(9)}`;
      const contact = [
        pick([`${house}, ${street}, ${city} - ${pin}`, `Address: ${house}, ${street}, ${city} ${pin}`, `${house}, ${street},\n${city} ${pin}`]),
        pick([mobile, `+91 ${mobile.slice(0, 5)} ${mobile.slice(5)}`, `+91-${mobile}`, `0${mobile}`]),
        `${user}@${pick(["example.com", "example.co.in"])}`,
        pick([`linkedin.com/in/${user}`, `LinkedIn: ${user}`, `https://www.linkedin.com/in/${user}/`]),
        pick([`github.com/${user}`, `GitHub: https://github.com/${user}`]),
        pick([`leetcode.com/${user}`, `LeetCode: https://leetcode.com/${user}`]),
      ].sort(() => random() - 0.5);
      const name = pick([`${first} ${last}`, `${first} ${last}`.toUpperCase()]);
      const header = pick([`${name}\n${contact.join(pick([" | ", "\n", " "]))}`, `${name} | Backend Developer\n${contact.join("\n")}`, `CONTACT\n${contact.join("\n")}\n${name}`]);
      const facts = `${city}, 2022 - 2026\nCut latency from 12000 ms to 900 ms for 500000 users\nImproved Recall@10 to 0.78`;
      const resume = `${random() < 0.2 ? header.toLowerCase() : header}\nSummary\n${facts}\n${first} built it.`;

      const out = clean(resume, pick([`${first} ${last}`, first, "Study Account"]));
      const compact = out.toLowerCase().replace(/[ .()-]/g, "");
      const leaked = [user, first, last, mobile, pin, house, street].filter((d) => compact.includes(d.toLowerCase().replace(/[ .()-]/g, "")));
      expect(leaked, `${resume}\n\n→\n\n${out}`).toEqual([]);
      expect(out).toContain(facts);
    }
  });
});
