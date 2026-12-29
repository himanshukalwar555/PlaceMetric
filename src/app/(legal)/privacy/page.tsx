import Link from "next/link";
import { LegalHeader, LegalSection } from "@/components/app/legal";

export const metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <article>
      <LegalHeader title="Privacy Policy" updated="29 December 2026">
        <p>
          PlaceMetric is a free career tool for students and working professionals, built and run by an individual developer as a portfolio project. This page explains what we store, who processes it, and how to delete it.
        </p>
      </LegalHeader>

      <LegalSection title="What we store">
        <ul>
          <li><strong>Account:</strong> your name and email address, and a hashed password if you sign up with email. If you continue with Google, we receive your name, email address and profile picture from Google. We also store when you confirmed that you are 18 or older.</li>
          <li><strong>Profile:</strong> what you enter during onboarding and in Settings, such as whether you are a student or working, your college, degree, graduation year, current role, years of experience, target roles and preferred locations.</li>
          <li><strong>Resume text:</strong> the text of each resume you upload or paste, so you can come back to your reports.</li>
          <li><strong>Resume vector:</strong> a list of numbers that stands for the meaning of a resume, used to compare it with job listings. We make it the first time you sort job listings by Best match, from the text after personal details are removed, as described under AI processing.</li>
          <li><strong>What you create:</strong> resume reports, skill analyses, learning plans, mock interview transcripts and feedback, assessment results, certificates, saved jobs and applications you track with your notes, and messages you send to support.</li>
          <li><strong>Apply links you open:</strong> when you open a job&apos;s Apply link, we record which job it was and when, so that we can ask whether you applied. The record is deleted with your account, or when the listing is deleted.</li>
          <li><strong>Security data:</strong> the IP address and browser of each signed-in session, and IP addresses used to limit repeated sign-in and sign-up attempts.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Resume files">
        <p>
          When you upload a PDF, we read the text out of it and then discard the file. The PDF itself is never saved. Only the extracted text is stored, and its vector if you use Best match, as described above.
        </p>
      </LegalSection>

      <LegalSection title="AI processing">
        <p>
          Resume analysis, skill analysis, career insights, job matching, project ideas, mock interviews and assessment questions use AI models. To write a result, we send the model the text it needs: your resume text, the job description or interview answers you enter, your target role, and for career insights also whether you are a student or working, your years of experience and, for students, your graduation year. For assessment questions we send only the subject and level.
        </p>
        <p>Before any of this text is sent to an AI provider, our server removes these details from it:</p>
        <ul>
          <li>your name, which is replaced with a placeholder and put back in the result on our server;</li>
          <li>email addresses, phone numbers and postal addresses;</li>
          <li>links to LinkedIn, GitHub and other profiles, and to personal websites;</li>
          <li>dates of birth, and the names of parents, guardians and other relatives;</li>
          <li>ID numbers, such as Aadhaar, PAN and passport numbers;</li>
          <li>whole resume sections such as &ldquo;Personal Details&rdquo; and &ldquo;Declaration&rdquo;.</li>
        </ul>
        <p>
          The rest of the text is sent, including your education, employers, projects, skills and the name of a city on its own. The removal is automatic and follows rules, so a detail written in an unusual way can be missed. Leave out of your resume and answers anything you don&apos;t want processed. Your account email address and password are never sent.
        </p>
        <p>
          The results are written by models that run at <strong>Groq</strong>. We have turned on Groq&apos;s Zero Data Retention setting, so Groq does not keep the text we send or the answers it returns. It does record usage details, such as the number of requests and tokens, which do not include either. Groq&apos;s agreement does not allow it to train AI models on the text or the answers unless we give permission, and we have not. See <a href="https://console.groq.com/docs/your-data" target="_blank" rel="noopener noreferrer">Your Data in GroqCloud</a> and the <a href="https://console.groq.com/docs/legal/services-agreement" target="_blank" rel="noopener noreferrer">Groq Services Agreement</a>.
        </p>
        <p>
          If Groq gives no usable answer, PlaceMetric writes the result with its own offline analysis engine, which runs on our server.
        </p>
        <p>
          A second provider, <strong>Cloudflare</strong> (its Workers AI service), turns text into vectors, so that we can compare texts by meaning. It writes no results. We send it:
        </p>
        <ul>
          <li>the text of your latest resume, the first time you sort job listings by Best match. We store the vector in our database with the resume. It is deleted when you upload a new resume, or together with the resume;</li>
          <li>what we search our learning resources and interview questions for: a job description you paste, or the role and skills of your learning plan or interview. We don&apos;t store these vectors.</li>
        </ul>
        <p>
          The same personal details are removed first, and we don&apos;t tell Cloudflare whose text it is. Cloudflare does not use the text or the vectors to train AI models, and does not keep them after it has answered, unless the law or its legal commitments require it to. It does record usage details, such as the time and size of a request, which do not include either. See <a href="https://developers.cloudflare.com/workers-ai/platform/data-usage/" target="_blank" rel="noopener noreferrer">Workers AI data usage</a>. We also have Cloudflare make vectors of the job listings and of our own learning content, which contain nothing about you.
        </p>
        <p>
          For each result you ask for, we keep a record of every attempt to write it: your account ID, the feature, the prompt version, the AI model, whether it worked, how long it took, its size in tokens, and how many details of each kind were removed. The record never contains the text we sent or the answer. We keep these records for 90 days, or until you delete your account if that is sooner. The results themselves are saved in your account, as described under What we store.
        </p>
      </LegalSection>

      <LegalSection title="Other services that process your data">
        <ul>
          <li><strong>Vercel</strong> hosts the website and runs it in its Singapore region.</li>
          <li><strong>Neon</strong> hosts our database, in its Singapore region.</li>
          <li><strong>Resend</strong> sends account emails: address verification, password resets and account notices.</li>
          <li><strong>Google</strong> handles sign-in if you choose Continue with Google.</li>
        </ul>
        <p>
          Job listings come from JSearch and from the public job boards that companies run on Greenhouse, Lever and Ashby. We send JSearch only search terms, such as a role and a city, and send the job boards nothing about you. When you choose Apply, you go to the listing&apos;s own site, and that site&apos;s privacy policy applies. The Search on LinkedIn, Naukri and Indeed buttons open a search for a role and city on those sites. We don&apos;t record when you use them.
        </p>
      </LegalSection>

      <LegalSection title="What we don't do">
        <ul>
          <li>We don&apos;t sell your data or share it with employers or recruiters.</li>
          <li>We don&apos;t show ads or use advertising or analytics trackers.</li>
          <li>We use one cookie to keep you signed in. Your light or dark theme choice is kept in your browser.</li>
        </ul>
      </LegalSection>

      <LegalSection title="How long we keep it, and deleting your data">
        <p>
          We keep the AI request records described above for 90 days, and the record of an Apply link you open for as long as we keep the listing. Otherwise we keep your data until you delete it.
        </p>
        <p>
          To delete your resume, open <strong>Resume Analyzer</strong> and choose <strong>Delete resume</strong>. This permanently removes every version you uploaded, their scores and feedback, and the resume vector. Learning paths, job matches, skill analyses and career insights made from the resume stay in your account until you delete the account.
        </p>
        <p>
          To delete your account, go to <strong>Settings</strong> and choose <strong>Delete account</strong>. You can also delete it during onboarding. This permanently removes your account, profile, resumes and their vectors, reports, interview transcripts, assessments, certificates, saved and tracked jobs, records of Apply links and support messages. It can&apos;t be undone.
        </p>
        <p>
          Deleted data may remain in our database provider&apos;s short-term backups for a limited time, after which it is overwritten.
        </p>
      </LegalSection>

      <LegalSection title="Age">
        <p>
          PlaceMetric is only for people aged 18 or older, and you confirm that you are when you create an account. We don&apos;t ask for your date of birth. If we learn that an account belongs to someone under 18, we delete it. If you know of one, email us at the address below.
        </p>
      </LegalSection>

      <LegalSection title="Changes and contact">
        <p>
          If this policy changes, we&apos;ll update the date at the top of this page. For questions or requests about your data, email <a href="mailto:placemetric.help@gmail.com">placemetric.help@gmail.com</a>, or use the <Link href="/help">Help &amp; Support</Link> form after signing in. See also our <Link href="/terms">Terms of Service</Link>.
        </p>
      </LegalSection>
    </article>
  );
}
