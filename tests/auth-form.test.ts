// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthForm } from "@/components/app/auth-form";

// The form in a DOM. Only the two calls to our own server are replaced; what the server does with them is in auth.test.ts.

const calls = vi.hoisted(() => {
  const answer = () => vi.fn<(body: object) => Promise<{ error: null }>>(async () => ({ error: null }));
  return { email: answer(), social: answer(), query: "" };
});
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(calls.query) }));
vi.mock("better-auth/react", () => ({ createAuthClient: () => ({ signUp: { email: calls.email }, signIn: { social: calls.social, email: vi.fn() } }) }));

let root: Root, box: HTMLElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  calls.query = "";
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  vi.unstubAllGlobals();
});

const show = (mode: "login" | "register") => act(async () => root.render(createElement(AuthForm, { mode, googleEnabled: true })));
const age = () => box.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
const click = (el: HTMLElement) => act(async () => el.click());
const google = () => click([...box.querySelectorAll("button")].find((b) => b.textContent!.includes("Google"))!);
const submit = () => act(async () => void box.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
const fill = () => {
  for (const [name, value] of Object.entries({ name: "Asha Rao", email: "asha@example.com", password: "s3cure-password" })) box.querySelector<HTMLInputElement>(`#${name}`)!.value = value;
};

describe("creating an account", () => {
  it.each(["Google", "email"])("with %s needs the age confirmed first", async (way) => {
    await show("register");
    expect(age().checked).toBe(false);
    fill();
    await (way === "Google" ? google() : submit());
    expect(calls.social).not.toHaveBeenCalled();
    expect(calls.email).not.toHaveBeenCalled();
    const group = box.querySelector("fieldset")!;
    expect(group.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(group.getAttribute("aria-describedby")!)!.textContent).toContain("18 or older");
    expect(document.activeElement).toBe(age());

    await click(age());
    expect(group.getAttribute("aria-invalid")).toBeNull();
  });

  it("sends the confirmation with Google", async () => {
    await show("register");
    await click(age());
    await google();
    expect(calls.social.mock.calls[0]![0]).toMatchObject({ requestSignUp: true, additionalData: { ageConfirmed: true } });
  });

  it("sends the confirmation with email", async () => {
    await show("register");
    await click(age());
    fill();
    await submit();
    expect(calls.email.mock.calls[0]![0]).toMatchObject({ email: "asha@example.com", ageConfirmed: true });
    expect(box.textContent).toContain("Check your inbox");
  });
});

describe("signing in", () => {
  it("does not ask for the age and never asks Google for a new account", async () => {
    await show("login");
    expect(age()).toBeNull();
    await google();
    expect(calls.social.mock.calls[0]![0]).not.toHaveProperty("requestSignUp");
  });

  it("explains what to do when the Google address has no account", async () => {
    calls.query = "error=signup_disabled";
    await show("login");
    expect(box.querySelector('[role="alert"]')!.textContent).toContain("Create an account");
    expect(box.querySelector('a[href="/register"]')).not.toBeNull();
  });
});
