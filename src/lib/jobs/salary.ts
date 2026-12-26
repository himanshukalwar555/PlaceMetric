type Salary = { salaryMinLpa: number | null; salaryMaxLpa: number | null; salaryIsEstimate: boolean };

/** "₹12–18 LPA", or null when the listing names no salary. One that the source predicted is always marked as an estimate. */
export function salaryLabel({ salaryMinLpa: min, salaryMaxLpa: max, salaryIsEstimate }: Salary) {
  if (min === null && max === null) return null;
  const range = min === null ? `Up to ₹${max}` : max === null ? `From ₹${min}` : min === max ? `₹${min}` : `₹${min}–${max}`;
  return `${range} LPA${salaryIsEstimate ? " (estimated)" : ""}`;
}
