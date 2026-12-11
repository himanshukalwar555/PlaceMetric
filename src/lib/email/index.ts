import "server-only";
import type { ReactElement } from "react";
import { Resend } from "resend";
import { env } from "../env";
import { logger } from "../logger";

export type EmailMessage = { to: string; subject: string; react: ReactElement; text: string };

let client: Resend | null = null;

/**
 * The one way the app sends email. The sender comes from EMAIL_FROM, so moving
 * from onboarding@resend.dev to a verified domain is an env change only.
 *
 * Never throws: auth flows send in the background, and a failed delivery must not
 * turn into an error response (or reveal whether an account exists). Failures are
 * logged without the recipient's address.
 */
export async function sendEmail(message: EmailMessage): Promise<boolean> {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    // Production refuses to start without these (env-schema); this branch is local only.
    logger.warn("email_not_configured", { subject: message.subject, note: "RESEND_API_KEY or EMAIL_FROM is unset; email printed below instead of sent" });
    if (env.NODE_ENV !== "production") console.log(`\n--- email (not sent) ---\nSubject: ${message.subject}\n\n${message.text}\n---\n`);
    return false;
  }

  client ??= new Resend(env.RESEND_API_KEY);
  try {
    const { data, error } = await client.emails.send({
      from: env.EMAIL_FROM,
      to: message.to,
      subject: message.subject,
      react: message.react,
      text: message.text,
    });
    if (error) {
      logger.error("email_send_failed", { subject: message.subject, error: error.message, name: error.name });
      return false;
    }
    logger.info("email_sent", { subject: message.subject, id: data?.id });
    return true;
  } catch (err) {
    logger.error("email_send_failed", { subject: message.subject, error: err instanceof Error ? err.message : String(err) });
    return false;
  }
}
