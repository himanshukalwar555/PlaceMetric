"use client";
import { useQueryStates } from "nuqs";
import { useTransition } from "react";
import { Select } from "@/components/ui/primitives";
import { marketParams } from "@/lib/jobs/market-params";
import { ROLE_OPTIONS } from "@/lib/profile/rules";

/** Edits the role in the URL. */
export function MarketRole({ role }: { role: (typeof ROLE_OPTIONS)[number] }) {
  const [pending, startTransition] = useTransition();
  const [params, setParams] = useQueryStates(marketParams, { shallow: false, startTransition });
  return (
    <div className="flex items-center gap-3" aria-busy={pending}>
      <label htmlFor="market-role" className="text-sm font-medium">Role</label>
      <Select id="market-role" className="max-w-72" value={params.role ?? role} onChange={(e) => void setParams({ role: e.target.value as typeof role })}>
        {ROLE_OPTIONS.map((r) => <option key={r}>{r}</option>)}
      </Select>
    </div>
  );
}
