import { clip } from "../text";
import { offer, type Offered } from "./resources";
import { ask, type Prompt } from "./types";

export const jobMatchPrompt: Prompt<{ resumeText: string; jobDescription: string; resources: Offered[] }> = {
  id: "job-match",
  version: 5,
  build: ({ resumeText, jobDescription, resources }) =>
    ask(`Compare the resume against the job description. Score fit 0-100 the way a recruiter would at the screening stage.
matchedKeywords/missingKeywords: concrete skills or requirements from the JD. The cover letter opener must reference the specific company/role and one real achievement from the resume.
resources: choose up to 4 of the resources below by their number, such as R1, that teach what the resume is missing for this job. Leave the list empty if none fits. Never name any other course, book or site.

${offer(resources)}

<job_description>
${clip(jobDescription, 10_000)}
</job_description>

<resume>
${clip(resumeText, 10_000)}
</resume>`),
};
