"use client";
import { Send } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge, Panel, PanelHeader, ScoreDial, Textarea } from "@/components/ui/primitives";
import type { InterviewFeedback } from "@/lib/ai/schemas";
import { api, responseError } from "@/lib/client";
import type { AnswerNote } from "@/lib/interview";
import { cn } from "@/lib/utils";
import { toastError } from "./toast-error";

type Msg = { role: "user" | "assistant"; content: string };

function Bubble({ m }: { m: Msg }) {
  const parts = m.role === "assistant" ? m.content.split(/\n*Next question:\s*/) : [m.content];
  return (
    <div className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
      <div className={cn("max-w-[85%] rounded-xl px-4 py-3 text-[15px] leading-relaxed whitespace-pre-wrap", m.role === "user" ? "bg-brand text-brand-ink" : "border border-line bg-surface")}>
        {parts[0]}
        {parts[1] && (
          <div className={cn(parts[0] && "mt-3 border-t border-line pt-3")}>
            <div className="mb-1 text-xs font-medium text-muted">Question</div>
            <div className="font-medium">{parts[1]}</div>
          </div>
        )}
      </div>
    </div>
  );
}

export function InterviewChat({ id, initial, feedback: initialFeedback, notes: initialNotes }: { id: string; initial: Msg[]; feedback: InterviewFeedback | null; notes: AnswerNote[] }) {
  const [messages, setMessages] = useState<Msg[]>(initial);
  const [answer, setAnswer] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [ending, setEnding] = useState(false);
  const [feedback, setFeedback] = useState(initialFeedback);
  const [notes, setNotes] = useState(initialNotes);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // In braces: newer browsers return a promise here, which React would take for a clean-up function and crash.
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  async function send() {
    const text = answer.trim();
    if (!text || streaming) return;
    setAnswer("");
    setStreaming(true);
    setMessages((m) => [...m, { role: "user", content: text }, { role: "assistant", content: "" }]);
    try {
      const res = await fetch(`/api/interview/${id}/reply`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answer: text }) });
      if (!res.ok || !res.body) throw await responseError(res, "The interviewer didn't respond. Try again.");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        setMessages((m) => {
          const copy = [...m];
          const last = copy[copy.length - 1]!;
          copy[copy.length - 1] = { ...last, content: last.content + chunk };
          return copy;
        });
      }
    } catch (e) {
      setMessages((m) => m.slice(0, -2));
      setAnswer(text);
      toastError(e, "Something went wrong");
    } finally {
      setStreaming(false);
    }
  }

  async function finish() {
    setEnding(true);
    try {
      const r = await api<{ feedback: InterviewFeedback; notes: AnswerNote[] }>(`/api/interview/${id}/feedback`, { method: "POST" });
      setNotes(r.notes);
      setFeedback(r.feedback);
    } catch (e) {
      toastError(e, "Couldn't generate feedback");
    } finally {
      setEnding(false);
    }
  }

  const answered = messages.filter((m) => m.role === "user").length;

  if (feedback)
    return (
      <div className="space-y-6">
        <Panel className="grid gap-6 p-6 md:grid-cols-[auto_1fr] md:items-center">
          <ScoreDial value={feedback.score} label="Score" />
          <div>
            <h2 className="text-xl font-semibold">Interview feedback</h2>
            <p className="mt-2 text-muted">{feedback.summary}</p>
            <Button asChild className="mt-4"><Link href="/interview">Practise again</Link></Button>
          </div>
        </Panel>
        <div className="grid gap-6 md:grid-cols-2">
          <Panel><PanelHeader title="What went well" /><ul className="space-y-2 p-5 text-sm">{feedback.strengths.map((s) => <li key={s}>✓ {s}</li>)}</ul></Panel>
          <Panel><PanelHeader title="Work on next" /><ul className="space-y-2 p-5 text-sm">{feedback.improvements.map((s) => <li key={s}>→ {s}</li>)}</ul></Panel>
        </div>
        <Panel>
          <PanelHeader title="Answer by answer" />
          <ul className="divide-y divide-line">
            {feedback.answerReviews.map((r, i) => (
              <li key={i} className="flex gap-4 px-5 py-4">
                <Badge tone={r.rating >= 4 ? "good" : r.rating === 3 ? "fair" : "bad"} className="tabular h-fit shrink-0">{r.rating}/5</Badge>
                <div><div className="font-medium">{r.question}</div><div className="mt-1 text-sm text-muted">{r.note}</div></div>
              </li>
            ))}
          </ul>
        </Panel>
        {notes.length > 0 && (
          <Panel>
            <PanelHeader title="What strong answers cover" description="Notes from our question bank on the main questions you answered." />
            <ul className="divide-y divide-line">
              {notes.map((n) => (
                <li key={n.id} className="px-5 py-4">
                  <h3 className="font-medium">{n.question}</h3>
                  <div className="mt-3 grid gap-4 text-sm md:grid-cols-[1.4fr_1fr]">
                    <div>
                      <h4 className="text-xs font-medium text-muted">A strong answer</h4>
                      <ul className="mt-1.5 list-disc space-y-1.5 pl-4">{n.strong.map((s) => <li key={s}>{s}</li>)}</ul>
                    </div>
                    <div>
                      <h4 className="text-xs font-medium text-muted">Common mistakes</h4>
                      <ul className="mt-1.5 list-disc space-y-1.5 pl-4 text-muted">{n.mistakes.map((s) => <li key={s}>{s}</li>)}</ul>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
    );

  return (
    <Panel className="flex h-[calc(100dvh-13rem)] min-h-[28rem] flex-col">
      <div className="flex-1 space-y-4 overflow-y-auto p-5" aria-live="polite">
        {messages.map((m, i) => <Bubble key={i} m={m} />)}
        {streaming && messages.at(-1)?.content === "" && <div className="text-sm text-muted">Interviewer is typing…</div>}
        <div ref={end} />
      </div>
      <div className="border-t border-line p-4">
        <Textarea
          aria-label="Your answer"
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send(); }}
          placeholder="Type your answer as you'd say it… (Ctrl + Enter to send)"
          className="min-h-24"
          disabled={streaming}
        />
        <div className="mt-3 flex items-center justify-between gap-3">
          <Button variant="secondary" onClick={finish} loading={ending} disabled={answered === 0 || streaming}>End & get feedback</Button>
          <Button onClick={send} disabled={!answer.trim() || streaming} loading={streaming}><Send /> Send answer</Button>
        </div>
      </div>
    </Panel>
  );
}
