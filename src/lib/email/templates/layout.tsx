import { Body, Container, Head, Hr, Html, Preview, Section, Text } from "@react-email/components";
import type { ReactNode } from "react";

const brand = "#1f5eff";

export const styles = {
  heading: { fontSize: "20px", fontWeight: 600, margin: "0 0 12px", color: "#16263a" },
  text: { fontSize: "15px", lineHeight: "24px", margin: "0 0 16px", color: "#16263a" },
  muted: { fontSize: "13px", lineHeight: "20px", color: "#5b6878", margin: "0 0 8px" },
  button: { backgroundColor: brand, color: "#ffffff", borderRadius: "6px", padding: "12px 20px", fontSize: "15px", fontWeight: 600, textDecoration: "none", display: "inline-block" },
  link: { color: brand, wordBreak: "break-all" as const },
};

export function EmailLayout({ preview, children }: { preview: string; children: ReactNode }) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: "#f5f6f8", fontFamily: "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif", margin: 0, padding: "24px 0" }}>
        <Container style={{ backgroundColor: "#ffffff", borderRadius: "8px", maxWidth: "480px", padding: "32px" }}>
          <Text style={{ fontSize: "16px", fontWeight: 700, margin: "0 0 24px", color: "#16263a" }}>PlaceMetric</Text>
          {children}
          <Section>
            <Hr style={{ borderColor: "#e3e6eb", margin: "24px 0 16px" }} />
            <Text style={styles.muted}>You received this because someone used this address on PlaceMetric. If it wasn&apos;t you, ignore this email; nothing changes.</Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}
