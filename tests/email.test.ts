import { render } from "@react-email/components";
import { describe, expect, it } from "vitest";
import { resetPasswordMessage } from "@/lib/email/templates/reset-password";
import { verifyEmailMessage } from "@/lib/email/templates/verify-email";

const url = "http://localhost:3000/api/auth/verify-email?token=abc.def&callbackURL=%2Fdashboard";

describe("email templates", () => {
  it.each([
    ["verification", verifyEmailMessage],
    ["password reset", resetPasswordMessage],
  ])("%s email carries the link in HTML and plain text", async (_, build) => {
    const m = build({ name: "Priya", url });
    const html = await render(m.react);
    expect(html).toContain(`href="${url.replace(/&/g, "&amp;")}"`);
    expect(html).toContain("Priya");
    expect(m.text).toContain(url);
    expect(m.subject).toMatch(/PlaceMetric/);
  });

  it("escapes a name that contains HTML", async () => {
    const html = await render(verifyEmailMessage({ name: "<script>x</script>", url }).react);
    expect(html).not.toContain("<script>x</script>");
  });
});
