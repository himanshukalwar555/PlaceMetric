import Link from "next/link";
import { LegalHeader, LegalSection } from "@/components/app/legal";

export const metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <article>
      <LegalHeader title="Privacy Policy" updated="11 December 2026">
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
          Resume analysis, skill analysis, learning plans, mock interviews and job matching use AI models. Before any text is sent to an AI provider, we remove email addresses, phone numbers and postal addresses from it. Your account details, such as your email address and password, are never sent.
        </p>
        <p>The AI providers that may process this text are:</p>
        <ul>
          <li><strong>Groq</strong>, our main model provider.</li>
          <li><strong>NVIDIA</strong> (NIM API), used when Groq is unavailable.</li>
          <li><strong>Google</strong> (Gemini API), which turns text into search embeddings so we can find relevant learning resources, interview questions and jobs. Under Google&apos;s terms for the free Gemini API, Google may use content sent to it to improve its products.</li>
        </ul>
        <p>
          If no provider is available, PlaceMetric uses its own offline analysis engine, and nothing is sent to an AI provider.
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
          Job listings come from Adzuna and JSearch. We send them search terms such as a role and a city, never your personal details. When you choose Apply, you go to the listing&apos;s own site, and that site&apos;s privacy policy applies.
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
          We keep your data until you delete your account. To delete it, go to <strong>Settings</strong> and choose <strong>Delete account</strong>. You can also delete it during onboarding. This permanently removes your account, profile, resumes, reports, interview transcripts, assessments, certificates, saved jobs and support messages. It can&apos;t be undone.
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
