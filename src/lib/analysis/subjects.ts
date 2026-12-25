/** The test of a subject: how many questions, and whether the person chooses a level. An offline bank has one mixed set. */
export type SubjectTest = { questions: number; mixedLevel: boolean };

/** Subjects of the assessments, as the browser sees them. `test` is null while there is none. Must not import the question bank: it would end up in the bundle. */
export type Subject = { name: string; category: string; aliases: string[]; test: SubjectTest | null };

type Named = { name: string; aliases?: string[] };

/** "React.js", "react js" and "ReactJS" are the same subject. "+" and "#" stay: C++ is not C#. */
const key = (text: string) => text.toLowerCase().replace(/[\s._-]+/g, "");

/** The subject that this is the name or an alias of, such as JavaScript for "JS". */
export function findSubject<T extends Named>(text: string, subjects: readonly T[]): T | undefined {
  const k = key(text);
  if (!k) return undefined;
  return subjects.find((s) => key(s.name) === k) ?? subjects.find((s) => s.aliases?.some((a) => key(a) === k));
}

/** The subjects that match what someone typed, all of them for an empty text, in the order of the list. */
export function searchSubjects<T extends Named>(text: string, subjects: readonly T[]): T[] {
  const k = key(text);
  return subjects.filter((s) => [s.name, ...(s.aliases ?? [])].some((n) => key(n).includes(k)));
}
