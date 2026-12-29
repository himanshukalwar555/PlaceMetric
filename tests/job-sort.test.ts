// @vitest-environment happy-dom
import { withNuqsTestingAdapter } from "nuqs/adapters/testing";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JobSort } from "@/features/job-sort";

let root: Root, box: HTMLElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  vi.unstubAllGlobals();
});

const show = (searchParams: string, byText: boolean) => act(async () => root.render(createElement(withNuqsTestingAdapter({ searchParams }), null, createElement(JobSort, { hasResume: true, byText }))));
const button = () => box.querySelector("button");
const tip = () => box.querySelector('[role="tooltip"]')!;
const visible = () => !tip().closest("[hidden]");

describe("the explanation of Best match", () => {
  it("opens on focus, closes with Escape, and is linked to its button", async () => {
    await show("?sort=match", true);
    expect(tip().textContent).toBe("Ranked by your skills and how closely the job matches your resume. The % shows skill match only.");
    expect(button()!.getAttribute("aria-describedby")).toBe(tip().id);
    expect(visible()).toBe(false);
    await act(async () => button()!.focus());
    expect(visible()).toBe(true);
    await act(async () => void button()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(visible()).toBe(false);
    await act(async () => button()!.click());
    expect(visible()).toBe(true);
  });

  it("is left out for newest first, and when the order uses skills only", async () => {
    await show("", true);
    expect(button()).toBeNull();
    await show("?sort=match", false);
    expect(button()).toBeNull();
  });
});
