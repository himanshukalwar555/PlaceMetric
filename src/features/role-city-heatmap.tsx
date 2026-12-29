"use client";
import type { ECharts } from "echarts/core";
import { useTheme } from "next-themes";
import { useEffect, useRef } from "react";
import type { CityCount } from "@/lib/jobs/market";
import { LOCATION_OPTIONS, ROLE_OPTIONS } from "@/lib/profile/rules";
import { ChartTable } from "./chart-parts";

/** The first number of each colour step. The counts run from 1 to over 100, so even steps would leave one dark cell. */
const STEPS = [1, 5, 15, 40, 100];
const stepLabel = (i: number) => (STEPS[i + 1] ? `${STEPS[i]}–${STEPS[i + 1]! - 1}` : `${STEPS[i]}+`);
const ROW = 32;
/** Room for the names of the cities, which are slanted on a phone. */
const HEAD = { wide: 28, narrow: 64 };

/** Roles by cities. The library is loaded here and nowhere else. The table below has the same numbers. */
export function RoleCityHeatmap({ counts }: { counts: CityCount[] }) {
  const box = useRef<HTMLDivElement>(null);
  const { resolvedTheme } = useTheme();
  const at = new Map(counts.map((c) => [`${c.role}|${c.city}`, c.openings]));
  const total = (role: string) => counts.reduce((n, c) => n + (c.role === role ? c.openings : 0), 0);
  const roles = [...ROLE_OPTIONS].sort((a, b) => total(b) - total(a));
  const elsewhere = counts.reduce((n, c) => n + (c.city === null ? c.openings : 0), 0);
  const cells = roles.flatMap((role, y) => LOCATION_OPTIONS.map((city, x) => [x, y, at.get(`${role}|${city}`) ?? 0]));
  // As text, so that a new array with the same numbers does not draw the chart again.
  const drawn = JSON.stringify({ roles, cells });

  useEffect(() => {
    let chart: ECharts | undefined, resize: ResizeObserver | undefined, gone = false;
    const { roles, cells } = JSON.parse(drawn) as { roles: string[]; cells: [number, number, number][] };
    async function draw() {
      const [core, { HeatmapChart }, { GridComponent, TooltipComponent, VisualMapComponent }, { SVGRenderer }] = await Promise.all([import("echarts/core"), import("echarts/charts"), import("echarts/components"), import("echarts/renderers")]);
      const el = box.current;
      if (gone || !el) return;
      core.use([HeatmapChart, GridComponent, TooltipComponent, VisualMapComponent, SVGRenderer]);
      const css = getComputedStyle(document.documentElement);
      const color = (name: string) => css.getPropertyValue(`--${name}`).trim();
      const text = { color: color("muted"), fontFamily: getComputedStyle(el).fontFamily, fontSize: 12 };
      chart = core.init(el, null, { renderer: "svg" });
      const fit = () => {
        const narrow = el.clientWidth < 520, head = narrow ? HEAD.narrow : HEAD.wide;
        el.style.height = `${head + roles.length * ROW}px`;
        chart?.resize();
        chart?.setOption({ grid: { top: head, left: narrow ? 104 : 180 }, xAxis: { axisLabel: { rotate: narrow ? 55 : 0 } }, yAxis: { axisLabel: { width: narrow ? 98 : 172, lineHeight: 13, fontSize: narrow ? 11 : 12 } } });
      };
      chart.setOption({
        animation: false,
        textStyle: text,
        grid: { top: HEAD.wide, right: 1, bottom: 1, left: 180, containLabel: false },
        xAxis: { type: "category", data: [...LOCATION_OPTIONS], position: "top", axisLine: { show: false }, axisTick: { show: false }, axisLabel: { ...text, interval: 0 } },
        yAxis: { type: "category", data: roles, inverse: true, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { ...text, interval: 0, overflow: "break" } },
        visualMap: { type: "piecewise", show: false, dimension: 2, pieces: [{ value: 0, color: color("sunken") }, ...STEPS.map((min, i) => ({ min, ...(STEPS[i + 1] && { lt: STEPS[i + 1] }), color: color(`heat-${i + 1}`) }))] },
        tooltip: { renderMode: "richText", confine: true, backgroundColor: color("surface"), borderColor: color("line"), textStyle: { ...text, color: color("ink") }, formatter: ({ value: [x, y, n] }: { value: [number, number, number] }) => `${n} ${n === 1 ? "opening" : "openings"}\n${roles[y]}, ${LOCATION_OPTIONS[x]}` },
        series: [{
          type: "heatmap",
          data: cells.map((value) => {
            const step = STEPS.findLastIndex((min) => value[2] >= min) + 1;
            return { value, label: { show: step > 0, color: color(`heat-ink-${step}`) } };
          }),
          label: { fontSize: 12, fontFamily: text.fontFamily, formatter: ({ value }: { value: number[] }) => String(value[2]) },
          itemStyle: { borderColor: color("surface"), borderWidth: 2, borderRadius: 4 },
          emphasis: { itemStyle: { borderColor: color("ink") } },
        }],
      });
      fit();
      resize = new ResizeObserver(fit);
      resize.observe(el);
    }
    // Without the library there is still the table.
    draw().catch(() => {});
    return () => {
      gone = true;
      resize?.disconnect();
      chart?.dispose();
    };
  }, [drawn, resolvedTheme]);

  return (
    <div>
      <div ref={box} aria-hidden style={{ height: HEAD.wide + roles.length * ROW }} />
      <ul aria-hidden className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        <li>Openings:</li>
        {STEPS.map((min, i) => <li key={min} className="flex items-center gap-1.5"><span className="size-3 rounded-sm" style={{ background: `var(--heat-${i + 1})` }} />{stepLabel(i)}</li>)}
      </ul>
      {elsewhere > 0 && <p className="mt-2 text-xs text-muted">{elsewhere} more {elsewhere === 1 ? "opening is" : "openings are"} elsewhere in India.</p>}
      <ChartTable caption="Openings by role and city" columns={["Role", ...LOCATION_OPTIONS, "Elsewhere", "All"]} rows={roles.map((r) => [r, ...LOCATION_OPTIONS.map((c) => at.get(`${r}|${c}`) ?? 0), at.get(`${r}|null`) ?? 0, total(r)])} />
    </div>
  );
}
