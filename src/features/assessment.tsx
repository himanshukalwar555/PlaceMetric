"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Badge, Field, Panel, PanelHeader, ScoreDial, Select } from "@/components/ui/primitives";
import { findSubject, searchSubjects, type Subject } from "@/lib/analysis/subjects";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";

type Quiz = { id: string; skill: string; level: string; questions: { question: string; options: string[] }[] };
export type Result = { subject: string; level: string | null; source: "bank" | "ai" | "general"; score: number; passed: boolean; passMark: number; review: { question: string; options: string[]; chosen: number; correct: number; isCorrect: boolean; explanation: string }[]; certificate: { id: string } | null };

const SECONDS_PER_QUESTION = 75;
const UNAVAILABLE = "Available when AI generation is on";
const SOURCES = { bank: "Questions from the PlaceMetric question bank", ai: "Questions written by an AI model", general: "General questions, so no certificate" };

export function Assessment({ subjects }: { subjects: Subject[] }) {
  const router = useRouter();
  const first = subjects.find((s) => s.test)?.name ?? "";
  const [skill, setSkill] = useState(first);
  /** What is in the subject field. It is not a subject until it names one that is available, which `skill` then is. */
  const [text, setText] = useState(first);
  const [subjectError, setSubjectError] = useState<string>();
  const test = subjects.find((s) => s.name === skill)?.test;
  const [level, setLevel] = useState("intermediate");
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [current, setCurrent] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [remaining, setRemaining] = useState(0);

  useEffect(() => {
    if (!quiz || result) return;
    const t = setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000);
    return () => clearInterval(t);
  }, [quiz, result]);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    if (!skill) {
      const known = findSubject(text, subjects);
      setSubjectError(known ? `${known.name}: ${UNAVAILABLE}` : "Choose a subject from the list");
      document.getElementById("skill")?.focus();
      return;
    }
    setLoading(true);
    try {
      const q = await api<Quiz>("/api/assessments", { method: "POST", json: { skill, level: test?.mixedLevel ? undefined : level } });
      setQuiz(q);
      setAnswers(q.questions.map(() => -1));
      setCurrent(0);
      setResult(null);
      setRemaining(q.questions.length * SECONDS_PER_QUESTION);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't create the assessment");
    } finally {
      setLoading(false);
    }
  }

  async function submit() {
    if (!quiz) return;
    setLoading(true);
    try {
      const r = await api<Result>(`/api/assessments/${quiz.id}/submit`, { method: "POST", json: { answers } });
      setResult(r);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't submit");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (quiz && !result && remaining === 0 && !loading) void submit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining]);

  if (result && quiz) return <AssessmentResult result={result} onAgain={() => { setQuiz(null); setResult(null); }} />;

  if (quiz) {
    const q = quiz.questions[current]!;
    const mm = String(Math.floor(remaining / 60)).padStart(2, "0");
    const ss = String(remaining % 60).padStart(2, "0");
    const answered = answers.filter((a) => a >= 0).length;
    return (
      <Panel>
        <div className="flex items-center justify-between border-b border-line px-5 py-3 text-sm">
          <span className="font-medium">{quiz.skill} · <span className="capitalize">{quiz.level}</span>{quiz.level === "mixed" && " level"}</span>
          <span className={cn("tabular font-semibold", remaining < 60 && "text-bad")} aria-label="Time remaining">{mm}:{ss}</span>
        </div>
        <div className="flex gap-1 px-5 pt-4" aria-hidden>
          {quiz.questions.map((_, i) => (
            <button key={i} onClick={() => setCurrent(i)} className={cn("h-1.5 flex-1 rounded-full", i === current ? "bg-brand" : answers[i]! >= 0 ? "bg-brand/40" : "bg-sunken")} />
          ))}
        </div>
        <fieldset className="p-5">
          <legend className="text-xs text-muted tabular">Question {current + 1} of {quiz.questions.length}</legend>
          <p className="mt-2 text-lg font-medium">{q.question}</p>
          <div className="mt-4 space-y-2">
            {q.options.map((o, oi) => (
              <label key={oi} className={cn("flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 text-[15px]", answers[current] === oi ? "border-brand bg-brand/6" : "border-line hover:border-muted")}>
                <input type="radio" name={`q${current}`} checked={answers[current] === oi} onChange={() => setAnswers((a) => a.map((v, i) => (i === current ? oi : v)))} className="size-4 accent-[var(--brand)]" />
                {o}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex items-center justify-between border-t border-line px-5 py-4">
          <Button variant="ghost" onClick={() => setCurrent((c) => c - 1)} disabled={current === 0}>Previous</Button>
          <span className="text-sm text-muted tabular">{answered}/{quiz.questions.length} answered</span>
          {current < quiz.questions.length - 1 ? (
            <Button onClick={() => setCurrent((c) => c + 1)}>Next</Button>
          ) : (
            <Button onClick={submit} loading={loading}>Submit assessment</Button>
          )}
        </div>
      </Panel>
    );
  }

  // While the field still shows the chosen subject, the list offers all of them.
  const matches = searchSubjects(text === skill ? "" : text, subjects);
  const available = subjects.filter((s) => s.test).length;
  const mixedLevel = test ? test.mixedLevel : subjects.every((s) => !s.test || s.test.mixedLevel);
  return (
    <Panel>
      <PanelHeader title="Start an assessment" description={`${test ? `${test.questions} questions, ${(test.questions * SECONDS_PER_QUESTION) / 60} minutes. ` : ""}Score 70% or more to earn a certificate.`} />
      <form onSubmit={start} className="grid gap-4 p-5 sm:grid-cols-[1fr_200px_auto] sm:items-start">
        <Field label="Subject" htmlFor="skill" error={subjectError} hint={available < subjects.length ? `${available} of ${subjects.length} subjects have a test now. The others are available when AI generation is on.` : undefined}>
          <Combobox
            id="skill"
            text={text}
            options={matches.map((s) => ({ value: s.name, group: s.category, disabled: !s.test, note: s.test ? `${s.test.questions} questions${s.test.mixedLevel ? " · Mixed level" : ""}` : UNAVAILABLE }))}
            preferred={(findSubject(text, matches) ?? matches.find((s) => s.test) ?? matches[0])?.name}
            emptyText="No subject matches. Try another name."
            onText={(t) => {
              const subject = findSubject(t, subjects);
              setText(t);
              setSkill(subject?.test ? subject.name : "");
              setSubjectError(undefined);
            }}
            onChoose={(name) => {
              setText(name);
              setSkill(name);
              setSubjectError(undefined);
            }}
            onLeave={() => skill && setText(skill)}
          />
        </Field>
        {mixedLevel ? (
          <div className="space-y-1.5">
            <div className="text-sm font-medium">Level</div>
            <p className="flex h-10 items-center text-sm text-muted">Mixed level</p>
          </div>
        ) : (
          <Field label="Level" htmlFor="level">
            <Select id="level" value={level} onChange={(e) => setLevel(e.target.value)}>
              <option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option>
            </Select>
          </Field>
        )}
        <Button type="submit" loading={loading} className="sm:mt-[26px]">Begin</Button>
      </form>
    </Panel>
  );
}

/** Shown after submitting: the score, where the questions came from, the certificate if there is one, and the review. */
export function AssessmentResult({ result, onAgain }: { result: Result; onAgain(): void }) {
  return (
    <div className="space-y-6">
      <Panel className="grid gap-6 p-6 md:grid-cols-[auto_1fr] md:items-center">
        <ScoreDial value={result.score} label="Score" />
        <div>
          <h2 className="text-xl font-semibold">{result.passed ? `You passed ${result.source === "general" ? "the general questions" : result.subject}` : `Not quite — you need ${result.passMark}% to pass`}</h2>
          <p className="mt-1 text-muted">{result.review.filter((r) => r.isCorrect).length} of {result.review.length} correct.{result.certificate && ` Your ${result.subject} certificate is ready.`}</p>
          <p className="mt-1 text-sm text-muted">{SOURCES[result.source]}{result.level && ` · ${result.level} level`}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            {result.certificate && <Button asChild><Link href={`/certificates/${result.certificate.id}`}>View certificate</Link></Button>}
            <Button variant="secondary" onClick={onAgain}>Take another</Button>
          </div>
        </div>
      </Panel>
      <Panel>
        <PanelHeader title="Review answers" />
        <ol className="divide-y divide-line">
          {result.review.map((r, i) => (
            <li key={i} className="px-5 py-4">
              <div className="flex gap-3">
                <Badge tone={r.isCorrect ? "good" : "bad"} className="h-fit shrink-0">{r.isCorrect ? "Correct" : "Wrong"}</Badge>
                <div>
                  <div className="font-medium">{r.question}</div>
                  {!r.isCorrect && <div className="mt-1 text-sm text-muted">Your answer: {r.chosen >= 0 ? r.options[r.chosen] : "skipped"}</div>}
                  <div className="mt-1 text-sm">Answer: <span className="font-medium">{r.options[r.correct]}</span></div>
                  <div className="mt-1 text-sm text-muted">{r.explanation}</div>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}
