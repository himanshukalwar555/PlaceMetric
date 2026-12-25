import { clip } from "../text";
import { ask, type Prompt } from "./types";

export const jobMatchPrompt: Prompt<{ resumeText: string; jobDescription: string }> = {
  id: "job-match",
  version: 2,
  build: ({ resumeText, jobDescription }) =>
    ask(`Compare the resume against the job description. Score fit 0-100 the way a recruiter would at the screening stage.
matchedKeywords/missingKeywords: concrete skills or requirements from the JD. The cover letter opener must reference the specific company/role and one real achievement from the resume.

<job_description>
${clip(jobDescription, 10_000)}
</job_description>

<resume>
${clip(resumeText, 10_000)}
</resume>`),
};
