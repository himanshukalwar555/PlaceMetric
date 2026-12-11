export type Eligibility = { eligible: boolean; reasons: string[] };

export function checkEligibility(
  user: { cgpa: number | null; branch: string | null; graduationYear: number | null },
  drive: { minCgpa: number; eligibleBranches: string[]; graduationYears: number[] },
): Eligibility {
  if (user.cgpa == null || !user.branch || !user.graduationYear) {
    return { eligible: false, reasons: ["Add your CGPA, branch and graduation year in Settings to check eligibility."] };
  }
  const reasons: string[] = [];
  if (user.cgpa < drive.minCgpa) reasons.push(`Needs CGPA ${drive.minCgpa}+ (yours: ${user.cgpa})`);
  if (!drive.eligibleBranches.includes(user.branch)) reasons.push(`Open to ${drive.eligibleBranches.join(", ")}`);
  if (!drive.graduationYears.includes(user.graduationYear)) reasons.push(`For the ${drive.graduationYears.join(" / ")} batches`);
  return { eligible: reasons.length === 0, reasons };
}
