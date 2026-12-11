import { Button, Heading, Link, Section, Text } from "@react-email/components";
import { EmailLayout, styles } from "./layout";

export function ResetPassword({ name, url }: { name: string; url: string }) {
  return (
    <EmailLayout preview="Reset your PlaceMetric password">
      <Heading as="h1" style={styles.heading}>Reset your password</Heading>
      <Text style={styles.text}>Hi {name}, use the button below to choose a new password. The link works for one hour, and signs you out on your other devices.</Text>
      <Section style={{ margin: "8px 0 24px" }}>
        <Button href={url} style={styles.button}>Choose a new password</Button>
      </Section>
      <Text style={styles.muted}>If the button doesn&apos;t work, open this link:</Text>
      <Link href={url} style={{ ...styles.muted, ...styles.link }}>{url}</Link>
    </EmailLayout>
  );
}

export function resetPasswordMessage({ name, url }: { name: string; url: string }) {
  return {
    subject: "Reset your PlaceMetric password",
    react: <ResetPassword name={name} url={url} />,
    text: `Hi ${name},\n\nChoose a new PlaceMetric password (the link works for one hour):\n${url}\n\nIf you didn't ask for this, ignore this email; your password stays the same.`,
  };
}
