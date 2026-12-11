/** Truncates long input so a prompt stays inside the model's context budget. */
export const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}\n…[truncated]` : s);
