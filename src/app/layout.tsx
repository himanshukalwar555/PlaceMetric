import "@fontsource-variable/schibsted-grotesk";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Providers } from "@/components/app/providers";

export const metadata: Metadata = {
  title: { default: "PlaceMetric — career intelligence for students", template: "%s · PlaceMetric" },
  description: "Resume scoring, skill-gap analysis, mock interviews and placement drive tracking, powered by AI.",
};

export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#eef1ea" }, { media: "(prefers-color-scheme: dark)", color: "#0e1825" }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-dvh">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
