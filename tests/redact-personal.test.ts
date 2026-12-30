import { describe, expect, it } from "vitest";
import { PROMPTS } from "@/lib/ai/prompts";
import { redact, redactText } from "@/lib/ai/redact";

/** Dates of birth, relatives, ID numbers, other profile links and personal sections. Everyone here is invented. */
const NAME = "Priya Sharma";
const clean = (text: string, name = NAME) => redactText(text, name).text;

type Removed = [text: string, details: string[]];

/** Tries the text on a line mid-resume, on a line of contact details and, if it is one line, inside a resume pasted as one. */
function expectGone(text: string, details: string[]) {
  const around = [
    { resume: `Skills\nJava, SQL\n${text}\nProjects\nBuilt an app`, kept: ["Java, SQL", "Built an app"] },
    { resume: `Priya Sharma\n${text} | ps@example.com`, kept: [] },
    ...(text.includes("\n") ? [] : [{ resume: `Backend developer with Java. ${text} Built an app with React.`, kept: ["Backend developer with Java.", "with React."] }]),
  ];
  for (const { resume, kept } of around) {
    const out = clean(resume);
    expect(details.filter((d) => out.toLowerCase().includes(d.toLowerCase())), out).toEqual([]);
    expect(kept.filter((k) => !out.includes(k)), out).toEqual([]);
  }
}

describe("dates of birth", () => {
  it.each<Removed>([
    ["Date of Birth: 12/03/2004", ["12/03", "2004"]],
    ["DOB - 12-03-2004", ["12-03"]],
    ["D.O.B : 12.03.2004", ["12.03"]],
    ["Date of birth 12th March, 2004", ["12th", "March"]],
    ["Born on 12 March 2004 in Pune", ["12 March", "2004"]],
    ["DOB: 12 Mar 2004 (22 years)", ["12 Mar", "2004", "22"]],
    ["Birthday: March 12", ["March 12"]],
    ["D.O.B.12/03/2004", ["12/03"]],
    ["DATE OF BIRTH : 12TH MARCH 2004", ["12TH", "MARCH"]],
    ["Date of Birth & Age: 12/03/2004, 22 yrs", ["12/03", "22"]],
    ["dob 12032004", ["12032004"]],
    ["DOB: 2004-03-12", ["2004-03"]],
    ["Date of Birth\n12 March 2004", ["12 March"]],
    ["Date of Birth\n: 12 March 2004", ["12 March"]],
    ["Birth Date: 12 / 03 / 2004", ["12 / 03", "2004"]],
    ["Date Of Birth : 12th of March 2004", ["12th", "March"]],
    ["DoB: 12’ March’ 2004", ["March"]],
    ["Date of Birth:- 12 March 2004", ["12 March"]],
    ["DOB: Mar 12, 2004", ["Mar 12"]],
    ["Date of birth: 12-Mar-2004", ["12-Mar"]],
    ["Date of birth: 12 03 2004", ["12 03"]],
    ["DOB: 12th Mar’04", ["12th", "Mar"]],
    ["Year of birth: 2004", ["2004"]],
    ["Date of Birth and Place: 12-03-2004, Nagpur", ["12-03"]],
    ["Born: 12 March 2004", ["12 March"]],
    ["I was born in 2004", ["2004"]],
    ["DOB:12/3/04", ["12/3"]],
    ["Date of Birth: Twelfth March 2004", ["2004"]],
    ["D O B : 12-03-2004", ["12-03"]],
    ["DATE OF BIRTH\n:\n12-03-2004", ["12-03"]],
    ["Date of Birth (DD/MM/YYYY): 12/03/2004", ["12/03/2004"]],
    ["DOB (as per Aadhaar) : 12/03/2004", ["12/03"]],
  ])("removes %j", expectGone);
});

describe("parents, guardians and other relatives", () => {
  it.each<Removed>([
    ["Father's Name: Mr. Ramesh Kumar", ["Ramesh", "Kumar"]],
    ["Father’s Name : Ramesh Kumar Verma", ["Ramesh", "Verma"]],
    ["FATHER'S NAME : RAMESH KUMAR", ["RAMESH", "KUMAR"]],
    ["Fathers name - ramesh kumar", ["ramesh", "kumar"]],
    ["Father Name Ramesh Kumar", ["Ramesh"]],
    ["Mother's Name: Smt. Sunita Devi", ["Sunita", "Devi"]],
    ["Father’s / Husband’s Name: Ramesh K.", ["Ramesh"]],
    ["Name of Father: R. K. Verma", ["Verma"]],
    ["Guardian's Name: Suresh Rao", ["Suresh", "Rao"]],
    ["Husband's Name : Amit Rao", ["Amit", "Rao"]],
    ["Father: Ramesh Kumar", ["Ramesh"]],
    ["Mother - Sunita Kumar", ["Sunita"]],
    ["S/O Ramesh Kumar", ["Ramesh"]],
    ["D/o Shri Ramesh Kumar", ["Ramesh"]],
    ["S/o: ramesh kumar", ["ramesh"]],
    ["W/O Amit Rao", ["Amit"]],
    ["C/O Suresh Rao", ["Suresh"]],
    ["Son of Ramesh Kumar", ["Ramesh"]],
    ["Daughter of Mr. Ramesh Kumar", ["Ramesh"]],
    ["My father Ramesh Kumar runs a shop", ["Ramesh"]],
    ["my father's name is ramesh kumar and I like Java", ["ramesh", "kumar"]],
    ["My mother is Mrs. Sunita Devi", ["Sunita"]],
    ["Father's Name\nRamesh Kumar", ["Ramesh"]],
    ["Father's Name\n: Late Shri Ramesh Kumar", ["Ramesh"]],
    ["Father's Name : Ramesh Kumar Mother's Name : Sunita Devi", ["Ramesh", "Sunita"]],
    ["Father's Name:- Ramesh Kumar, Mother's Name:- Sunita Devi", ["Ramesh", "Sunita"]],
    ["Fathers' Name: D'Souza Albert", ["Albert", "Souza"]],
    ["Father's Name : Ramesh Kumar (Farmer)", ["Ramesh"]],
    ["Parents: Ramesh Kumar and Sunita Devi", ["Ramesh", "Sunita"]],
    ["Father's Full Name: Ramesh Kumar", ["Ramesh"]],
    ["Name of the Guardian : Suresh Rao", ["Suresh"]],
    ["Father´s Name: Ramesh Kumar", ["Ramesh"]],
    ["Father`s Name : Ramesh Kumar", ["Ramesh"]],
    ["Father's  Name :  Ramesh Kumar", ["Ramesh"]],
    ["Spouse Name: Amit Rao", ["Amit"]],
    ["Father's Name: MOHD. SALIM", ["SALIM"]],
    ["Father's Name: Ramesh Kumar Singh Yadav", ["Yadav", "Singh"]],
    ["Father's Name: Shri. (Late) Ramesh Kumar", ["Ramesh"]],
    ["Father's Name : Dr. A. P. J. Ramesh", ["Ramesh"]],
  ])("removes %j", expectGone);

  // Outside the resume no section is dropped, so the name itself has to go.
  it("replaces only the name", () => {
    const { messages } = redact(PROMPTS.interviewTurn, { role: "Backend Engineer", mode: "technical", history: [{ role: "user", content: "My father Ramesh Kumar runs a shop, so I built its billing app." }] }, { name: NAME });
    expect(messages.at(-1)!.content).toBe("My father [RELATIVE] runs a shop, so I built its billing app.");
  });

  // "D.O.B" was read as the initials of the father's name, so the column of labels seemed to end there.
  it.each(["D.O.B", "D. O. B.", "DOB", "Voter ID", "Permanent Address"])("does not take the next label for the name: %j", (label) => {
    const labels = ["Languages Known", "PAN Card No", "Name of Father", label, "Hobbies"];
    const values = ["Hindi and English", "ABCPV0388Q", "Rajesh Iyer", "12/03/2004", "Chess and travelling"];
    const resume = ["Rohit Iyer", "SKILLS", "Java", "PERSONAL VITAE", ...labels, ...values, "SELF-DECLARATION", "I hereby declare that the above information is true.", "Date:", "Place:", "(Rohit Iyer)"].join("\n");
    expect(clean(resume, "Rohit Iyer")).toBe("[CANDIDATE]\nSKILLS\nJava");
  });
});

describe("ID numbers", () => {
  it.each<Removed>([
    ["Aadhaar No: 2345 6789 0123", ["2345", "0123"]],
    ["Aadhar Number - 234567890123", ["234567890123"]],
    ["Aadhaar: 2345-6789-0123", ["2345", "0123"]],
    ["AADHAR CARD NO. : 2345 6789 0123", ["2345"]],
    ["UID: 2345 6789 0123", ["2345"]],
    ["Aadhaar XXXX XXXX 1234", ["1234"]],
    ["2345 6789 0123", ["2345"]],
    ["PAN: ABCPV1234K", ["ABCPV"]],
    ["PAN No. ABCPV1234K", ["ABCPV"]],
    ["PAN Card Number: abcpv1234k", ["abcpv"]],
    ["Pan card : ABCPV 1234 K", ["ABCPV", "1234"]],
    ["ABCPV1234K", ["ABCPV"]],
    ["GSTIN: 27ABCPV1234K1Z5", ["ABCPV", "27AB"]],
    ["Passport No: K1234567", ["K1234567"]],
    ["Passport Number - K 1234567", ["1234567"]],
    ["Passport: Z7654321", ["Z7654321"]],
    ["Passport No. : K1234567 (valid till 2030)", ["K1234567"]],
    ["Indian Passport K1234567", ["K1234567"]],
    ["Voter ID: ABC1234567", ["ABC1234567"]],
    ["Voter ID No. XYZ/12/345/678901", ["XYZ/12"]],
    ["EPIC No: ABC1234567", ["ABC1234567"]],
    ["Driving Licence: MH12 20110012345", ["MH12", "20110012345"]],
    ["Driving License No. MH-1220110012345", ["MH-12", "20110012345"]],
    ["DL No: KA0120150001234", ["KA01"]],
    ["Roll No: 21BCS045", ["21BCS045"]],
    ["Roll Number 1905678", ["1905678"]],
    ["Registration No. 11907654", ["11907654"]],
    ["Reg. No.: RA2011003010123", ["RA2011"]],
    ["Enrollment No: 0801CS191045", ["0801CS"]],
    ["Enrolment Number: 160410107045", ["160410107045"]],
    ["USN: 1RV21CS045", ["1RV21"]],
    ["PRN No. 2020BTECS00045", ["2020BTECS"]],
    ["Hall Ticket No: 19H61A0501", ["19H61"]],
    ["Student ID: 20215678", ["20215678"]],
    ["Employee ID: EMP10234", ["EMP10234"]],
    ["Emp. Code: 10234", ["10234"]],
    ["Certificate No: UC-8f3a-22b1", ["UC-8f3a"]],
    ["Credential ID: ABC123XYZ789", ["ABC123"]],
    ["Credential ID 5F3A9C2B1D", ["5F3A"]],
    ["UAN: 100123456789", ["100123456789"]],
    ["ABHA No: 12-3456-7890-1234", ["3456"]],
    ["Ration card no: 123456789012", ["123456789012"]],
    ["GATE Registration Number: CS21S12345678", ["CS21S"]],
    ["Application No. 210310123456", ["210310123456"]],
    ["Membership No: 98765432", ["98765432"]],
    ["ID No: 12345", ["12345"]],
    ["Aadhaar No.\n2345 6789 0123", ["2345"]],
    ["PAN No.\nABCPV1234K", ["ABCPV"]],
    ["ESIC No: 3112345678", ["3112345678"]],
  ])("removes %j", expectGone);
});

describe("other profile links and personal sites", () => {
  it.each<Removed>([
    ["https://leetcode.com/u/ps1998", ["ps1998", "leetcode.com"]],
    ["leetcode.com/ps1998", ["ps1998"]],
    ["LeetCode: ps1998", ["ps1998"]],
    ["LeetCode - ps_dev", ["ps_dev"]],
    ["Leetcode id: ps1998", ["ps1998"]],
    ["https://www.kaggle.com/psdev", ["psdev"]],
    ["kaggle.com/psdev", ["psdev"]],
    ["Kaggle: @psdev", ["psdev"]],
    ["HackerRank: ps_1998", ["ps_1998"]],
    ["hackerrank.com/profile/ps1998", ["ps1998"]],
    ["https://www.hackerearth.com/@ps1998", ["ps1998"]],
    ["codechef.com/users/ps1998", ["ps1998"]],
    ["CodeChef: ps1998 (4 star)", ["ps1998"]],
    ["codeforces.com/profile/ps1998", ["ps1998"]],
    ["https://auth.geeksforgeeks.org/user/ps1998/practice", ["ps1998"]],
    ["GFG: ps1998", ["ps1998"]],
    ["https://psdev.in", ["psdev"]],
    ["www.psdev.com", ["psdev"]],
    ["Portfolio: psdev.me", ["psdev"]],
    ["Website - PSDev.com", ["PSDev"]],
    ["Portfolio : https://psdev.vercel.app/", ["psdev"]],
    ["psdev.netlify.app", ["psdev"]],
    ["psdev.medium.com", ["psdev"]],
    ["medium.com/@psdev", ["psdev"]],
    ["dev.to/psdev", ["psdev"]],
    ["psdev.hashnode.dev", ["psdev"]],
    ["https://stackoverflow.com/users/123456/psdev", ["psdev", "123456"]],
    ["behance.net/psdev", ["psdev"]],
    ["dribbble.com/psdev", ["psdev"]],
    ["twitter.com/psdev", ["psdev"]],
    ["x.com/psdev", ["psdev"]],
    ["Twitter: @psdev", ["psdev"]],
    ["instagram.com/psdev", ["psdev"]],
    ["linktr.ee/psdev", ["psdev"]],
    ["gitlab.com/psdev/app", ["psdev"]],
    ["bitbucket.org/psdev", ["psdev"]],
    ["sites.google.com/view/psdev", ["psdev"]],
    ["https://drive.google.com/file/d/1AbCdEf/view", ["1AbCdEf"]],
    ["bit.ly/ps-resume", ["ps-resume"]],
    ["notion.so/psdev/123", ["psdev"]],
    ["https://psdev.notion.site/Portfolio", ["psdev"]],
    ["youtube.com/@psdev", ["psdev"]],
    ["t.me/psdev", ["psdev"]],
    ["wa.me/919876543210", ["98765"]],
    ["Skype: live:psdev98", ["psdev98"]],
    ["Telegram: @psdev", ["psdev"]],
    ["orcid.org/0000-0002-1825-0097", ["0000-0002"]],
    ["https://scholar.google.com/citations?user=AbC123", ["AbC123"]],
    ["credly.com/users/psdev", ["psdev"]],
    ["Discord: psdev#1234", ["psdev"]],
    ["Portfolio (psdev.in)", ["psdev"]],
    ["Live demo: exam-portal.onrender.com", ["exam-portal"]],
    ["https://leetcode.com/ps-\n1998", ["1998"]],
    ["behance: psdev", ["psdev"]],
    ["Portfolio psdev.tech", ["psdev"]],
    ["leetcode/ps1998", ["ps1998"]],
    ["HackerRank profile: psdev98", ["psdev98"]],
    ["Codeforces handle: ps_98", ["ps_98"]],
    ["https://unstop.com/u/psdev", ["psdev"]],
    ["peerlist.io/psdev", ["psdev"]],
    ["psdev.wordpress.com", ["psdev"]],
    ["psdev.blogspot.com", ["psdev"]],
    ["about.me/psdev", ["psdev"]],
    ["wellfound.com/u/psdev", ["psdev"]],
    ["huggingface.co/psdev", ["psdev"]],
  ])("removes %j", expectGone);

  it.each(["psdev.in", "psdev.co.in"])("removes %j where it stands on its own", (site) => {
    expect(clean(`Priya Sharma\n${site} | ps@example.com`)).toBe("[CANDIDATE]\n[LINK] | [EMAIL]");
    expect(clean(`Priya Sharma\n${site}\nSkills`)).toBe("[CANDIDATE]\n[LINK]\nSkills");
    expect(clean(`Priya Sharma\nDOB: 12/03/2004 | ${site}`)).toBe("[CANDIDATE]\nDOB: [DATE_OF_BIRTH] | [LINK]");
  });
});

describe("personal sections", () => {
  const FIELDS = "Father's Name : Suresh Verma\nDate of Birth : 12/03/2004\nGender : Male\nMarital Status : Unmarried\nNationality : Indian\nLanguages Known : English, Hindi";
  const DECLARED = "I hereby declare that the above information is true to the best of my knowledge.";

  it.each([
    ...["PERSONAL DETAILS", "Personal Information", "Personal Details:-", "PERSONAL PROFILE", "Bio-Data", "Personal Dossier", "P E R S O N A L D E TA I L S", "## Personal Details", "**Personal Details**", "5. Personal Details"].map((h) => `${h}\n${FIELDS}`),
    FIELDS,
    FIELDS.replaceAll(" : ", "\n"),
    FIELDS.replaceAll(" : ", " "),
    FIELDS.replace(/^/gm, "➢ "),
    FIELDS.replace(/^(.*) : (.*)$/gm, "| $1 | $2 |"),
    `PERSONAL DETAILS\n${FIELDS.replaceAll("\n", ", ")}`,
    "PERSONAL DETAILS\nFather's Name\nDate of Birth\nGender\nHobbies\n: Suresh Verma\n: 12/03/2004\n: Male\n: Cricket",
    "Personal Details\nMale, 22 years, Unmarried\nIndian, Hindu",
    "Personal Details: DOB: 12/03/2004, Male, Unmarried, Indian",
    "PERSONAL DETAILS\nName: Priya Sharma\nEmail: ps@example.com\nHeight : 175 cm\nBlood Group : O+\nReligion/Caste : Hindu / Maratha\nHobbies : Cricket",
    "FAMILY DETAILS\nFather: Suresh Verma, Farmer\nMother: Kavita Verma, Homemaker",
    `DECLARATION\n${DECLARED}\nPlace : Nagpur\nDate : 05/06/2026\n(Priya Sharma)`,
    `Declaration:\n${DECLARED}\nDate: ____________\nPlace: ____________ Signature`,
    `${DECLARED}\nPlace:\nNagpur\nDate:\n05/06/2026\nSignature`,
    `DECLARATION\n${DECLARED}\nYours faithfully,\nPriya Sharma`,
    `PERSONAL DETAILS\n${FIELDS}\n\nDECLARATION\n${DECLARED}\nPlace: Nagpur Date: 05/06/2026`,
  ])("leaves out %j", (section) => {
    for (const next of ["EDUCATION\nB.Tech CSE, 2026", ""]) {
      const resume = `Priya Sharma\nSKILLS\nJava\n${section}${next && `\n${next}`}`;
      expect(clean(resume), resume).toBe(`[CANDIDATE]\nSKILLS\nJava${next && `\n${next}`}`);
    }
  });

  it("leaves out a sign-off without a declaration", () => {
    expect(clean("Priya Sharma\nSKILLS\nJava\nPlace: Nagpur\nDate: 05/06/2026\nPriya Sharma")).toBe("[CANDIDATE]\nSKILLS\nJava");
  });

  it("removes the fields from a line that has something else too", () => {
    expect(clean("Priya Sharma\nDOB: 12/03/2004 | Gender: Male | Nationality: Indian | Nagpur\nSkills")).toBe("[CANDIDATE]\nDOB: [DATE_OF_BIRTH] | Nagpur\nSkills");
  });

  it("removes them from a resume pasted as one line", () => {
    const out = clean(`Priya Sharma EDUCATION B.Tech CSE 2026 SKILLS Java, SQL PERSONAL DETAILS Father's Name: Mr. Suresh Verma Date of Birth: 12/03/2004 Gender: Male Marital Status: Single Nationality: Indian Languages Known: English, Hindi and Marathi DECLARATION ${DECLARED} Place: Nagpur Date: 05/06/2026 (Priya Sharma)`);
    for (const gone of ["Suresh", "12/03", "Male", "Single", "Nationality", "Marathi", "hereby", "05/06"]) expect(out).not.toContain(gone);
    expect(out).toContain("EDUCATION B.Tech CSE 2026 SKILLS Java, SQL");
  });

  // The end of a section is a guess; when unsure it ends early, so that work is not lost.
  it.each([
    ["work in the middle of a section", "PERSONAL DETAILS\nGender : Male\nQualification : B.Tech (CSE)\nNationality : Indian", "Qualification : B.Tech (CSE)"],
    ["a languages section of its own", "LANGUAGES\nEnglish\nHindi", "LANGUAGES\nEnglish\nHindi"],
    ["a hobbies section of its own", "HOBBIES\nChess", "HOBBIES\nChess"],
    ["a strengths section of its own", "STRENGTHS\nQuick learner", "STRENGTHS\nQuick learner"],
  ])("keeps %s", (_, section, kept) => {
    expect(clean(`Priya Sharma\nSKILLS\nJava\n${section}\nEDUCATION\nB.Tech CSE, 2026`)).toBe(`[CANDIDATE]\nSKILLS\nJava\n${kept}\nEDUCATION\nB.Tech CSE, 2026`);
  });

  it("changes only the resume: in a job description these are requirements", () => {
    const jobDescription = "Backend Engineer\nGender: Any\nNationality: Indian\nLanguages Known: English, Hindi";
    const prompt = redact(PROMPTS.jobMatch, { resumeText: `SKILLS\nJava\n${FIELDS}`, jobDescription, resources: [] }, { name: NAME });
    const sent = prompt.messages.map((m) => m.content).join("\n");
    expect(sent.replaceAll("\n| ", "\n")).toContain(jobDescription);
    expect(sent).not.toContain("Marital");
    expect(prompt.redactions.personal).toBe(1);
  });

  it("tells the model that they were left out", () => {
    const { system } = redact(PROMPTS.ideas, { resumeText: `SKILLS\nJava\n${FIELDS}`, interest: "", difficulty: "beginner" }, { name: NAME });
    expect(system).toContain("Sections of personal details and declarations were left out");
  });
});

describe("text that is not a personal detail", () => {
  const AROUND: ((text: string) => string)[] = [
    (t) => `Summary\n${t}\nSkills`,
    (t) => `Experience Backend Intern, Acme. ${t} Projects`,
    (t) => `Skills\nJava, SQL\nProjects\n${t}`,
    (t) => `Priya Sharma\nProjects\n• ${t}\n• Built an app\n\nEducation\nB.Tech`,
    (t) => `Projects\n${t}\nBuilt with Python, used by 40 students\nMarch 2024`,
  ];
  it.each([
    // birth dates
    "Date: 12/03/2024", "Date of joining: 12/03/2024", "Born2Code hackathon winner, 2024", "Born in the cloud: AWS-native services", "Date of Birth validation with regex", "DOB and gender fields validated with Zod", "Age prediction from face images", "Birthday reminder app with Node.js",
    "Analysed birth rates 1950-2020", "Newborn care app, 2024", "Date of issue: 12/2024", "Birth date picker in React",
    // relatives
    "My father is a farmer", "My mother tongue is Hindi", "Mother Teresa Award, 2023", "Mother Dairy, Delhi", "Parent company: Tata Sons", "Parent/child components in React", "parent - child relationships", "Guardian: Women Safety App",
    "Guardian - Network Monitor in Go", "Class of 2026, C/O 2026", "Deployed w/o downtime", "Tested W/O manual steps", "Works w/o Internet access", "son of a farmer", "Built a dashboard for the ICU ward of Apollo Hospital", "I/O bound jobs",
    "My brother and I built a shop", "Father Agnel College, Mumbai", "Mothers' day campaign, 2024", "father name must not be blank", "Father's name field validation", "Mother's name is required in the form", "Parents app: fee reminders", "Family tree app in React",
    // ID numbers
    "Roll number generator in Python", "Student ID card printing system", "Student ID module", "Employee ID management module", "Employee ID: auto-generated", "Certificate no. 3", "JEE Rank 12345", "DL: CNN, RNN",
    "DL and NLP workshop 2023", "PAN India rollout", "PAN-India team of 40", "Pan card OCR, 95% accuracy", "PAN/Aadhaar KYC flow", "Aadhaar OCR 2023", "Aadhaar-based login for 120000 users", "Passport.js and JWT",
    "Passport OAuth 2.0 login", "Voter ID verification with 98% accuracy", "License: MIT", "License: Apache-2.0", "Application ID: com.example.app", "National ID system", "GST billing for 1200 invoices", "Improved 4000 5000 6000",
    "2019 2020 2021", "Marks: 8500 9000 7800", "Registration no. 12 of 40", "Order ID 1045", "ID generation service", "HTTP 404 and 500 errors", "ISO 27001 and SOC 2", "IEEE 802.11",
    "RFC 7519", "Port 3000", "S3 buckets", "GPT-4 and BERT", "A/B testing", "T20 score predictor", "Model No. 5 of 12",
    // links and technologies
    "Node.js", "Next.js/React", "ASP.NET/C#", "ASP.NET Core", "Socket.io chat for 500 users", "Draw.io diagrams", "B.Tech/M.Tech", "CI/CD",
    "TCP/IP", "and/or", "Backend Intern, Booking.com", "Seller tools for Amazon.in", "index.html and main.py", "Vue.js/Nuxt.js", "localhost:3000", "Published to pub.dev and crates.io, 12000 downloads",
    "fast.ai course", "v1.0.0", "React.js/Redux",
    // profiles and sites
    "LeetCode: 500+ problems", "LeetCode rating 1850", "LeetCode (Knight, 1900)", "LeetCode: solved 500", "HackerRank: 5 star in Java", "HackerRank 5-star, Java", "CodeChef - 4 star", "Codeforces: specialist",
    "Codeforces: 1450", "Kaggle: top 5%", "Kaggle competitions expert", "LeetCode: blind75", "LeetCode: 150 questions", "GFG: 200 problems", "Twitter clone with React", "Twitter: sentiment analysis",
    "Instagram/Facebook marketing", "YouTube: 10k subscribers", "Medium: 30 articles", "Medium difficulty: 40 problems", "GitLab CI/CD", "GitLab: runners and pipelines", "Discord bot: moderates 12 servers", "Telegram Bot API",
    "Stack Overflow: top 5%", "Behance: 3 projects", "Portfolio website in Next.js", "Personal website using Astro", "Blog posts on Redis", "Built a blog in Django", "Kaggle: House Prices, top 10%",
    // sections and fields
    "Personal Projects", "Personal Finance Tracker", "Personal Portfolio Website", "Personal Skills", "Personal Information Management System", "PERSONAL SKILLS", "Declaration of variables", "Family Health Plan dashboard",
    "Languages: English, German", "Languages Known: C, C++, Java", "Programming Languages Known: Python, Java", "Languages Known: Python", "Gender classification with a CNN", "Age, gender and emotion detection", "Gender and Age Detection", "Gender: Male/Female classifier",
    "Category: Open Source", "Category: Machine Learning", "Category: General Electric", "Age - Gender Detection", "Average age: 18-25", "Status: Single sign-on live", "Single Page Application", "Indian Sign Language detection",
    "Indian Railways, 2024", "Signature-based malware detection", "Digital Signature with RSA", "Place-based learning", "Date-time picker in React", "1st Place, Smart India Hackathon", "Nationality prediction from names", "Marital status and income: UCI Adult dataset",
    "Religion and ethics club", "Blood group detection using CNN", "Blood Bank Management System", "Self-declaration form portal", "Height and weight tracker", "Passport Seva kiosk", "Visa payment integration", "Other details on request",
    "Hindi news classifier", "English to Hindi translation", "Tamil speech corpus", "Male and female voice samples", "I declare variables with const", "This is to certify our APIs under load", "Yes/No question answering", "General Motors, Bengaluru",
    "Open source contributor", "Married couples finance app", "Others",
  ])("keeps %j", (text) => {
    for (const around of AROUND) expect(clean(around(text))).toBe(around(text).replace("Priya Sharma", "[CANDIDATE]"));
  });
});

describe("random resumes with personal sections", () => {
  let state = 8;
  const random = () => (state = (state * 1_664_525 + 1_013_904_223) % 2 ** 32) / 2 ** 32;
  const pick = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
  const digits = (n: number) => Array.from({ length: n }, () => Math.floor(random() * 10)).join("");
  const shuffle = <T,>(list: T[]) => list.map((value) => ({ value, order: random() })).sort((a, b) => a.order - b.order).map((x) => x.value);

  const WORK = [
    "EDUCATION\nB.Tech in Computer Science, Orange City Institute of Technology, 2022 - 2026, 8.1 CGPA\nHSC, State Board, 2022, 84%",
    "Technical Skills\nLanguages: Java, Python, C++\nDatabase: MySQL, MongoDB",
    "Academic Projects\nOnline Exam Portal: built with Spring Boot, used by 400 students\nGender classification from voice samples with 92% accuracy",
    "WORK EXPERIENCE\nBackend Intern, Acme Robotics, May 2025 - Jul 2025\n• Cut drop-off by 18%",
    "Achievements\nSecured AIR 1200 in GATE 2025",
    "STRENGTHS\nQuick learner, team player",
  ];
  type Row = [label: string, value: string, secrets?: string[]];
  const LAYOUTS: ((rows: Row[]) => string)[] = [
    (rows) => rows.map(([l, v]) => `${l} : ${v}`).join("\n"),
    (rows) => rows.map(([l, v]) => `${l} - ${v}`).join("\n"),
    (rows) => rows.map(([l, v]) => `${l} ${v}`).join("\n"),
    (rows) => rows.map(([l, v]) => `• ${l}: ${v}`).join("\n"),
    (rows) => rows.map(([l, v]) => `**${l}**: ${v}`).join("\n"),
    (rows) => rows.map(([l, v]) => `${l}\n${v}`).join("\n"),
    (rows) => rows.map(([l, v]) => `${l}: ${v}`).join(" | "),
    // Tables read column by column.
    (rows) => [...rows.map(([l]) => l), ...rows.map(([, v]) => `: ${v}`)].join("\n"),
    (rows) => [...rows.map(([l]) => l), ...rows.map(([, v]) => v)].join("\n"),
  ];

  it("leak nothing and lose nothing", () => {
    for (let i = 0; i < 400; i++) {
      const [first, last] = [pick(["Rohit", "Meera", "Imran", "Harpreet", "Ananya"]), pick(["Verma", "Nair", "Shaikh", "Singh", "Iyer"])];
      const [father, mother] = [pick(["Suresh", "Rajesh", "Salim", "Balwinder"]), pick(["Kavita", "Sunita", "Shabana", "Lakshmi"])];
      const born = pick(["12/03/2004", "12-03-2004", "12th March 2004", "March 12, 2004", "2004-03-12"]);
      const aadhaar = `2${digits(3)} ${digits(4)} ${digits(4)}`;
      const [pan, passport] = [`ABCPV${digits(4)}Q`, `K${digits(7)}`];
      const rows: Row[] = shuffle<Row>([
        [pick(["Father's Name", "Father’s Name", "Father Name", "Name of Father"]), `${pick(["", "Mr. ", "Shri ", "Late "])}${father} ${last}`, [father]],
        [pick(["Mother's Name", "Mother Name", "Name of the Mother"]), `${pick(["", "Mrs. ", "Smt. "])}${mother} ${last}`, [mother]],
        [pick(["Date of Birth", "DOB", "D.O.B.", "D.O.B", "Birth Date"]), born, [born]],
        [pick(["Gender", "Sex"]), pick(["Male", "Female", "M"])],
        ["Marital Status", pick(["Single", "Unmarried"]), ["Marital"]],
        ["Nationality", "Indian", ["Nationality"]],
        [pick(["Languages Known", "Language Known"]), pick(["English, Hindi, Marathi", "Hindi and English"]), ["Known"]],
        [pick(["Aadhaar No.", "Aadhar No"]), aadhaar, [aadhaar]],
        [pick(["PAN No.", "PAN", "PAN Card No"]), pan, [pan]],
        [pick(["Passport No.", "Passport Number"]), passport, [passport]],
      ]).slice(0, 4 + Math.floor(random() * 6));
      const extra = shuffle<Row>([["Name", `${first} ${last}`], ["Hobbies", "Chess and travelling"], ["Mobile No.", `9${digits(9)}`], ["Blood Group", "B+"]]).slice(0, Math.floor(random() * 3));
      const personal = `${pick(["PERSONAL DETAILS", "Personal Information", "Personal Details:", "PERSONAL VITAE", "BIO-DATA"])}\n${pick(LAYOUTS)(shuffle([...rows, ...extra]))}`;
      const declaration = `${pick(["DECLARATION", "Declaration:-", "SELF-DECLARATION"])}\nI hereby declare that the information furnished above is true to the best of my\nknowledge.\n${pick([`Place: Nagpur\nDate: 05/06/2026`, `Date:\nPlace:\n(${first} ${last})`, `Yours faithfully,\n${first} ${last}`, "Place:\nNagpur\nDate:\n05/06/2026\nSignature"])}`;
      const work = shuffle(WORK).slice(0, 4);
      const blocks = [...work];
      blocks.splice(Math.floor(random() * 5), 0, personal);
      const resume = [`${first} ${last}\n${first.toLowerCase()}@example.com`, ...blocks, declaration].join(pick(["\n", "\n\n"]));

      const out = clean(resume, `${first} ${last}`);
      const secrets = [...rows.flatMap(([, , s]) => s ?? []), "hereby", "05/06/2026", "Place", "Signature", "faithfully"];
      expect(secrets.filter((s) => out.includes(s)), `${resume}\n\n→\n\n${out}`).toEqual([]);
      expect(work.filter((w) => !out.includes(w)), `${resume}\n\n→\n\n${out}`).toEqual([]);
    }
  });
});
