import { Button, Heading, Link, Section, Text } from "@react-email/components";
import { EmailLayout, styles } from "./layout";

export function VerifyEmail({ name, url }: { name: string; url: string }) {
  return (
    <EmailLayout preview="Confirm your email to finish creating your PlaceMetric account">
      <Heading as="h1" style={styles.heading}>Confirm your email</Heading>
      <Text style={styles.text}>Hi {name}, confirm this address to finish creating your PlaceMetric account. The link works for 24 hours.</Text>
      <Section style={{ margin: "8px 0 24px" }}>
        <Button href={url} style={styles.button}>Confirm email</Button>
      </Section>
      <Text style={styles.muted}>If the button doesn&apos;t work, open this link:</Text>
      <Link href={url} style={{ ...styles.muted, ...styles.link }}>{url}</Link>
    </EmailLayout>
  );
}

export function verifyEmailMessage({ name, url }: { name: string; url: string }) {
  return {
    subject: "Confirm your email for PlaceMetric",
    react: <VerifyEmail name={name} url={url} />,
    text: `Hi ${name},\n\nConfirm your email to finish creating your PlaceMetric account (the link works for 24 hours):\n${url}\n\nIf this wasn't you, ignore this email.`,
  };
}
