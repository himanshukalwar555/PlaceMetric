import Link from "next/link";
import { LegalHeader, LegalSection } from "@/components/app/legal";

export const metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <article>
      <LegalHeader title="Privacy Policy" updated="26 December 2026">
        <p>
          PlaceMetric is a free career tool for students and working professionals, built and run by an individual developer as a portfolio project. This page explains what we store, who processes it, and how to delete it.
        </p>
      </LegalHeader>

      <LegalSection title="What we store">
        <ul>
          <li><strong>Account:</strong> your name and email address, and a hashed password if you sign up with email. If you continue with Google, we receive your name, email address and profile picture from Google.</li>
          <li><strong>Profile:</strong> what you enter during onboarding and in Settings, such as whether you are a student or working, your college, degree, graduation year, current role, years of experience, target roles and preferred locations.</li>
          <li><strong>Resume text:</strong> the text of each resume you upload or paste, so you can come back to your reports.</li>
          <li><strong>What you create:</strong> resume reports, skill analyses, learning plans, mock interview transcripts and feedback, assessment results, certificates, saved jobs and applications you track, and messages you send to support.</li>
          <li><strong>Security data:</strong> the IP address and browser of each signed-in session, and IP addresses used to limit repeated sign-in and sign-up attempts.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Resume files">
        <p>
          When you upload a PDF, we read the text out of it and then discard the file. The PDF itself is never saved. Only the extracted text is stored, as described above.
        </p>
      </LegalSection>

      <LegalSection title="AI processing">
        <p>
          Resume analysis, skill analysis, career insights, job matching, project ideas, mock interviews and assessment questions use AI models. To write a result, we send the model the text it needs: your resume text, the job description or interview answers you enter, your target role, and for career insights also whether you are a student or working, your years of experience and, for students, your graduation year. For assessment questions we send only the subject and level.
        </p>
        <p>Before anything is sent, our server removes these details from the text:</p>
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
        <p>The text goes to these AI providers:</p>
        <ul>
          <li>
            <strong>Groq</strong> is our main provider. By default it does not keep the text we send or the answers it returns. It may log them for up to 30 days, or longer if the law requires it, to fix errors or investigate suspected abuse, and it stores such data in the United States. Its agreement does not allow it to train AI models on them unless we give permission, and we have not. See <a href="https://console.groq.com/docs/your-data" target="_blank" rel="noopener noreferrer">Your Data in GroqCloud</a> and the <a href="https://console.groq.com/docs/legal/services-agreement" target="_blank" rel="noopener noreferrer">Groq Services Agreement</a>.
          </li>
          <li>
            <strong>NVIDIA</strong> (NIM API) is our fallback, used only when Groq is unavailable or gives no usable answer. We use its free trial service. Its terms say that it generally does not store the text or answers after a session ends, but also that it collects them, without identifying specific users, to improve its products and services, including AI models. It may also log and store them to monitor for security, fraud and abuse. So text sent to NVIDIA may be used to train AI models. See the <a href="https://assets.ngc.nvidia.com/products/api-catalog/legal/NVIDIA%20API%20Trial%20Terms%20of%20Service.pdf" target="_blank" rel="noopener noreferrer">NVIDIA API Trial Terms of Service</a> and the <a href="https://www.nvidia.com/en-us/about-nvidia/privacy-policy/" target="_blank" rel="noopener noreferrer">NVIDIA Privacy Policy</a>.
          </li>
        </ul>
        <p>
          If neither gives a usable answer, PlaceMetric uses its own offline analysis engine, which runs on our server and sends nothing to an AI provider.
        </p>
        <p>
          For each AI request, we keep a record of how it went: your account ID, the feature, the prompt version, the provider and model, whether it worked, how long it took, its size in tokens, and how many details of each kind were removed. The record never contains the text we sent or the answer. We keep these records for 90 days, or until you delete your account if that is sooner. The results themselves are saved in your account, as described under What we store.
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
          Job listings come from JSearch and from the public job boards that companies run on Greenhouse, Lever and Ashby. We send JSearch only search terms, such as a role and a city, and send the job boards nothing about you. When you choose Apply, you go to the listing&apos;s own site, and that site&apos;s privacy policy applies.
        </p>
      </LegalSection>

      <LegalSection title="What we don't do">
        <ul>
          <li>We don&apos;t sell your data or share it with employers or recruiters.</li>
          <li>We don&apos;t show ads or use advertising or analytics trackers.</li>
          <li>We use one cookie to keep you signed in. Your light or dark theme choice is kept in your browser.</li>
        </ul>
      </LegalSection>

      <LegalSection title="How long we keep it, and deleting your account">
        <p>
          Except for the AI request records described above, which we keep for 90 days, we keep your data until you delete your account. To delete it, go to <strong>Settings</strong> and choose <strong>Delete account</strong>. You can also delete it during onboarding. This permanently removes your account, profile, resumes, reports, interview transcripts, assessments, certificates, saved jobs and support messages. It can&apos;t be undone.
        </p>
        <p>
          Deleted data may remain in our database provider&apos;s short-term backups for a limited time, after which it is overwritten.
        </p>
      </LegalSection>

      <LegalSection title="Age">
        <p>PlaceMetric is not meant for anyone under 16.</p>
      </LegalSection>

      <LegalSection title="Changes and contact">
        <p>
          If this policy changes, we&apos;ll update the date at the top of this page. For questions or requests about your data, email <a href="mailto:placemetric.help@gmail.com">placemetric.help@gmail.com</a>, or use the <Link href="/help">Help &amp; Support</Link> form after signing in. See also our <Link href="/terms">Terms of Service</Link>.
        </p>
      </LegalSection>
    </article>
  );
}
