// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { InterviewChat } from "@/features/interview-chat";

// The chat in a DOM. Only the reply of our own server is replaced.

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("shows the reply in browsers where scrollIntoView returns a promise, as Chrome and Edge do now", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn(async () => new Response("Good.\n\nNext question: And a lock?")));
  const scroll = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation((() => Promise.resolve()) as never);
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  await act(async () => root.render(createElement(InterviewChat, { id: "i1", initial: [{ role: "assistant", content: "Hi.\n\nNext question: What is an index?" }], feedback: null, notes: [] })));

  const input = box.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, "It speeds up reads and slows down writes.");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => [...box.querySelectorAll("button")].find((b) => b.textContent!.includes("Send answer"))!.click());

  expect(box.textContent).toContain("And a lock?");
  expect(scroll.mock.calls.length).toBeGreaterThan(1);
  expect(errors).not.toHaveBeenCalled();
  await act(async () => root.unmount());
});
