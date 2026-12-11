import { Button, Heading, Link, Section, Text } from "@react-email/components";
import { EmailLayout, styles } from "./layout";

type Props = { name: string; google: boolean; password: boolean; loginUrl: string; resetUrl: string };

function howToSignIn({ google, password }: Pick<Props, "google" | "password">) {
  if (google && password) return "You can sign in with Google or with your password.";
  if (google) return "You signed up with Google, so use Continue with Google to sign in. If you'd also like a password, use Forgot password.";
  return "Sign in with your password. If you've forgotten it, you can reset it.";
}

export function ExistingAccount(p: Props) {
  return (
    <EmailLayout preview="You already have a PlaceMetric account">
      <Heading as="h1" style={styles.heading}>You already have an account</Heading>
      <Text style={styles.text}>Hi {p.name}, someone just tried to create a PlaceMetric account with this email. It already has one, so nothing was changed.</Text>
      <Text style={styles.text}>{howToSignIn(p)}</Text>
      <Section style={{ margin: "8px 0 24px" }}>
        <Button href={p.loginUrl} style={styles.button}>Sign in</Button>
      </Section>
      <Text style={styles.muted}>
        Forgot your password? <Link href={p.resetUrl} style={styles.link}>Reset it here</Link>.
      </Text>
    </EmailLayout>
  );
}

/**
 * Sent instead of a verification email when someone signs up with an address that
 * already has an account. The sign-up response stays identical either way, so the
 * page reveals nothing; only the inbox owner learns the account exists.
 */
export function existingAccountMessage(p: Props) {
  return {
    subject: "You already have a PlaceMetric account",
    react: <ExistingAccount {...p} />,
    text: `Hi ${p.name},\n\nSomeone just tried to create a PlaceMetric account with this email. It already has one, so nothing was changed.\n\n${howToSignIn(p)}\n\nSign in: ${p.loginUrl}\nReset your password: ${p.resetUrl}\n\nIf this wasn't you, ignore this email.`,
  };
}
