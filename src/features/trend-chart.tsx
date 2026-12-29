"use client";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { dayLabel } from "@/lib/jobs/filters";
import { ChartTable } from "./chart-parts";

const tick = { fill: "var(--muted)", fontSize: 11 };
const short = (at: number | string) => dayLabel(new Date(at).toISOString()).replace(/ \d{4}$/, "");

type Props = {
  /** What the values are, such as "Resume score". */
  name: string;
  data: { at: string; value: number }[];
  /** Scores are out of 100. Without it, the axis fits the data, from 0. */
  outOf?: 100;
  /** Places the points by date. Otherwise they are evenly spaced, so that attempts on one day do not overlap. */
  byDate?: boolean;
};

/** One line over time. The arrow keys move through the points. */
export function TrendChart({ name, data, outOf, byDate }: Props) {
  const points = data.map((d) => ({ value: d.value, at: Date.parse(d.at) }));
  return (
    <div>
      <div className="h-44 w-full">
        <ResponsiveContainer>
          <LineChart data={points} title={name} margin={{ top: 10, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="at" {...(byDate && { type: "number" as const, scale: "time" as const, domain: ["dataMin", "dataMax"] })} tickFormatter={short} tick={tick} axisLine={false} tickLine={false} minTickGap={24} />
            <YAxis domain={[0, outOf ?? "auto"]} allowDecimals={false} tick={tick} axisLine={false} tickLine={false} width={32} />
            <Tooltip
              labelFormatter={(at) => dayLabel(new Date(Number(at)).toISOString())}
              contentStyle={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, color: "var(--ink)", fontSize: 13 }}
              itemStyle={{ color: "var(--ink)" }}
              cursor={{ stroke: "var(--muted)" }}
            />
            <Line name={name} dataKey="value" stroke="var(--brand)" strokeWidth={2} isAnimationActive={false} dot={{ r: 4, fill: "var(--brand)", stroke: "var(--surface)", strokeWidth: 2 }} activeDot={{ r: 5 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <ChartTable caption={`${name} over time`} columns={["Date", name]} rows={data.map((d, i) => [`${dayLabel(d.at)}${data.some((o, j) => j < i && dayLabel(o.at) === dayLabel(d.at)) ? ` (${i + 1})` : ""}`, d.value])} />
    </div>
  );
}
