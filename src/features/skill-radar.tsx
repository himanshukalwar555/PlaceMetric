"use client";
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Legend, Tooltip } from "recharts";

export function SkillRadar({ data }: { data: { area: string; current: number; required: number }[] }) {
  return (
    <div className="h-80 w-full" role="img" aria-label={`Skill radar: ${data.map((d) => `${d.area} ${d.current} of ${d.required}`).join(", ")}`}>
      <ResponsiveContainer>
        <RadarChart data={data} outerRadius="78%">
          <PolarGrid stroke="var(--line)" />
          <PolarAngleAxis dataKey="area" tick={{ fill: "var(--muted)", fontSize: 12 }} />
          <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
          <Radar name="Required" dataKey="required" stroke="var(--muted)" fill="var(--muted)" fillOpacity={0.08} strokeDasharray="4 3" />
          <Radar name="You" dataKey="current" stroke="var(--brand)" fill="var(--brand)" fillOpacity={0.22} strokeWidth={2} />
          <Tooltip contentStyle={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, color: "var(--ink)" }} />
          <Legend wrapperStyle={{ fontSize: 12, color: "var(--muted)" }} />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}
